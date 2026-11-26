// Pick a photo → crop/rotate it in PhotoEditor (lazy chunk) → get a square canvas back.
// Usage: const photo = usePhotoPick((canvas) => …); <button onClick={photo.open}/> {photo.node}
import { Suspense, useRef, useState, type ReactNode } from 'react';
import { preloadable } from './lazy';

const [Editor, preloadEditor] = preloadable(() => import('../components/PhotoEditor').then((m) => m.PhotoEditor));
export { preloadEditor };
export const photoUtils = () => import('../components/PhotoEditor').then((m) => ({ canvasToDataUrl: m.canvasToDataUrl, canvasToBlob: m.canvasToBlob }));

export function usePhotoPick(onDone: (c: HTMLCanvasElement) => void | Promise<void>, opts: { size?: number; title?: string } = {}) {
  const input = useRef<HTMLInputElement | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const done = useRef(onDone);
  done.current = onDone;
  const open = () => {
    preloadEditor().catch(() => {}); // fetch the chunk while the system picker is open
    if (!input.current) {
      const el = document.createElement('input');
      el.type = 'file';
      el.accept = 'image/*';
      el.onchange = () => {
        const f = el.files?.[0];
        el.value = '';
        if (f) setFile(f);
      };
      input.current = el;
    }
    input.current.click();
  };
  const node: ReactNode = file ? (
    <Suspense fallback={null}>
      <Editor
        file={file}
        size={opts.size}
        title={opts.title}
        onCancel={() => setFile(null)}
        onDone={async (c: HTMLCanvasElement) => {
          await done.current(c);
          setFile(null);
        }}
      />
    </Suspense>
  ) : null;
  return { open, node, editFile: setFile };
}
