import { apiOrigin } from './origin';
import { prepareRewardUpload } from './reward-image-client';
const single =
  typeof document !== 'undefined' && document.documentElement.dataset.api === '/api';
export const API = single
  ? '/api'
  : typeof document === 'undefined'
    ? ''
    : apiOrigin(
        document.documentElement.dataset.api,
        location.protocol === 'https:' || location.hostname.endsWith('.onrender.com'),
        location.origin,
      );
export const configError =
  'No valid API address. Set PUBLIC_API_URL on the website to the separate HTTPS API origin and restart the web service.';
export async function readResponse<T>(response: Response, path: string): Promise<T> {
  const raw = (await response.text()).trim();
  let data: any;
  if (raw)
    try {
      data = JSON.parse(raw);
    } catch {
      throw Object.assign(
        new Error(
          'Invalid response from ' +
            path.split('?')[0] +
            ' (HTTP ' +
            response.status +
            '). Check the API address and service logs.',
        ),
        { status: response.status },
      );
    }
  if (!response.ok) {
    const message = Array.isArray(data?.message)
      ? data.message.join(', ')
      : data?.message;
    throw Object.assign(
      new Error(message || 'Request failed (HTTP ' + response.status + ').'),
      { status: response.status },
    );
  }
  if (data == null) {
    if (path === '/community/profile' || response.status === 204) return null as T;
    throw new Error('Empty response from ' + path.split('?')[0] + '. Please retry.');
  }
  return data as T;
}
export async function request<T = any>(
  path: string,
  token = '',
  method = 'GET',
  body?: unknown,
): Promise<T> {
  const admin = path.startsWith('/admin/') || path === '/auth/admin-access';
  const base = admin && !single ? '/kb-api' : API;
  if (!base) throw new Error(configError);
  let response: Response;
  try {
    response = await fetch(base + path, {
      method,
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(
        path === '/auth/me'
          ? 12000
          : path === '/cricket-data/status' || path === '/matches?compact=1'
            ? 12000
            : 25000,
      ),
      headers: {
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
  } catch {
    throw new Error(
      admin
        ? 'The dashboard could not reach the website. Check the web service and retry.'
        : 'Cannot reach the API. Check your connection, API URL and allowed website origin.',
    );
  }
  return readResponse<T>(response, path);
}

// Stored photo paths are independent of Render hostnames and API deployment topology.
export function rewardImageSrc(value: string | undefined | null) {
  if (!value) return '';
  if (/^\/reward-images\/[a-f0-9]{64}\.webp$/.test(value)) return API ? API + value : '';
  return /^https:\/\//i.test(value) ? value : '';
}
export async function uploadRewardImage(file: File, token: string) {
  const prepared = await prepareRewardUpload(file);
  const form = new FormData();
  form.append('image', prepared);
  let response: Response;
  try {
    response = await fetch((single ? '/api' : '/kb-api') + '/admin/reward-image', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token },
      body: form,
      signal: AbortSignal.timeout(45000),
      redirect: 'error',
    });
  } catch {
    throw new Error('Image upload did not finish. Check your connection and retry.');
  }
  return readResponse<{
    imageUrl: string;
    bytes: number;
    width: number;
    height: number;
    format: string;
  }>(response, '/admin/reward-image');
}
