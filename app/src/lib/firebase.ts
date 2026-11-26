// Lazy Firebase: the SDK chunk loads only after first paint, so cached data shows instantly.
import { DEMO, SAME_ORIGIN_AUTH, firebaseConfig } from '../config';

type FB = {
  app: import('firebase/app').FirebaseApp;
  auth: import('firebase/auth').Auth;
  db: import('firebase/firestore/lite').Firestore;
  storage: () => Promise<import('firebase/storage').FirebaseStorage>;
};

let p: Promise<FB> | null = null;

export function firebase(): Promise<FB> {
  if (DEMO) return Promise.reject(new Error('demo'));
  if (!p) {
    p = (async () => {
      const [{ initializeApp }, authMod, fs] = await Promise.all([import('firebase/app'), import('firebase/auth'), import('firebase/firestore/lite')]);
      // Same-origin auth handler only when served from that host AND its redirect URI is registered in Google Cloud
      // (SAME_ORIGIN_AUTH in config.ts). Otherwise the default firebaseapp.com handler, which Google pre-registers.
      const authDomain = SAME_ORIGIN_AUTH && location.hostname === 'dooahapp.web.app' ? firebaseConfig.authDomain : 'dooahapp.firebaseapp.com';
      const app = initializeApp({ ...firebaseConfig, authDomain });
      const auth = authMod.initializeAuth(app, {
        persistence: [authMod.indexedDBLocalPersistence, authMod.browserLocalPersistence],
        popupRedirectResolver: authMod.browserPopupRedirectResolver,
      });
      auth.languageCode = 'ar';
      // Firestore Lite (REST, no realtime/offline engine): ~6× less JS to parse on boot. We only do one-shot reads/writes
      // and keep our own versioned cache (lib/data.ts), so the full SDK's cache/listeners were dead weight.
      const db = fs.getFirestore(app);
      const storage = async () => (await import('firebase/storage')).getStorage(app);
      return { app, auth, db, storage };
    })();
  }
  return p;
}
