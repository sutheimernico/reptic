import Ionicons from '@expo/vector-icons/Ionicons';
import { Stack, useFocusEffect, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';

import { useRestTimer } from '@/components/rest-timer';
import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { IconButton } from '@/components/ui/icon-button';
import { ListRow } from '@/components/ui/list-row';
import { Screen } from '@/components/ui/screen';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { TextField } from '@/components/ui/text-field';
import { ThemePicker } from '@/components/theme-picker';
import { WeekGoalFields } from '@/components/week-goal-fields';
import { APP_NAME } from '@/constants/app';
import { Spacing } from '@/constants/theme';
import { deleteSetting, getGyms, getSetting, NAME_SETTING, setSetting } from '@/db';
import { formatDuration, formatWeight } from '@/domain/format';
import {
  DEFAULT_PLATE_SETUP,
  parsePlateSetup,
  PLATE_SETUP_SETTING,
  type PlateSetup,
  serializePlateSetup,
} from '@/domain/plates';
import {
  DEFAULT_INCREMENT_KG,
  DEFAULT_REP_TARGET,
  INCREMENT_SETTING,
  parseIncrement,
  parseRepTarget,
  REP_TARGET_SETTING,
  stepIncrement,
  stepRepTarget,
} from '@/domain/progression';
import { REST_OFF, stepRestSeconds } from '@/domain/rest-timer';
import { cleanName, MAX_NAME_LENGTH } from '@/domain/week-card';
import type { Gym, ThemeMode } from '@/domain/types';
import { runningBundleLabel } from '@/lib/app-version';
import {
  HAPTICS_SETTING,
  haptic,
  parseHapticsSetting,
  setHapticsEnabled,
} from '@/lib/haptics';
import { useAppTheme } from '@/hooks/use-app-theme';
import { useTheme } from '@/hooks/use-theme';
import { useThemeMode } from '@/theme/theme-provider';

const THEME_OPTIONS: { value: ThemeMode; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Hell' },
  { value: 'dark', label: 'Dunkel' },
];

export default function SettingsScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const { mode, setMode, variant } = useThemeMode();
  const { durationSec: restSeconds, setDurationSec: setRestSeconds } = useRestTimer();
  const [gyms, setGyms] = useState<Gym[]>([]);
  const [haptics, setHaptics] = useState(true);
  const [plates, setPlates] = useState<PlateSetup>(DEFAULT_PLATE_SETUP);
  const [repTarget, setRepTarget] = useState(DEFAULT_REP_TARGET);
  const [increment, setIncrement] = useState(DEFAULT_INCREMENT_KG);
  const [displayName, setDisplayName] = useState('');
  const c = useTheme();
  const { shape, fonts } = useAppTheme();

  // Also run after a restore: the tab stays mounted, so focus alone would keep
  // showing the replaced gyms and settings.
  const loadAll = useCallback(() => {
    getGyms(db, { includeArchived: true }).then(setGyms);
    getSetting(db, HAPTICS_SETTING).then((v) => setHaptics(parseHapticsSetting(v)));
    getSetting(db, PLATE_SETUP_SETTING).then((v) => setPlates(parsePlateSetup(v)));
    getSetting(db, REP_TARGET_SETTING).then((v) => setRepTarget(parseRepTarget(v)));
    getSetting(db, INCREMENT_SETTING).then((v) => setIncrement(parseIncrement(v)));
    getSetting(db, NAME_SETTING).then((v) => setDisplayName(v ?? ''));
  }, [db]);

  useFocusEffect(loadAll);

  const onToggleHaptics = (next: boolean) => {
    setHaptics(next);
    setHapticsEnabled(next);
    void setSetting(db, HAPTICS_SETTING, next ? '1' : '0');
    if (next) haptic('set-done'); // let the user feel what they just switched on
  };

  const saveRepTarget = (next: number) => {
    setRepTarget(next);
    void setSetting(db, REP_TARGET_SETTING, String(next));
  };

  const saveIncrement = (next: number) => {
    setIncrement(next);
    void setSetting(db, INCREMENT_SETTING, String(next));
  };

  const saveName = (next: string) => {
    setDisplayName(next);
    const cleaned = cleanName(next);
    void (cleaned ? setSetting(db, NAME_SETTING, cleaned) : deleteSetting(db, NAME_SETTING));
  };

  const savePlates = (next: PlateSetup) => {
    setPlates(next);
    void setSetting(db, PLATE_SETUP_SETTING, serializePlateSetup(next));
  };

  /** Toggle one plate size in or out of the rack. */
  const togglePlate = (kg: number) => {
    const owned = plates.stock.some((p) => p.kg === kg);
    const stock = owned
      ? plates.stock.filter((p) => p.kg !== kg)
      : [...plates.stock, { kg, pairs: 2 }].sort((a, b) => b.kg - a.kg);
    savePlates({ ...plates, stock });
  };

  return (
    <Screen>
      <Stack.Screen options={{ headerShown: true, title: 'Einstellungen' }} />
      <View style={styles.block}>
        <ThemedText type="small" themeColor="textSecondary" style={styles.label}>
          DESIGN
        </ThemedText>
        <ThemePicker />
      </View>

      {variant === 'evolved' && (
        <View style={styles.block}>
          <ThemedText type="small" themeColor="textSecondary" style={styles.label}>
            DARSTELLUNG
          </ThemedText>
          <SegmentedControl options={THEME_OPTIONS} value={mode} onChange={setMode} />
        </View>
      )}

      <View style={styles.block}>
        <ThemedText type="small" themeColor="textSecondary" style={styles.label}>
          WOCHENZIEL
        </ThemedText>
        <WeekGoalFields />
      </View>

      <View style={styles.block}>
        <ThemedText type="small" themeColor="textSecondary" style={styles.label}>
          WOCHEN-DUELL
        </ThemedText>
        <TextField
          label="Dein Name"
          placeholder="So sehen dich deine Freunde"
          value={displayName}
          onChangeText={saveName}
          maxLength={MAX_NAME_LENGTH}
          returnKeyType="done"
        />
      </View>

      <View style={styles.block}>
        <ThemedText type="small" themeColor="textSecondary" style={styles.label}>
          GYMS
        </ThemedText>
        {gyms.map((gym) => (
          <ListRow
            key={gym.id}
            title={gym.name}
            subtitle={gym.archived ? 'Archiviert' : undefined}
            onPress={() => router.push({ pathname: '/gym/edit', params: { id: String(gym.id) } })}
          />
        ))}
        <Button
          label="Neues Gym"
          icon="add"
          variant="secondary"
          onPress={() => router.push('/gym/edit')}
        />
      </View>

      <View style={styles.block}>
        <ThemedText type="small" themeColor="textSecondary" style={styles.label}>
          TRAINING
        </ThemedText>
        <ListRow
          title="Pause zwischen Sätzen"
          subtitle={
            restSeconds === REST_OFF
              ? 'Aus — kein Timer nach einem Satz'
              : `${formatDuration(restSeconds)} min, startet beim Abhaken`
          }
          right={
            <View style={styles.stepper}>
              <IconButton
                name="remove-circle-outline"
                accessibilityLabel="Pause verkürzen"
                onPress={() => setRestSeconds(stepRestSeconds(restSeconds, -1))}
              />
              <IconButton
                name="add-circle-outline"
                accessibilityLabel="Pause verlängern"
                onPress={() => setRestSeconds(stepRestSeconds(restSeconds, 1))}
              />
            </View>
          }
        />
        <ListRow
          title="Wdh.-Ziel für Steigerung"
          subtitle={`${repTarget} Wdh. in jedem Satz → nächstes Mal schwerer`}
          right={
            <View style={styles.stepper}>
              <IconButton
                name="remove-circle-outline"
                accessibilityLabel="Wiederholungsziel senken"
                onPress={() => saveRepTarget(stepRepTarget(repTarget, -1))}
              />
              <IconButton
                name="add-circle-outline"
                accessibilityLabel="Wiederholungsziel erhöhen"
                onPress={() => saveRepTarget(stepRepTarget(repTarget, 1))}
              />
            </View>
          }
        />
        <ListRow
          title="Steigerung"
          subtitle={`+${formatWeight(increment)} kg pro Schritt, auf ladbare Scheiben gerundet`}
          right={
            <View style={styles.stepper}>
              <IconButton
                name="remove-circle-outline"
                accessibilityLabel="Steigerung verkleinern"
                onPress={() => saveIncrement(stepIncrement(increment, -1))}
              />
              <IconButton
                name="add-circle-outline"
                accessibilityLabel="Steigerung vergrößern"
                onPress={() => saveIncrement(stepIncrement(increment, 1))}
              />
            </View>
          }
        />
        <ListRow
          title="Hantelstange"
          subtitle={`${formatWeight(plates.barKg)} kg — Basis für den Scheibenrechner`}
          right={
            <View style={styles.stepper}>
              <IconButton
                name="remove-circle-outline"
                accessibilityLabel="Stange leichter"
                onPress={() => savePlates({ ...plates, barKg: Math.max(0, plates.barKg - 2.5) })}
              />
              <IconButton
                name="add-circle-outline"
                accessibilityLabel="Stange schwerer"
                onPress={() => savePlates({ ...plates, barKg: plates.barKg + 2.5 })}
              />
            </View>
          }
        />
        <View style={styles.plateBlock}>
          <ThemedText type="small" themeColor="textSecondary">
            Vorhandene Scheiben (je 2 Paar). Antippen zum An- und Abwählen.
          </ThemedText>
          <View style={styles.chips}>
            {DEFAULT_PLATE_SETUP.stock.map(({ kg }) => {
              const owned = plates.stock.some((p) => p.kg === kg);
              return (
                <Pressable
                  key={kg}
                  onPress={() => togglePlate(kg)}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: owned }}
                  accessibilityLabel={`${formatWeight(kg)} Kilo Scheiben`}
                  style={[
                    styles.chip,
                    {
                      borderRadius: shape.radius.md,
                      backgroundColor: owned ? c.accent : 'transparent',
                      borderColor: owned ? c.accent : c.border,
                    },
                  ]}>
                  <Text
                    style={[
                      styles.chipText,
                      { color: owned ? c.onAccent : c.textSecondary, fontFamily: fonts.bodyBold },
                    ]}>
                    {formatWeight(kg)}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
        <ListRow
          title="Vibration"
          subtitle="Beim Abhaken, bei Rekorden und am Ende der Pause"
          right={
            <Switch
              value={haptics}
              onValueChange={onToggleHaptics}
              accessibilityLabel="Vibration"
              trackColor={{ false: c.border, true: c.accent }}
            />
          }
        />
      </View>

      <View style={styles.block}>
        <ThemedText type="small" themeColor="textSecondary" style={styles.label}>
          DATEN
        </ThemedText>
        <ListRow
          title="Sicherung"
          subtitle="Auto-Backup, Export und Import"
          left={<Ionicons name="shield-checkmark-outline" size={20} color={c.accent} />}
          right={<Ionicons name="chevron-forward" size={18} color={c.textSecondary} />}
          onPress={() => router.push('/settings/backup')}
        />
      </View>

      <ThemedText type="small" themeColor="textSecondary" style={styles.footer}>
        {APP_NAME} — alle Daten bleiben lokal auf deinem Gerät.
        {'\n'}
        {runningBundleLabel()}
      </ThemedText>
    </Screen>
  );
}

const styles = StyleSheet.create({
  block: { gap: Spacing.two },
  label: { textTransform: 'uppercase', letterSpacing: 0.6, marginLeft: Spacing.half },
  footer: { marginTop: Spacing.three, textAlign: 'center' },
  stepper: { flexDirection: 'row', gap: Spacing.three },
  plateBlock: { gap: Spacing.two, marginLeft: Spacing.half },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  chip: {
    paddingHorizontal: Spacing.three,
    paddingVertical: 6,
    borderWidth: 1,
  },
  chipText: { fontSize: 14 },
});
