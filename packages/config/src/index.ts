/** Shared front-end env helpers (no secrets). */

export const DEFAULT_API_BASE = 'http://127.0.0.1:8791';

export function assertLocalApiBase(url: string): string {
  const parsed = new URL(url);
  const host = parsed.hostname.toLowerCase();
  if (host !== '127.0.0.1' && host !== 'localhost' && host !== '::1') {
    throw new Error(`API base must be loopback in MVP; got host=${host}`);
  }
  return url.replace(/\/$/, '');
}
