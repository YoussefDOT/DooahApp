import asyncio, importlib.util, os, sys
spec = importlib.util.spec_from_file_location('c', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'tg-common.py')); c = importlib.util.module_from_spec(spec); spec.loader.exec_module(c)
async def main():
    cl = c.client(); await cl.connect()
    ok = await cl.is_user_authorized(); print('authorized' if ok else 'not authorized'); await cl.disconnect(); sys.exit(0 if ok else 1)
asyncio.run(main())
