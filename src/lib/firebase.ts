import { initializeApp, getApps } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const configWithDb = firebaseConfig as typeof firebaseConfig & { firestoreDatabaseId?: string };

const DEFAULT_SAME_ORIGIN_AUTH_HOSTS = new Set([
  'tn-digital-pass.ai.studio',
  'tn-digital-pass-688398324995.asia-southeast1.run.app',
]);

const EXTRA_SAME_ORIGIN_AUTH_HOSTS = new Set(
  (typeof import.meta !== 'undefined' && import.meta.env?.VITE_SAME_ORIGIN_AUTH_HOSTS
    ? String(import.meta.env.VITE_SAME_ORIGIN_AUTH_HOSTS).split(',')
    : []
  )
    .map((host) => host.trim().toLowerCase())
    .filter(Boolean)
);

function isSameOriginAuthHost(hostname: string): boolean {
  const normalized = hostname.trim().toLowerCase();
  if (!normalized) return false;
  if (DEFAULT_SAME_ORIGIN_AUTH_HOSTS.has(normalized) || EXTRA_SAME_ORIGIN_AUTH_HOSTS.has(normalized)) {
    return true;
  }
  return /^ais-(?:dev|pre|mob)-[a-z0-9-]+\.[a-z0-9-]+\.run\.app$/.test(normalized);
}

function resolveFirebaseConfig() {
  if (
    typeof window !== 'undefined' &&
    window.location.protocol === 'https:' &&
    isSameOriginAuthHost(window.location.hostname)
  ) {
    return {
      ...firebaseConfig,
      authDomain: window.location.host,
    };
  }
  return firebaseConfig;
}

const resolvedFirebaseConfig = resolveFirebaseConfig();
const app = getApps().length ? getApps()[0] : initializeApp(resolvedFirebaseConfig);
export const auth = getAuth(app);
export const db = configWithDb.firestoreDatabaseId
  ? getFirestore(app, configWithDb.firestoreDatabaseId)
  : getFirestore(app);
export const googleAuthProvider = new GoogleAuthProvider();
googleAuthProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid ?? null,
      email: auth.currentUser?.email ?? null,
      emailVerified: auth.currentUser?.emailVerified ?? null,
      isAnonymous: auth.currentUser?.isAnonymous ?? null,
      tenantId: auth.currentUser?.tenantId ?? null,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testFirestoreConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
    return false;
  }
}

void testFirestoreConnection();
