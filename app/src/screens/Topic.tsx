import { BookOpen, ListOrdered, Mic, Play, RotateCcw } from 'lucide-react';
import { Fragment, useMemo, useState, type CSSProperties } from 'react';
import { LectureRow } from '../components/Lists';
import { TopBar } from '../components/TopBar';
import { Avatar, Calligraphy, FadeScroll } from '../components/ui';
import { playable, sheikhOf, topicOf, topicProgress, useCatalog } from '../lib/data';
import { haptic, num, useGrow, useLanded } from '../lib/hooks';
import { fmtLong, load, progressStore } from '../lib/player';
import { useStore } from '../lib/store';
import { SUBJECT_TONE } from '../components/Lists';
import { push } from '../lib/router';
import './screens.css';

/** Book / series page: lessons in order (or newest first), with the sheikh. */
export function TopicScreen({ id }: { id: string }) {
  const c = useCatalog();
  const t = topicOf(c, id);
  const sheikh = t ? sheikhOf(c, t.sheikhId) : undefined;
  const [order, setOrder] = useState<'lesson' | 'date'>('lesson');
  const [scrolled, setScrolled] = useState(false);
  const map = useStore(progressStore, (s) => s.map);
  const all = useMemo(() => c.lectures.filter((l) => l.topicId === id), [c, id]);
  const list = useMemo(
    () => [...all].sort(order === 'lesson' ? (a, b) => (a.order ?? 0) - (b.order ?? 0) || a.date.localeCompare(b.date) : (a, b) => b.date.localeCompare(a.date)),
    [all, order],
  );
  const shown = useGrow(list.length, 4);
  const landed = useLanded(); // rows are simply there while the page slides in
  if (!t) return <div className="scr"><TopBar title="غير موجود" /></div>;
  const hours = all.reduce((a, l) => a + (l.duration || 0), 0);
  const prog = topicProgress(c, id, map);
  const first = order === 'lesson' ? prog.next ?? list.find(playable) : list.find(playable);
  const tone = t.subject ? SUBJECT_TONE[t.subject] : undefined;
  const sections = order === 'lesson' && all.some((l) => l.section);
  return (
    <div className="scr sh" style={tone ? { ['--cc-a' as string]: tone[0], ['--cc-b' as string]: tone[1] } : undefined} onScroll={(e) => setScrolled((e.currentTarget as HTMLDivElement).scrollTop > 140)}>
      <TopBar title={t.title} showTitle={scrolled} floating />
      <section className="sh-hero">
        <div className="sh-band">
          <Calligraphy variant="corner" color="#fff" opacity={0.16} size="210%" />
        </div>
        <div className="tp-cover a-cover">
          <Calligraphy variant="corner" color="#fff" opacity={0.18} size="160%" />
          {t.kind === 'single' ? <Mic size={26} /> : t.kind === 'series' ? <ListOrdered size={26} /> : <BookOpen size={26} />}
        </div>
        <div className="sh-info a-info" style={{ ['--delay' as string]: '120ms' } as CSSProperties}>
          {t.subject && <span className="tp-subject">{t.subject}{t.course ? ` · ${t.course}` : ''}</span>}
          <h1 className="t-title sh-name">{t.title}</h1>
          {sheikh && (
            <button className="tp-sheikh" onClick={() => push({ name: 'sheikh', id: sheikh.id })}>
              <Avatar src={sheikh.photo} size={26} /> الشيخ {sheikh.name}
            </button>
          )}
          {t.description && <p className="t-body sh-bio">{t.description}</p>}
          <div className="sh-stats">
            <span><b>{num(all.length)}</b> درس</span>
            {prog.done > 0 && <span><b>{num(prog.done)}</b> أتممت</span>}
            {hours > 0 && <span><b>{fmtLong(hours)}</b> استماع</span>}
          </div>
          {first && (
            <button className="btn btn-primary sh-play" onClick={() => load(first, c, { autoplay: true })}>
              {prog.started && order === 'lesson' ? <RotateCcw size={16} /> : <Play size={16} fill="currentColor" style={{ transform: 'scaleX(-1)' }} />}{' '}
              {order === 'date' ? 'استمع لأحدث درس' : prog.started ? `تابع: ${first.title.split(':')[0]}` : 'ابدأ من أول درس'}
            </button>
          )}
        </div>
      </section>
      <div className="sh-chips-wrap">
        <FadeScroll className="sh-chips no-scrollbar">
          <button className="chip" aria-pressed={order === 'lesson'} onClick={() => { haptic(); setOrder('lesson'); }}>بترتيب الدروس</button>
          <button className="chip" aria-pressed={order === 'date'} onClick={() => { haptic(); setOrder('date'); }}>الأحدث أولًا</button>
        </FadeScroll>
      </div>
      <div className="sh-list">
        <div className="lst">
          {list.slice(0, shown).map((l, i) => (
            <Fragment key={l.id}>
              {sections && l.section && l.section !== list[i - 1]?.section && <h3 className="sh-group">{l.section}</h3>}
              <LectureRow l={l} hideTopic index={order === 'lesson' ? (l.order ?? i + 1) - 1 : undefined} enter={landed && shown >= list.length && i < 8} />
            </Fragment>
          ))}
        </div>
      </div>
    </div>
  );
}
