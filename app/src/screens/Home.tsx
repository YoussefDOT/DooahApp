import { BookOpenCheck, ChevronLeft, Clock3, Headphones, Library, Pause, Play, Users } from 'lucide-react';
import { memo, useMemo, type CSSProperties } from 'react';
import { CourseCard, Highlights, LectureRow, SheikhRow, SpecialCard } from '../components/Lists';
import { PrayerCard } from '../components/PrayerCard';
import { Avatar, Calligraphy, Logo, Ring } from '../components/ui';
import { useAuth } from '../lib/auth';
import { byDateDesc, courses, featured, lectureOf, playable, sheikhOf, specials, useCatalog } from '../lib/data';
import { haptic, num, useDesktop } from '../lib/hooks';
import { fmt, load, progressStore, toggle, usePlayer } from '../lib/player';
import type { Lecture } from '../types';
import { push, switchTab } from '../lib/router';
import { useStore } from '../lib/store';
import './screens.css';
import './home-desk.css';


export function Home() {
  const desktop = useDesktop();
  return desktop ? <DeskHome /> : <MobileHome />;
}

function useContinue() {
  const c = useCatalog();
  const progress = useStore(progressStore, (s) => s.map);
  return useMemo(
    () =>
      Object.entries(progress)
        .filter(([, p]) => p.d && p.t / p.d < 0.97 && p.t > 10)
        .sort((a, b) => b[1].at - a[1].at)
        .map(([id, p]) => ({ l: lectureOf(c, id)!, p }))
        .filter((x) => x.l)
        .slice(0, 6),
    [progress, c],
  );
}

const ar = num;

/** Desktop home: calligraphy wave hero, course grid, then «المحاضرون» + «تابع الاستماع» side by side. */
const DeskHome = memo(function DeskHome() {
  const c = useCatalog();
  const user = useAuth((s) => s.user);
  const picks = useMemo(() => featured(c), [c]);
  const plans = useMemo(() => courses(c), [c]);
  const special = useMemo(() => specials(c), [c]);
  const latest = useMemo(() => [...c.lectures].sort((a, b) => Number(playable(b)) - Number(playable(a)) || byDateDesc(a, b)).slice(0, 8), [c]);
  const cont = useContinue();
  const fresh = latest.find(playable);
  return (
    <div className="scr home hd">
      <HeroWave />
      <div className="hd-wrap">
        <header className="hd-hello">
          <span>السلام عليكم</span>
          <h1>{user?.name?.split(' ')[0] ?? 'طالب العلم'}</h1>
          <HelloStats />
        </header>

        {plans.map((p) => (
          <section key={p.title} className="hd-sec" aria-label={p.title}>
            <div className="hd-title">
              <h2>{p.title}</h2>
              <span>
                {ar(p.topics.length)} مواد · {ar(c.lectures.filter((l) => p.topics.some((t) => t.id === l.topicId)).length)} درس
              </span>
            </div>
            <div className="hd-courses" role="list">
              {p.topics.map((t, i) => (
                <CourseCard key={t.id} t={t} i={i} desk />
              ))}
            </div>
          </section>
        ))}

        {special.length > 0 && (
          <section className="hd-sec" aria-label="محاضرات مميزة">
            <div className="hd-title">
              <h2>محاضرات مميزة</h2>
              <span>{ar(special.length)} محاضرة</span>
            </div>
            <div className="hd-courses spc-grid" role="list">
              {special.map((l, i) => (
                <SpecialCard key={l.id} l={l} i={i} desk />
              ))}
            </div>
          </section>
        )}

        <div className="hd-duo">
          <section className="hd-panel" aria-label="المحاضرون">
            <div className="hd-panel-h">
              <Users size={20} />
              <h2>المحاضرون</h2>
              <span>{ar(c.sheikhs.length)}</span>
            </div>
            <SheikhRow sheikhs={c.sheikhs} size={84} />
          </section>
          <section className="hd-panel" aria-label="تابع الاستماع">
            <div className="hd-panel-h">
              <Headphones size={20} />
              <h2>تابع الاستماع</h2>
            </div>
            {cont.length ? (
              <div className="hd-cont">
                {cont.slice(0, 3).map(({ l, p }) => (
                  <ContinueItem key={l.id} l={l} t={p.t} d={p.d} />
                ))}
              </div>
            ) : (
              <div className="hd-empty">
                <p>لم تبدأ الاستماع بعد. ما تسمعه سيظهر هنا لتكمل من حيث توقفت.</p>
                {fresh && (
                  <button
                    className="btn btn-primary hd-empty-btn"
                    onClick={() => {
                      load(fresh, c, { autoplay: true });
                      push({ name: 'lecture', id: fresh.id });
                    }}
                  >
                    <Play size={16} fill="currentColor" style={{ transform: 'scaleX(-1)' }} /> استمع لأحدث درس
                  </button>
                )}
              </div>
            )}
          </section>
        </div>

        {picks.length > 0 && (
          <section className="hd-sec">
            <div className="hd-title">
              <h2>مختارات</h2>
              <span>اختيار الإدارة</span>
            </div>
            <Highlights lectures={picks} />
          </section>
        )}

        <section className="hd-sec">
          <div className="hd-title">
            <h2>أحدث المحاضرات</h2>
            <button className="home-all" onClick={() => switchTab({ name: 'library' })}>
              الكل <ChevronLeft size={14} />
            </button>
          </div>
          <div className="lst lst-grid">
            {latest.map((l) => (
              <LectureRow key={l.id} l={l} showSheikh />
            ))}
          </div>
        </section>
        <footer className="home-foot">
          <Logo size={28} />
          <span>جمعية الدعاة الخيرية</span>
        </footer>
      </div>
    </div>
  );
});

/** Under the greeting: the student's own listening numbers, or (before they start) what the library holds. */
function HelloStats() {
  const c = useCatalog();
  const progress = useStore(progressStore, (s) => s.map);
  const s = useMemo(() => {
    const ids = new Set(c.lectures.map((l) => l.id));
    const mine = Object.entries(progress).filter(([id, p]) => ids.has(id) && p.d);
    const secs = mine.reduce((a, [, p]) => a + Math.min(p.t, p.d), 0);
    const done = mine.filter(([, p]) => p.t / p.d >= 0.97).length;
    const going = mine.filter(([, p]) => p.t > 10 && p.t / p.d < 0.97).length;
    const total = c.lectures.reduce((a, l) => a + (l.duration || 0), 0);
    return { secs, done, going, total, started: mine.some(([, p]) => p.t > 10) };
  }, [c, progress]);
  const hrs = (sec: number) => {
    const m = Math.round(sec / 60);
    return m < 60 ? { v: ar(m), u: 'دقيقة' } : { v: (m / 60).toLocaleString('ar-EG', { maximumFractionDigits: 1 }), u: 'ساعة' };
  };
  const items = s.started
    ? [
        { icon: Clock3, ...hrs(s.secs), l: 'استماعك' },
        { icon: BookOpenCheck, v: ar(s.done), u: 'درس', l: 'أتممتها' },
        { icon: Headphones, v: ar(s.going), u: 'درس', l: 'قيد الاستماع' },
        { icon: Library, v: ar(c.lectures.length), u: 'محاضرة', l: 'في المكتبة' },
      ]
    : [
        { icon: Library, v: ar(c.lectures.length), u: 'محاضرة', l: 'في المكتبة' },
        { icon: Clock3, ...hrs(s.total), l: 'من العلم' },
        { icon: Users, v: ar(c.sheikhs.length), u: 'محاضرين', l: 'نخبة من' },
        { icon: BookOpenCheck, v: ar(c.topics.length), u: 'مادة', l: 'منهجية' },
      ];
  return (
    <>
      <p className="hd-sub">{s.started ? 'واصل رحلتك في طلب العلم — هذه حصيلتك حتى الآن.' : 'ابدأ رحلتك في طلب العلم: دروس منهجية مع تفريغ ومحاور وخرائط ذهنية.'}</p>
      <ul className="hd-stats">
        {items.map((it, i) => (
          <li key={it.l} className="a-stat" style={{ ['--i' as string]: i } as CSSProperties}>
            <it.icon size={17} />
            <span>
              <em>
                <b className="t-num">{it.v}</b> {it.u}
              </em>
              <small>{it.l}</small>
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}

/** Blue wave sweeping in from the top inline-end corner, filled with calligraphy, edged in gold. */
function HeroWave() {
  const edge = 'M0.64,0 C0.55,0.38 0.36,0.5 0.18,0.62 C0.09,0.68 0.03,0.8 0,1';
  return (
    <div className="hd-hero" aria-hidden>
      <svg width="0" height="0" style={{ position: 'absolute' }}>
        <defs>
          <clipPath id="hd-clip" clipPathUnits="objectBoundingBox">
            <path d={`M0,0 L0.64,0 C0.55,0.38 0.36,0.5 0.18,0.62 C0.09,0.68 0.03,0.8 0,1 Z`} />
          </clipPath>
          <clipPath id="hd-clip2" clipPathUnits="objectBoundingBox">
            <path d={`M0,0 L0.72,0 C0.62,0.46 0.42,0.6 0.22,0.72 C0.11,0.79 0.04,0.9 0,1 Z`} />
          </clipPath>
        </defs>
      </svg>
      <div className="hd-wave2" />
      <div className="hd-wave">
        {/* same endless marquee as the profile banner, tiles sized to the hero */}
        <Calligraphy variant="loop" color="#fff" opacity={0.2} style={{ ['--tile-w' as string]: '520px', ['--loop-dur' as string]: '40s' }} />
        <div className="hd-shine" />
      </div>
      <svg className="hd-edge" viewBox="0 0 1 1" preserveAspectRatio="none">
        <path d={edge} />
      </svg>
    </div>
  );
}

function ContinueItem({ l, t, d }: { l: Lecture; t: number; d: number }) {
  const c = useCatalog();
  const sh = sheikhOf(c, l.sheikhId);
  const isPlaying = usePlayer((s) => s.lecture?.id === l.id && s.playing);
  const isCur = usePlayer((s) => s.lecture?.id === l.id);
  return (
    <div className="hc">
      <button className="hc-main" onClick={() => push({ name: 'lecture', id: l.id })}>
        <span className="hc-art">
          <Calligraphy variant="corner" color="#fff" opacity={0.3} size="180%" />
          <Avatar src={sh?.photo} size={30} style={{ position: 'relative' }} />
        </span>
        <span className="hc-text">
          <b>{l.title}</b>
          <span>الشيخ {sh?.name}</span>
          <span className="hc-prog">
            <span className="hc-bar">
              <span style={{ width: `${Math.min(100, (t / d) * 100)}%` }} />
            </span>
            <bdi className="t-num">{fmt(t)} / {fmt(d)}</bdi>
          </span>
        </span>
      </button>
      <button
        className={`hc-play ${isCur ? 'is-cur' : ''}`}
        aria-label={isPlaying ? 'إيقاف مؤقت' : 'متابعة الاستماع'}
        onClick={() => (isCur ? toggle() : load(l, c, { autoplay: true }))}
      >
        {isPlaying ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" style={{ transform: 'scaleX(-1)' }} />}
      </button>
    </div>
  );
}

function MobileHome() {
  const c = useCatalog();
  const user = useAuth((s) => s.user);
  const desktop = useDesktop();
  const picks = useMemo(() => featured(c), [c]);
  const plans = useMemo(() => courses(c), [c]);
  const special = useMemo(() => specials(c), [c]);
  const latest = useMemo(() => [...c.lectures].sort((a, b) => Number(playable(b)) - Number(playable(a)) || byDateDesc(a, b)).slice(0, 8), [c]);
  const cont = useContinue();

  return (
    <div className="scr home">
      <header className="home-head">
        {!desktop && <Logo size={38} />}
        <div className="home-hello">
          <span className="t-small">السلام عليكم</span>
          <span className="t-head">{user?.name?.split(' ')[0] ?? 'طالب العلم'}</span>
        </div>
        {!desktop && (
          <button className="home-me" onClick={() => switchTab({ name: 'account' })} aria-label="حسابي">
            <Avatar src={user?.photo} size={40} />
          </button>
        )}
      </header>

      <PrayerCard wide={desktop} />

      {plans.map((p) => (
        <section key={p.title} aria-label={p.title}>
          <div className="section-title">
            <h2>{p.title}</h2>
            <span className="t-small">
              {num(p.topics.length)} مواد · {num(c.lectures.filter((l) => p.topics.some((t) => t.id === l.topicId)).length)} درس
            </span>
          </div>
          <div className="cc-row no-scrollbar" role="list">
            {p.topics.map((t, i) => (
              <CourseCard key={t.id} t={t} i={i} />
            ))}
          </div>
        </section>
      ))}

      {special.length > 0 && (
        <section aria-label="محاضرات مميزة">
          <div className="section-title">
            <h2>محاضرات مميزة</h2>
            <span className="t-small">{num(special.length)} محاضرة</span>
          </div>
          <div className="cc-row spc-row no-scrollbar" role="list">
            {special.map((l, i) => (
              <SpecialCard key={l.id} l={l} i={i} />
            ))}
          </div>
        </section>
      )}

      {picks.length > 0 && (
        <>
          <div className="section-title">
            <h2>مختارات</h2>
            <span className="t-small">اختيار الإدارة</span>
          </div>
          <Highlights lectures={picks} />
        </>
      )}

      <div className="section-title">
        <h2>المحاضرون</h2>
        <span className="t-small">{num(c.sheikhs.length)} محاضرين</span>
      </div>
      <SheikhRow sheikhs={c.sheikhs} size={desktop ? 96 : 76} />

      {cont.length > 0 && (
        <>
          <div className="section-title">
            <h2>تابع الاستماع</h2>
          </div>
          <div className="cont no-scrollbar">
            {cont.map(({ l, p }, i) => {
              const sh = sheikhOf(c, l!.sheikhId);
              return (
                <button
                  key={l!.id}
                  className="cont-card tap a-cont"
                  style={{ ['--i' as string]: i } as CSSProperties}
                  onClick={() => {
                    haptic();
                    load(l!, c, { autoplay: true });
                    push({ name: 'lecture', id: l!.id });
                  }}
                >
                  <Calligraphy variant="corner" color="#fff" opacity={0.14} size="190%" />
                  <span className="cont-top">
                    <Avatar src={sh?.photo} size={36} />
                    <span className="cont-ring">
                      <Ring value={p.t / p.d} size={36} stroke={3} />
                      <Play size={14} fill="#fff" style={{ position: 'absolute', transform: 'scaleX(-1)' }} />
                    </span>
                  </span>
                  <span className="cont-title">{l!.title}</span>
                  <span className="cont-meta t-num">
                    متبقٍ {fmt(p.d - p.t)} · الشيخ {sh?.name}
                  </span>
                </button>
              );
            })}
          </div>
        </>
      )}

      <div className="section-title">
        <h2>أحدث المحاضرات</h2>
        <button className="t-small home-all" onClick={() => switchTab({ name: 'library' })}>
          الكل <ChevronLeft size={14} />
        </button>
      </div>
      <div className={`lst ${desktop ? 'lst-grid' : ''}`}>
        {latest.map((l) => (
          <LectureRow key={l.id} l={l} showSheikh />
        ))}
      </div>
      <footer className="home-foot">
        <Logo size={28} />
        <span>جمعية الدعاة الخيرية</span>
      </footer>
    </div>
  );
}
