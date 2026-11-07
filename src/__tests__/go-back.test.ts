import { goBack } from '@/lib/navigation';

const router = (canGoBack: boolean) => ({
  canGoBack: () => canGoBack,
  back: jest.fn(),
  replace: jest.fn(),
});

it('goes back when there is history', () => {
  const r = router(true);
  goBack(r);
  expect(r.back).toHaveBeenCalled();
  expect(r.replace).not.toHaveBeenCalled();
});

it('falls back to Heute without history instead of a failing back()', () => {
  const r = router(false);
  goBack(r);
  expect(r.back).not.toHaveBeenCalled();
  expect(r.replace).toHaveBeenCalledWith('/');
});
