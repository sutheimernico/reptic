interface BackRouter {
  canGoBack(): boolean;
  back(): void;
  replace(href: '/'): void;
}

/** Back, or Heute when there is no history (web reload, deep link) — a bare back() would just fail. */
export function goBack(router: BackRouter): void {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}
