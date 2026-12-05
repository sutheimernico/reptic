import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect, useIsFocused, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { DuelCard } from '@/components/duel-card';
import { FadeInListItem } from '@/components/motion/fade-in-list-item';
import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { IconButton } from '@/components/ui/icon-button';
import { ListRow } from '@/components/ui/list-row';
import { Screen } from '@/components/ui/screen';
import { WeekHero } from '@/components/week-hero';
import { Spacing } from '@/constants/theme';
import {
  getActiveWorkout,
  getGym,
  getPlanLastTrained,
  getPlansWithExercises,
  getSetting,
  getWeekOverview,
  LAST_GYM_SETTING,
  startWorkout,
  type WeekOverview,
} from '@/db';
import { plural } from '@/domain/format';
import { pickTodaysPlan } from '@/domain/plans';
import type { Gym, PlanWithExercises, Workout } from '@/domain/types';
import { useOnResume, useNow } from '@/hooks/use-resume';
import { useTheme } from '@/hooks/use-theme';
import { showLoadError, showSaveError } from '@/lib/alerts';

function todayLabel(now: Date): string {
  return now.toLocaleDateString('de-DE', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
}

export default function HeuteScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const c = useTheme();
  const [active, setActive] = useState<Workout | null>(null);
  const [plans, setPlans] = useState<PlanWithExercises[]>([]);
  const [lastTrained, setLastTrained] = useState<Record<number, string>>({});
  const [selected, setSelected] = useState<number[]>([]);
  const [gym, setGym] = useState<Gym | null>(null);
  const [overview, setOverview] = useState<WeekOverview | null>(null);
  // State, not a render-time call: the React Compiler would cache `new Date()` for the lifetime of
  // the mounted tab, so the date would stay on the day the app was opened.
  const [now, refreshNow] = useNow();

  const load = useCallback(() => {
    refreshNow();
    getActiveWorkout(db).then(setActive).catch(showLoadError);
    getPlansWithExercises(db).then(setPlans).catch(showLoadError);
    // Only a suggestion: without it the first plan is proposed.
    getPlanLastTrained(db).then(setLastTrained).catch(() => setLastTrained({}));
    getWeekOverview(db, new Date()).then(setOverview)
      // The hero is a bonus: if the stats cannot load, the rest of Heute must still work.
      .catch(() => setOverview(null));
    // The "selected" gym IS the persisted last-used one; archived/deleted → none.
    getSetting(db, LAST_GYM_SETTING)
      .then((value) => (value ? getGym(db, Number(value)) : null))
      .then((g) => setGym(g && !g.archived ? g : null))
      .catch(() => setGym(null));
  }, [db, refreshNow]);

  useFocusEffect(useCallback(() => load(), [load]));
  // A resume while Heute is behind another screen only moves the date (useNow does that); the full
  // overview loads when the tab is focused again.
  const focused = useIsFocused();
  useOnResume(() => {
    if (focused) load();
  });

  const toggle = (id: number) => {
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const start = async (planIds: number[]) => {
    if (!gym) return;
    let id: number;
    try {
      // A tap that lands while the first start is already navigating must not open a second,
      // orphaned session: the open one is resumed instead.
      const open = await getActiveWorkout(db);
      if (open) {
        router.push({ pathname: '/session/[id]', params: { id: String(open.id) } });
        return;
      }
      id = await startWorkout(db, planIds, gym.id, new Date().toISOString());
    } catch (error) {
      showSaveError(error);
      return;
    }
    setSelected([]);
    router.push({ pathname: '/session/[id]', params: { id: String(id) } });
  };

  const todayId = pickTodaysPlan(plans, lastTrained);
  const todayPlan = plans.find((p) => p.id === todayId) ?? null;
  const otherPlans = plans.filter((p) => p.id !== todayId);

  return (
    <Screen
      title="Heute"
      subtitle={todayLabel(now)}
      headerRight={
        <IconButton
          name="settings-outline"
          accessibilityLabel="Einstellungen"
          onPress={() => router.push('/settings')}
        />
      }>
      {!active ? (
        <ListRow
          title={gym ? gym.name : 'Gym wählen'}
          subtitle="Wo trainierst du heute?"
          left={<Ionicons name="location-outline" size={20} color={gym ? c.accent : c.textSecondary} />}
          onPress={() => router.push('/gym/select')}
          accessibilityLabel={
            gym ? `Gym: ${gym.name}. Antippen zum Wechseln` : 'Gym wählen'
          }
        />
      ) : null}

      {active ? (
        <Card>
          <ThemedText type="smallBold" themeColor="textSecondary">
            EINHEIT LÄUFT
          </ThemedText>
          <ThemedText style={styles.resumeTitle}>Du hast eine offene Einheit</ThemedText>
          <Button
            label="Weiter zur Einheit"
            icon="arrow-forward"
            style={styles.resumeButton}
            onPress={() => router.push({ pathname: '/session/[id]', params: { id: String(active.id) } })}
          />
        </Card>
      ) : todayPlan === null ? (
        <EmptyState
          icon="clipboard-outline"
          title="Noch keine Pläne"
          message={'Lege im Tab „Pläne" einen Trainingsplan an — oder starte eine leere Einheit.'}
        />
      ) : (
        <>
          <Card
            // Same selected look as the plan rows below, so a picked combination reads as one set.
            style={selected.includes(todayPlan.id) ? { backgroundColor: c.backgroundSelected, borderColor: c.accent } : undefined}>
            <ThemedText type="smallBold" themeColor="textSecondary">
              HEUTE DRAN
            </ThemedText>
            {/* Long-press picks the plan for a combined session, like the rows below. */}
            <Pressable
              onLongPress={() => toggle(todayPlan.id)}
              accessibilityState={{ selected: selected.includes(todayPlan.id) }}
              accessibilityLabel={`${todayPlan.name}, ${plural(todayPlan.exerciseIds.length, 'Übung', 'Übungen')}`}
              style={styles.todayRow}>
              <View style={[styles.dot, { backgroundColor: todayPlan.color }]} />
              <ThemedText style={styles.resumeTitle}>{todayPlan.name}</ThemedText>
              {selected.includes(todayPlan.id) ? (
                <Ionicons name="checkmark-circle" size={20} color={c.accent} />
              ) : null}
            </Pressable>
            <Button
              label={`${todayPlan.name} starten`}
              icon="barbell"
              style={styles.resumeButton}
              disabled={!gym}
              onPress={() => start([todayPlan.id])}
            />
          </Card>
          {otherPlans.length > 0 ? (
            <ThemedText type="small" themeColor="textSecondary" style={styles.hint}>
              Anderer Plan? Antippen startet, gedrückt halten kombiniert.
            </ThemedText>
          ) : null}
          {otherPlans.map((plan) => (
            <ListRow
              key={plan.id}
              title={plan.name}
              subtitle={plural(plan.exerciseIds.length, 'Übung', 'Übungen')}
              selected={selected.includes(plan.id)}
              left={<View style={[styles.dot, { backgroundColor: plan.color }]} />}
              // While a combination is being picked, a tap adds to it instead of starting.
              onPress={() => (selected.length > 0 ? toggle(plan.id) : start([plan.id]))}
              onLongPress={() => toggle(plan.id)}
            />
          ))}
        </>
      )}

      {!active ? (
        <View style={styles.actions}>
          {selected.length > 0 ? (
            <Button
              label="Los geht's"
              icon="barbell"
              disabled={!gym}
              onPress={() => start(selected)}
            />
          ) : null}
          <Button
            label="Leere Einheit starten"
            variant="secondary"
            disabled={!gym}
            onPress={() => start([])}
          />
        </View>
      ) : null}

      {overview ? (
        <FadeInListItem index={0}>
          <WeekHero overview={overview} />
        </FadeInListItem>
      ) : null}

      {overview ? (
        <FadeInListItem index={1}>
          <DuelCard overview={overview} />
        </FadeInListItem>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  resumeTitle: { fontSize: 18, fontWeight: '700', marginTop: 2 },
  resumeButton: { marginTop: Spacing.three },
  hint: { marginBottom: Spacing.one },
  todayRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, marginTop: 2 },
  dot: { width: 12, height: 12, borderRadius: 6 },
  actions: { gap: Spacing.two, marginTop: Spacing.three },
});
