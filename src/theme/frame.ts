/**
 * Widest the app is laid out. The UI is a phone layout; on a tablet or a desktop browser it stays a
 * centred column instead of stretching rows and bars across the whole window.
 */
export const MAX_APP_WIDTH = 560;

export function frameStyle(windowWidth: number) {
  const wide = windowWidth > MAX_APP_WIDTH;
  return {
    flex: 1,
    width: '100%',
    maxWidth: MAX_APP_WIDTH,
    alignSelf: 'center',
    // A hairline only where the column has a visible edge.
    ...(wide ? { borderLeftWidth: 1, borderRightWidth: 1 } : null),
  } as const;
}
