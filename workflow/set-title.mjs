// Give a reviewed lecture its real title: «الدرس <ordinal>: <title>» and lock it (catalog-sync won't overwrite).
// Usage: node set-title.mjs <id> "<title>"
import { admin, mutateCatalog } from './lib.mjs';
const [, , id, title] = process.argv;
const ORD = ['الأول', 'الثاني', 'الثالث', 'الرابع', 'الخامس', 'السادس', 'السابع', 'الثامن', 'التاسع', 'العاشر', 'الحادي عشر', 'الثاني عشر', 'الثالث عشر', 'الرابع عشر', 'الخامس عشر'];
const { db } = await admin();
await mutateCatalog(db, (c) => {
  const l = c.lectures.find((x) => x.id === id);
  if (!l) throw new Error('no lecture ' + id);
  l.title = `الدرس ${ORD[(l.order ?? 1) - 1]}: ${title.replace(/\s*:\s*(.+)$/, " ($1)")}`; l.titleLocked = true;
  console.log('✓', l.title);
});
process.exit(0);
