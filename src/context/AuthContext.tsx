import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  getRedirectResult,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithCredential,
  signInWithPopup,
  signOut,
  type User as FirebaseUser,
} from 'firebase/auth';
import { FirebaseAuthentication } from '@capacitor-firebase/authentication';
import { auth, googleAuthProvider } from '../lib/firebase.ts';
import { api, getInMemoryAuthToken, setInMemoryAuthToken } from '../lib/api.ts';
import { isNativePlatform } from '../lib/platform.ts';

export interface AuthUser {
  id: number;
  uid: string;
  fullName: string;
  email: string;
  phone: string | null;
  role: 'USER' | 'ADMIN' | string;
  isVerified: boolean;
  avatarUrl: string | null;
  rewardPoints: number;
}

export interface PassengerProfile {
  id: number;
  userId: number;
  gender: string | null;
  dateOfBirth: string | null;
  address: string | null;
  district: string | null;
  institutionName: string | null;
  studentIdNumber: string | null;
  photoUrl: string | null;
}

interface AuthContextValue {
  user: AuthUser | null;
  profile: PassengerProfile | null;
  loading: boolean;
  authError: string | null;
  clearAuthError: () => void;
  refreshUser: () => Promise<void>;
  setSessionFromAuth: (user: AuthUser, token?: string, profile?: PassengerProfile | null) => void;
  loginWithGoogle: (portal?: 'USER' | 'ADMIN') => Promise<AuthUser | null>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

const GOOGLE_REDIRECT_PENDING_KEY = 'tn_google_redirect_pending';
const GOOGLE_REDIRECT_TTL_MS = 10 * 60 * 1000;

function isEmbeddedFrame(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

function readPendingRedirectFlag(): boolean {
  try {
    if (typeof sessionStorage === 'undefined') return false;
    const raw = sessionStorage.getItem(GOOGLE_REDIRECT_PENDING_KEY);
    if (!raw) return false;
    const ts = Number(raw);
    if (!Number.isFinite(ts) || Date.now() - ts > GOOGLE_REDIRECT_TTL_MS) {
      sessionStorage.removeItem(GOOGLE_REDIRECT_PENDING_KEY);
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function clearPendingRedirectFlag(): void {
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.removeItem(GOOGLE_REDIRECT_PENDING_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

function logSafeAuthEvent(
  level: 'info' | 'warn' | 'error',
  event: string,
  details: Record<string, string | boolean | number | null | undefined>
): void {
  const payload = {
    event,
    origin: typeof window !== 'undefined' ? window.location.origin : '',
    authDomain: auth.app.options.authDomain || '',
    ...details,
  };
  if (level === 'error') {
    console.error('[Auth]', payload);
  } else if (level === 'warn') {
    console.warn('[Auth]', payload);
  } else {
    console.info('[Auth]', payload);
  }
}

function formatGoogleAuthError(err: unknown): string {
  const axiosMessage = (err as { response?: { data?: { error?: string } } })?.response?.data?.error;
  if (typeof axiosMessage === 'string' && axiosMessage.trim()) {
    return axiosMessage.trim();
  }

  const code = String((err as { code?: string })?.code || '');
  switch (code) {
    case 'auth/popup-closed-by-user':
      return 'Google Sign-In window was closed before completing sign-in. Please finish selecting your Google account and try again.';
    case 'auth/popup-blocked':
      return 'Browser blocked the Google Sign-In window. Please allow popups for this site and try again.';
    case 'auth/cancelled-popup-request':
      return 'Another Google Sign-In request was already in progress. Please try again.';
    case 'auth/unauthorized-domain':
      return 'This website domain is not listed in Firebase Authorized Domains. Please check Firebase Authentication settings.';
    case 'auth/operation-not-allowed':
      return 'Google Sign-In is not enabled in Firebase Authentication.';
    case 'auth/network-request-failed':
      return 'Network error while contacting Google Sign-In. Please check your connection and try again.';
    case 'auth/internal-error':
      return 'Google Sign-In authentication helper could not be reached. Please refresh the page and try again.';
    case 'auth/operation-not-supported-in-this-environment':
      return 'This embedded browser does not support Google Sign-In popups. Please open the site directly in Chrome or Safari and try again.';
    case 'auth/web-storage-unsupported':
      return 'Browser storage is disabled or blocked. Please enable cookies/storage and try again.';
    default: {
      const msg = err instanceof Error ? err.message : '';
      return msg || 'Could not authenticate with Google. Please try again.';
    }
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [profile, setProfile] = useState<PassengerProfile | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const sessionEpochRef = useRef<number>(0);
  const googlePopupInFlightRef = useRef<boolean>(false);

  const clearAuthError = useCallback(() => {
    setAuthError(null);
  }, []);

  const fetchMe = useCallback(async (): Promise<AuthUser | null> => {
    const startEpoch = sessionEpochRef.current;
    try {
      const res = await api.get('/auth/me');
      if (sessionEpochRef.current !== startEpoch) return res.data.user as AuthUser;
      setUser(res.data.user);
      setProfile(res.data.profile || null);
      return res.data.user as AuthUser;
    } catch (err: any) {
      if (sessionEpochRef.current !== startEpoch) return null;
      if (err?.response?.status === 401) {
        setInMemoryAuthToken(null);
      }
      setUser(null);
      setProfile(null);
      return null;
    }
  }, []);

  const exchangeFirebaseToken = useCallback(
    async (fbUser: FirebaseUser, portal?: 'USER' | 'ADMIN'): Promise<AuthUser> => {
      const startEpoch = sessionEpochRef.current;
      const idToken = await fbUser.getIdToken();
      const res = await api.post('/auth/google', {
        idToken,
        ...(portal ? { portal } : {}),
      });
      if (res.data?.token) {
        setInMemoryAuthToken(res.data.token);
      } else {
        setInMemoryAuthToken(idToken);
      }
      if (sessionEpochRef.current === startEpoch) {
        setUser(res.data.user);
        setProfile(res.data.profile || null);
        setAuthError(null);
      }
      return res.data.user as AuthUser;
    },
    []
  );

  useEffect(() => {
    let active = true;
    let redirectSyncedUid: string | null = null;

    const redirectPromise = (async () => {
      const hadPendingRedirect = readPendingRedirectFlag();
      try {
        const result = await getRedirectResult(auth);
        if (!active) return;

        if (result?.user) {
          clearPendingRedirectFlag();
          await exchangeFirebaseToken(result.user);
          redirectSyncedUid = result.user.uid;
          logSafeAuthEvent('info', 'google_redirect_completed', { synced: true });
          return;
        }

        if (typeof auth.authStateReady === 'function') {
          await auth.authStateReady();
        }
        if (!active) return;

        if (hadPendingRedirect) {
          clearPendingRedirectFlag();
          if (!auth.currentUser && !getInMemoryAuthToken()) {
            const cookieUser = await fetchMe();
            if (!cookieUser) {
              logSafeAuthEvent('warn', 'google_redirect_no_session', {});
              setAuthError(
                'Google Sign-In returned without an active session. Please try "Continue with Google" again or sign in with your email and password.'
              );
            }
          }
        }
      } catch (err: any) {
        clearPendingRedirectFlag();
        logSafeAuthEvent('error', 'google_redirect_error', {
          code: err?.code || 'unknown',
          message: formatGoogleAuthError(err),
        });
        if (active) {
          setAuthError(formatGoogleAuthError(err));
        }
      }
    })();

    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      await redirectPromise;
      if (!active) return;

      if (fbUser) {
        if (googlePopupInFlightRef.current) {
          return;
        }
        if (redirectSyncedUid === fbUser.uid) {
          redirectSyncedUid = null;
          setLoading(false);
          return;
        }

        // Check existing backend session (Bearer token or HttpOnly cookie) first so an explicit
        // Email/Password session is never silently overwritten by a stale Firebase IndexedDB user.
        const existingUser = await fetchMe();
        if (
          existingUser &&
          (existingUser.uid === fbUser.uid ||
            existingUser.uid.startsWith('local_') ||
            existingUser.email.toLowerCase() === (fbUser.email || '').toLowerCase())
        ) {
          if (active) setLoading(false);
          return;
        }

        try {
          await exchangeFirebaseToken(fbUser);
        } catch (err: any) {
          const message = formatGoogleAuthError(err);
          logSafeAuthEvent('error', 'firebase_auth_state_sync_error', {
            code: err?.code || String(err?.response?.status || 'unknown'),
            message,
          });
          if (active) {
            setInMemoryAuthToken(null);
            setUser(null);
            setProfile(null);
            setAuthError(message);
          }
        }
      } else {
        // Restore HttpOnly cookie or Bearer token session for Email/Password users
        if (active) await fetchMe();
      }

      if (active) setLoading(false);
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [exchangeFirebaseToken, fetchMe]);

  const setSessionFromAuth = useCallback(
    (nextUser: AuthUser, token?: string, nextProfile?: PassengerProfile | null) => {
      sessionEpochRef.current += 1;
      setAuthError(null);
      if (token) {
        setInMemoryAuthToken(token);
      }
      setUser(nextUser);
      if (nextProfile !== undefined) {
        setProfile(nextProfile);
      }
      setLoading(false);
      if (auth.currentUser && nextUser.uid.startsWith('local_')) {
        void signOut(auth).catch(() => undefined);
      }
    },
    []
  );

  const loginWithGoogle = useCallback(
    async (portal?: 'USER' | 'ADMIN'): Promise<AuthUser | null> => {
      setAuthError(null);
      const native = isNativePlatform();
      const embedded = !native && isEmbeddedFrame();
      googlePopupInFlightRef.current = true;

      try {
        if (native) {
          logSafeAuthEvent('info', 'google_signin_native_start', { native: true });
          let nativeResult;
          try {
            nativeResult = await FirebaseAuthentication.signInWithGoogle();
          } catch (cmErr: any) {
            const cmMsg = String(cmErr?.message || '').toLowerCase();
            if (cmMsg.includes('cancel')) {
              throw cmErr;
            }
            nativeResult = await FirebaseAuthentication.signInWithGoogle({
              useCredentialManager: false,
            });
          }
          const googleIdToken = nativeResult?.credential?.idToken;

          let firebaseIdToken: string | null = null;
          if (googleIdToken) {
            const cred = GoogleAuthProvider.credential(googleIdToken);
            const userCred = await signInWithCredential(auth, cred);
            firebaseIdToken = await userCred.user.getIdToken();
          } else {
            const tokenResult = await FirebaseAuthentication.getIdToken();
            firebaseIdToken = tokenResult?.token || null;
          }

          if (!firebaseIdToken) {
            throw new Error('Google Sign-In did not return a valid authentication token.');
          }

          clearPendingRedirectFlag();
          sessionEpochRef.current += 1;
          const startEpoch = sessionEpochRef.current;
          const res = await api.post('/auth/google', {
            idToken: firebaseIdToken,
            ...(portal ? { portal } : {}),
          });
          if (res.data?.token) {
            setInMemoryAuthToken(res.data.token);
          } else {
            setInMemoryAuthToken(firebaseIdToken);
          }
          if (sessionEpochRef.current === startEpoch) {
            setUser(res.data.user);
            setProfile(res.data.profile || null);
            setAuthError(null);
          }
          return res.data.user as AuthUser;
        }

        logSafeAuthEvent('info', 'google_signin_popup_start', {
          mode: embedded ? 'embedded_popup' : 'popup',
          embedded,
        });
        const credential = await signInWithPopup(auth, googleAuthProvider);
        clearPendingRedirectFlag();
        sessionEpochRef.current += 1;
        const authedUser = await exchangeFirebaseToken(credential.user, portal);
        return authedUser;
      } catch (err: any) {
        const code = String(err?.code || '');
        const friendlyMessage = formatGoogleAuthError(err);
        logSafeAuthEvent('warn', 'google_signin_popup_error', {
          code: code || String(err?.response?.status || 'unknown'),
          message: friendlyMessage,
          embedded,
        });

        // If backend rejected role (e.g. non-admin on admin portal), clean up Firebase session cleanly
        if (err?.response?.status === 403) {
          setInMemoryAuthToken(null);
          try {
            if (native) {
              await FirebaseAuthentication.signOut();
            }
            await signOut(auth);
          } catch {
            // Ignore signOut cleanup error
          }
        }

        setAuthError(friendlyMessage);
        throw new Error(friendlyMessage);
      } finally {
        googlePopupInFlightRef.current = false;
      }
    },
    [exchangeFirebaseToken]
  );

  const logout = useCallback(async () => {
    sessionEpochRef.current += 1;
    clearPendingRedirectFlag();
    setAuthError(null);
    setInMemoryAuthToken(null);
    setUser(null);
    setProfile(null);
    try {
      await api.post('/auth/logout');
    } catch {
      // Ignore network error on logout
    }
    if (isNativePlatform()) {
      try {
        await FirebaseAuthentication.signOut();
      } catch {
        // Ignore if not signed in natively
      }
    }
    try {
      await signOut(auth);
    } catch {
      // Ignore if not Firebase signed-in
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        loading,
        authError,
        clearAuthError,
        refreshUser: async () => {
          await fetchMe();
        },
        setSessionFromAuth,
        loginWithGoogle,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
