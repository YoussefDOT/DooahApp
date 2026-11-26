// Sync the Telegram course plan into catalog/main:
//  • removes demo placeholders (sheikhs/topics/lectures marked placeholder, ph-*, empty demo topics)
//  • upserts real sheikhs (generic calligraphy photo when none), topics (with subject/course), lectures (status pending until reviewed)
//  • keeps everything already real (audio url, contentVersion, status ready, featured…; order when orderLocked)
// Usage: node catalog-sync.mjs [--dry] [--seed]   (--seed also writes app/src/data/catalog.seed.json)
import fs from 'node:fs';
import path from 'node:path';
import { admin, here, mutateCatalog } from './lib.mjs';

const dry = process.argv.includes('--dry');
const plan = JSON.parse(fs.readFileSync(path.join(here, 'telegram/plan.json'), 'utf8'));
const man = Object.fromEntries(JSON.parse(fs.readFileSync(path.join(here, 'telegram/manifest.json'), 'utf8')).map((x) => [x.id, x]));
const metaDir = path.join(here, 'out');
const meta = (id) => { try { return JSON.parse(fs.readFileSync(path.join(metaDir, `${id}.meta.json`), 'utf8')); } catch { return null; } };
const PHOTO = '/art/avatar-1.svg'; // generic calligraphy portrait until real photos arrive
const COURSE = 'الدورة الصيفية ١٤٤٨';
const ORD = ['الأول', 'الثاني', 'الثالث', 'الرابع', 'الخامس', 'السادس', 'السابع', 'الثامن', 'التاسع', 'العاشر', 'الحادي عشر', 'الثاني عشر', 'الثالث عشر', 'الرابع عشر', 'الخامس عشر'];

// descriptive names taken from the Telegram file names (others stay «الدرس N» until the transcript review gives them a real title)
const NAMES = {
  'usul-thalatha-01': 'أهمية دراسة العقيدة',
  'fiqh-muyassar-01': 'مقدمة كتاب الفقه الميسر',
  'fiqh-muyassar-02': 'باب الطهارة',
  'fiqh-muyassar-03': 'مراجعة باب الطهارة',
  'fiqh-muyassar-04': 'باب الآنية',
  'fiqh-muyassar-05': 'السواك وسنن الفطرة والوضوء',
  'fiqh-muyassar-06': 'المسح على الخفين والعمامة',
  'fiqh-muyassar-07': 'ختام كتاب الطهارة',
  'fiqh-muyassar-08': 'كتاب الصلاة (١)',
  'fiqh-muyassar-09': 'كتاب الصلاة (٢)',
  'fiqh-muyassar-10': 'كتاب الصلاة (٣)',
  'fiqh-muyassar-11': 'كتاب الصلاة (٤)',
  'fiqh-muyassar-12': 'كتاب الصلاة (٥)',
  'fiqh-muyassar-13': 'كتاب الصلاة (٦)',
  'seerah-01': 'أسباب دراسة السيرة النبوية',
};
const SECTIONS = { 'fiqh-muyassar': (n) => (n === 1 ? 'المقدمة' : n <= 7 ? 'كتاب الطهارة' : 'كتاب الصلاة') };
const BIO = {
  'mohamed-gamil': 'يشرح «الأصول الثلاثة» في الدورة الصيفية، و«الولاء والبراء» و«البحر الرائق» في مجالس جمعية الدعاة الخيرية.',
  hassan: 'يشرح كتاب «الفقه الميسر» في الدورة الصيفية لعام ١٤٤٨ بجمعية الدعاة الخيرية.',
  'eslam-mahmoud': 'يشرح «الأربعين النووية» في الدورة الصيفية لعام ١٤٤٨ بجمعية الدعاة الخيرية.',
  'mohamed-tarek': 'يشرح «السيرة النبوية» في الدورة الصيفية لعام ١٤٤٨ بجمعية الدعاة الخيرية.',
};
const DESC = {
  'usul-thalatha': 'شرح رسالة «الأصول الثلاثة» للإمام محمد بن عبد الوهاب: معرفة العبد ربه ودينه ونبيه ﷺ.',
  'fiqh-muyassar': 'شرح كتاب «الفقه الميسر» بابًا بابًا: الطهارة ثم الصلاة.',
  arbaeen: 'شرح «الأربعين النووية» للإمام النووي، حديثًا حديثًا.',
  seerah: 'دروس في سيرة النبي ﷺ من أسباب دراستها إلى أحداثها.',
  'walaa-baraa': 'دروس في عقيدة الولاء والبراء.',
};

function build(c) {
  const before = { s: c.sheikhs.length, t: c.topics.length, l: c.lectures.length };
  // 1) drop demo placeholders
  c.lectures = c.lectures.filter((l) => l.status !== 'placeholder');
  c.sheikhs = c.sheikhs.filter((s) => !s.placeholder);
  c.topics = c.topics.filter((t) => c.sheikhs.some((s) => s.id === t.sheikhId) && c.lectures.some((l) => l.topicId === t.id) || plan.topics.some((p) => p.id === t.id));
  // 2) sheikhs
  for (const s of plan.sheikhs) {
    const cur = c.sheikhs.find((x) => x.id === s.id);
    if (cur) cur.bio = BIO[s.id] || cur.bio;
    else c.sheikhs.push({ id: s.id, name: s.name, bio: BIO[s.id] || '', photo: PHOTO });
  }
  // 3) topics + lectures
  plan.topics.forEach((p, ti) => {
    const course = p.course === undefined ? COURSE : p.course; // plan.json "course": null → not part of the summer course
    const t = { id: p.id, sheikhId: p.sheikhId, title: p.title, kind: p.kind, description: DESC[p.id], subject: p.subject, order: ti + 1, ...(course ? { course } : {}) };
    const i = c.topics.findIndex((x) => x.id === p.id);
    if (i >= 0) { c.topics[i] = { ...c.topics[i], ...t }; if (!course) delete c.topics[i].course; }
    else c.topics.push(t);
    p.lectures.forEach((parts, li) => {
      const n = li + 1, id = `${p.id}-${String(n).padStart(2, '0')}`, m = meta(id);
      if (m?.duplicateOf) { c.lectures = c.lectures.filter((x) => x.id !== id); return; } // same file uploaded twice on Telegram
      const name = NAMES[id];
      const l = {
        id, sheikhId: p.sheikhId, topicId: p.id, order: n,
        title: `الدرس ${ORD[li]}${name ? `: ${name}` : ''}`,
        date: man[parts[0]].date.slice(0, 10),
        duration: m?.duration || parts.reduce((a, x) => a + (man[x].duration || 0), 0),
        status: 'pending', addedAt: Date.now(),
        ...(SECTIONS[p.id] ? { section: SECTIONS[p.id](n) } : {}),
      };
      const cur = c.lectures.find((x) => x.id === id);
      if (cur) Object.assign(cur, { ...l, status: cur.status, addedAt: cur.addedAt, title: cur.titleLocked ? cur.title : l.title, duration: l.duration || cur.duration, order: cur.orderLocked ? cur.order : l.order });
      else c.lectures.push(l);
    });
  });
  // no renumbering after removing a duplicate: keep the sheikh's own lesson numbers (a gap = that lesson's real file is missing on Telegram)
  const rank = (id) => { const i = plan.sheikhs.findIndex((s) => s.id === id); return i < 0 ? 99 : i; };
  c.sheikhs.sort((a, b) => rank(a.id) - rank(b.id));
  console.log(`sheikhs ${before.s}→${c.sheikhs.length}, topics ${before.t}→${c.topics.length}, lectures ${before.l}→${c.lectures.length}`);
  return c;
}

const { db } = await admin();
if (dry) {
  const c = build((await db.doc('catalog/main').get()).data());
  console.log(c.sheikhs.map((s) => s.name).join(' · '));
  for (const t of c.topics) console.log(`  ${t.title} (${c.lectures.filter((l) => l.topicId === t.id).length})`);
} else {
  const c = await mutateCatalog(db, build);
  console.log(`✓ catalog v${c.version}`);
  if (process.argv.includes('--seed')) {
    const seed = { ...c, lectures: c.lectures.map(({ audio, ...l }) => (l.id === 'bahr-raiq-01' ? { ...l, audio } : l)) };
    fs.writeFileSync(path.join(here, '..', 'app', 'src', 'data', 'catalog.seed.json'), JSON.stringify(seed, null, 1));
    console.log('✓ wrote app/src/data/catalog.seed.json');
  }
}
process.exit(0);
