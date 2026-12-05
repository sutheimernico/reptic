import { Stack, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { Alert, Platform, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { ListRow } from '@/components/ui/list-row';
import { Screen } from '@/components/ui/screen';
import { APP_NAME } from '@/constants/app';
import { Spacing } from '@/constants/theme';
import { getActiveWorkout } from '@/db';
import { AUTO_BACKUP_KEEP, formatBackupAge } from '@/domain/auto-backup';
import type { BackupData } from '@/domain/backup';
import { plural } from '@/domain/format';
import {
  type AutoBackupFile,
  getLastAutoBackupAt,
  listAutoBackups,
  readAutoBackup,
  runAutoBackup,
  writeSafetyBackup,
} from '@/lib/auto-backup';
import { exportBackup, pickBackup, restoreBackup } from '@/lib/backup';
import { useNow } from '@/hooks/use-resume';

const errorMessage = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Automatic backups, export and import in one place; Einstellungen only links here. */
export default function BackupScreen() {
  const db = useSQLiteContext();
  const [lastAutoBackup, setLastAutoBackup] = useState<string | null>(null);
  // State, not `new Date()` in render: the React Compiler would freeze the age text.
  const [now, refreshNow] = useNow();
  const [autoBackups, setAutoBackups] = useState<AutoBackupFile[]>([]);
  const [busy, setBusy] = useState(false);

  const loadBackupState = useCallback(async () => {
    setLastAutoBackup(await getLastAutoBackupAt(db));
    try {
      setAutoBackups(listAutoBackups());
    } catch {
      setAutoBackups([]); // a missing directory is not an error worth an alert
    }
  }, [db]);

  useFocusEffect(
    useCallback(() => {
      refreshNow();
      void loadBackupState();
    }, [loadBackupState, refreshNow]),
  );

  /** The browser preview has no file system — say so instead of a cryptic error. */
  const fileAccessMissing = () => {
    if (Platform.OS !== 'web') return false;
    Alert.alert('Im Browser nicht verfügbar', 'Backups, Export und Import laufen auf dem Handy.');
    return true;
  };

  const onExport = async () => {
    if (fileAccessMissing()) return;
    try {
      const shared = await exportBackup(db);
      if (!shared) {
        Alert.alert('Teilen nicht verfügbar', 'Auf diesem Gerät kann keine Datei geteilt werden.');
      }
    } catch (e) {
      Alert.alert('Export fehlgeschlagen', errorMessage(e));
    }
  };

  /** Shared confirm + replace step for both restore paths (file picker and auto-backup). */
  const confirmRestore = async (data: BackupData, source: string) => {
    // A restore wipes a running workout too — say so, the backup can't contain it.
    const running = (await getActiveWorkout(db)) !== null;
    Alert.alert(
      'Backup einspielen?',
      `Ersetzt alle aktuellen Daten durch ${source}:\n${plural(data.exercises.length, 'Übung', 'Übungen')} · ${plural(data.plans.length, 'Plan', 'Pläne')} · ${plural(data.workouts.length, 'Einheit', 'Einheiten')}.${running ? '\n\nDeine laufende Einheit wird dabei überschrieben.' : ''}\n\nDer aktuelle Stand wird vorher als Sicherung abgelegt.`,
      [
        { text: 'Abbrechen', style: 'cancel' },
        {
          text: 'Einspielen',
          style: 'destructive',
          onPress: async () => {
            try {
              // Without the safety file a wrong tap would be unrecoverable, so a failure aborts.
              const safety = await writeSafetyBackup(db, new Date().toISOString());
              await restoreBackup(db, data);
              await loadBackupState();
              Alert.alert(
                'Import abgeschlossen',
                `Deine Daten wurden ersetzt. Der vorherige Stand liegt unter den Sicherungen (${safety}).`,
              );
            } catch (e) {
              Alert.alert('Import fehlgeschlagen', errorMessage(e));
            }
          },
        },
      ],
    );
  };

  const onImport = async () => {
    if (fileAccessMissing()) return;
    let data: BackupData | null;
    try {
      data = await pickBackup();
    } catch (e) {
      Alert.alert('Import fehlgeschlagen', errorMessage(e));
      return;
    }
    if (!data) return; // canceled
    await confirmRestore(data, 'die gewählte Datei');
  };

  const onBackupNow = async () => {
    if (fileAccessMissing()) return;
    setBusy(true);
    try {
      await runAutoBackup(db, new Date().toISOString());
      await loadBackupState();
    } catch (e) {
      Alert.alert('Backup fehlgeschlagen', errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const onRestoreAuto = async (file: AutoBackupFile) => {
    try {
      await confirmRestore(await readAutoBackup(file.name), `das Backup „${file.date}“`);
    } catch (e) {
      Alert.alert('Backup nicht lesbar', errorMessage(e));
    }
  };

  return (
    <Screen>
      <Stack.Screen options={{ headerShown: true, title: 'Sicherung' }} />
      <View style={styles.block}>
        <ThemedText type="small" themeColor="textSecondary" style={styles.label}>
          AUTOMATISCHES BACKUP
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {`Beim Start sichert sich ${APP_NAME} einmal täglich selbst; die letzten ${AUTO_BACKUP_KEEP} Sicherungen bleiben erhalten. Sie liegen auf diesem Gerät — sie schützen vor versehentlichem Löschen, nicht vor Geräteverlust. Dafür ist der Export unten da.`}
        </ThemedText>
        <ListRow
          title="Letztes Auto-Backup"
          subtitle={formatBackupAge(lastAutoBackup, now.toISOString())}
        />
        <Button
          label="Jetzt sichern"
          icon="save-outline"
          variant="secondary"
          loading={busy}
          onPress={onBackupNow}
        />
        {autoBackups.map((file) => (
          <ListRow
            key={file.name}
            title={file.date}
            subtitle={`${Math.max(1, Math.round((file.size ?? 0) / 1024))} KB · tippen zum Einspielen`}
            onPress={() => onRestoreAuto(file)}
          />
        ))}
      </View>

      <View style={styles.block}>
        <ThemedText type="small" themeColor="textSecondary" style={styles.label}>
          DATEN
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          Sichere deine Einheiten als JSON-Datei (z. B. in Google Drive oder Dateien) und stelle
          sie auf einem neuen Gerät wieder her.
        </ThemedText>
        <Button label="Backup exportieren" icon="share-outline" variant="secondary" onPress={onExport} />
        <Button label="Backup importieren" icon="download-outline" variant="secondary" onPress={onImport} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  block: { gap: Spacing.two },
  label: { textTransform: 'uppercase', letterSpacing: 0.6, marginLeft: Spacing.half },
});
