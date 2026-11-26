// Shared helpers for the lecture workflow (Firebase Admin SDK — bypasses rules, runs only on this Mac).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const here = path.dirname(fileURLToPath(import.meta.url));
export const work = path.join(here, 'work');
fs.mkdirSync(work, { recursive: true });

export async function admin() {
  const sa = path.join(here, 'service-account.json');
  if (!fs.existsSync(sa)) {
    console.error('Missing workflow/service-account.json (Firebase console → Project settings → Service accounts → Generate new private key).');
    process.exit(1);
  }
  const { initializeApp, cert, getApps } = await import('firebase-admin/app');
  const { getFirestore } = await import('firebase-admin/firestore');
  const { getStorage } = await import('firebase-admin/storage');
  if (!getApps().length) initializeApp({ credential: cert(JSON.parse(fs.readFileSync(sa, 'utf8'))), storageBucket: 'dooahapp.firebasestorage.app' });
  return { db: getFirestore(), bucket: getStorage().bucket() };
}

/** read-modify-write the single catalog doc with a version bump (devices refresh on next open) */
export async function mutateCatalog(db, fn) {
  const ref = db.doc('catalog/main');
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new Error('catalog/main missing — open the app as admin and press «نشر» first');
    const c = snap.data();
    fn(c);
    c.version = (c.version || 0) + 1;
    c.updatedAt = Date.now();
    tx.set(ref, c);
    return c;
  });
}
