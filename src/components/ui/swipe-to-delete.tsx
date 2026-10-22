import Ionicons from '@expo/vector-icons/Ionicons';
import { type ReactNode, useRef } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import ReanimatedSwipeable, {
  type SwipeableMethods,
} from 'react-native-gesture-handler/ReanimatedSwipeable';

import { Spacing } from '@/constants/theme';
import { useAppTheme } from '@/hooks/use-app-theme';
import { useTheme } from '@/hooks/use-theme';

interface SwipeToDeleteProps {
  children: ReactNode;
  /** `close` springs the row back — for a delete the caller decided against. */
  onDelete: (close: () => void) => void;
  /** Spoken by screen readers on the revealed delete button. */
  accessibilityLabel?: string;
}

/**
 * Wraps a row so a swipe to either side reveals a red trash panel; releasing
 * past the threshold opens it and deletes. The revealed panel is also a plain
 * button, so tapping it (or activating it with a screen reader) deletes too.
 * Both directions: on Android a row is usually swiped away to the left, and the
 * right-only swipe read as "cannot delete" there.
 */
export function SwipeToDelete({ children, onDelete, accessibilityLabel }: SwipeToDeleteProps) {
  const c = useTheme();
  const { shape } = useAppTheme();
  const r = shape.radius.md;
  const swipeable = useRef<SwipeableMethods>(null);
  /** Set while a delete is being decided: opening the panel and tapping it must not ask twice. */
  const pending = useRef(false);
  const close = () => {
    pending.current = false;
    swipeable.current?.close();
  };
  const fire = () => {
    if (pending.current) return;
    pending.current = true;
    onDelete(close);
  };

  const renderActions = (side: 'left' | 'right') => {
    const edge =
      side === 'left'
        ? { borderTopLeftRadius: r, borderBottomLeftRadius: r, marginRight: -r, paddingRight: r }
        : { borderTopRightRadius: r, borderBottomRightRadius: r, marginLeft: -r, paddingLeft: r };
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        style={[
          styles.action,
          { backgroundColor: c.danger, alignItems: side === 'left' ? 'flex-start' : 'flex-end' },
          edge,
        ]}
        onPress={fire}>
        <View style={styles.iconBox}>
          <Ionicons name="trash" size={22} color="#FFFFFF" />
        </View>
      </Pressable>
    );
  };

  return (
    // Both sides only hold the delete panel, so any "open" is a delete — no
    // direction check needed. Low friction + a modest threshold make a normal
    // swipe settle open (and thus delete) instead of springing back.
    <ReanimatedSwipeable
      ref={swipeable}
      friction={1}
      leftThreshold={40}
      rightThreshold={40}
      renderLeftActions={() => renderActions('left')}
      renderRightActions={() => renderActions('right')}
      onSwipeableOpen={fire}
      onSwipeableClose={() => {
        pending.current = false;
      }}>
      {children}
    </ReanimatedSwipeable>
  );
}

const styles = StyleSheet.create({
  action: {
    flex: 1,
    justifyContent: 'center',
  },
  iconBox: { paddingHorizontal: Spacing.four },
});
