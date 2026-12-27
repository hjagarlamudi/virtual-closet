import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  browserLocalPersistence,
  getAuth,
  onAuthStateChanged,
  setPersistence,
  signInAnonymously,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import { readApiJson } from './api';

// Renew proactively when the access token is within 3 minutes of expiring
const REFRESH_BUFFER_MS = 3 * 60 * 1000;
const DEFAULT_TOKEN_TTL_MS = 55 * 60 * 1000;

interface InMemoryDriveSession {
  accessToken: string;
  expiresAt: number;
}

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
const auth = getAuth(app);

// Explicitly persist the Firebase user session across app restarts on desktop & mobile
const persistenceReady = setPersistence(auth, browserLocalPersistence).catch(() => {
  // Ignore if browser storage blocks persistence changes
});

let cachedSession: InMemoryDriveSession | null = null;
let expiryTimer: number | null = null;
let inFlightRenewal: Promise<string | null> | null = null;
const tokenListeners = new Set<(token: string | null) => void>();
const unauthorizedListeners = new Set<() => void>();

function notifyTokenListeners(token: string | null) {
  for (const listener of tokenListeners) {
    listener(token);
  }
}

function notifyUnauthorizedListeners() {
  for (const listener of unauthorizedListeners) {
    listener();
  }
}

export function onTokenChange(listener: (token: string | null) => void): () => void {
  tokenListeners.add(listener);
  return () => {
    tokenListeners.delete(listener);
  };
}

export function onUnauthorized(listener: () => void): () => void {
  unauthorizedListeners.add(listener);
  return () => {
    unauthorizedListeners.delete(listener);
  };
}

export async function checkOwnerStatus(): Promise<boolean> {
  try {
    const res = await fetch('/api/owner-status', {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
    });
    if (!res.ok) return false;
    const payload = (await res.json().catch(() => ({}))) as { authenticated?: unknown };
    return payload.authenticated === true;
  } catch {
    return false;
  }
}

export async function loginOwner(passcode: string): Promise<void> {
  const res = await fetch('/api/owner-login', {
    method: 'POST',
    credentials: 'same-origin',
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ passcode }),
  });
  await readApiJson(res, 'Could not verify passcode.');
}

export async function logoutOwner(): Promise<void> {
  try {
    await fetch('/api/owner-logout', {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
    });
  } catch {
    // Ignore network failures when clearing cookie client-side flow
  }
}

function clearExpiryTimer() {
  if (expiryTimer !== null) {
    window.clearTimeout(expiryTimer);
    expiryTimer = null;
  }
}

function scheduleProactiveRenewal(session: InMemoryDriveSession | null) {
  clearExpiryTimer();
  if (!session) return;

  const msUntilWindow = session.expiresAt - Date.now() - REFRESH_BUFFER_MS;
  const delay = Math.max(1_000, msUntilWindow);
  const safeDelay = Math.min(delay, 24 * 60 * 60 * 1000);

  expiryTimer = window.setTimeout(() => {
    void attemptServerTokenRenewal();
  }, safeDelay);
}

function saveSession(accessToken: string, expiresInSeconds?: number): InMemoryDriveSession {
  const ttlMs =
    typeof expiresInSeconds === 'number' && Number.isFinite(expiresInSeconds) && expiresInSeconds > 0
      ? expiresInSeconds * 1000
      : DEFAULT_TOKEN_TTL_MS;
  const session: InMemoryDriveSession = {
    accessToken,
    expiresAt: Date.now() + ttlMs,
  };
  cachedSession = session;
  scheduleProactiveRenewal(session);
  notifyTokenListeners(session.accessToken);
  return session;
}

function isTokenExpired(session: InMemoryDriveSession | null): boolean {
  if (!session) return true;
  return Date.now() >= session.expiresAt;
}

function isTokenExpiringSoon(session: InMemoryDriveSession | null): boolean {
  if (!session) return true;
  return session.expiresAt - Date.now() <= REFRESH_BUFFER_MS;
}

async function attemptServerTokenRenewal(): Promise<string | null> {
  if (inFlightRenewal) return inFlightRenewal;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return null;

  inFlightRenewal = (async () => {
    try {
      const res = await fetch('/api/drive-token', {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
      });
      if (res.status === 401) {
        clearAccessToken();
        notifyUnauthorizedListeners();
        return null;
      }
      const payload = await readApiJson(res, 'Could not obtain Google Drive access token from server.');
      if (typeof payload.access_token === 'string' && payload.access_token) {
        const expiresSec = Number(payload.expires_in);
        const session = saveSession(
          payload.access_token,
          Number.isFinite(expiresSec) && expiresSec > 0 ? expiresSec : undefined
        );
        return session.accessToken;
      }
      return null;
    } catch {
      return null;
    }
  })().finally(() => {
    inFlightRenewal = null;
  });

  return inFlightRenewal;
}

/**
 * Returns a valid Drive access token fetched silently from /api/drive-token,
 * caching it in memory and renewing proactively before expiration.
 * Requires a valid HttpOnly vc_owner_session cookie.
 */
export async function getValidAccessToken(options?: {
  forceRefresh?: boolean;
}): Promise<string | null> {
  const force = Boolean(options?.forceRefresh);

  if (!force && cachedSession && !isTokenExpired(cachedSession)) {
    if (isTokenExpiringSoon(cachedSession)) {
      void attemptServerTokenRenewal();
    }
    return cachedSession.accessToken;
  }

  return attemptServerTokenRenewal();
}

export const googleSignIn = async (): Promise<{ user: User; accessToken: string }> => {
  let u = auth.currentUser;
  if (!u) {
    const cred = await signInAnonymously(auth);
    u = cred.user;
  }
  const accessToken = (await getValidAccessToken({ forceRefresh: true })) ?? '';
  return { user: u, accessToken };
};

export const reconnectDrive = async (): Promise<{ user: User; accessToken: string }> => {
  return googleSignIn();
};

/**
 * Initializes Firebase Auth and fetches the Drive token ONLY after the caller has
 * verified owner authentication via /api/owner-status or /api/owner-login.
 */
export const initAuth = (
  onSignedIn?: (user: User, token: string | null) => void,
  onSignedOut?: () => void
): (() => void) => {
  let disposed = false;
  let unsubscribeAuth: (() => void) | null = null;

  void persistenceReady.then(async () => {
    if (disposed) return;

    if (!auth.currentUser) {
      try {
        await signInAnonymously(auth);
      } catch {
        // Fallback if anonymous sign-in is disabled in Firebase project
      }
    }

    unsubscribeAuth = onAuthStateChanged(auth, async (user: User | null) => {
      if (disposed) return;

      if (!user) {
        clearAccessToken();
        onSignedOut?.();
        return;
      }

      const token = await getValidAccessToken();
      if (disposed) return;
      onSignedIn?.(user, token);
    });
  });

  return () => {
    disposed = true;
    unsubscribeAuth?.();
  };
};

export const clearAccessToken = (): void => {
  clearExpiryTimer();
  cachedSession = null;
  notifyTokenListeners(null);
};

export const logout = async (): Promise<void> => {
  clearAccessToken();
  await logoutOwner();
  await auth.signOut().catch(() => {});
};
