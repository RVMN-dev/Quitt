-- Ein Eintrag pro Handy. dev = 1: Handy, auf dem das Dev-Passwort eingegeben wurde.
CREATE TABLE nutzer (id TEXT PRIMARY KEY, name TEXT NOT NULL, geraet TEXT, version TEXT, seit INTEGER NOT NULL, zuletzt INTEGER NOT NULL, offen INTEGER NOT NULL DEFAULT 1, dev INTEGER NOT NULL DEFAULT 0);
-- Gruppen eines Handys: art k = Klaus€, s = Sp\it; h = Fingerabdruck des Gruppencodes (der Code selbst wird nie geschickt)
CREATE TABLE gruppe (nutzer TEXT NOT NULL, art TEXT NOT NULL, h TEXT NOT NULL, PRIMARY KEY (nutzer, art));
CREATE INDEX gruppe_h ON gruppe (art, h);
CREATE TABLE abo (nutzer TEXT PRIMARY KEY, endpoint TEXT NOT NULL UNIQUE, p256dh TEXT NOT NULL, auth TEXT NOT NULL, seit INTEGER NOT NULL);
-- Warteschlange: was nicht sofort rausgeht, schickt die Minuten-Wache
CREATE TABLE post (id INTEGER PRIMARY KEY AUTOINCREMENT, nutzer TEXT NOT NULL, nachricht TEXT NOT NULL, zeit INTEGER NOT NULL, versuche INTEGER NOT NULL DEFAULT 0);
CREATE TABLE fehler (id INTEGER PRIMARY KEY AUTOINCREMENT, nutzer TEXT, name TEXT, text TEXT NOT NULL, version TEXT, zeit INTEGER NOT NULL);
CREATE TABLE feedback (id INTEGER PRIMARY KEY AUTOINCREMENT, nutzer TEXT, name TEXT, text TEXT NOT NULL, zeit INTEGER NOT NULL, ok INTEGER NOT NULL DEFAULT 0);
CREATE TABLE zaehler (name TEXT NOT NULL, stunde INTEGER NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (name, stunde));
