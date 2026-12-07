// «رفع محاضرة» — upload flow modelled on video-platform studios: drop the file → it starts uploading at once (arrow
// launch animation) → write the details while it uploads, with a live preview of the lecture page and list row →
// publish (allowed while still uploading: it publishes itself the moment the upload finishes).
// Part of the Admin lazy chunk. Animations are CSS (transform/opacity only).
import { AlertCircle, Check, ChevronLeft, ChevronRight, Clock, FileAudio, Hourglass, Loader2, Play, RotateCw, Upload, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { Avatar, Calligraphy, FadeScroll, Pill } from '../components/ui';
import { DEMO } from '../config';
import { mutateCatalog, sheikhOf, topicOf, useCatalog } from '../lib/data';
import { firebase } from '../lib/firebase';
import { dateAr, haptic, num } from '../lib/hooks';
import { fmtLong } from '../lib/player';
import type { Lecture } from '../types';
import { makeBlur, peekBlur } from '../lib/blur';
import './lecture.css';
import './upload.css';

const slug = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const MAX_TITLE = 100;
const isAudio = (f: File) => f.type.startsWith('audio/') || /\.(m4a|mp3|mp4|aac|wav|ogg|opus)$/i.test(f.name);
const mb = (b: number) => (b < 1048576 ? `${num(Math.max(1, Math.round(b / 1024)))} كيلوبايت` : `${num(Math.round((b / 1048576) * 10) / 10)} ميجابايت`);

async function audioDuration(f: File): Promise<number> {
  return new Promise((res) => {
    const a = new Audio();
    a.preload = 'metadata';
    a.src = URL.createObjectURL(f);
    a.onloadedmetadata = () => {
      res(isFinite(a.duration) ? Math.round(a.duration) : 0);
      URL.revokeObjectURL(a.src);
    };
    a.onerror = () => res(0);
  });
}

/** arrow buttons beside a horizontal chip row: scroll it by most of its width toward its end (+1) or start (-1) */
const scrollChips = (toEnd: 1 | -1) => (e: MouseEvent<HTMLButtonElement>) => {
  const row = e.currentTarget.parentElement?.querySelector<HTMLElement>('.up-chips');
  if (!row) return;
  haptic();
  const rtl = getComputedStyle(row).direction === 'rtl';
  row.scrollBy({ left: toEnd * (rtl ? -1 : 1) * Math.max(120, row.clientWidth * 0.7), behavior: 'smooth' });
};

type Up = { id: string; file: File; pct: number; url?: string; err?: string; path?: string };
type Phase = 'drop' | 'launch' | 'details' | 'done';

export function UploadPanel({ onDone }: { onDone: () => void }) {
  const c = useCatalog();
  const [phase, setPhase] = useState<Phase>('drop');
  const [drag, setDrag] = useState(false);
  const [pickErr, setPickErr] = useState('');
  const [up, setUp] = useState<Up | null>(null);
  const [duration, setDuration] = useState(0);
  const cancelTask = useRef<(() => void) | null>(null);
  const input = useRef<HTMLInputElement>(null);

  // ——— details ———
  const [sheikhId, setSheikhId] = useState(c.sheikhs[0]?.id ?? '');
  const topics = c.topics.filter((t) => t.sheikhId === sheikhId);
  const [topicId, setTopicId] = useState<string>(topics[0]?.id ?? '__new');
  const [newTopic, setNewTopic] = useState('');
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [order, setOrder] = useState('');
  const orderTouched = useRef(false);
  const [err, setErr] = useState('');
  const [queued, setQueued] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [published, setPublished] = useState<Lecture | null>(null);

  useEffect(() => {
    const t = c.topics.filter((x) => x.sheikhId === sheikhId);
    if (!t.some((x) => x.id === topicId)) setTopicId(t[0]?.id ?? '__new');
  }, [sheikhId]); // eslint-disable-line react-hooks/exhaustive-deps

  // next lesson number in the chosen book (the first «قريبًا» placeholder if there is one)
  const suggested = useMemo(() => {
    if (topicId === '__new') return 1;
    const inTopic = c.lectures.filter((l) => l.topicId === topicId);
    const ph = inTopic.filter((l) => l.status === 'placeholder').sort((a, b) => (a.order ?? 0) - (b.order ?? 0))[0];
    if (ph?.order) return ph.order;
    return inTopic.reduce((m, l) => Math.max(m, l.order ?? 0), 0) + 1;
  }, [c.lectures, topicId]);
  useEffect(() => {
    if (!orderTouched.current) setOrder(String(suggested));
  }, [suggested]);

  // leaving the site mid-upload loses it → let the browser ask first
  const uploading = !!up && !up.url && !up.err;
  useEffect(() => {
    if (!uploading) return;
    const f = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener('beforeunload', f);
    return () => removeEventListener('beforeunload', f);
  }, [uploading]);

  // ——— upload (starts the moment a file is chosen) ———
  const startUpload = async (file: File, id = slug()) => {
    const ext = (file.name.split('.').pop() || 'm4a').toLowerCase();
    setUp({ id, file, pct: 0 });
    if (DEMO) {
      // local demo: fake a few seconds of upload so the flow can be seen
      let p = 0;
      const t = setInterval(() => {
        p = Math.min(1, p + 0.04 + Math.random() * 0.05);
        setUp((u) => (u && u.id === id ? { ...u, pct: p, url: p >= 1 ? URL.createObjectURL(file) : undefined } : u));
        if (p >= 1) clearInterval(t);
      }, 160);
      cancelTask.current = () => clearInterval(t);
      return;
    }
    try {
      const { storage } = await firebase();
      const st = await storage();
      const { ref, uploadBytesResumable, getDownloadURL } = await import('firebase/storage');
      const path = `audio/${id}.${ext}`;
      const r = ref(st, path);
      const task = uploadBytesResumable(r, file, {
        contentType: file.type || 'audio/mp4',
        cacheControl: 'public, max-age=31536000, immutable', // devices cache forever → no repeat egress
      });
      cancelTask.current = () => task.cancel();
      task.on(
        'state_changed',
        (s) => setUp((u) => (u && u.id === id ? { ...u, pct: s.bytesTransferred / s.totalBytes } : u)),
        (e) => {
          if ((e as { code?: string }).code === 'storage/canceled') return;
          console.error(e);
          setUp((u) => (u && u.id === id ? { ...u, err: 'توقّف الرفع. تحقق من الاتصال ثم أعد المحاولة.' } : u));
        },
        async () => {
          const url = await getDownloadURL(r);
          setUp((u) => (u && u.id === id ? { ...u, pct: 1, url, path } : u));
        },
      );
    } catch (e) {
      console.error(e);
      setUp((u) => (u && u.id === id ? { ...u, err: 'تعذّر بدء الرفع. تحقق من الصلاحيات والاتصال.' } : u));
    }
  };

  const pick = (f?: File | null) => {
    if (!f) return;
    if (!isAudio(f)) return setPickErr('هذا ليس ملفًا صوتيًا. اختر ملف m4a أو mp3 أو wav.');
    if (f.size > 200 * 1024 * 1024) return setPickErr('حجم الملف أكبر من ٢٠٠ ميجابايت.');
    setPickErr('');
    haptic(14);
    setTitle((t) => t || f.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim().slice(0, MAX_TITLE));
    setDuration(0);
    audioDuration(f).then(setDuration);
    startUpload(f);
    setPhase('launch');
    setTimeout(() => setPhase('details'), 1050);
  };

  const reset = () => {
    setUp(null);
    setTitle('');
    setNewTopic('');
    setErr('');
    setQueued(false);
    setPublished(null);
    orderTouched.current = false;
    setOrder(String(suggested));
    setPhase('drop');
  };

  const discard = async () => {
    if (up && !confirm(up.url ? 'حذف الملف المرفوع وإلغاء هذه المحاضرة؟' : 'إيقاف الرفع وإلغاء هذه المحاضرة؟')) return;
    cancelTask.current?.();
    if (up?.path && !DEMO) {
      try {
        const { storage } = await firebase();
        const { ref, deleteObject } = await import('firebase/storage');
        await deleteObject(ref(await storage(), up.path));
      } catch {
        /* already gone */
      }
    }
    reset();
  };

  const invalid = !title.trim() ? 'اكتب عنوان المحاضرة.' : !sheikhId ? 'اختر المحاضر.' : topicId === '__new' && !newTopic.trim() ? 'اكتب اسم الكتاب أو السلسلة.' : '';

  const publish = async () => {
    if (!up?.url || publishing) return;
    setPublishing(true);
    try {
      const tId = topicId === '__new' ? `t-${slug()}` : topicId;
      let lec: Lecture | null = null;
      await mutateCatalog((cat) => {
        if (topicId === '__new') cat.topics.push({ id: tId, sheikhId, title: newTopic.trim(), kind: 'book' });
        const n = Number(order) || undefined;
        // fill the matching «قريبًا» placeholder of that book if there is one, else append
        const ph = cat.lectures.find((l) => l.topicId === tId && l.status === 'placeholder' && (!n || l.order === n));
        lec = { id: up.id, sheikhId, topicId: tId, title: title.trim(), date, duration, audio: up.url, status: 'pending', order: n ?? ph?.order, addedAt: Date.now() };
        if (!lec.order) delete lec.order;
        if (ph) cat.lectures = cat.lectures.map((l) => (l.id === ph.id ? lec! : l));
        else cat.lectures.push(lec);
      });
      haptic(20);
      setPublished(lec);
      setQueued(false);
      setPhase('done');
    } catch (e) {
      console.error(e);
      setErr('تعذّر النشر. تحقق من الاتصال ثم أعد المحاولة.');
      setQueued(false);
    } finally {
      setPublishing(false);
    }
  };
  // «نشر» pressed while still uploading → publish as soon as the file is up
  useEffect(() => {
    if (queued && up?.url) publish();
  }, [queued, up?.url]); // eslint-disable-line react-hooks/exhaustive-deps

  const onPublish = () => {
    if (invalid) return setErr(invalid);
    setErr('');
    haptic(12);
    if (up?.url) publish();
    else setQueued(true);
  };

  // ——— render ———
  if (phase === 'drop' || phase === 'launch') {
    const launching = phase === 'launch';
    return (
      <div
        className={`up-drop ${drag ? 'is-drag' : ''} ${launching ? 'is-launch' : ''}`}
        role="button"
        tabIndex={0}
        aria-label="اختيار الملف الصوتي"
        onClick={() => !launching && input.current?.click()}
        onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && !launching && input.current?.click()}
        onDragEnter={(e) => { e.preventDefault(); setDrag(true); }}
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDrag(false); }}
        onDrop={(e) => { e.preventDefault(); setDrag(false); if (!launching) pick(e.dataTransfer.files[0]); }}
      >
        <div className="up-well" aria-hidden>
          <i className="up-ripple" />
          <i className="up-ripple up-ripple-2" />
          <span className="up-arrow">
            <svg width="54" height="54" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 16V4" />
              <path d="M6.5 9.5 12 4l5.5 5.5" />
            </svg>
          </span>
          <span className="up-check">
            <Check size={44} strokeWidth={3} />
          </span>
          <i className="up-tray" />
        </div>
        {launching ? (
          <div className="up-drop-text" key="l">
            <h2>بدأ الرفع</h2>
            <p className="up-file-name">{up?.file.name}</p>
          </div>
        ) : (
          <div className="up-drop-text" key="d">
            <h2>
              <span className="up-desk">اسحب الملف الصوتي وأفلته هنا</span>
              <span className="up-touch">اختر الملف الصوتي للمحاضرة</span>
            </h2>
            <p>يبدأ الرفع فورًا، وتكتب عنوان المحاضرة وتفاصيلها أثناء ذلك.</p>
            <span className="btn btn-primary up-pick">
              <Upload size={18} /> اختيار ملف
            </span>
            <span className="t-small">m4a · mp3 · wav — حتى ٢٠٠ ميجابايت</span>
            {pickErr && <p className="ob-error" style={{ marginTop: 8 }}>{pickErr}</p>}
          </div>
        )}
        <input ref={input} type="file" accept="audio/*,.m4a,.mp3,.mp4" hidden onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ''; }} />
      </div>
    );
  }

  const sheikh = sheikhOf(c, sheikhId);
  const topicTitle = topicId === '__new' ? newTopic.trim() : topicOf(c, topicId)?.title ?? '';
  const n = Number(order) || 0;

  if (phase === 'done' && published) {
    return (
      <div className="up-done">
        <span className="up-done-badge"><Check size={40} strokeWidth={3} /></span>
        <h2 className="t-title">تم نشر المحاضرة</h2>
        <p className="t-body">الصوت متاح للطلاب الآن. أما التفريغ والخلاصة والخريطة الذهنية فتُضاف لاحقًا.</p>
        <div className="up-done-row a-soft-y10" style={{ ['--i' as string]: 2 }}>
          <PreviewRow title={published.title} topic={topicOf(c, published.topicId)?.title ?? topicTitle} n={published.order ?? 0} date={published.date} duration={published.duration} />
        </div>
        <Notice />
        <div className="up-done-actions">
          <button className="btn btn-primary" onClick={() => { haptic(); reset(); }}><Upload size={18} /> رفع محاضرة أخرى</button>
          <button className="btn btn-ghost" onClick={() => { reset(); onDone(); }}>عرض المحاضرات</button>
        </div>
      </div>
    );
  }

  const pct = up?.pct ?? 0;
  return (
    <div className="up-grid">
      {/* file + upload progress */}
      <div className={`up-file card a-soft-y10 ${up?.url ? 'is-ok' : ''} ${up?.err ? 'is-err' : ''}`} style={{ ['--i' as string]: 0 }}>
        <span className="up-file-ic">{up?.err ? <AlertCircle size={22} /> : up?.url ? <Check size={22} strokeWidth={2.6} /> : <FileAudio size={22} />}</span>
        <div className="up-file-t">
          <b>{up?.file.name}</b>
          <span className="t-small">
            {up?.err ? up.err : up?.url ? 'اكتمل الرفع' : `جارٍ الرفع… ${num(Math.round(pct * 100))}٪`}
            {' · '}
            {up ? mb(up.file.size) : ''}
            {duration >= 60 ? ` · ${fmtLong(duration)}` : ''}
          </span>
          <span className="up-bar" aria-hidden>
            <span className="bar-fill" style={{ ['--p' as string]: `${pct * 100}%` }} />
          </span>
        </div>
        {up?.err ? (
          <button className="icon-btn" aria-label="إعادة المحاولة" onClick={() => up && startUpload(up.file, up.id)}><RotateCw size={17} /></button>
        ) : (
          <button className="icon-btn" aria-label="إلغاء" onClick={discard}><X size={17} /></button>
        )}
      </div>

      {/* live preview */}
      <aside className="up-prev card a-soft-y10" style={{ ['--i' as string]: 1 }}>
        <p className="up-prev-h"><i className="up-live" /> معاينة مباشرة</p>
        <div className="up-prev-page">
          <div className="lc-art up-art">
            <PrevBg src={sheikh?.photo} />
            <div className="lc-art-tint" />
            <Calligraphy variant="corner" color="#fff" opacity={0.18} size="115%" />
            <div className="lc-art-text">
              <span className={`lc-art-topic ${topicTitle ? '' : 'is-ph'}`}>{topicTitle || 'اسم الكتاب أو السلسلة'}</span>
              {n ? <span className="lc-art-n">المجلس {num(n)}</span> : null}
            </div>
            <Avatar src={sheikh?.photo} size={44} ring style={{ position: 'absolute', insetInlineStart: 12, bottom: 12 }} />
          </div>
          <b className={`up-prev-title ${title.trim() ? '' : 'is-ph'}`}>{title.trim() || 'عنوان المحاضرة'}</b>
          <span className="lc-sheikh">الشيخ {sheikh?.name} · <span>{dateAr(date)}</span></span>
          <span className="up-prev-pill"><Pill tone="gold"><Loader2 size={11} className="spin" /> جارٍ إعداد التفريغ</Pill></span>
        </div>
        <p className="up-prev-sub">في قائمة المحاضرات</p>
        <PreviewRow title={title.trim() || 'عنوان المحاضرة'} topic={topicTitle} n={n} date={date} duration={duration} />
      </aside>

      {/* details */}
      <section className="up-form a-soft-y10" style={{ ['--i' as string]: 2 }}>
        <h2 className="t-head" style={{ margin: 0 }}>تفاصيل المحاضرة</h2>
        <label className="adm-field">
          <span className="up-label">العنوان <em>مطلوب</em><small className="t-num">{num(title.length)}/{num(MAX_TITLE)}</small></span>
          <input className="input" value={title} maxLength={MAX_TITLE} onChange={(e) => setTitle(e.target.value)} placeholder="مثال: المجلس الثاني — كتاب الطهارة" />
        </label>
        <div className="adm-field">
          <span>المحاضر</span>
          <div className="up-chips-wrap">
            <FadeScroll className="up-chips no-scrollbar" role="radiogroup">
              {c.sheikhs.map((s) => (
                <button key={s.id} role="radio" aria-checked={s.id === sheikhId} className="up-chip tap" onClick={() => { haptic(); setSheikhId(s.id); }}>
                  <Avatar src={s.photo} size={30} />
                  <span>الشيخ {s.name}</span>
                </button>
              ))}
            </FadeScroll>
            {/* arrows for a mouse without a wheel/trackpad; each shows only while there is more that way (data-fade-s/e) */}
            <button type="button" className="up-chips-arrow is-s tap" aria-label="المحاضرون السابقون" onClick={scrollChips(-1)}><ChevronRight size={20} /></button>
            <button type="button" className="up-chips-arrow is-e tap" aria-label="المزيد من المحاضرين" onClick={scrollChips(1)}><ChevronLeft size={20} /></button>
          </div>
        </div>
        <label className="adm-field">
          <span>الكتاب / السلسلة</span>
          <select className="input" value={topicId} onChange={(e) => setTopicId(e.target.value)}>
            {topics.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
            <option value="__new">+ كتاب أو سلسلة جديدة…</option>
          </select>
        </label>
        {topicId === '__new' && (
          <label className="adm-field">
            <span>اسم الكتاب أو السلسلة الجديدة</span>
            <input className="input" autoFocus value={newTopic} onChange={(e) => setNewTopic(e.target.value)} placeholder="مثال: شرح العقيدة الطحاوية" />
          </label>
        )}
        <div className="up-two">
          <label className="adm-field">
            <span>رقم المجلس</span>
            <input className="input" inputMode="numeric" value={order} onChange={(e) => { orderTouched.current = true; setOrder(e.target.value.replace(/[^\d]/g, '').slice(0, 4)); }} />
          </label>
          <label className="adm-field">
            <span>تاريخ المجلس</span>
            <input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
        </div>
      </section>

      <footer className="up-foot a-soft-y10" style={{ ['--i' as string]: 3 }}>
        <Notice />
        {err && <p className="ob-error">{err}</p>}
        <button className="btn btn-primary adm-submit" disabled={publishing || queued || !!up?.err} onClick={onPublish}>
          {publishing ? <><Loader2 size={18} className="spin" /> جارٍ النشر…</>
            : queued ? <><Loader2 size={18} className="spin" /> سيُنشر عند اكتمال الرفع ({num(Math.round(pct * 100))}٪)</>
            : <><Check size={18} /> نشر المحاضرة</>}
        </button>
        {queued && <button className="btn btn-text" onClick={() => setQueued(false)}>تراجع عن النشر التلقائي</button>}
      </footer>
    </div>
  );
}

/** same pre-blurred backdrop as the real lecture page (lib/blur.ts) */
function PrevBg({ src }: { src?: string }) {
  const [bg, setBg] = useState(() => peekBlur(src));
  useEffect(() => {
    setBg(peekBlur(src));
    if (!src || peekBlur(src)) return;
    let alive = true;
    makeBlur(src).then((v) => alive && setBg(v));
    return () => {
      alive = false;
    };
  }, [src]);
  if (!bg) return null;
  return <img src={bg === 'live' ? src : bg} alt="" className={`lc-art-bg ${bg === 'live' ? 'is-live' : 'is-late'}`} />;
}

function Notice() {
  return (
    <div className="up-note">
      <Hourglass size={18} />
      <p>
        تجهيز التفريغ والخلاصة والمحاور والخريطة الذهنية والاختبار يستغرق عادةً <b>٢٤ ساعة</b>، وقد يصل إلى <b>٣ أيام</b>. يظهر الصوت للطلاب فور النشر.
      </p>
    </div>
  );
}

function PreviewRow({ title, topic, n, date, duration }: { title: string; topic: string; n: number; date: string; duration: number }) {
  return (
    <div className="lr up-row" aria-hidden>
      <div className="lr-main">
        <span className="lr-art"><span className="lr-num">{num(n || 1)}</span></span>
        <span className="lr-text">
          <span className="lr-title">{title}</span>
          <span className="lr-meta">{topic || 'اسم الكتاب أو السلسلة'}</span>
          <span className="lr-meta2">
            <span className="new-badge">جديد</span>
            <Pill tone="gold"><Loader2 size={11} className="spin" /> جارٍ التفريغ</Pill>
            <span>{dateAr(date)}</span>
            {duration >= 60 ? <span className="lr-dur"><Clock size={12} /> {fmtLong(duration)}</span> : null}
          </span>
        </span>
      </div>
      <span className="lr-play"><Play size={18} fill="currentColor" style={{ transform: 'scaleX(-1)' }} /></span>
    </div>
  );
}
