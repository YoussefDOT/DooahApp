import { BookOpen, Layers, ListOrdered, Mic, Play } from 'lucide-react';
import { Fragment, useMemo, useRef, useState, type CSSProperties } from 'react';
import { LectureRow } from '../components/Lists';
import { TopBar } from '../components/TopBar';
import { Avatar, Calligraphy, FadeScroll, Pill } from '../components/ui';
import { byDateDesc, playable, sheikhOf, useCatalog } from '../lib/data';
import { useFlipFrom } from '../lib/flip';
import { useFlipList } from '../lib/anim';
import { haptic, num, useGrow, useLanded } from '../lib/hooks';
import { fmtLong, load } from '../lib/player';
import './screens.css';

export function SheikhScreen({ id }: { id: string }) {
  const c = useCatalog();
  const s = sheikhOf(c, id);
  const avatar = useRef<HTMLSpanElement>(null);
  useFlipFrom(`sheikh:${id}`, avatar);
  const topics = useMemo(() => c.topics.filter((t) => t.sheikhId === id), [c, id]);
  const all = useMemo(() => c.lectures.filter((l) => l.sheikhId === id), [c, id]);
  const [sel, setSel] = useState<string[]>([]); // empty = all
  const hours = all.reduce((a, l) => a + (l.duration || 0), 0);
  const [scrolled, setScrolled] = useState(false);

  const visible = useMemo(() => {
    if (!sel.length) return [...all].sort((a, b) => Number(playable(b)) - Number(playable(a)) || byDateDesc(a, b));
    return all.filter((l) => sel.includes(l.topicId)).sort((a, b) => (sel.indexOf(a.topicId) - sel.indexOf(b.topicId)) || (a.order ?? 0) - (b.order ?? 0));
  }, [all, sel]);

  // rows glide to their new place / fade out where they were when the topic filter changes (lib/anim.tsx)
  const listEl = useRef<HTMLDivElement>(null);
  const shown = useGrow(visible.length, 4);
  // rows are simply there while the page slides in; rows that arrive later (topic filter) rise in
  const landed = useLanded();
  useFlipList(listEl, sel);

  if (!s) return <div className="scr"><TopBar title="غير موجود" /></div>;
  const first = visible.find(playable);

  const toggle = (tid: string) => {
    haptic();
    setSel((cur) => (cur.includes(tid) ? cur.filter((x) => x !== tid) : [...cur, tid]));
  };

  return (
    <div className="scr sh" onScroll={(e) => setScrolled((e.currentTarget as HTMLDivElement).scrollTop > 140)}>
      <TopBar title={`الشيخ ${s.name}`} showTitle={scrolled} floating />
      <section className="sh-hero">
        <div className="sh-band">
          <Calligraphy variant="corner" color="#fff" opacity={0.16} size="210%" />
        </div>
        <span ref={avatar} className="sh-avatar">
          <Avatar src={s.photo} size={128} alt={s.name} ring hero />
        </span>
        <div className="sh-info a-info" style={{ ['--delay' as string]: '180ms' } as CSSProperties}>
          <h1 className="t-title sh-name">
            <small>الشيخ</small> {s.name}
          </h1>
          {s.placeholder && <Pill tone="gray">بيانات تجريبية</Pill>}
          <p className="t-body sh-bio">{s.bio}</p>
          <div className="sh-stats">
            <span>
              <b>{num(all.length)}</b> محاضرة
            </span>
            <span>
              <b>{num(topics.length)}</b> موضوع
            </span>
            {hours > 0 && (
              <span>
                <b>{fmtLong(hours)}</b> استماع
              </span>
            )}
          </div>
          {first && (
            <button className="btn btn-primary sh-play" onClick={() => load(first, c, { autoplay: true })}>
              <Play size={16} fill="currentColor" style={{ transform: 'scaleX(-1)' }} /> استمع لأحدث مجلس
            </button>
          )}
        </div>
      </section>

      <div className="sh-chips-wrap">
        <FadeScroll className="sh-chips no-scrollbar" role="toolbar" aria-label="المواضيع">
          <button className="chip" aria-pressed={!sel.length} onClick={() => { haptic(); setSel([]); }}>
            <Layers size={15} /> الكل
          </button>
          {topics.map((t) => (
            <button key={t.id} className="chip" aria-pressed={sel.includes(t.id)} onClick={() => toggle(t.id)}>
              {t.kind === 'book' ? <BookOpen size={15} /> : t.kind === 'single' ? <Mic size={15} /> : <ListOrdered size={15} />}
              {t.title}
              <span className="chip-count">{num(all.filter((l) => l.topicId === t.id).length)}</span>
            </button>
          ))}
        </FadeScroll>
      </div>

      <div className="sh-list">
        <p className="t-small sh-sort">{sel.length ? 'مرتبة حسب ترتيب الدروس' : 'مرتبة حسب التاريخ — الأحدث أولًا'}</p>
        <div ref={listEl} className="lst">
          {visible.slice(0, shown).map((l, i) => {
            const header = sel.length > 1 && (i === 0 || visible[i - 1].topicId !== l.topicId);
            return (
              <Fragment key={l.id}>
                {header && <h3 className="sh-group">{c.topics.find((t) => t.id === l.topicId)?.title}</h3>}
                <LectureRow l={l} index={sel.length ? (l.order ?? i + 1) - 1 : undefined} enter={landed && shown >= visible.length && i < 8} />
              </Fragment>
            );
          })}
          {!visible.length && <p className="t-body" style={{ textAlign: 'center', padding: 24 }}>لا توجد محاضرات بعد.</p>}
        </div>
      </div>
    </div>
  );
}
