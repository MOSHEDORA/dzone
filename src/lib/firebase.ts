import { initializeApp } from 'firebase/app';
import { getAnalytics, isSupported, type Analytics } from 'firebase/analytics';
import {
  browserLocalPersistence,
  getAuth,
  GoogleAuthProvider,
  setPersistence,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  memoryLocalCache,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from 'firebase/firestore';
import { appConfig } from '../config/appConfig';

const firebaseConfig = appConfig.firebase;
const app = initializeApp(firebaseConfig);

export let analytics: Analytics | null = null;
if (typeof window !== 'undefined' && firebaseConfig.measurementId) {
  void isSupported()
    .then((supported) => {
      if (supported) {
        analytics = getAnalytics(app);
      }
    })
    .catch(() => {});
}

const customDatabaseId =
  firebaseConfig.firestoreDatabaseId && firebaseConfig.firestoreDatabaseId !== '(default)'
    ? firebaseConfig.firestoreDatabaseId
    : undefined;

function createResilientFirestore(): Firestore {
  const persistentSettings = {
    experimentalForceLongPolling: true,
    localCache: persistentLocalCache({
      tabManager: persistentMultipleTabManager(),
    }),
  };
  const memorySettings = {
    experimentalForceLongPolling: true,
    localCache: memoryLocalCache(),
  };

  try {
    return customDatabaseId
      ? initializeFirestore(app, persistentSettings, customDatabaseId)
      : initializeFirestore(app, persistentSettings);
  } catch {
    try {
      return customDatabaseId
        ? initializeFirestore(app, memorySettings, customDatabaseId)
        : initializeFirestore(app, memorySettings);
    } catch {
      return customDatabaseId ? getFirestore(app, customDatabaseId) : getFirestore(app);
    }
  }
}

export const db = createResilientFirestore();
export const auth = getAuth(app);
void setPersistence(auth, browserLocalPersistence).catch(() => {});

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const FIREBASE_PROJECT_ID = firebaseConfig.projectId;
export const FIRESTORE_DATABASE_ID = firebaseConfig.firestoreDatabaseId || '(default)';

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

export function isTransientOfflineError(err: unknown): boolean {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code)
      : '';
  const msg = err instanceof Error ? err.message.toLowerCase() : String(err ?? '').toLowerCase();
  return (
    code === 'unavailable' ||
    msg.includes('client is offline') ||
    msg.includes('could not reach cloud firestore') ||
    msg.includes('network-request-failed')
  );
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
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

export function formatAuthError(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code)
      : '';
  const rawMessage = err instanceof Error ? err.message : String(err ?? '');

  if (code === 'auth/popup-blocked' || rawMessage.includes('popup-blocked')) {
    return 'Your browser blocked the Google sign-in popup. Please allow popups for this site or open the app in a new tab and try again.';
  }
  if (
    code === 'auth/popup-closed-by-user' ||
    code === 'auth/cancelled-popup-request' ||
    rawMessage.includes('popup-closed-by-user')
  ) {
    return 'Google sign-in window was closed before completing login. Click Continue with Google to try again.';
  }
  if (code === 'auth/unauthorized-domain' || rawMessage.includes('unauthorized-domain')) {
    const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
    return `Sign-in is not yet authorized on ${host}. Add this domain to Firebase Authentication → Settings → Authorized domains.`;
  }
  if (isTransientOfflineError(err)) {
    return 'Temporarily unable to reach Cloud Firestore. Please check your internet connection and try again.';
  }
  if (rawMessage.startsWith('{') && rawMessage.includes('"error"')) {
    try {
      const parsed = JSON.parse(rawMessage) as { error?: string };
      if (parsed.error) {
        if (parsed.error.toLowerCase().includes('missing or insufficient permissions')) {
          return `Firestore rules on "${FIREBASE_PROJECT_ID}" blocked this action. Copy the latest firestore.rules into Firebase Console → Firestore Database → Rules, click Publish, and try again.`;
        }
        return parsed.error;
      }
    } catch {
      // fall through
    }
  }
  if (rawMessage.toLowerCase().includes('missing or insufficient permissions')) {
    return `Firestore rules on "${FIREBASE_PROJECT_ID}" blocked this action. Copy the latest firestore.rules into Firebase Console → Firestore Database → Rules, click Publish, and try again.`;
  }
  return rawMessage.replace(/^Firebase:\s*/i, '') || 'Could not complete Google Sign-In.';
}

export async function signInWithGoogle() {
  return signInWithPopup(auth, googleProvider);
}

export async function signOutAccount() {
  return signOut(auth);
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();
