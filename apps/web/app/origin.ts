export function apiOrigin(value: string | undefined, hosted: boolean, website = '') {
  try {
    const u = new URL(value?.trim() || (!hosted ? 'http://localhost:4000' : ''));
    if (
      u.username ||
      u.password ||
      u.search ||
      u.hash ||
      u.pathname !== '/' ||
      u.origin === website
    )
      return '';
    if (!['http:', 'https:'].includes(u.protocol)) return '';
    if (
      hosted &&
      (u.protocol !== 'https:' ||
        /^(?:.*\.)?localhost\.?$|^127\.|^0\.0\.0\.0$|^\[::1\]$/i.test(u.hostname))
    )
      return '';
    return u.origin;
  } catch {
    return '';
  }
}
export function serverOrigin() {
  const host = process.env.API_HOST?.trim();
  const url =
    process.env.PUBLIC_API_URL ||
    (host
      ? host.includes('://')
        ? host
        : 'https://' + host
      : process.env.NEXT_PUBLIC_API_URL);
  return apiOrigin(url, !!process.env.RENDER, process.env.RENDER_EXTERNAL_URL);
}
