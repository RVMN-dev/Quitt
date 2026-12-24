# Quitt-Dienst (Cloudflare)

Kleiner, kostenloser Server für Namen, Benachrichtigungen, Feedback, Fehler und den Dev Screen.
Die Daten von Klaus€ und Sp\it bleiben in Firebase. Gruppencodes kommen beim Dienst nie an, nur ihr Fingerabdruck.

- `server/worker.js` der Dienst, `server/push.js` Web-Push ohne fremde Bibliothek (aus CineView)
- `server/tabellen/` Aufbau der Datenbank (D1)
- `werkzeug/cloud.py` richtet Cloudflare ein und schreibt die Adresse nach `dienst.json`
- `.github/workflows/einrichten.yml` der Ablauf „Quitt einrichten“

## Einrichten (einmal)
1. Unter Settings > Secrets and variables > Actions eintragen: `CLOUDFLARE_API_TOKEN` (Rechte „Workers Scripts: Edit“, „D1: Edit“, „Account Settings: Read“) und `DEV_PASSWORT` (mindestens 10 Zeichen).
2. Unter Actions den Ablauf „Quitt einrichten“ starten. Er legt am Ende `dienst.json` an, danach ist alles aktiv.

Grenzen des kostenlosen Tarifs: 100.000 Anfragen und 100.000 Schreibvorgänge am Tag, geteilt mit CineView. Bei Überschreitung schlagen Anfragen fehl, es wird nichts abgebucht.
