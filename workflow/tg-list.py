# List forum groups (groups with topics/categories) and their topics + media counts.
# Usage: python tg-list.py            → all forum groups and their topics
#        python tg-list.py <chat_id>  → that group's topics with audio/video counts
import sys, asyncio, importlib.util, os
spec = importlib.util.spec_from_file_location('c', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'tg-common.py')); c = importlib.util.module_from_spec(spec); spec.loader.exec_module(c)
from telethon.tl.functions.messages import GetForumTopicsRequest as MGetForumTopics
from telethon.tl.types import InputMessagesFilterMusic, InputMessagesFilterVoice, InputMessagesFilterVideo, InputMessagesFilterDocument

async def topics(cl, ent):
    out, off_id, off_date, off_topic = [], 0, 0, 0
    while True:
        r = await cl(MGetForumTopics(peer=ent, offset_date=off_date, offset_id=off_id, offset_topic=off_topic, limit=100))
        ts = [t for t in r.topics if hasattr(t, 'title')]
        out += ts
        if len(r.topics) < 100: break
        last = r.topics[-1]; off_topic = last.id; off_id = last.top_message
        m = next((m for m in r.messages if m.id == last.top_message), None); off_date = m.date if m else 0
    return out

async def main():
    cl = c.client(); await cl.connect()
    if not await cl.is_user_authorized(): sys.exit('not logged in — run tg-login.py')
    if len(sys.argv) < 2:
        async for d in cl.iter_dialogs():
            e = d.entity
            if getattr(e, 'forum', False):
                print(f'\n== {d.id}  {d.name}  (unread {d.unread_count})')
                for t in await topics(cl, e): print(f'   topic {t.id:>6}  {t.title}')
    else:
        e = await cl.get_entity(int(sys.argv[1]))
        for t in await topics(cl, e):
            n = {}
            for k, f in (('audio', InputMessagesFilterMusic), ('voice', InputMessagesFilterVoice), ('video', InputMessagesFilterVideo), ('doc', InputMessagesFilterDocument)):
                r = await cl.get_messages(e, limit=0, reply_to=t.id, filter=f()); n[k] = r.total
            print(f'topic {t.id:>6}  {t.title}  {n}')
    await cl.disconnect()
asyncio.run(main())
