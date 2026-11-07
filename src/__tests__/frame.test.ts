import { frameStyle, MAX_APP_WIDTH } from '@/theme/frame';

describe('frameStyle', () => {
  it('has no edge on a phone', () => {
    const s = frameStyle(390) as Record<string, unknown>;
    expect(s.maxWidth).toBe(MAX_APP_WIDTH);
    expect(s.borderLeftWidth).toBeUndefined();
  });

  it('draws a hairline once the window is wider than the column', () => {
    const s = frameStyle(820) as Record<string, unknown>;
    expect(s.borderLeftWidth).toBe(1);
    expect(s.borderRightWidth).toBe(1);
  });

  it('treats exactly the column width as a phone', () => {
    expect((frameStyle(MAX_APP_WIDTH) as Record<string, unknown>).borderLeftWidth).toBeUndefined();
  });
});
