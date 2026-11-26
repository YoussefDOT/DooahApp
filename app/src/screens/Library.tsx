import { BookOpen, Bookmark, CloudDownload, History, Layers, NotebookPen, Search, Users } from 'lucide-react';
import { useMemo, useState } from 'react';
import { LectureRow, TopicCard } from '../components/Lists';
import { Avatar, FadeScroll } from '../components/ui';
import { byDateDesc, lectureOf, playable, useCatalog } from '../lib/data';
import { useLib } from '../lib/library';
import { fmt, progressStore } from '../lib/player';
import { push } from '../lib/router';
import { useStore } from '../lib/store';
import { num } from '../lib/format';
import { useGlide } from '../lib/anim';
import { useGrow } from '../lib/hooks';
import type { Lecture } from '../types';
import './screens.css';

type F = 'all' | 'history' | 'saved' | 'downloads' | 'notes';
type View = 'list' | 'sheikh' | 'topic';

export function Library() {
  const c = useCatalog();
  const saved = useLib((s) => s.saved);
  const downloaded = useLib((s) => s.downloaded);
  const notes = useLib((s) => s.notes);
  const progress = useStore(progressStore, (s) => s.map);
  const [f, setF] = useState<F>('all');
  const [q, setQ] = useState('');
  const [view, setView] = useState<View>('list');

  const list = useMemo(() => {
    let ls = [...c.lectures].sort(byDateDesc);
    if (f === 'history') ls = Object.entries(progress).sort((a, b) => b[1].at - a[1].at).map(([id]) => lectureOf(c, id)!).filter(Boolean);
    if (f === 'saved') ls = saved.map((id) => lectureOf(c, id)!).filter(Boolean);
    if (f === 'downloads') ls = downloaded.map((id) => lectureOf(c, id)!).filter(Boolean);
    const qq = q.trim();
    if (qq) {
      ls = ls.filter((l) => {
        const s = c.sheikhs.find((x) => x.id === l.sheikhId)?.name ?? '';
        const tp = c.topics.find((x) => x.id === l.topicId);
        return (l.title + s + (tp?.title ?? '') + (tp?.subject ?? '') + (l.section ?? '')).includes(qq);
      });
    }
    return ls;
  }, [c, f, q, saved, downloaded, progress]);

  const pill = useGlide<HTMLSpanElement>(view);

  const filters: { id: F; label: string; icon?: typeof Bookmark; n?: number }[] = [
    { id: 'all', label: 'كل المحاضرات' },
    { id: 'history', label: 'سجل الاستماع', icon: History, n: Object.keys(progress).length },
    { id: 'saved', label: 'المحفوظة', icon: Bookmark, n: saved.length },
    { id: 'downloads', label: 'بدون إنترنت', icon: CloudDownload, n: downloaded.length },
    { id: 'notes', label: 'ملاحظاتي', icon: NotebookPen, n: notes.length },
  ];

  return (
    <div className="scr">
      <header className="pg-head">
        <h1 className="t-display">المكتبة</h1>
      </header>
      <div className="pg-sec">
        <div className="lc-search" style={{ marginTop: 8 }}>
          <Search size={17} />
          <input placeholder="ابحث باسم المحاضرة أو الشيخ أو الكتاب" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </div>
      <div className="pg-sec">
        <div className="ob-seg" role="tablist" style={{ margin: '0 0 12px', maxWidth: 'none' }}>
          {([['list', 'المحاضرات', Layers], ['sheikh', 'حسب الشيخ', Users], ['topic', 'حسب الكتاب', BookOpen]] as const).map(([k, label, I]) => (
            <button key={k} role="tab" aria-selected={view === k} className="ob-seg-b" onClick={() => setView(k)}>
              {view === k && <span ref={pill} className="ob-seg-bg" />}
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, justifyContent: 'center' }}><I size={15} /> {label}</span>
            </button>
          ))}
        </div>
      </div>
      {view === 'sheikh' && (
        <div>
          {c.sheikhs
            .filter((s) => !q.trim() || s.name.includes(q.trim()) || list.some((l) => l.sheikhId === s.id))
            .map((s) => {
              const ls = list.filter((l) => l.sheikhId === s.id).sort((a, b) => Number(playable(b)) - Number(playable(a)) || byDateDesc(a, b));
              if (!ls.length) return null;
              return (
                <section key={s.id} className="by-sheikh">
                  <button className="by-sheikh-h" onClick={() => push({ name: 'sheikh', id: s.id })}>
                    <Avatar src={s.photo} size={40} />
                    <b>الشيخ {s.name}</b>
                    <span className="t-small">{num(ls.length)} محاضرة ‹</span>
                  </button>
                  <div className="lst">
                    {ls.slice(0, 4).map((l) => <LectureRow key={l.id} l={l} />)}
                  </div>
                </section>
              );
            })}
        </div>
      )}
      {view === 'topic' &&
        [...new Set(c.topics.filter((t) => t.kind !== 'single').map((t) => t.course ?? ''))]
          .sort((a, b) => (a ? 0 : 1) - (b ? 0 : 1))
          .map((course) => {
            const ts = c.topics
              .filter((t) => t.kind !== 'single' && (t.course ?? '') === course && (!q.trim() || (t.title + (t.subject ?? '')).includes(q.trim())))
              .map((t) => ({ t, n: c.lectures.filter((l) => l.topicId === t.id).length }))
              .filter((x) => x.n > 0)
              .sort((a, b) => (a.t.order ?? 99) - (b.t.order ?? 99) || b.n - a.n);
            if (!ts.length) return null;
            return (
              <section key={course || 'other'} style={{ marginBottom: 18 }}>
                <h3 className="sh-group" style={{ padding: '0 16px' }}>{course || 'دروس ومجالس أخرى'}</h3>
                <div className="tc-grid">
                  {ts.map(({ t, n }) => <TopicCard key={t.id} t={t} count={n} sheikh={c.sheikhs.find((s) => s.id === t.sheikhId)} />)}
                </div>
              </section>
            );
          })}
      {view === 'list' && <>
      <FadeScroll className="sh-chips no-scrollbar" style={{ marginBottom: 14 }}>
        {filters.map((x) => (
          <button key={x.id} className="chip" aria-pressed={f === x.id} onClick={() => setF(x.id)}>
            {x.icon && <x.icon size={15} />} {x.label}
            {x.n ? <span className="chip-count">{num(x.n)}</span> : null}
          </button>
        ))}
      </FadeScroll>
      {f === 'notes' ? (
        <div className="lst">
          {notes.length === 0 && <Empty icon={NotebookPen} text="لم تكتب ملاحظات بعد. أضفها من صفحة أي محاضرة." />}
          {notes.map((n) => {
            const l = lectureOf(c, n.lectureId);
            return (
              <button key={n.id} className="card a-soft-y8" style={{ padding: 14, textAlign: 'start' }} onClick={() => push({ name: 'lecture', id: n.lectureId, t: n.t })}>
                <span className="t-small">{l?.title} · <span className="t-num">{fmt(n.t)}</span></span>
                <p style={{ margin: '6px 0 0', lineHeight: 1.8 }}>{n.text}</p>
              </button>
            );
          })}
        </div>
      ) : (
        <div className="lst">
          {list.length === 0 && <Empty icon={f === 'saved' ? Bookmark : f === 'downloads' ? CloudDownload : History} text={f === 'saved' ? 'احفظ المحاضرات بالضغط على علامة الحفظ.' : f === 'downloads' ? 'نزّل محاضرة لتستمع إليها دون إنترنت.' : 'لا شيء هنا بعد.'} />}
          <Rows key={f} list={list} />
        </div>
      )}
      </>}
    </div>
  );
}

/** the lecture list: first screenful now, the rest right after (see useGrow) — remounts with the view / filter */
function Rows({ list }: { list: Lecture[] }) {
  const shown = useGrow(list.length, 6);
  return (
    <>
      {list.slice(0, shown).map((l, i) => (
        <LectureRow key={l.id} l={l} showSheikh enter={i < 6} />
      ))}
    </>
  );
}

function Empty({ icon: I, text }: { icon: typeof Bookmark; text: string }) {
  return (
    <div className="empty">
      <I size={34} />
      {text}
    </div>
  );
}
