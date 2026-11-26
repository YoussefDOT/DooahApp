# One-time Telegram login (run it yourself in a terminal — you type the code Telegram sends you).
# Creates workflow/telegram/session.session + workflow/telegram/api.json (both git-ignored, keep private).
import json, os, asyncio
from telethon import TelegramClient, errors

here = os.path.dirname(os.path.abspath(__file__))
d = os.path.join(here, 'telegram'); os.makedirs(d, exist_ok=True)
cfg_path = os.path.join(d, 'api.json')
if os.path.exists(cfg_path):
    cfg = json.load(open(cfg_path))
else:
    print('Get these from https://my.telegram.org → API development tools')
    cfg = {'api_id': int(input('api_id: ').strip()), 'api_hash': input('api_hash: ').strip()}
    json.dump(cfg, open(cfg_path, 'w')); os.chmod(cfg_path, 0o600)

def norm(v):
    v = v.strip().replace(' ', '').replace('-', '')
    if v.startswith('00'): v = '+' + v[2:]
    if v.startswith('01') and len(v) == 11: v = '+20' + v[1:]  # Egyptian local 01xxxxxxxxx → +201xxxxxxxxx
    if not v.startswith('+'): v = '+' + v
    return v

async def main():
    c = TelegramClient(os.path.join(d, 'session'), cfg['api_id'], cfg['api_hash'])
    await c.connect()
    if not await c.is_user_authorized():
        pre = os.environ.get('TG_PHONE')
        while True:
            phone = norm(pre or input('\nPhone number (e.g. 01012345678 or +201012345678): ')); pre = None
            if phone.startswith('+20') and len(phone) != 13:
                print(f'  {phone} has {len(phone) - 3} digits after +20 — Egyptian mobiles have 10. Try again.'); continue
            try:
                await c.send_code_request(phone); break
            except errors.PhoneNumberInvalidError:
                print('  Telegram says that number is invalid. Try again.')
        while True:
            code = input('Code Telegram sent you (in the Telegram app): ').strip()
            try:
                await c.sign_in(phone, code); break
            except errors.SessionPasswordNeededError:
                import getpass
                await c.sign_in(password=getpass.getpass('Two-step verification password: ')); break
            except (errors.PhoneCodeInvalidError, errors.PhoneCodeEmptyError):
                print('  Wrong code, try again.')
    me = await c.get_me()
    print(f'\n✓ Logged in as {me.first_name}. You can close this window and tell Claude it is done.')
    await c.disconnect()
asyncio.run(main())
