import json, os
from telethon import TelegramClient
here = os.path.dirname(os.path.abspath(__file__))
D = os.path.join(here, 'telegram')
def client():
    cfg = json.load(open(os.path.join(D, 'api.json')))
    return TelegramClient(os.path.join(D, 'session'), cfg['api_id'], cfg['api_hash'])
