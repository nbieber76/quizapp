# Fünfzig

Themenneutrale Test-App als installierbare Web-App. Kein Build-Schritt, keine Abhängigkeiten, kein Server-Code.

## Veröffentlichen mit GitHub Pages

1. Neues Repository anlegen und den Inhalt dieses Ordners in den Hauptzweig legen.
2. Settings > Pages: „Deploy from a branch“, Zweig `main`, Ordner `/ (root)`.
3. Optional unter „Custom domain“ eine Subdomain eintragen, z. B. `quiz.deine-domain.de`, und beim Domain-Anbieter einen CNAME auf `<benutzername>.github.io` setzen.
4. „Enforce HTTPS“ aktivieren. Ohne HTTPS funktioniert der Offline-Modus nicht.

Auf jedem anderen Webspace genügt es, den Ordner hochzuladen.

## Installieren

- iPhone und iPad: Adresse in Safari öffnen, Teilen, „Zum Home-Bildschirm“. Danach die App einmal online starten.
- Rechner: In Chrome oder Edge über das Installationssymbol in der Adresszeile.

## Tests bearbeiten

Im Browser unter `editor.html` (Link „Tests bearbeiten“ auf der Startseite). Ansehen und Entwürfe gehen ohne Zugang. Zum Veröffentlichen ist ein Fine-grained Token für dieses Repository mit „Contents: Read and write“ nötig. Er bleibt im Browser und geht nur an api.github.com. Test und Verzeichnis landen in einem gemeinsamen Commit.

Von Hand: `tests/<id>.json` anlegen (Dateiname gleich `id`, nur Buchstaben, Ziffern, Bindestrich) und in `tests/index.json` eintragen.

Der direkte Link lautet `https://<adresse>/#<id>`. Die App lädt die 14 neuesten Tests für die Offline-Nutzung vor.

## Fragetypen (Schema 1)

Jede Frage hat `id`, `type`, `area`, `level` (1 bis 3), `prompt`, `explanation` und `source` (`title`, `url`).

| `type` | Zusätzliche Felder |
|---|---|
| `single` | `options`, `answer`: Liste mit einem Index |
| `multi` | `options`, `answer`: Liste der richtigen Indizes |
| `truefalse` | `answer`: `true` oder `false` |
| `match` | `pairs`: Liste aus `[Begriff, Beschreibung]` |
| `order` | `items` in der richtigen Reihenfolge |
| `number` | `answer`, `unit`, `tolerance` |
| `text` | `accept`: Liste zulässiger Antworten |

Die App mischt Fragen und Antworten selbst. Erklärungen dürfen sich deshalb nicht auf Buchstaben oder Positionen beziehen.

## Trennung von App und Inhalten

- App: `index.html`, `app.css`, `app.js`, `sw.js`, dazu der Editor (`editor.html`, `editor.js`) und die Formatregeln (`schema.js`). Enthält keine einzige Frage.
- Inhalte: `tests/`. Reine Daten nach dem Schema oben.
- Lernstand: im Browser des jeweiligen Geräts, nie im Repository.

Vor jedem Veröffentlichen neuer Tests: `node tools/pruefen.mjs`

## Fehlerkartei

Jede falsch beantwortete oder ausgelassene Frage kommt in die Kartei. Richtig beantwortet, wird sie nach 1, 3, 7 und 21 Tagen erneut vorgelegt und gilt danach als gelernt. Ein Fehler setzt sie auf den Anfang zurück.

Die Übersicht `#fehler` zeigt alle falschen und übersprungenen Fragen, `#fehler/<id>` nur die eines Tests.

## App ändern

Nach Änderungen an App-Dateien in `sw.js` die Version (`app-v3`) erhöhen, sonst zeigen installierte Geräte weiter den alten Stand. Für neue Tests ist das nicht nötig.

Schrift: Atkinson Hyperlegible Next, SIL Open Font License (`fonts/OFL.txt`).
