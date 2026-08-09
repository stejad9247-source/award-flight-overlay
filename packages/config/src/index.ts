/** Shared front-end env helpers (no secrets). */

export const DEFAULT_API_BASE = 'http://127.0.0.1:8791';

/** Google Flights host patterns for MV3 content scripts / host_permissions. */
export const GOOGLE_FLIGHTS_MATCHES = [
  'https://www.google.com/travel/flights*',
  'https://www.google.com/travel/flights/*',
] as const;

export const GOOGLE_FLIGHTS_HOST_PERMISSIONS = ['https://www.google.com/travel/flights/*'] as const;

/** Loopback API permission for background fetch proxy only. */
export const LOCAL_API_HOST_PERMISSIONS = [
  'http://127.0.0.1:8791/*',
  'http://localhost:8791/*',
] as const;

export const CPP_POINTS_BETTER_MIN = 1.5;
export const CPP_CASH_BETTER_MAX = 1.0;

export function assertLocalApiBase(url: string): string {
  const parsed = new URL(url);
  const host = parsed.hostname.toLowerCase();
  if (host !== '127.0.0.1' && host !== 'localhost' && host !== '::1') {
    throw new Error(`API base must be loopback in MVP; got host=${host}`);
  }
  return url.replace(/\/$/, '');
}

export function isGoogleFlightsUrl(url: string): boolean {
  try {
    const u = new URL(url);
    if (u.hostname !== 'www.google.com' && u.hostname !== 'google.com') return false;
    return u.pathname.startsWith('/travel/flights');
  } catch {
    return false;
  }
}
