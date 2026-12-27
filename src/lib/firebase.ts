import { initializeApp, getApps, getApp, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateProfile,
  sendEmailVerification,
  sendPasswordResetEmail,
  signOut,
  onAuthStateChanged,
  type Auth,
  type User,
} from 'firebase/auth';
import { getFirestore, doc, getDocFromServer, type Firestore } from 'firebase/firestore';

export const ADMIN_EMAIL = 'shayedafride@gmail.com';

const DEFAULT_FIREBASE_CONFIG = {
  apiKey: 'AIzaSyDbzhvA7OJR1AoD1XxGPg4mnnCIL5v0l54',
  authDomain: 'greencity-b0670.firebaseapp.com',
  projectId: 'greencity-b0670',
  storageBucket: 'greencity-b0670.firebasestorage.app',
  messagingSenderId: '1063793229419',
  appId: '1:1063793229419:web:601402766f966b75087b2e',
  measurementId: 'G-T3XJNP39SX',
};

const firebaseConfig = {
  apiKey: (import.meta.env.VITE_FIREBASE_API_KEY || DEFAULT_FIREBASE_CONFIG.apiKey).trim(),
  authDomain: (import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || DEFAULT_FIREBASE_CONFIG.authDomain).trim(),
  projectId: (import.meta.env.VITE_FIREBASE_PROJECT_ID || DEFAULT_FIREBASE_CONFIG.projectId).trim(),
  storageBucket: DEFAULT_FIREBASE_CONFIG.storageBucket,
  messagingSenderId: DEFAULT_FIREBASE_CONFIG.messagingSenderId,
  appId: (import.meta.env.VITE_FIREBASE_APP_ID || DEFAULT_FIREBASE_CONFIG.appId).trim(),
  measurementId: DEFAULT_FIREBASE_CONFIG.measurementId,
};

export const isFirebaseClientConfigured = Boolean(
  firebaseConfig.apiKey &&
  firebaseConfig.authDomain &&
  firebaseConfig.projectId &&
  firebaseConfig.appId
);

let appInstance: FirebaseApp | null = null;
let authInstance: Auth | null = null;
let dbInstance: Firestore | null = null;

function ensureApp(): FirebaseApp | null {
  if (!isFirebaseClientConfigured) return null;
  if (!appInstance) {
    appInstance = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
  }
  return appInstance;
}

export function getFirebaseAuth(): Auth | null {
  const app = ensureApp();
  if (!app) return null;
  if (!authInstance) {
    authInstance = getAuth(app);
  }
  return authInstance;
}

export function getFirestoreDb(): Firestore | null {
  const app = ensureApp();
  if (!app) return null;
  if (!dbInstance) {
    dbInstance = getFirestore(app);
  }
  return dbInstance;
}

export function getFirebaseProjectIdClient(): string {
  return firebaseConfig.projectId;
}

export function getFirebaseClientInfo(): { projectId: string; authDomain: string; databaseId: string } {
  return {
    projectId: firebaseConfig.projectId,
    authDomain: firebaseConfig.authDomain,
    databaseId: '(default)',
  };
}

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
    userId?: string;
    email?: string | null;
    emailVerified?: boolean;
    isAnonymous?: boolean;
  };
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null): never {
  const auth = getFirebaseAuth();
  const user = auth?.currentUser;
  const rawMessage = error instanceof Error ? error.message : String(error);
  const info: FirestoreErrorInfo = {
    error: rawMessage,
    operationType,
    path,
    authInfo: {
      userId: user?.uid,
      email: user?.email,
      emailVerified: user?.emailVerified,
      isAnonymous: user?.isAnonymous,
    },
  };
  console.error('Firestore Error:', JSON.stringify(info));
  throw new Error(friendlyFirestoreError(error, { operationType, path, emailVerified: user?.emailVerified }));
}

export function friendlyFirestoreError(
  err: unknown,
  ctx?: { operationType?: OperationType; path?: string | null; emailVerified?: boolean }
): string {
  const code = typeof err === 'object' && err !== null && 'code' in err ? String((err as { code?: unknown }).code) : '';
  switch (code) {
    case 'permission-denied': {
      const where = ctx?.path ? ` • পথ: ${ctx.path}${ctx.operationType ? ` (${ctx.operationType})` : ''}` : '';
      const verifiedHint = ctx?.emailVerified === false ? ' • ইমেইল ভেরিফাই করা নেই (ভেরিফাই করে রিফ্রেশ বা পুনরায় লগইন করুন)' : '';
      return `Firestore অনুমতি নেই (${code})${where}${verifiedHint}।`;
    }
    case 'unavailable':
      return 'Firestore সার্ভারে সংযোগ পাওয়া যায়নি। ইন্টারনেট সংযোগ পরীক্ষা করুন।';
    case 'failed-precondition':
      return 'অপারেশনটি সম্পন্ন করা যায়নি। পেজ রিফ্রেশ করে আবার চেষ্টা করুন।';
    case 'already-exists':
      return 'এই রেকর্ডটি ইতিমধ্যেই সংরক্ষিত আছে।';
    case 'not-found':
      return 'প্রয়োজনীয় তথ্য ডাটাবেসে পাওয়া যায়নি।';
    case 'aborted':
      return 'একসাথে একাধিক রিকোয়েস্ট আসায় ট্রানজ্যাকশন বাতিল হয়েছে। আবার চেষ্টা করুন।';
    default:
      return err instanceof Error ? err.message : 'ডাটাবেস অপারেশন ব্যর্থ হয়েছে।';
  }
}

export async function testFirestoreConnection(): Promise<boolean> {
  const db = getFirestoreDb();
  if (!db) return false;
  try {
    await getDocFromServer(doc(db, 'app_config', 'settings'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.toLowerCase().includes('offline')) {
      console.warn('Firestore appears offline.');
      return false;
    }
    return true;
  }
}

export function friendlyFirebaseError(err: unknown): string {
  const code = typeof err === 'object' && err !== null && 'code' in err ? String((err as { code?: unknown }).code) : '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'ইমেইল বা পাসওয়ার্ড সঠিক নয়।';
    case 'auth/email-already-in-use':
      return 'এই ইমেইলে ইতিমধ্যেই একটি অ্যাকাউন্ট রয়েছে।';
    case 'auth/weak-password':
      return 'পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের শক্তিশালী হতে হবে।';
    case 'auth/invalid-email':
      return 'সঠিক ইমেইল ঠিকানা লিখুন।';
    case 'auth/popup-closed-by-user':
      return 'Google সাইন-ইন পপআপ বন্ধ করা হয়েছে।';
    case 'auth/popup-blocked':
      return 'ব্রাউজার পপআপ ব্লক করেছে। পপআপ অনুমোদন করে আবার চেষ্টা করুন।';
    case 'auth/unauthorized-domain':
      return 'Firebase Console → Authentication → Settings → Authorized domains-এ এই ডোমেইনটি যুক্ত করুন।';
    case 'auth/too-many-requests':
      return 'অনেকবার চেষ্টা করা হয়েছে। কিছুক্ষণ পর আবার চেষ্টা করুন।';
    default:
      return err instanceof Error ? err.message : 'Firebase অথেনটিকেশন ব্যর্থ হয়েছে।';
  }
}

export async function loginWithGoogle() {
  const auth = getFirebaseAuth();
  if (!auth) throw new Error('Firebase কনফিগার করা নেই।');
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  return signInWithPopup(auth, provider);
}

export async function loginWithEmail(email: string, password: string) {
  const auth = getFirebaseAuth();
  if (!auth) throw new Error('Firebase কনফিগার করা নেই।');
  return signInWithEmailAndPassword(auth, email.trim(), password);
}

export async function signUpWithEmail(name: string, email: string, password: string) {
  const auth = getFirebaseAuth();
  if (!auth) throw new Error('Firebase কনফিগার করা নেই।');
  const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
  if (name.trim()) {
    await updateProfile(cred.user, { displayName: name.trim().slice(0, 80) });
  }
  await sendEmailVerification(cred.user);
  await cred.user.getIdToken(true);
  return cred;
}

export async function resetPassword(email: string) {
  const auth = getFirebaseAuth();
  if (!auth) throw new Error('Firebase কনফিগার করা নেই।');
  await sendPasswordResetEmail(auth, email.trim());
}

export async function resendVerificationEmail() {
  const auth = getFirebaseAuth();
  if (!auth?.currentUser) throw new Error('আগে সাইন ইন করুন।');
  await sendEmailVerification(auth.currentUser);
}

export async function refreshFirebaseUser(): Promise<User | null> {
  const auth = getFirebaseAuth();
  if (!auth?.currentUser) return null;
  await auth.currentUser.reload();
  await auth.currentUser.getIdToken(true);
  return auth.currentUser;
}

export async function firebaseLogout() {
  const auth = getFirebaseAuth();
  if (auth) await signOut(auth);
}

export { onAuthStateChanged, type User as FirebaseUser };
