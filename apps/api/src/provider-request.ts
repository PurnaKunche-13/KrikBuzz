export type ProviderFailureKind =
  | 'bad-request'
  | 'no-live-data'
  | 'authentication'
  | 'subscription'
  | 'rate-limit'
  | 'not-found'
  | 'upstream'
  | 'invalid-response';
export class ProviderRequestError extends Error {
  constructor(
    readonly endpoint: 'livescores' | 'fixtures' | 'fixture',
    readonly httpStatus: number,
    readonly kind: ProviderFailureKind,
  ) {
    const explanation: Record<ProviderFailureKind, string> = {
      'bad-request': 'Request parameters rejected',
      'no-live-data': 'Provider reports no live data',
      authentication: 'Check the cricket API token',
      subscription: 'Check cricket subscription and endpoint access',
      'rate-limit': 'Provider rate limit reached',
      'not-found': 'Provider endpoint or fixture unavailable',
      upstream: 'Provider temporarily unavailable',
      'invalid-response': 'Unexpected provider response',
    };
    super(
      'Cricket provider ' +
        endpoint +
        (httpStatus ? ' HTTP ' + httpStatus : '') +
        ' — ' +
        explanation[kind],
    );
  }
}
export const endpointLabel = (path: string): ProviderRequestError['endpoint'] =>
  path === 'livescores' ? 'livescores' : path === 'fixtures' ? 'fixtures' : 'fixture';
export function providerFailure(path: string, httpStatus: number, body: string) {
  // Never return or log the provider's raw response: it can contain credentials,
  // URLs or other private account information. Only classify recognizable errors.
  const endpoint = endpointLabel(path);
  let kind: ProviderFailureKind =
    httpStatus === 400 || httpStatus === 422
      ? 'bad-request'
      : httpStatus === 401
        ? 'authentication'
        : httpStatus === 403
          ? 'subscription'
          : httpStatus === 429
            ? 'rate-limit'
            : httpStatus === 404
              ? 'not-found'
              : httpStatus >= 500
                ? 'upstream'
                : 'invalid-response';
  if (
    endpoint === 'livescores' &&
    [400, 404, 422].includes(httpStatus) &&
    /\bno\s+(?:(?:active|current|live|in[ -]?play)\s+)*(?:livescores?|matches|fixtures|games|live data)\s*(?:were\s+|are\s+)?(?:found|available|in progress|today|at the moment)?\b/i.test(
      body,
    )
  )
    kind = 'no-live-data';
  // Some upstream validation errors use 400/422 even for authentication or quota
  // problems. Match specific descriptions, not the raw body or an echoed token.
  if (kind === 'bad-request') {
    if (
      /\b(?:rate limit (?:reached|exceeded)|too many requests|(?:request|api) quota exceeded)\b/i.test(
        body,
      )
    )
      kind = 'rate-limit';
    else if (
      /\b(?:invalid|expired|missing) (?:api[ _-]?(?:token|key)|access token)\b/i.test(
        body,
      )
    )
      kind = 'authentication';
    else if (
      /\b(?:subscription (?:expired|inactive)|not (?:included|available) in your (?:plan|subscription))\b/i.test(
        body,
      )
    )
      kind = 'subscription';
  }
  return new ProviderRequestError(endpoint, httpStatus, kind);
}
export function retryableParameters(e: unknown) {
  return (
    e instanceof ProviderRequestError &&
    ['bad-request', 'no-live-data', 'not-found'].includes(e.kind) &&
    ([400, 422].includes(e.httpStatus) ||
      (e.endpoint === 'livescores' && e.httpStatus === 404))
  );
}
export function publicProviderMessage(e: unknown) {
  return e instanceof ProviderRequestError
    ? e.message
    : e instanceof Error && e.message.includes('budget')
      ? 'Configured cricket API request budget reached'
      : e instanceof Error && e.message === 'Fixture pagination limit reached'
        ? 'Fixture pagination limit reached; results may be incomplete'
        : 'Cricket provider request unavailable';
}
export function retryAfterMs(header: string | null, now = Date.now()) {
  if (!header) return 60000;
  const num = Number(header);
  const ms = Number.isFinite(num) ? num * 1000 : Date.parse(header) - now;
  return Math.max(60000, Number.isFinite(ms) ? ms : 60000);
}
export function hasNextPage(data: any) {
  const p = data?.meta?.pagination ?? data?.pagination;
  return !!(
    p &&
    (p.next_page || p.links?.next || Number(p.current_page) < Number(p.total_pages))
  );
}
