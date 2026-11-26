import { AnimatePresence, motion } from 'motion/react';
import { AudioLines, BookOpen, Camera, Check, Crown, Database, Loader2, Pencil, Pin, Plus, Search, Shield, Sparkles, Star, Trash2, Upload, UserPlus, Users } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Avatar, FadeScroll, Pill } from '../components/ui';
import { DEMO, SUPER_ADMIN_EMAIL } from '../config';
import { SEED } from '../data/seed';
import { isAdmin, useAuth } from '../lib/auth';
import { byDateDesc, catalogStore, mutateCatalog, refreshCatalog, useCatalog } from '../lib/data';
import { firebase } from '../lib/firebase';
import { dateAr, haptic, num } from '../lib/hooks';
import { fmtLong } from '../lib/player';
import { useStore } from '../lib/store';
import type { Lecture, LectureStatus, Sheikh, Topic, UserProfile } from '../types';
import './screens.css';
import './admin.css';
import { UploadPanel } from './AdminUpload';
import { photoUtils, usePhotoPick } from '../lib/photo';

type T = 'upload' | 'lectures' | 'sheikhs' | 'members';
const slug = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

export function Admin() {
  const admin = useAuth(isAdmin);
  const sup = useAuth((s) => s.superAdmin);
  const missing = useStore(catalogStore, (s) => s.missingRemote);
  const [tab, setTab] = useState<T>('upload');
  useEffect(() => {
    refreshCatalog(true);
  }, []);
  if (!admin) return <div className="scr"><div className="empty">هذه الصفحة للمشرفين فقط.</div></div>;
  const tabs: { id: T; label: string; icon: typeof Upload }[] = [
    { id: 'upload', label: 'رفع محاضرة', icon: Upload },
    { id: 'lectures', label: 'المحاضرات', icon: AudioLines },
    { id: 'sheikhs', label: 'المحاضرون', icon: UserPlus },
    ...(sup ? [{ id: 'members' as T, label: 'الأعضاء', icon: Users }] : []),
  ];
  return (
    <div className="scr adm">
      <header className="pg-head">
        <h1 className="t-display">الإدارة</h1>
        <p className="t-small" style={{ margin: 0 }}>{sup ? 'المشرف العام' : 'مشرف'}{DEMO ? ' · وضع تجريبي (محلي)' : ''}</p>
      </header>
      {missing && !DEMO && <InitBanner />}
      <FadeScroll className="sh-chips no-scrollbar" style={{ margin: '12px 0 16px' }}>
        {tabs.map((x) => (
          <button key={x.id} className="chip" aria-pressed={tab === x.id} onClick={() => { haptic(); setTab(x.id); }}>
            <x.icon size={15} /> {x.label}
          </button>
        ))}
      </FadeScroll>
      {/* the upload panel stays mounted: an upload keeps running (and its form keeps its text) while you look at other tabs */}
      <div className="pg-sec" style={tab === 'upload' ? undefined : { display: 'none' }}>
        <UploadPanel onDone={() => setTab('lectures')} />
      </div>
      <AnimatePresence mode="wait">
        <motion.div key={tab} className="pg-sec" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}>
          {tab === 'lectures' && <LecturesPanel />}
          {tab === 'sheikhs' && <SheikhsPanel />}
          {tab === 'members' && sup && <MembersPanel />}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

function InitBanner() {
  const [busy, setBusy] = useState(false);
  return (
    <div className="pg-sec card adm-banner">
      <Database size={22} />
      <div style={{ flex: 1 }}>
        <b>قاعدة البيانات فارغة</b>
        <p className="t-small" style={{ margin: 0 }}>انشر البيانات الأولية (المحاضرون والمحاضرة التجريبية) إلى Firestore.</p>
      </div>
      <button className="btn btn-primary" style={{ height: 42 }} disabled={busy} onClick={async () => { setBusy(true); await mutateCatalog(() => structuredClone(SEED)); setBusy(false); }}>
        {busy ? <Loader2 size={16} className="spin" /> : 'نشر'}
      </button>
    </div>
  );
}

function LecturesPanel() {
  const c = useCatalog();
  const [q, setQ] = useState('');
  const [edit, setEdit] = useState<Lecture | null>(null);
  const list = useMemo(() => [...c.lectures].filter((l) => l.status !== 'placeholder' || q === '*').filter((l) => !q || q === '*' || l.title.includes(q)).sort(byDateDesc), [c, q]);
  const counts = { pending: c.lectures.filter((l) => l.status === 'pending').length, ready: c.lectures.filter((l) => l.status === 'ready').length, ph: c.lectures.filter((l) => l.status === 'placeholder').length };
  const toggleFeatured = (l: Lecture) => {
    haptic(12);
    mutateCatalog((cat) => {
      const x = cat.lectures.find((y) => y.id === l.id);
      if (!x) return;
      x.featured = !x.featured;
      if (x.featured) x.featuredAt = Date.now();
      else delete x.featuredAt;
    });
  };
  return (
    <div className="adm-form">
      <div className="adm-stats">
        <div className="card"><b>{num(counts.ready)}</b><span>جاهزة</span></div>
        <div className="card"><b>{num(counts.pending)}</b><span>بانتظار التفريغ</span></div>
        <div className="card"><b>{num(c.lectures.filter((l) => l.featured).length)}</b><span>في المختارات</span></div>
      </div>
      <div className="lc-search"><Search size={17} /><input placeholder="بحث (اكتب * لعرض العناصر التجريبية)" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      <p className="t-small" style={{ margin: 0 }}>اضغط على المحاضرة لتعديلها، وعلى ★ لإضافتها إلى «مختارات» في الصفحة الرئيسية.</p>
      <div className="card row-list">
        {list.map((l) => (
          <div key={l.id} className="row">
            <button className="row-t" style={{ textAlign: 'start' }} onClick={() => setEdit(l)}>
              {l.title}
              <span className="row-sub">الشيخ {c.sheikhs.find((s) => s.id === l.sheikhId)?.name} · {c.topics.find((t) => t.id === l.topicId)?.title} · {dateAr(l.date)} {l.duration ? `· ${fmtLong(l.duration)}` : ''}</span>
            </button>
            <Pill tone={l.status === 'ready' ? 'ok' : l.status === 'placeholder' ? 'gray' : 'gold'}>{{ ready: 'جاهزة', pending: 'بانتظار التفريغ', processing: 'قيد المعالجة', placeholder: 'تجريبي' }[l.status]}</Pill>
            <button className={`icon-btn adm-star ${l.featured ? 'on' : ''}`} aria-pressed={!!l.featured} aria-label={l.featured ? 'إزالة من المختارات' : 'إضافة إلى المختارات'} onClick={() => toggleFeatured(l)}>
              <Star size={16} fill={l.featured ? 'currentColor' : 'none'} />
            </button>
            <button className="icon-btn" aria-label="تعديل" onClick={() => setEdit(l)}><Pencil size={15} /></button>
          </div>
        ))}
        {!list.length && <div className="empty">لا توجد محاضرات مرفوعة بعد.</div>}
      </div>
      <AnimatePresence>{edit && <LectureEditor l={edit} onClose={() => setEdit(null)} />}</AnimatePresence>
    </div>
  );
}

function LectureEditor({ l, onClose }: { l: Lecture; onClose: () => void }) {
  const c = useCatalog();
  const [title, setTitle] = useState(l.title);
  const [sheikhId, setSheikhId] = useState(l.sheikhId);
  const [topicId, setTopicId] = useState(l.topicId);
  const [newTopic, setNewTopic] = useState('');
  const [date, setDate] = useState(l.date);
  const [order, setOrder] = useState(String(l.order ?? ''));
  const [status, setStatus] = useState<LectureStatus>(l.status);
  const [isFeatured, setFeatured] = useState(!!l.featured);
  const [isSpecial, setSpecial] = useState(!!l.special || !!l.pinned);
  const [isPinned, setPinned] = useState(!!l.pinned);
  const [busy, setBusy] = useState(false);
  const topics = c.topics.filter((t) => t.sheikhId === sheikhId);
  useEffect(() => {
    if (!topics.some((t) => t.id === topicId)) setTopicId(topics[0]?.id ?? '__new');
  }, [sheikhId]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = async () => {
    if (!title.trim() || (topicId === '__new' && !newTopic.trim())) return;
    setBusy(true);
    await mutateCatalog((cat) => {
      let tId = topicId;
      if (topicId === '__new') {
        tId = `t-${slug()}`;
        cat.topics.push({ id: tId, sheikhId, title: newTopic.trim(), kind: 'book' });
      }
      const x = cat.lectures.find((y) => y.id === l.id);
      if (!x) return;
      x.title = title.trim();
      x.sheikhId = sheikhId;
      x.topicId = tId;
      x.date = date;
      x.status = status;
      if (order.trim()) x.order = Number(order);
      else delete x.order;
      if (isFeatured && !x.featured) x.featuredAt = Date.now();
      x.featured = isFeatured;
      if (!isFeatured) delete x.featuredAt;
      if (isSpecial) x.special = true;
      else delete x.special;
      if (isSpecial && isPinned) {
        for (const y of cat.lectures) if (y.id !== x.id) delete y.pinned; // only one pinned lecture
        x.pinned = true;
      } else delete x.pinned;
    });
    setBusy(false);
    haptic(15);
    onClose();
  };

  const remove = async () => {
    if (!confirm(`حذف «${l.title}» نهائيًا؟ لا يمكن التراجع.`)) return;
    await mutateCatalog((cat) => {
      cat.lectures = cat.lectures.filter((x) => x.id !== l.id);
    });
    if (!DEMO && l.audio?.includes('firebasestorage')) {
      try {
        const { storage } = await firebase();
        const { ref, deleteObject } = await import('firebase/storage');
        await deleteObject(ref(await storage(), l.audio));
      } catch {
        /* already gone */
      }
    }
    onClose();
  };

  return createPortal(
    <motion.div className="adm-sheet-bg" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
      <motion.div className="adm-sheet card" initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }} transition={{ type: 'spring', duration: 0.45, bounce: 0.12 }} onClick={(e) => e.stopPropagation()}>
        <div className="adm-grab" />
        <h2 className="t-title" style={{ margin: 0 }}>تعديل المحاضرة</h2>
        <label className="adm-field"><span>العنوان</span><input className="input" value={title} onChange={(e) => setTitle(e.target.value)} /></label>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <label className="adm-field">
            <span>المحاضر</span>
            <select className="input" value={sheikhId} onChange={(e) => setSheikhId(e.target.value)}>
              {c.sheikhs.map((s) => <option key={s.id} value={s.id}>الشيخ {s.name}</option>)}
            </select>
          </label>
          <label className="adm-field">
            <span>الكتاب / السلسلة</span>
            <select className="input" value={topicId} onChange={(e) => setTopicId(e.target.value)}>
              {topics.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
              <option value="__new">+ موضوع جديد…</option>
            </select>
          </label>
        </div>
        {topicId === '__new' && <label className="adm-field"><span>اسم الموضوع الجديد</span><input className="input" value={newTopic} onChange={(e) => setNewTopic(e.target.value)} /></label>}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <label className="adm-field"><span>التاريخ</span><input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
          <label className="adm-field"><span>رقم المجلس</span><input className="input" inputMode="numeric" value={order} onChange={(e) => setOrder(e.target.value.replace(/[^\d]/g, ''))} /></label>
        </div>
        <label className="adm-field">
          <span>الحالة</span>
          <select className="input" value={status} onChange={(e) => setStatus(e.target.value as LectureStatus)}>
            <option value="ready">جاهزة</option>
            <option value="pending">بانتظار التفريغ</option>
            <option value="processing">قيد المعالجة</option>
            <option value="placeholder">قريبًا (بدون صوت)</option>
          </select>
        </label>
        <button className={`adm-feature ${isFeatured ? 'on' : ''}`} onClick={() => { haptic(); setFeatured((v) => !v); }} aria-pressed={isFeatured}>
          <Star size={18} fill={isFeatured ? 'currentColor' : 'none'} />
          <span><b>{isFeatured ? 'ضمن المختارات' : 'إضافة إلى المختارات'}</b><span className="row-sub">تظهر في دائرة «مختارات» أعلى الصفحة الرئيسية</span></span>
        </button>
        <button className={`adm-feature ${isSpecial ? 'on' : ''}`} onClick={() => { haptic(); setSpecial((v) => { if (v) setPinned(false); return !v; }); }} aria-pressed={isSpecial}>
          <Sparkles size={18} />
          <span><b>{isSpecial ? 'ضمن المحاضرات المميزة' : 'إضافة إلى المحاضرات المميزة'}</b><span className="row-sub">صف «محاضرات مميزة» تحت الدورة في الصفحة الرئيسية</span></span>
        </button>
        {isSpecial && (
          <button className={`adm-feature ${isPinned ? 'on' : ''}`} onClick={() => { haptic(); setPinned((v) => !v); }} aria-pressed={isPinned}>
            <Pin size={18} />
            <span><b>{isPinned ? 'محاضرة مثبتة' : 'تثبيت المحاضرة'}</b><span className="row-sub">تظهر أولًا بشارة «محاضرة مثبتة» (محاضرة واحدة فقط)</span></span>
          </button>
        )}
        <button className="btn btn-primary adm-submit" disabled={busy || !title.trim()} onClick={save}>{busy ? <Loader2 size={18} className="spin" /> : <><Check size={18} /> حفظ التعديلات</>}</button>
        <button className="btn btn-text" style={{ color: 'var(--danger)' }} onClick={remove}><Trash2 size={16} /> حذف المحاضرة</button>
      </motion.div>
    </motion.div>
    ,document.body,
  );
}

function TopicsEditor({ sheikhId }: { sheikhId: string }) {
  const c = useCatalog();
  const topics = c.topics.filter((t) => t.sheikhId === sheikhId);
  const [adding, setAdding] = useState('');
  const rename = (t: Topic) => {
    const v = prompt('اسم الكتاب / السلسلة', t.title)?.trim();
    if (!v || v === t.title) return;
    mutateCatalog((cat) => {
      const x = cat.topics.find((y) => y.id === t.id);
      if (x) x.title = v;
    });
  };
  const del = (t: Topic) => {
    const n = c.lectures.filter((l) => l.topicId === t.id).length;
    if (n) return alert(`لا يمكن حذف «${t.title}» وفيه ${n.toLocaleString('ar-EG')} محاضرة. انقل المحاضرات أولًا.`);
    if (!confirm(`حذف «${t.title}»؟`)) return;
    mutateCatalog((cat) => {
      cat.topics = cat.topics.filter((x) => x.id !== t.id);
    });
  };
  return (
    <div className="adm-field">
      <span>الكتب والسلاسل</span>
      <div className="card row-list" style={{ boxShadow: 'inset 0 0 0 1px var(--line-2)' }}>
        {topics.map((t) => (
          <div key={t.id} className="row" style={{ minHeight: 48 }}>
            <BookOpen size={16} color="var(--blue)" />
            <span className="row-t">{t.title}<span className="row-sub">{c.lectures.filter((l) => l.topicId === t.id).length.toLocaleString('ar-EG')} محاضرة</span></span>
            <button className="icon-btn" aria-label="إعادة تسمية" onClick={() => rename(t)}><Pencil size={14} /></button>
            <button className="icon-btn" aria-label="حذف" onClick={() => del(t)}><Trash2 size={14} /></button>
          </div>
        ))}
        <div className="row" style={{ minHeight: 48 }}>
          <input className="input" style={{ height: 40 }} placeholder="إضافة كتاب أو سلسلة…" value={adding} onChange={(e) => setAdding(e.target.value)} />
          <button
            className="icon-btn"
            aria-label="إضافة"
            disabled={!adding.trim()}
            onClick={() => {
              const v = adding.trim();
              setAdding('');
              mutateCatalog((cat) => {
                cat.topics.push({ id: `t-${slug()}`, sheikhId, title: v, kind: 'book' });
              });
            }}
          >
            <Plus size={16} />
          </button>
        </div>
      </div>
    </div>
  );
}

function SheikhsPanel() {
  const c = useCatalog();
  const [edit, setEdit] = useState<Sheikh | null>(null);
  return (
    <div className="adm-form">
      <button className="btn btn-ghost" onClick={() => setEdit({ id: `s-${slug()}`, name: '', bio: '', photo: '' })}>
        <Plus size={18} /> إضافة محاضر
      </button>
      <div className="card row-list">
        {c.sheikhs.map((s) => (
          <button key={s.id} className="row" onClick={() => setEdit(s)}>
            <Avatar src={s.photo} size={40} />
            <span className="row-t">الشيخ {s.name}<span className="row-sub">{c.lectures.filter((l) => l.sheikhId === s.id).length.toLocaleString('ar-EG')} محاضرة</span></span>
            {s.placeholder && <Pill tone="gray">تجريبي</Pill>}
          </button>
        ))}
      </div>
      <AnimatePresence>{edit && <SheikhEditor s={edit} onClose={() => setEdit(null)} />}</AnimatePresence>
    </div>
  );
}

function SheikhEditor({ s, onClose }: { s: Sheikh; onClose: () => void }) {
  const [name, setName] = useState(s.name);
  const [bio, setBio] = useState(s.bio);
  const [photo, setPhoto] = useState(s.photo);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [busy, setBusy] = useState(false);
  const pick = usePhotoPick(async (c) => {
    const b = await (await photoUtils()).canvasToBlob(c, 'image/jpeg', 0.88);
    setBlob(b);
    setPhoto(URL.createObjectURL(b));
  }, { size: 512, title: 'صورة المحاضر' });
  const isNew = !useCatalog().sheikhs.some((x) => x.id === s.id);
  const save = async () => {
    if (!name.trim()) return;
    setBusy(true);
    let url = photo;
    if (blob && !DEMO) {
      const { storage } = await firebase();
      const { ref, uploadBytes, getDownloadURL } = await import('firebase/storage');
      const r = ref(await storage(), `sheikhs/${s.id}-${Date.now()}.jpg`);
      await uploadBytes(r, blob, { contentType: 'image/jpeg', cacheControl: 'public, max-age=31536000, immutable' });
      url = await getDownloadURL(r);
    }
    await mutateCatalog((cat) => {
      const next: Sheikh = { id: s.id, name: name.trim().replace(/^الشيخ\s+/, ''), bio: bio.trim(), photo: url || `${import.meta.env.BASE_URL}art/avatar-1.svg` };
      if (isNew) cat.sheikhs.push(next);
      else cat.sheikhs = cat.sheikhs.map((x) => (x.id === s.id ? next : x));
    });
    setBusy(false);
    onClose();
  };
  return createPortal(
    <motion.div className="adm-sheet-bg" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
      <motion.div className="adm-sheet card" initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }} transition={{ type: 'spring', duration: 0.45, bounce: 0.12 }} onClick={(e) => e.stopPropagation()}>
        <div className="adm-grab" />
        <button className="adm-photo" onClick={pick.open}>
          <span className="acc-avatar">
            <Avatar src={photo} size={96} ring />
            <span className="acc-cam"><Camera size={14} /></span>
          </span>
          <span className="t-small">{photo ? 'تغيير الصورة' : 'إضافة صورة'}</span>
        </button>
        {pick.node}
        <label className="adm-field"><span>الاسم (بدون «الشيخ»)</span><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label className="adm-field"><span>نبذة</span><textarea className="input" value={bio} onChange={(e) => setBio(e.target.value)} /></label>
        {!isNew && <TopicsEditor sheikhId={s.id} />}
        <button className="btn btn-primary adm-submit" disabled={busy || !name.trim()} onClick={save}>{busy ? <Loader2 size={18} className="spin" /> : 'حفظ'}</button>
        {!isNew && (
          <button className="btn btn-text" style={{ color: 'var(--danger)' }} onClick={async () => {
            if (!confirm('حذف المحاضر وكل محاضراته من القائمة؟')) return;
            await mutateCatalog((cat) => {
              cat.sheikhs = cat.sheikhs.filter((x) => x.id !== s.id);
              cat.topics = cat.topics.filter((t) => t.sheikhId !== s.id);
              cat.lectures = cat.lectures.filter((l) => l.sheikhId !== s.id);
            });
            onClose();
          }}>حذف المحاضر</button>
        )}
      </motion.div>
    </motion.div>
    ,document.body,
  );
}

function MembersPanel() {
  const [users, setUsers] = useState<UserProfile[] | null>(null);
  const [q, setQ] = useState('');
  const [err, setErr] = useState('');
  const me = useAuth((s) => s.user);
  useEffect(() => {
    (async () => {
      if (DEMO) return setUsers(me ? [me] : []);
      try {
        const { db } = await firebase();
        const { collection, getDocs, orderBy, query, limit } = await import('firebase/firestore/lite');
        const snap = await getDocs(query(collection(db, 'users'), orderBy('createdAt', 'desc'), limit(500)));
        setUsers(snap.docs.map((d) => d.data() as UserProfile));
      } catch (e) {
        console.error(e);
        setErr('تعذّر تحميل الأعضاء.');
      }
    })();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const list = (users ?? []).filter((u) => !q || (u.name + u.email).toLowerCase().includes(q.toLowerCase()));
  const setRole = async (u: UserProfile, role: 'user' | 'admin') => {
    haptic(12);
    setUsers((us) => us!.map((x) => (x.uid === u.uid ? { ...x, role } : x)));
    if (DEMO) return;
    try {
      const { db } = await firebase();
      const { doc, updateDoc } = await import('firebase/firestore/lite');
      await updateDoc(doc(db, 'users', u.uid), { role });
    } catch {
      setUsers((us) => us!.map((x) => (x.uid === u.uid ? u : x)));
      setErr('لم يتم تغيير الصلاحية.');
    }
  };
  return (
    <div className="adm-form">
      <div className="adm-stats">
        <div className="card"><b>{num(users?.length ?? 0)}</b><span>عضو</span></div>
        <div className="card"><b>{num(users?.filter((u) => u.role === 'admin').length ?? 0)}</b><span>مشرف</span></div>
        <div className="card"><b>{num(users?.filter((u) => Date.now() - (u.lastSeen ?? 0) < 7 * 86400000).length ?? 0)}</b><span>نشط هذا الأسبوع</span></div>
      </div>
      <div className="lc-search"><Search size={17} /><input placeholder="ابحث بالاسم أو البريد" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      {err && <p className="ob-error">{err}</p>}
      <div className="card row-list">
        {users == null && <div className="empty"><Loader2 className="spin" /></div>}
        {list.map((u) => {
          const isSuper = u.email === SUPER_ADMIN_EMAIL;
          return (
            <div key={u.uid} className="row">
              <Avatar src={u.photo} size={40} />
              <span className="row-t">
                {u.name}
                <span className="row-sub">{u.email} · انضم {new Date(u.createdAt).toLocaleDateString('ar-EG')}</span>
              </span>
              {isSuper ? (
                <Pill tone="gold"><Crown size={12} /> المشرف العام</Pill>
              ) : (
                <button className={`adm-role ${u.role === 'admin' ? 'on' : ''}`} onClick={() => setRole(u, u.role === 'admin' ? 'user' : 'admin')} aria-pressed={u.role === 'admin'}>
                  <Shield size={14} /> {u.role === 'admin' ? 'مشرف' : 'جعله مشرفًا'}
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
