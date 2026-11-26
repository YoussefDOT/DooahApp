import { motion } from 'motion/react';
import { ChevronLeft, Maximize2, Minus, Play, Plus } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { haptic } from '../lib/hooks';
import { fmt, seekAndPlay } from '../lib/player';
import type { MindNode } from '../types';
import './mindmap.css';

/** NotebookLM-style expandable mind map: root on the right (RTL), branches grow leftwards, tidy-tree layout. */
type Laid = { n: MindNode; x: number; y: number; depth: number; parent?: Laid; open: boolean; hasKids: boolean; w: number };

const NODE_H = 44;
const GAP_Y = 12;
const GAP_X = 56;
const widthOf = (label: string, depth: number) => Math.min(260, Math.max(90, label.length * (depth === 0 ? 10.5 : 8.6) + 48));

function layout(root: MindNode, open: Set<string>) {
  const out: Laid[] = [];
  let cursor = 0;
  const colX: number[] = [];
  // first pass: column widths per depth
  const measure = (n: MindNode, d: number) => {
    colX[d] = Math.max(colX[d] ?? 0, widthOf(n.label, d));
    if (open.has(n.id)) n.children?.forEach((c) => measure(c, d + 1));
  };
  measure(root, 0);
  const xs: number[] = [0];
  for (let d = 1; d < colX.length; d++) xs[d] = xs[d - 1] + colX[d - 1] + GAP_X;
  const walk = (n: MindNode, d: number, parent?: Laid): Laid => {
    const isOpen = open.has(n.id) && !!n.children?.length;
    const me: Laid = { n, x: xs[d], y: 0, depth: d, parent, open: isOpen, hasKids: !!n.children?.length, w: widthOf(n.label, d) };
    out.push(me);
    if (isOpen) {
      const kids = n.children!.map((c) => walk(c, d + 1, me));
      me.y = (kids[0].y + kids[kids.length - 1].y) / 2;
    } else {
      me.y = cursor;
      cursor += NODE_H + GAP_Y;
    }
    return me;
  };
  walk(root, 0);
  const width = xs[xs.length - 1] + colX[colX.length - 1];
  return { nodes: out, width, height: Math.max(cursor - GAP_Y, NODE_H) };
}

export function MindMap({ root }: { root: MindNode }) {
  const [open, setOpen] = useState<Set<string>>(() => new Set([root.id]));
  const [zoom, setZoom] = useState(1);
  const box = useRef<HTMLDivElement>(null);
  const { nodes, width, height } = useMemo(() => layout(root, open), [root, open]);
  const pad = 24;

  const toggle = (id: string) => {
    haptic();
    setOpen((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  };
  const expandAll = () => {
    const all = new Set<string>();
    const w = (n: MindNode) => {
      if (n.children?.length) {
        all.add(n.id);
        n.children.forEach(w);
      }
    };
    w(root);
    setOpen(all);
  };

  // RTL: x measured from the right edge
  const W = width + pad * 2;
  const H = height + pad * 2;
  return (
    <div className="mm">
      <div className="mm-tools">
        <button className="icon-btn" onClick={() => setZoom((z) => Math.min(1.6, z + 0.15))} aria-label="تكبير">
          <Plus size={18} />
        </button>
        <button className="icon-btn" onClick={() => setZoom((z) => Math.max(0.5, z - 0.15))} aria-label="تصغير">
          <Minus size={18} />
        </button>
        <button className="chip" onClick={expandAll}>
          <Maximize2 size={14} /> فتح الكل
        </button>
        <button className="chip" onClick={() => setOpen(new Set([root.id]))}>طي الكل</button>
      </div>
      <div ref={box} className="mm-view no-scrollbar">
        <motion.div className="mm-canvas" animate={{ width: W * zoom, height: H * zoom }} transition={{ type: 'spring', duration: 0.5, bounce: 0 }}>
          <div className="mm-scale" style={{ transform: `scale(${zoom})`, width: W, height: H }}>
            <svg className="mm-links" width={W} height={H}>
              {nodes
                .filter((d) => d.parent)
                .map((d) => {
                  const p = d.parent!;
                  const x1 = W - pad - p.x - p.w; // parent's left edge
                  const y1 = pad + p.y + NODE_H / 2;
                  const x2 = W - pad - d.x; // child's right edge
                  const y2 = pad + d.y + NODE_H / 2;
                  const mx = (x1 + x2) / 2;
                  return (
                    <motion.path
                      key={d.n.id}
                      d={`M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}`}
                      initial={{ pathLength: 0, opacity: 0 }}
                      animate={{ pathLength: 1, opacity: 1, d: `M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}` }}
                      transition={{ type: 'spring', duration: 0.6, bounce: 0 }}
                      className={`mm-link d${Math.min(d.depth, 3)}`}
                    />
                  );
                })}
            </svg>
            {nodes.map((d) => (
              <motion.div
                key={d.n.id}
                className={`mm-node d${Math.min(d.depth, 3)} ${d.open ? 'is-open' : ''}`}
                style={{ width: d.w, height: NODE_H }}
                initial={{ opacity: 0, scale: 0.8, right: pad + (d.parent?.x ?? 0), top: pad + (d.parent?.y ?? d.y) }}
                animate={{ opacity: 1, scale: 1, right: pad + d.x, top: pad + d.y }}
                transition={{ type: 'spring', duration: 0.55, bounce: 0.15 }}
              >
                <button className="mm-label" onClick={() => (d.hasKids ? toggle(d.n.id) : d.n.start != null && seekAndPlay(d.n.start))} title={d.n.note}>
                  <span>{d.n.label}</span>
                </button>
                {d.n.start != null && (
                  <button className="mm-time t-num" onClick={() => seekAndPlay(d.n.start!)} aria-label={`تشغيل من ${fmt(d.n.start)}`}>
                    <Play size={10} fill="currentColor" style={{ transform: 'scaleX(-1)' }} />
                  </button>
                )}
                {d.hasKids && (
                  <button className="mm-toggle" onClick={() => toggle(d.n.id)} aria-label={d.open ? 'طي' : 'توسيع'}>
                    <motion.span animate={{ rotate: d.open ? 180 : 0 }} style={{ display: 'grid' }}>
                      <ChevronLeft size={14} />
                    </motion.span>
                  </button>
                )}
              </motion.div>
            ))}
          </div>
        </motion.div>
      </div>
      <p className="t-small mm-hint">اضغط على فرع لتوسيعه، وعلى ▶ للانتقال إلى موضعه في المحاضرة.</p>
    </div>
  );
}
