# Download every audio/video in telegram/manifest.json → telegram/dl/<msgid>.<ext> (resumable: skips complete files).
import json, asyncio, importlib.util, os, sys
spec = importlib.util.spec_from_file_location('c', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'tg-common.py')); c = importlib.util.module_from_spec(spec); spec.loader.exec_module(c)
CHAT = int(sys.argv[1])
man = [x for x in json.load(open(os.path.join(c.D, 'manifest.json'))) if x['kind'] in ('audio', 'voice', 'video', 'doc') and (x.get('mime') or '').split('/')[0] in ('audio', 'video', '') and x.get('size', 0) > 100_000]
out = os.path.join(c.D, 'dl'); os.makedirs(out, exist_ok=True)
async def main():
    cl = c.client(); await cl.connect(); e = await cl.get_entity(CHAT)
    total = sum(x['size'] for x in man); st = {'done': 0, 'n': 0}
    sem = asyncio.Semaphore(int(os.environ.get('PAR', '5')))
    async def one(x):
        ext = os.path.splitext(x.get('file') or '')[1] or '.bin'
        p = os.path.join(out, f"{x['id']}{ext}")
        if not (os.path.exists(p) and os.path.getsize(p) == x['size']):
            async with sem:
                for attempt in range(5):
                    try:
                        m = await cl.get_messages(e, ids=x['id'])
                        await cl.download_media(m, file=p + '.part'); os.replace(p + '.part', p); break
                    except Exception as err:
                        print('retry', x['id'], err, flush=True); await asyncio.sleep(5 * (attempt + 1))
        st['done'] += x['size']; st['n'] += 1
        print(f"[{st['n']}/{len(man)}] {st['done']/1e9:.2f}/{total/1e9:.2f} GB  {x['id']} {x.get('file')}", flush=True)
    await asyncio.gather(*(one(x) for x in sorted(man, key=lambda x: x['size'])))
    print('ALL DONE', flush=True); await cl.disconnect()
asyncio.run(main())
