import {
  Bookmark, BookmarkCheck, BookOpen, Check, CloudDownload, ExternalLink, FileText, GitBranch, Hourglass, ListTree, Loader2, Lock, NotebookPen,
  Pause, Play, Quote, RotateCcw, RotateCw, Search, Share2, Sparkles, Trash2, X,
} from 'lucide-react';
import { lazy, memo, Suspense, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { SpeedMenu } from '../components/SpeedMenu';
import { Scrubber } from '../components/Scrubber';
import { TopBar } from '../components/TopBar';
import { Avatar, Calligraphy, FadeScroll, Pill } from '../components/ui';
import { Pop, Swap, useExit, useFlipList, useGlide } from '../lib/anim';
import { lectureOf, loadContent, peekContent, playable, sheikhOf, topicOf, useCatalog } from '../lib/data';
import { makeBlur, peekBlur } from '../lib/blur';
import { useFlipFrom } from '../lib/flip';
import { dateAr, haptic, num, useDesktop, useGrow } from '../lib/hooks';
import { afterMotion, whenIdle } from '../lib/lazy';
import { addNote, download, removeDownload, removeNote, toggleSaved, useLib } from '../lib/library';
import { currentChapterIndex, fmt, load, playerStore, seekAndPlay, seekBy, setChapters, toggle, usePlayer } from '../lib/player';
import { push } from '../lib/router';
import type { Lecture, LectureContent, Segment } from '../types';
import './lecture.css';

// perf: the mind map (and Motion, which only it still uses here) is its own chunk — fetched on idle once a lecture
// that has a map is open, so it is ready before the «الخريطة» tab is pressed
const loadMindMap = () => import('../components/MindMap').then((m) => ({ default: m.MindMap }));
const MindMap = lazy(loadMindMap);

type Tab = 'summary' | 'chapters' | 'transcript' | 'map' | 'refs' | 'notes';
const TABS: { id: Tab; label: string; icon: typeof FileText }[] = [
  { id: 'summary', label: 'الخلاصة', icon: Sparkles },
  { id: 'chapters', label: 'المحاور', icon: ListTree },
  { id: 'transcript', label: 'النص', icon: FileText },
  { id: 'map', label: 'الخريطة', icon: GitBranch },
  { id: 'refs', label: 'الأدلة', icon: BookOpen },
  { id: 'notes', label: 'ملاحظاتي', icon: NotebookPen },
];

export function LectureScreen({ id, t }: { id: string; t?: number }) {
  const c = useCatalog();
  const l = lectureOf(c, id);
  const desktop = useDesktop();
  // content already in memory (opened before / pre-warmed on idle) → on screen from the very first frame, no skeleton
  const [content, setContent] = useState<LectureContent | null | undefined>(() => (l ? peekContent(l) : undefined));
  const shown = content;
  const [tab, setTab] = useState<Tab>('summary');
  const [scrolled, setScrolled] = useState(false);
  const art = useRef<HTMLDivElement>(null);
  useFlipFrom(`lecture:${id}`, art);
  const pill = useGlide<HTMLSpanElement>(tab, 's45-b15');

  useEffect(() => {
    if (!l) return;
    let alive = true;
    // perf: content that had to be fetched is put on screen once the page has finished sliding in (afterMotion) —
    // re-drawing the page in the middle of its own slide is what made the animation stutter
    loadContent(l).then((x) => alive && afterMotion(() => alive && setContent(x)));
    // load into player (paused) so the page is "live"; keep current lecture if already playing something else.
    // perf: also after the slide — attaching the audio + lock-screen metadata is not needed to draw the page, and
    // this effect runs inside the tap that opened it.
    let armed = false;
    const arm = () => {
      if (!alive || armed) return;
      armed = true;
      const cur = playerStore.get().lecture;
      if (playable(l) && (!cur || (!playerStore.get().playing && cur.id !== l.id))) load(l, c, { at: t });
      else if (t != null && cur?.id === l.id) seekAndPlay(t);
    };
    const cancel = afterMotion(arm);
    return () => {
      alive = false;
      cancel();
    };
  }, [l?.id, l?.contentVersion]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (content && playerStore.get().lecture?.id === id) setChapters(content.chapters);
    if (content?.mindmap) return whenIdle(() => void loadMindMap().catch(() => {}), 2500);
  }, [content, id]);

  if (!l) return <div className="scr"><TopBar title="المحاضرة غير موجودة" /></div>;
  const sheikh = sheikhOf(c, l.sheikhId);
  const topic = topicOf(c, l.topicId);

  const hero = (
    <div className="lc-hero">
      <div ref={art} className="lc-art">
        <BlurBg src={sheikh?.photo} />
        <div className="lc-art-tint" />
        <Calligraphy variant="corner" color="#fff" opacity={0.18} size="115%" />
        <div className="lc-art-text">
          <span className="lc-art-topic">{topic?.title}</span>
          {l.order ? <span className="lc-art-n">المجلس {num(l.order)}</span> : null}
        </div>
        <Avatar src={sheikh?.photo} size={56} ring hero style={{ position: 'absolute', insetInlineStart: 16, bottom: 16 }} />
      </div>
      <h1 className="t-title lc-title">{l.title}</h1>
      <button className="lc-sheikh" onClick={() => sheikh && push({ name: 'sheikh', id: sheikh.id })}>
        الشيخ {sheikh?.name} · <span>{dateAr(l.date)}</span>
      </button>
      {playable(l) ? <Controls l={l} content={content ?? null} /> : <Soon />}
    </div>
  );

  const body =
    shown === undefined ? (
      <div className="lc-loading">
        {[1, 2, 3].map((k) => (
          <div key={k} className="skeleton" style={{ height: 18, width: `${90 - k * 15}%`, marginBottom: 12 }} />
        ))}
      </div>
    ) : shown === null ? (
      <Processing l={l} />
    ) : (
      <>
        <div className="lc-tabs">
          <FadeScroll className="lc-tabs-in no-scrollbar" role="tablist">
            {TABS.map((x) => (
              <button
                key={x.id}
                role="tab"
                aria-selected={tab === x.id}
                className="lc-tab"
                onClick={(e) => {
                  haptic();
                  setTab(x.id);
                  e.currentTarget.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
                }}
              >
                {tab === x.id && <span ref={pill} className="lc-tab-bg" />}
                <x.icon size={16} />
                <span>{x.label}</span>
              </button>
            ))}
          </FadeScroll>
        </div>
        {/* old panel fades out, then the new one fades in (CSS, styles/anim.css) */}
        <Swap k={tab} className="lc-panel swap-fade" exitMs={180}>
          {tab === 'summary' && <Summary c={shown} onGo={setTab} />}
          {tab === 'chapters' && <Chapters c={shown} id={l.id} />}
          {tab === 'transcript' && <Transcript c={shown} id={l.id} />}
          {tab === 'map' &&
            (shown.mindmap ? (
              <Suspense fallback={<div className="skeleton" style={{ height: 240, borderRadius: 18 }} />}>
                <MindMap root={shown.mindmap} />
              </Suspense>
            ) : (
              <Empty text="لا توجد خريطة ذهنية بعد." />
            ))}
          {tab === 'refs' && <Refs c={shown} />}
          {tab === 'notes' && <Notes l={l} />}
        </Swap>
      </>
    );

  return (
    <div className="scr lc" onScroll={(e) => setScrolled((e.currentTarget as HTMLDivElement).scrollTop > 300)}>
      <TopBar title={l.title} showTitle={scrolled}  floating right={<HeaderActions l={l} />} />
      {desktop ? (
        <div className="lc-desk">
          <aside className="lc-side">{hero}</aside>
          <main className="lc-main">{body}</main>
        </div>
      ) : (
        <>
          {hero}
          <div className="lc-body">{body}</div>
        </>
      )}
    </div>
  );
}

/** The soft, blurred sheikh photo behind the lecture art — a tiny pre-blurred image (lib/blur.ts), not a live filter.
 *  (Also used by the upload screen's live preview, screens/AdminUpload.tsx.) */
export function BlurBg({ src }: { src?: string }) {
  const [bg, setBg] = useState(() => peekBlur(src));
  const late = useRef(!bg); // arrived after the page was drawn → fade it in (once the page has landed)
  useEffect(() => {
    if (!src || peekBlur(src)) return;
    let alive = true;
    let cancel = () => {};
    makeBlur(src).then((v) => alive && (cancel = afterMotion(() => alive && setBg(v))));
    return () => {
      alive = false;
      cancel();
    };
  }, [src]);
  if (!bg) return null;
  if (bg === 'live') return <img src={src} alt="" className="lc-art-bg is-live" />;
  return <img src={bg} alt="" className={`lc-art-bg ${late.current ? 'is-late' : ''}`} />;
}

function HeaderActions({ l }: { l: Lecture }) {
  const saved = useLib((s) => s.saved.includes(l.id));
  return (
    <>
      <button className="icon-btn" aria-label={saved ? 'إزالة من المحفوظات' : 'حفظ'} onClick={() => { haptic(); toggleSaved(l.id); }}>
        {saved ? <BookmarkCheck size={19} color="var(--gold-ink)" /> : <Bookmark size={19} />}
      </button>
      <button
        className="icon-btn"
        aria-label="مشاركة"
        onClick={async () => {
          const url = location.href.split('?')[0];
          try {
            if (navigator.share) await navigator.share({ title: l.title, url });
            else await navigator.clipboard.writeText(url);
          } catch {
            /* cancelled */
          }
        }}
      >
        <Share2 size={18} />
      </button>
    </>
  );
}

function Controls({ l, content }: { l: Lecture; content: LectureContent | null }) {
  const c = useCatalog();
  const isCur = usePlayer((s) => s.lecture?.id === l.id);
  const playing = usePlayer((s) => isCur && s.playing);
  const loading = usePlayer((s) => isCur && s.loading && s.playing);
  const error = usePlayer((s) => (isCur ? s.error : null));
  const downloaded = useLib((s) => s.downloaded.includes(l.id));
  const [dl, setDl] = useState<number | null>(null);
  const ensure = () => {
    if (!isCur) load(l, c);
  };
  return (
    <div className="lc-ctl">
      <Scrubber chapters={content?.chapters} active={isCur} total={l.duration} />
      <div className="lc-ctl-row">
        <SpeedMenu icon />
        <button className="lc-skip" onClick={() => { ensure(); seekBy(-15); }} aria-label="رجوع ١٥ ثانية">
          <RotateCw size={26} />
          <span>١٥</span>
        </button>
        <button
          className="lc-play tap"
          onClick={() => {
            haptic(10);
            if (!isCur) load(l, c, { autoplay: true });
            else toggle();
          }}
          aria-label={playing ? 'إيقاف مؤقت' : 'تشغيل'}
        >
          <Pop k={playing ? 'pa' : 'pl'} className="lc-ic">
            {loading ? <Loader2 size={30} className="spin" /> : playing ? <Pause size={30} fill="currentColor" /> : <Play size={30} fill="currentColor" style={{ transform: 'scaleX(-1)' }} />}
          </Pop>
        </button>
        <button className="lc-skip" onClick={() => { ensure(); seekBy(30); }} aria-label="تقديم ٣٠ ثانية">
          <RotateCcw size={26} />
          <span>٣٠</span>
        </button>
        <button
          className="lc-small"
          aria-label={downloaded ? 'حذف التنزيل' : 'تنزيل للاستماع دون اتصال'}
          onClick={async () => {
            if (!l.audio) return;
            haptic();
            if (downloaded) return removeDownload(l.id, l.audio);
            setDl(0);
            try {
              await download(l.id, l.audio, setDl);
            } catch {
              /* offline */
            }
            setDl(null);
          }}
        >
          {dl != null ? <span className="t-num">{num(Math.round(dl * 100))}٪</span> : downloaded ? <Check size={17} color="var(--ok)" /> : <CloudDownload size={17} />}
        </button>
      </div>
      {content && <NowChapter c={content} active={isCur} />}
      {error && <p className="lc-err">{error}</p>}
    </div>
  );
}

function NowChapter({ c, active }: { c: LectureContent; active: boolean }) {
  const i = usePlayer((s) => (active ? currentChapterIndex(s.time) : -1));
  const ch = c.chapters[i];
  return (
    <Swap k={ch ? i : null} as="p" className="lc-now swap-now" exitMs={220}>
      <span className="lc-now-dot" /> {ch?.title}
    </Swap>
  );
}

function Soon() {
  return (
    <div className="lc-soon card">
      <Lock size={20} />
      <div>
        <b>تُرفع قريبًا</b>
        <p className="t-small" style={{ margin: 0 }}>سيُتاح التسجيل الصوتي والتفريغ فور رفع المجلس.</p>
      </div>
    </div>
  );
}

function Processing({ l }: { l: Lecture }) {
  if (l.status === 'placeholder') return <Empty text="لا يوجد محتوى لهذا المجلس بعد." />;
  return (
    <div className="lc-proc card">
      <span className="lc-hg">
        <Hourglass size={26} />
      </span>
      <div>
        <b>جارٍ إعداد مواد المجلس</b>
        <p className="t-small" style={{ margin: '4px 0 0' }}>التفريغ والمحاور والخريطة الذهنية والأدلة تُضاف قريبًا. يمكنك الاستماع الآن.</p>
      </div>
    </div>
  );
}

function Empty({ text }: { text: string }) {
  return <p className="t-body" style={{ textAlign: 'center', padding: '28px 0' }}>{text}</p>;
}

// ——— panels ———
function Summary({ c, onGo }: { c: LectureContent; onGo: (t: Tab) => void }) {
  // perf: the summary card is what you see when the page opens; the long parts under it mount right after
  const rest = useGrow(2, 1) > 1;
  return (
    <div className="lc-sum">
      <div className="card lc-sum-card">
        <p className="lc-kicker"><Sparkles size={14} /> خلاصة المجلس</p>
        <p className="lc-sum-text">{c.summary}</p>
      </div>
      {rest && c.keyPoints.length > 0 && (
        <div className="card lc-sum-card">
          <p className="lc-kicker">أهم الفوائد</p>
          <ol className="lc-points">
            {c.keyPoints.map((p, i) => (
              <li key={i} className="a-soft-x10" style={{ ['--i' as string]: i, ['--step' as string]: '40ms' } as CSSProperties}>
                <span className="lc-pt-n">{num(i + 1)}</span>
                <span>{p}</span>
              </li>
            ))}
          </ol>
        </div>
      )}
      {rest && c.glossary.length > 0 && (
        <div className="card lc-sum-card">
          <p className="lc-kicker">مصطلحات المجلس</p>
          <dl className="lc-gloss">
            {c.glossary.map((g) => (
              <div key={g.term}>
                <dt>{g.term}</dt>
                <dd>{g.meaning}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}
      {rest && c.quiz.length > 0 && <Quiz c={c} />}
      <div className="lc-jump">
        <button className="chip" onClick={() => onGo('map')}><GitBranch size={15} /> الخريطة الذهنية</button>
        <button className="chip" onClick={() => onGo('transcript')}><FileText size={15} /> النص الكامل</button>
      </div>
    </div>
  );
}

function Quiz({ c }: { c: LectureContent }) {
  const [ans, setAns] = useState<Record<number, number>>({});
  const score = Object.entries(ans).filter(([i, a]) => c.quiz[+i].answer === a).length;
  const done = Object.keys(ans).length === c.quiz.length;
  return (
    <div className="card lc-sum-card">
      <p className="lc-kicker">اختبر فهمك {done && <Pill tone={score === c.quiz.length ? 'ok' : 'gold'}>{num(score)} / {num(c.quiz.length)}</Pill>}</p>
      <div className="lc-quiz">
        {c.quiz.map((q, i) => (
          <div key={i} className="lc-q">
            <p className="lc-q-t">{num(i + 1)}. {q.q}</p>
            <div className="lc-q-opts">
              {q.options.map((o, k) => {
                const picked = ans[i] === k;
                const show = ans[i] != null;
                const state = show ? (k === q.answer ? 'ok' : picked ? 'bad' : '') : '';
                return (
                  <button
                    key={k}
                    className={`lc-q-o ${state}`}
                    disabled={show}
                    onClick={() => { haptic(state ? 8 : 12); setAns((a) => ({ ...a, [i]: k })); }}
                  >
                    {o}
                    {show && k === q.answer && <Check size={16} />}
                  </button>
                );
              })}
            </div>
            {ans[i] != null && q.explain && <p className="t-small lc-q-x"><span>{q.explain}</span></p>}
          </div>
        ))}
      </div>
    </div>
  );
}

function Chapters({ c, id }: { c: LectureContent; id: string }) {
  const active = usePlayer((s) => (s.lecture?.id === id ? currentChapterIndex(s.time) : -1));
  return (
    <ol className="lc-chap">
      {c.chapters.map((ch, i) => (
        <li key={i}>
          <button className={`lc-chap-b ${i === active ? 'is-on' : ''}`} onClick={() => { haptic(); seekAndPlay(ch.start); }}>
            <span className="lc-chap-t t-num">{fmt(ch.start)}</span>
            <span className="lc-chap-body">
              <span className="lc-chap-title">{ch.title}</span>
              {ch.summary && <span className="t-small lc-chap-sum">{ch.summary}</span>}
            </span>
            {i === active && <span className="lc-eq" aria-hidden><i /><i /><i /></span>}
          </button>
        </li>
      ))}
    </ol>
  );
}

const Seg = memo(function Seg({ s, on, q }: { s: Segment; on: boolean; q: string }) {
  const text = q ? hl(s.text, q) : s.text;
  if (s.kind === 'quran')
    return (
      <span className={`seg seg-q ${on ? 'is-on' : ''}`} data-t={s.start} onClick={() => seekAndPlay(s.start)}>
        <span className="seg-q-text">﴿{text}﴾</span>
        {s.ref && <a className="seg-ref" href={s.url} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>[{s.ref}]</a>}{' '}
      </span>
    );
  if (s.kind === 'hadith')
    return (
      <span className={`seg seg-h ${on ? 'is-on' : ''}`} data-t={s.start} onClick={() => seekAndPlay(s.start)}>
        «{text}»
        {s.ref && <a className="seg-ref" href={s.url} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>[{s.ref}]</a>}{' '}
      </span>
    );
  return (
    <span className={`seg ${on ? 'is-on' : ''}`} data-t={s.start} onClick={() => seekAndPlay(s.start)}>
      {text}{' '}
    </span>
  );
});

function hl(text: string, q: string) {
  const i = text.indexOf(q);
  if (i < 0) return text;
  return (
    <>
      {text.slice(0, i)}
      <mark>{text.slice(i, i + q.length)}</mark>
      {text.slice(i + q.length)}
    </>
  ) as unknown as string;
}

/** last segment that has started by `t` (segments are in time order) — binary search */
function segAt(tr: Segment[], t: number) {
  let lo = 0, hi = tr.length - 1, k = -1;
  while (lo <= hi) {
    const m = (lo + hi) >> 1;
    if (tr[m].start <= t) (k = m), (lo = m + 1);
    else hi = m - 1;
  }
  return k;
}

function Transcript({ c, id }: { c: LectureContent; id: string }) {
  // perf: subscribe to the active segment index, not the raw time → re-renders when the highlight moves
  // (every few seconds), not on every 250 ms audio tick
  const sorted = useMemo(() => c.transcript.every((s, i) => !i || c.transcript[i - 1].start <= s.start), [c]);
  const activeIdx = usePlayer((s) => {
    if (s.lecture?.id !== id) return -1;
    if (sorted) return segAt(c.transcript, s.time);
    let k = -1;
    for (let i = 0; i < c.transcript.length; i++) if (c.transcript[i].start <= s.time) k = i;
    return k;
  });
  const live = usePlayer((s) => s.lecture?.id === id);
  const [q, setQ] = useState('');
  const [follow, setFollow] = useState(true);
  const box = useRef<HTMLDivElement>(null);
  const groups = useMemo(() => {
    const ch = [...c.chapters].sort((a, b) => a.start - b.start);
    const g: { title?: string; segs: { s: Segment; i: number }[] }[] = [];
    let ci = -1;
    c.transcript.forEach((s, i) => {
      while (ci + 1 < ch.length && ch[ci + 1].start <= s.start + 0.5) {
        ci++;
        g.push({ title: ch[ci].title, segs: [] });
      }
      if (!g.length) g.push({ segs: [] });
      g[g.length - 1].segs.push({ s, i });
    });
    return g;
  }, [c]);
  const hits = q.trim() ? c.transcript.filter((s) => s.text.includes(q.trim())).length : 0;
  // perf: the first chapters now, the rest of the (long) text right after → the tab switches on the same frame
  const shownGroups = useGrow(groups.length, 2, 3);
  const followBtn = useExit(!follow && live, 200);

  useEffect(() => {
    if (!follow || activeIdx < 0 || q) return;
    const el = box.current?.querySelector('.seg.is-on') as HTMLElement | null;
    el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [activeIdx, follow, q]);

  return (
    <div className="lc-tr">
      <div className="lc-search">
        <Search size={17} />
        <input placeholder="ابحث في نص المحاضرة" value={q} onChange={(e) => setQ(e.target.value)} />
        {q && <span className="t-small">{num(hits)}</span>}
        {q && <button onClick={() => setQ('')} aria-label="مسح"><X size={16} /></button>}
      </div>
      <div ref={box} className="lc-tr-body" onWheel={() => setFollow(false)} onTouchMove={() => setFollow(false)}>
        {groups.slice(0, shownGroups).map((g, gi) => (
          <section key={gi} className="lc-tr-sec">
            {g.title && <h3 className="lc-tr-h">{g.title}</h3>}
            <p className="lc-tr-p">
              {g.segs.map(({ s, i }) => (
                  <Seg key={i} s={s} on={i === activeIdx} q={q.trim()} />
                ))}
            </p>
          </section>
        ))}
      </div>
      {followBtn.mounted && (
        <button className={`lc-follow btn btn-primary ${followBtn.leaving ? 'is-leaving' : ''}`} onClick={() => setFollow(true)}>
          العودة إلى الموضع الحالي
        </button>
      )}
      <p className="t-small lc-tr-note">التفريغ آلي ومُراجَع؛ الآيات منقولة من المصحف، والأحاديث موثقة بمصادرها. اضغط أي جملة للانتقال إليها.</p>
    </div>
  );
}

function Refs({ c }: { c: LectureContent }) {
  if (!c.references.length) return <Empty text="لا توجد أدلة مذكورة." />;
  return (
    <div className="lc-refs">
      {c.references.map((r, i) => (
        <div key={i} className={`card lc-ref lc-ref-${r.kind} ${i < 10 ? 'a-soft-y8' : ''}`} style={{ ['--i' as string]: i, ['--step' as string]: '30ms' } as CSSProperties}>
          <div className="lc-ref-top">
            <Pill tone={r.kind === 'quran' ? 'blue' : r.kind === 'hadith' ? 'gold' : 'gray'}>
              {r.kind === 'quran' ? 'آية' : r.kind === 'hadith' ? 'حديث' : 'كتاب'}
            </Pill>
            <span className="t-small">{r.source}</span>
            {r.start != null && (
              <button className="lc-ref-t t-num" onClick={() => seekAndPlay(r.start!)}>
                <Play size={11} fill="currentColor" style={{ transform: 'scaleX(-1)' }} /> {fmt(r.start)}
              </button>
            )}
          </div>
          <p className={r.kind === 'quran' ? 'lc-ref-q' : 'lc-ref-text'}>
            {r.kind === 'quran' ? `﴿${r.text}﴾` : r.kind === 'hadith' ? <><Quote size={14} style={{ opacity: 0.4 }} /> {r.text}</> : r.text}
          </p>
          {r.url && (
            <a className="lc-ref-link" href={r.url} target="_blank" rel="noreferrer">
              المصدر <ExternalLink size={13} />
            </a>
          )}
        </div>
      ))}
    </div>
  );
}

function Notes({ l }: { l: Lecture }) {
  // select the stable array, derive in useMemo (a fresh array from the selector would loop useSyncExternalStore)
  const allNotes = useLib((s) => s.notes);
  const notes = useMemo(() => allNotes.filter((n) => n.lectureId === l.id).sort((a, b) => a.t - b.t), [allNotes, l.id]);
  const [text, setText] = useState('');
  const isCur = usePlayer((s) => s.lecture?.id === l.id);
  // notes glide up when one is deleted; the deleted one slides away (lib/anim.tsx + .lc-note.is-ghost)
  const box = useRef<HTMLDivElement>(null);
  useFlipList(box, notes.map((n) => n.id).join());
  return (
    <div ref={box} className="lc-notes">
      <div className="card lc-note-new">
        <textarea className="input" placeholder="اكتب فائدة أو سؤالًا… تُحفظ مع الوقت الحالي في المحاضرة" value={text} onChange={(e) => setText(e.target.value)} />
        <button
          className="btn btn-primary"
          disabled={!text.trim()}
          onClick={() => {
            haptic(10);
            addNote(l.id, isCur ? playerStore.get().time : 0, text.trim());
            setText('');
          }}
        >
          حفظ عند {fmt(isCur ? playerStore.get().time : 0)}
        </button>
      </div>
      {notes.map((n) => (
        <div key={n.id} data-fid={n.id} className="card lc-note a-soft-s96">
          <button className="lc-ref-t t-num" onClick={() => seekAndPlay(n.t)}>
            <Play size={11} fill="currentColor" style={{ transform: 'scaleX(-1)' }} /> {fmt(n.t)}
          </button>
          <p>{n.text}</p>
          <button className="lc-note-del" onClick={() => removeNote(n.id)} aria-label="حذف">
            <Trash2 size={15} />
          </button>
        </div>
      ))}
      {!notes.length && <p className="t-small" style={{ textAlign: 'center' }}>ملاحظاتك محفوظة على هذا الجهاز فقط.</p>}
    </div>
  );
}
