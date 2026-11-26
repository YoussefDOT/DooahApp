# Scan topics of a forum group → telegram/manifest.json (every media message with metadata, no download).
import sys, json, asyncio, importlib.util, os
spec = importlib.util.spec_from_file_location('c', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'tg-common.py')); c = importlib.util.module_from_spec(spec); spec.loader.exec_module(c)
from telethon.tl.types import DocumentAttributeAudio, DocumentAttributeVideo, DocumentAttributeFilename
CHAT = int(sys.argv[1]); TOPICS = [int(x) for x in sys.argv[2].split(',')]
async def main():
    cl = c.client(); await cl.connect()
    e = await cl.get_entity(CHAT); out = []
    for tid in TOPICS:
        async for m in cl.iter_messages(e, reply_to=tid, reverse=True):
            item = {'topic': tid, 'id': m.id, 'date': m.date.isoformat(), 'text': (m.message or '')[:500], 'grouped': m.grouped_id}
            if m.document:
                a = {type(x).__name__: x for x in m.document.attributes}
                au = a.get('DocumentAttributeAudio'); vi = a.get('DocumentAttributeVideo'); fn = a.get('DocumentAttributeFilename')
                item.update(kind='voice' if au and au.voice else 'audio' if au else 'video' if vi else 'doc', mime=m.document.mime_type, size=m.document.size,
                            duration=(au.duration if au else vi.duration if vi else None), file=fn.file_name if fn else None,
                            performer=getattr(au, 'performer', None), title=getattr(au, 'title', None))
            elif m.photo: item['kind'] = 'photo'
            else: item['kind'] = 'text'
            out.append(item)
    json.dump(out, open(os.path.join(c.D, 'manifest.json'), 'w'), ensure_ascii=False, indent=1)
    await cl.disconnect()
asyncio.run(main())
