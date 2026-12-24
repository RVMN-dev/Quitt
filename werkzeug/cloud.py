"""Bereitet Cloudflare für Quitt vor: Datenbank finden oder anlegen, Adresse bestimmen, wrangler.jsonc ausfüllen.

  python werkzeug/cloud.py              vor jedem Hochladen
  python werkzeug/cloud.py einrichten   danach: setzt die Schlüssel des Servers und schreibt dienst.json

Braucht CLOUDFLARE_API_TOKEN. Die Konto-Nummer findet es selbst. Gibt keine geheimen Werte aus.
"""
import hashlib, json, os, re, subprocess, sys, urllib.error, urllib.request

H = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
KONTO, TOKEN = os.environ.get('KONTO', '').strip(), os.environ.get('CLOUDFLARE_API_TOKEN', '').strip()
if not TOKEN:
    sys.exit('CLOUDFLARE_API_TOKEN fehlt. Bitte im Quitt-Projekt auf GitHub unter Settings > Secrets and variables > Actions eintragen.')
API = 'https://api.cloudflare.com/client/v4/accounts'


def ruf(weg, daten=None, art=None):
    r = urllib.request.Request(API + weg, data=None if daten is None else json.dumps(daten).encode(), method=art, headers={'authorization': 'Bearer ' + TOKEN, 'content-type': 'application/json'})
    try:
        with urllib.request.urlopen(r, timeout=30) as a:
            return json.load(a)['result']
    except urllib.error.HTTPError as e:
        if e.code == 404:
            return None
        sys.exit(f'Cloudflare sagt Nein ({e.code}) bei {weg}. Hat der Schlüssel die Rechte „Workers Scripts: Edit“, „D1: Edit“ und „Account Settings: Read“?')


if not KONTO:
    konten = ruf('') or []
    if len(konten) != 1:
        sys.exit(f'Der Schlüssel sieht {len(konten)} Cloudflare-Konten statt einem. Bitte die Konto-Nummer als CLOUDFLARE_ACCOUNT_ID eintragen.')
    KONTO = konten[0]['id']
API += '/' + KONTO

# Name ist Teil der Adresse, nicht zu erraten, für dieses Konto immer gleich
name = 'quitt-' + hashlib.sha256(('quitt' + KONTO).encode()).hexdigest()[:6]
unter = (ruf('/workers/subdomain') or {}).get('subdomain')
if not unter:
    unter = ruf('/workers/subdomain', {'subdomain': 'q-' + hashlib.sha256(KONTO.encode()).hexdigest()[:10]}, 'PUT')['subdomain']
db = next((x['uuid'] for x in ruf('/d1/database?name=quitt') or [] if x['name'] == 'quitt'), None) or ruf('/d1/database', {'name': 'quitt'})['uuid']
p = os.path.join(H, 'wrangler.jsonc')
s = open(p).read()
s = re.sub(r'"name": "quitt[^"]*"', f'"name": "{name}"', s)
s = re.sub(r'"database_id": "[^"]*"', f'"database_id": "{db}"', s)
s = re.sub(r'"account_id": "[^"]*"', f'"account_id": "{KONTO}"', s)
open(p, 'w').write(s)
adresse = f'https://{name}.{unter}.workers.dev'
print('Adresse des Dienstes:', adresse)

if sys.argv[1:] == ['einrichten']:
    da = {x['name'] for x in ruf(f'/workers/scripts/{name}/secrets') or []}
    werte = {'PUSH_KONTAKT': 'https://rvmn-dev.github.io/Quitt/'}
    pw = os.environ.get('DEV_PASSWORT', '')
    if pw:
        if len(pw) < 10:
            sys.exit('Das Dev-Passwort braucht mindestens 10 Zeichen.')
        werte['DEV_PASSWORT'] = pw
    elif 'DEV_PASSWORT' not in da:
        sys.exit('DEV_PASSWORT fehlt. Bitte im Quitt-Projekt auf GitHub unter Settings > Secrets and variables > Actions eintragen.')
    # Die Push-Schlüssel gibt es nur einmal. Neue würden alle Handys abmelden.
    if not {'PUSH_OEFFENTLICH', 'PUSH_GEHEIM'} <= da:
        js = "const e=require('crypto').createECDH('prime256v1');do e.generateKeys();while(e.getPrivateKey().length!==32);console.log(JSON.stringify([e.getPublicKey('base64url'),e.getPrivateKey('base64url')]))"
        werte['PUSH_OEFFENTLICH'], werte['PUSH_GEHEIM'] = json.loads(subprocess.run(['node', '-e', js], capture_output=True, text=True, check=True).stdout)
    for k, v in werte.items():
        ruf(f'/workers/scripts/{name}/secrets', {'name': k, 'text': v, 'type': 'secret_text'}, 'PUT')
    print('Server-Schlüssel gesetzt:', ', '.join(sorted(werte)))
    open(os.path.join(H, 'dienst.json'), 'w').write(json.dumps({'url': adresse}) + '\n')
