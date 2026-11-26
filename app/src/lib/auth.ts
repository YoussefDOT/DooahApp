import { DEMO, SUPER_ADMIN_EMAIL } from '../config';
import type { UserProfile } from '../types';
import { firebase } from './firebase';
import { lsGet, lsSet } from './kv';
import { createStore, useStore } from './store';

type AuthState = {
  ready: boolean; // auth state resolved
  user: UserProfile | null;
  isNew: boolean; // first sign-in → profile step
  superAdmin: boolean;
  error: string | null;
};

const LS_USER = 'auth:user';
const cachedUser = lsGet<UserProfile | null>(LS_USER, null);

export const authStore = createStore<AuthState>({
  // optimistic: a cached profile lets the app open instantly while Firebase restores the session
  ready: !!cachedUser,
  user: cachedUser,
  isNew: false,
  superAdmin: !!cachedUser && (DEMO || cachedUser.email === SUPER_ADMIN_EMAIL),
  error: null,
});

export const useAuth = <S,>(sel: (s: AuthState) => S) => useStore(authStore, sel);
export const isAdmin = (s: AuthState) => s.superAdmin || s.user?.role === 'admin';

function setUser(u: UserProfile | null, extra: Partial<AuthState> = {}) {
  lsSet(LS_USER, u);
  authStore.set({ user: u, ready: true, superAdmin: !!u && (DEMO || u.email === SUPER_ADMIN_EMAIL), ...extra });
}

const isIOSStandalone = () => (navigator as Navigator & { standalone?: boolean }).standalone === true;

export async function initAuth() {
  if (DEMO) {
    authStore.set({ ready: true });
    return;
  }
  try {
    const { auth, db } = await firebase();
    const { onAuthStateChanged, getRedirectResult } = await import('firebase/auth');
    const { doc, getDoc, setDoc, updateDoc } = await import('firebase/firestore/lite');
    getRedirectResult(auth).catch((e) => authStore.set({ error: friendly(e) }));
    onAuthStateChanged(auth, async (fu) => {
      if (!fu) {
        setUser(null);
        return;
      }
      const ref = doc(db, 'users', fu.uid);
      try {
        const snap = await getDoc(ref);
        if (snap.exists()) {
          const p = snap.data() as UserProfile;
          setUser(p);
          // lastSeen at most once a day → keeps writes tiny
          if (!p.lastSeen || Date.now() - p.lastSeen > 86400000) updateDoc(ref, { lastSeen: Date.now() }).catch(() => {});
        } else {
          const p: UserProfile = {
            uid: fu.uid,
            name: fu.displayName || 'طالب علم',
            email: fu.email || '',
            photo: fu.photoURL || '',
            role: 'user',
            createdAt: Date.now(),
            lastSeen: Date.now(),
          };
          await setDoc(ref, p);
          setUser(p, { isNew: true });
        }
      } catch (e) {
        console.error(e);
        authStore.set({ error: 'تعذّر تحميل الملف الشخصي. تحقق من الاتصال.', ready: true });
      }
    });
  } catch (e) {
    console.error(e);
    authStore.set({ ready: true, error: 'تعذّر الاتصال بالخادم.' });
  }
}

export async function signInWithGoogle() {
  authStore.set({ error: null });
  if (DEMO) {
    setUser(
      { uid: 'demo', name: 'طالب علم', email: 'demo@doah.app', photo: `${import.meta.env.BASE_URL}art/avatar-6.svg`, role: 'admin', createdAt: Date.now() },
      { isNew: true },
    );
    return;
  }
  const { auth } = await firebase();
  const { GoogleAuthProvider, signInWithPopup, signInWithRedirect } = await import('firebase/auth');
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  try {
    // Installed iOS PWA can't keep popups alive → redirect there; popup everywhere else (keeps app state).
    if (isIOSStandalone()) await signInWithRedirect(auth, provider);
    else await signInWithPopup(auth, provider);
    authStore.set({ isNew: true }); // show profile card after every explicit sign-in
  } catch (e) {
    authStore.set({ error: friendly(e) });
  }
}

export async function updateProfile(patch: Pick<UserProfile, 'name' | 'photo'>) {
  const u = authStore.get().user;
  if (!u) return;
  const next = { ...u, ...patch };
  setUser(next);
  if (DEMO) return;
  const { db } = await firebase();
  const { doc, updateDoc } = await import('firebase/firestore/lite');
  await updateDoc(doc(db, 'users', u.uid), patch);
}

export async function signOut() {
  if (!DEMO) {
    const { auth } = await firebase();
    const { signOut: so } = await import('firebase/auth');
    await so(auth);
  }
  setUser(null);
}

function friendly(e: unknown): string {
  const code = (e as { code?: string })?.code || '';
  if (code.includes('popup-closed') || code.includes('cancelled')) return 'أُغلقت نافذة تسجيل الدخول قبل الإكمال.';
  if (code.includes('network')) return 'لا يوجد اتصال بالإنترنت.';
  if (code.includes('unauthorized-domain')) return 'هذا النطاق غير مُصرّح به في إعدادات Firebase.';
  if (code.includes('operation-not-allowed')) return 'تسجيل الدخول بحساب Google غير مُفعّل بعد في Firebase.';
  return 'تعذّر تسجيل الدخول. حاول مرة أخرى.';
}
