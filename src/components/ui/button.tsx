import Ionicons from '@expo/vector-icons/Ionicons';
import { useRef } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  type StyleProp,
  Text,
  type ViewStyle,
} from 'react-native';

import { Spacing } from '@/constants/theme';
import { useAppTheme } from '@/hooks/use-app-theme';
import { hardShadowNeedsView, shadowStyle } from '@/theme/shape';
import { ShadowFrame } from '@/components/ui/shadow-frame';

type Variant = 'primary' | 'secondary' | 'danger';

interface ButtonProps {
  label: string;
  /**
   * May return a promise: the button then ignores further presses until it settles, so a
   * double tap cannot save, start or create anything twice.
   */
  onPress?: () => void | Promise<unknown>;
  variant?: Variant;
  disabled?: boolean;
  loading?: boolean;
  icon?: keyof typeof Ionicons.glyphMap;
  style?: StyleProp<ViewStyle>;
}

export function Button({
  label,
  onPress,
  variant = 'primary',
  disabled,
  loading,
  icon,
  style,
}: ButtonProps) {
  const theme = useAppTheme();
  const { colors: c, shape, fonts } = theme;
  const background =
    variant === 'primary' ? c.accent : variant === 'danger' ? c.danger : 'transparent';
  const foreground = variant === 'secondary' ? c.text : c.onAccent;
  // Arcade outlines every button in ink; other themes only outline the secondary one.
  const borderColor = variant === 'secondary' || shape.shadow === 'hard' ? c.border : 'transparent';
  // A ref, not state: it blocks the second press of a double tap without a visual flicker
  // on writes that finish within a frame or two.
  const busyRef = useRef(false);
  const handlePress = () => {
    if (!onPress || busyRef.current) return;
    const result = onPress();
    if (!(result instanceof Promise)) return;
    busyRef.current = true;
    void result
      .catch(() => {
        // The handler reports its own errors; this only releases the button.
      })
      .finally(() => {
        busyRef.current = false;
      });
  };
  const isDisabled = disabled || loading;
  const hasShadow = variant !== 'secondary' && !isDisabled;
  // While the Android hard-shadow frame is active it owns the caller's layout style.
  const framed = hasShadow && hardShadowNeedsView(theme);

  return (
    <ShadowFrame radius={shape.radius.md} style={style} enabled={hasShadow}>
      <Pressable
        onPress={handlePress}
        disabled={isDisabled}
        accessibilityRole="button"
        style={({ pressed }) => [
          styles.button,
          {
            backgroundColor: background,
            borderColor,
            borderWidth: Math.max(shape.borderWidth, variant === 'secondary' ? 1 : 0),
            borderRadius: shape.radius.md,
          },
          hasShadow ? shadowStyle(theme) : null,
          isDisabled && styles.disabled,
          pressed && !isDisabled && styles.pressed,
          framed ? null : style,
        ]}>
        {loading ? (
          <ActivityIndicator color={foreground} />
        ) : (
          <>
            {icon ? <Ionicons name={icon} size={18} color={foreground} /> : null}
            <Text style={[styles.label, { color: foreground, fontFamily: fonts.bodyBold }]}>
              {label}
            </Text>
          </>
        )}
      </Pressable>
    </ShadowFrame>
  );
}

const styles = StyleSheet.create({
  button: {
    // width:100% + alignSelf make the whole coloured surface the touch target.
    // Without it, on the Android new architecture the Pressable's hit area can
    // collapse to its centred content, so only a tap on the label registered.
    width: '100%',
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
    paddingVertical: 14,
    paddingHorizontal: Spacing.four,
  },
  label: {
    fontSize: 16,
  },
  disabled: { opacity: 0.5 },
  pressed: { opacity: 0.85 },
});
