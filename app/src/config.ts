// Public Firebase web config — these values identify the project; they are NOT secrets.
// Access is enforced by firestore.rules / storage.rules.
export const firebaseConfig = {
  apiKey: 'AIzaSyB5SWUUtZM52E6j7RyCHCtKF_lRu4s6Lzo',
  // Same-origin auth domain = reliable Google sign-in on iOS / installed PWA (see FIREBASE_SETUP.md).
  // When served from localhost or another host, firebase.ts falls back to the default domain.
  authDomain: 'dooahapp.web.app',
  projectId: 'dooahapp',
  storageBucket: 'dooahapp.firebasestorage.app',
  messagingSenderId: '683130059835',
  appId: '1:683130059835:web:ef970418d69fb26bf1f01e',
};

/** Admin of admins. Must match firestore.rules + storage.rules. */
export const SUPER_ADMIN_EMAIL = 'yosefbore3y@gmail.com';

/** Demo mode = everything local (no Firebase). Force with ?demo=1 — used for screenshots / offline dev. */
export const DEMO = (() => {
  try {
    const q = new URLSearchParams(location.search);
    if (q.get('demo') === '1') localStorage.setItem('demo', '1');
    if (q.get('demo') === '0') localStorage.removeItem('demo');
    return localStorage.getItem('demo') === '1';
  } catch {
    return false;
  }
})();

/** How long a cached catalog is trusted before one background refresh (1 Firestore read). */
export const CATALOG_TTL_MS = 10 * 60 * 1000;

/** Flip to true once https://dooahapp.web.app/__/auth/handler is an Authorized redirect URI on the
 *  "Web client (auto created by Google Service)" OAuth client → most reliable sign-in on iPhone / installed PWA. */
export const SAME_ORIGIN_AUTH = true;
