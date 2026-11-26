import { BookOpen, Clock, Layers, Lock, Pause, Pin, Play, Sparkles } from 'lucide-react';
import { memo, useRef, useState, type CSSProperties } from 'react';
import { isNew, playable, sheikhOf, topicOf, topicProgress, useCatalog } from '../lib/data';
import { captureRect } from '../lib/flip';
import { dateAr, haptic, num } from '../lib/hooks';
import { fmtLong, load, progressStore, toggle, usePlayer, useProgress } from '../lib/player';
import { useStore } from '../lib/store';
import { push } from '../lib/router';
import type { Lecture, Sheikh, Topic } from '../types';
import { Avatar, Pill, Ring, Spinner } from './ui';
import './lists.css';

/** stagger index for the CSS entrance animations (styles/anim.css) */
const idx = (i: number, extra?: CSSProperties) => ({ ['--i' as string]: i, ...extra }) as CSSProperties;

export function SheikhRow({ sheikhs, size = 76 }: { sheikhs: Sheikh[]; size?: number }) {
  return (
    <div className="sr no-scrollbar" role="list">
      {sheikhs.map((s, i) => (
        <SheikhBubble key={s.id} s={s} i={i} size={size} />
      ))}
    </div>
  );
}

function SheikhBubble({ s, i, size }: { s: Sheikh; i: number; size: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  return (
    <button
      role="listitem"
      className="sr-item tap a-bubble"
      style={idx(i)}
      onClick={() => {
        haptic();
        captureRect(`sheikh:${s.id}`, ref.current);
        push({ name: 'sheikh', id: s.id });
      }}
    >
      <span ref={ref} className="sr-ring" data-flip={`sheikh:${s.id}`}>
        <Avatar src={s.photo} size={size} alt={s.name} />
      </span>
      <span className="sr-name">
        <small>الشيخ</small>
        {s.name}
      </span>
    </button>
  );
}

/** One lecture in a list. `enter` = play the rise-in entrance (rows below the first screenful pass false: nobody
 *  sees them arrive, so they shouldn't cost an animation layer each). Memoised: a list re-render touches no row. */
export const LectureRow = memo(function LectureRow({ l, index, showSheikh = false, hideTopic = false, enter = true }: { l: Lecture; index?: number; showSheikh?: boolean; hideTopic?: boolean; enter?: boolean }) {
  const c = useCatalog();
  const sheikh = sheikhOf(c, l.sheikhId);
  const topic = topicOf(c, l.topicId);
  const prog = useProgress(l.id);
  const isCur = usePlayer((s) => s.lecture?.id === l.id);
  const isPlaying = usePlayer((s) => s.lecture?.id === l.id && s.playing);
  const art = useRef<HTMLSpanElement>(null);
  const canPlay = playable(l);
  const pct = prog && prog.d ? prog.t / prog.d : 0;
  const [rise] = useState(enter); // decided once, when the row is born — a later re-render must not restart it
  return (
    <div data-fid={l.id} className={`lr ${rise ? 'a-row' : ''} ${isCur ? 'is-cur' : ''} ${!canPlay ? 'is-soon' : ''}`}>
      <button
        className="lr-main"
        onClick={() => {
          haptic();
          captureRect(`lecture:${l.id}`, art.current);
          push({ name: 'lecture', id: l.id });
        }}
      >
        <span ref={art} className="lr-art">
          {showSheikh && sheikh ? <Avatar src={sheikh.photo} size={52} /> : <span className="lr-num">{index != null ? num(index + 1) : num(l.order ?? 1)}</span>}
        </span>
        <span className="lr-text">
          <span className="lr-title">{l.title}</span>
          <span className="lr-meta">
            {showSheikh && sheikh ? <>الشيخ {sheikh.name}{hideTopic ? '' : ' · '}</> : null}
            {hideTopic ? null : topic?.title}
          </span>
          <span className="lr-meta2">
            {isNew(l) && !prog && <span className="new-badge">جديد</span>}
            {l.status === 'placeholder' ? (
              <Pill tone="gray">
                <Lock size={11} /> قريبًا
              </Pill>
            ) : l.status === 'pending' || l.status === 'processing' ? (
              <Pill tone="gold">
                <Spinner size={11} /> جارٍ التفريغ
              </Pill>
            ) : null}
            <span>{dateAr(l.date)}</span>
            {l.duration ? (
              <span className="lr-dur">
                <Clock size={12} /> {fmtLong(l.duration)}
              </span>
            ) : null}
          </span>
        </span>
      </button>
      {canPlay && (
        <button
          className="lr-play"
          aria-label={isPlaying ? 'إيقاف مؤقت' : 'تشغيل'}
          onClick={() => {
            haptic();
            if (isCur) toggle();
            else load(l, c, { autoplay: true });
          }}
        >
          {pct > 0.01 && pct < 0.98 && !isCur ? (
            <span className="lr-ring">
              <Ring value={pct} size={40} stroke={2.5} />
            </span>
          ) : null}
          {isPlaying ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" style={{ transform: 'scaleX(-1)' }} />}
        </button>
      )}
    </div>
  );
});

/** «مختارات»: admin-picked highlights as story-style circles with an animated gold ring. */
export function Highlights({ lectures }: { lectures: Lecture[] }) {
  const c = useCatalog();
  return (
    <div className="hl no-scrollbar" role="list">
      {lectures.map((l, i) => {
        const sh = sheikhOf(c, l.sheikhId);
        return <HighlightBubble key={l.id} l={l} photo={sh?.photo} i={i} />;
      })}
    </div>
  );
}

function HighlightBubble({ l, photo, i }: { l: Lecture; photo?: string; i: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const prog = useProgress(l.id);
  const seen = !!prog;
  const label = l.title.split(/[—:-]/).pop()!.trim();
  return (
    <button
      role="listitem"
      className={`hl-item tap a-hl ${seen ? 'is-seen' : ''}`}
      style={idx(i)}
      onClick={() => {
        haptic();
        captureRect(`lecture:${l.id}`, ref.current);
        push({ name: 'lecture', id: l.id });
      }}
    >
      <span className="hl-ring">
        <span ref={ref} className="hl-inner">
          <Avatar src={photo} size={64} />
          <span className="hl-star"><Sparkles size={11} /></span>
        </span>
      </span>
      <span className="hl-label">{label}</span>
      {isNew(l) && !seen && <span className="new-badge hl-new">جديد</span>}
    </button>
  );
}

/** Book / series card for «حسب الكتاب» browsing. */
export function TopicCard({ t, count, sheikh }: { t: Topic; count: number; sheikh?: Sheikh }) {
  const [a, b] = tone(t.subject);
  return (
    <button
      className="tc tap a-soft-y10"
      style={t.subject ? { ['--cc-a' as string]: a, ['--cc-b' as string]: b } : undefined}
      onClick={() => {
        haptic();
        push({ name: 'topic', id: t.id });
      }}
    >
      <span className="tc-cover">
        <span className="calli" style={{ color: '#fff', opacity: 0.16, ['--calli-src' as string]: `url(${import.meta.env.BASE_URL}art/motif.webp)`, WebkitMaskSize: 'auto 190%', maskSize: 'auto 190%', WebkitMaskPosition: 'left top', maskPosition: 'left top' }} />
        <BookOpen size={20} />
        {t.subject && <span className="cc-subject">{t.subject}</span>}
        <span className="tc-title">{t.title}</span>
      </span>
      <span className="tc-meta">
        {sheikh && <Avatar src={sheikh.photo} size={22} />}
        <span>{sheikh ? `الشيخ ${sheikh.name}` : ''}</span>
        <span className="tc-count">{num(count)} درس</span>
      </span>
    </button>
  );
}

/** subject → card colours (white text sits on these in both themes) */
export const SUBJECT_TONE: Record<string, [string, string]> = {
  العقيدة: ['#2c4ff0', '#132a7a'],
  الفقه: ['#7a45d6', '#33186e'],
  الحديث: ['#1f8f55', '#0c4227'],
  السيرة: ['#a2385a', '#4d1730'],
};
const tone = (s?: string) => SUBJECT_TONE[s ?? ''] ?? ['#2c4ff0', '#14307e'];

/** Course card: subject, sheikh, progress through the lessons, one-tap «تابع». */
export const CourseCard = memo(function CourseCard({ t, i = 0, desk = false }: { t: Topic; i?: number; desk?: boolean }) {
  const c = useCatalog();
  const map = useStore(progressStore, (s) => s.map);
  const sheikh = sheikhOf(c, t.sheikhId);
  const { total, done, started, next } = topicProgress(c, t.id, map);
  const [a, b] = tone(t.subject);
  if (desk) {
    const go = next ? `${started ? 'تابع' : 'ابدأ'}: ${next.title.split(':')[0]}` : '';
    return (
      <div className="ccd a-card" role="listitem" style={idx(i, { ['--cc-a' as string]: a, ['--cc-b' as string]: b })}>
        <button className="ccd-main" onClick={() => push({ name: 'topic', id: t.id })} aria-label={`${t.title} — ${sheikh ? `الشيخ ${sheikh.name}` : ''}`}>
          <span className="calli" style={{ color: '#fff', opacity: 0.13, ['--calli-src' as string]: `url(${import.meta.env.BASE_URL}art/calligraphy-tall.svg)` }} />
          <span className="ccd-top">
            {t.subject && <span className="cc-subject">{t.subject}</span>}
            <Layers size={18} className="ccd-ic" />
          </span>
          <span className="ccd-title">{t.title}</span>
          <span className="ccd-sheikh">
            {sheikh && <Avatar src={sheikh.photo} size={20} />}
            {sheikh ? `الشيخ ${sheikh.name}` : ''}
          </span>
        </button>
        <div className="ccd-foot">
          <span className="ccd-count t-num">
            {done ? `${num(done)} من ${num(total)} درس` : `${num(total)} درس`}
            <span className="ccd-bar" aria-hidden>
              <span className="bar-fill" style={{ ['--p' as string]: `${total ? (done / total) * 100 : 0}%` }} />
            </span>
          </span>
          {next && (
            <button
              className="ccd-go"
              aria-label={go}
              title={go}
              onClick={() => {
                load(next, c, { autoplay: true });
                push({ name: 'lecture', id: next.id });
              }}
            >
              <Play size={15} fill="currentColor" style={{ transform: 'scaleX(-1)' }} />
            </button>
          )}
        </div>
      </div>
    );
  }
  return (
    <div className="cc a-card" role="listitem" style={idx(i, { ['--cc-a' as string]: a, ['--cc-b' as string]: b })}>
      <button className="cc-main" onClick={() => { haptic(); push({ name: 'topic', id: t.id }); }}>
        <span className="calli" style={{ color: '#fff', opacity: 0.14, ['--calli-src' as string]: `url(${import.meta.env.BASE_URL}art/motif.webp)`, WebkitMaskSize: 'auto 200%', maskSize: 'auto 200%', WebkitMaskPosition: 'left top', maskPosition: 'left top' }} />
        {t.subject && <span className="cc-subject">{t.subject}</span>}
        <span className="cc-title">{t.title}</span>
        <span className="cc-sheikh">
          {sheikh && <Avatar src={sheikh.photo} size={22} />} {sheikh ? `الشيخ ${sheikh.name}` : ''}
        </span>
        <span className="cc-bar" aria-label={`أتممت ${done} من ${total}`}>
          <span className="bar-fill" style={{ ['--p' as string]: `${total ? (done / total) * 100 : 0}%` }} />
        </span>
        <span className="cc-count t-num">
          {done ? `${num(done)} من ${num(total)} درس` : `${num(total)} درس`}
        </span>
      </button>
      {next && (
        <button
          className="cc-go"
          onClick={() => {
            haptic();
            load(next, c, { autoplay: true });
            push({ name: 'lecture', id: next.id });
          }}
        >
          <Play size={13} fill="currentColor" style={{ transform: 'scaleX(-1)' }} />
          <span>{started ? 'تابع' : 'ابدأ'}: {next.title.split(':')[0]}</span>
        </button>
      )}
    </div>
  );
});

/** «محاضرات مميزة» card: a standalone lecture the admins want in front of everyone (pinned one first). */
export const SpecialCard = memo(function SpecialCard({ l, i = 0, desk = false }: { l: Lecture; i?: number; desk?: boolean }) {
  const c = useCatalog();
  const sheikh = sheikhOf(c, l.sheikhId);
  const topic = topicOf(c, l.topicId);
  const prog = useProgress(l.id);
  const isCur = usePlayer((s) => s.lecture?.id === l.id);
  const isPlaying = usePlayer((s) => s.lecture?.id === l.id && s.playing);
  const art = useRef<HTMLSpanElement>(null);
  const pct = prog && prog.d ? prog.t / prog.d : 0;
  const sub = topic && topic.title !== l.title && topic.kind !== 'single' ? topic.title : '';
  return (
    <div className={`spc a-card ${desk ? 'spc-desk' : ''} ${l.pinned ? 'is-pinned' : ''}`} role="listitem" style={idx(i)}>
      <button
        className="spc-main"
        onClick={() => {
          haptic();
          captureRect(`lecture:${l.id}`, art.current);
          push({ name: 'lecture', id: l.id });
        }}
      >
        <span className="calli" style={{ color: '#fff', opacity: 0.12, ['--calli-src' as string]: `url(${import.meta.env.BASE_URL}art/motif.webp)`, WebkitMaskSize: 'auto 200%', maskSize: 'auto 200%', WebkitMaskPosition: 'left top', maskPosition: 'left top' }} />
        <span className="spc-badge">
          {l.pinned ? <Pin size={12} /> : <Sparkles size={12} />}
          {l.pinned ? 'محاضرة مثبتة' : 'محاضرة مميزة'}
        </span>
        <span className="spc-title">{l.title}</span>
        {sub && <span className="spc-sub">{sub}</span>}
        <span className="spc-sheikh">
          <span ref={art} className="spc-av">
            <Avatar src={sheikh?.photo} size={26} />
          </span>
          {sheikh ? `الشيخ ${sheikh.name}` : ''}
          {l.duration ? <span className="spc-dur t-num"><Clock size={12} /> {fmtLong(l.duration)}</span> : null}
        </span>
        {pct > 0.01 && (
          <span className="cc-bar" aria-hidden>
            <span className="bar-fill" style={{ ['--p' as string]: `${Math.min(100, pct * 100)}%` }} />
          </span>
        )}
      </button>
      <button
        className="spc-play"
        aria-label={isPlaying ? 'إيقاف مؤقت' : 'تشغيل'}
        onClick={() => {
          haptic();
          if (isCur) toggle();
          else load(l, c, { autoplay: true });
        }}
      >
        {isPlaying ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" style={{ transform: 'scaleX(-1)' }} />}
      </button>
    </div>
  );
});
