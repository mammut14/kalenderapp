# Leitstern

Ein ruhiger Tagesplaner als Webapp (PWA) fürs iPhone – frei nachempfunden dem Workflow aus dem Video
„Der beste Task Manager aller Zeiten“: Aufgaben nach **Tagen** statt nach Uhrzeiten planen, immer nur
**eine Aufgabe im Fokus**, Zeit **messen**, eine **Done-Liste** und wöchentliche **Reflexion**.
Statt Zielen gibt es **Kategorien** (z. B. Studium, Sport, Haushalt).

## Funktionen

- **Heute** – Aufgabenliste mit Filter nach Kategorie, Done-Liste. Daneben das **Logbuch**: keine
  Zeitblöcke, sondern die tatsächlich gearbeitete Zeit. Stunden heute und diese Woche.
- **Plan** – Wochen-Board mit einer Spalte pro Tag (seitlich wischen) plus „To-Do-Liste“. Aufgaben per Ziehen
  in einen anderen Tag verschieben (iPhone: lange drücken, dann ziehen). Reihenfolge per Ziehen oder ▲▼,
  Tag im Bearbeiten-Dialog ändern. Unerledigtes von gestern wandert automatisch auf heute.
- **Vorschläge beim Eintippen** – beim Hinzufügen einer Aufgabe schlägt Leitstern frühere Aufgaben vor, die mit dem
  Getippten beginnen (z. B. „Hau“ → „Hausaufgaben“). Antippen übernimmt den Titel (und die frühere Kategorie);
  am Laptop auch mit ↓/↑ und Tab.
- **Wiederkehrende Aufgaben** – im Aufgaben-Dialog „Wiederholen: Jede Woche“ oder „Alle 2 Wochen“ und die Wochentage wählen (z. B. Mo).
  Leitstern legt die Aufgabe dann für die nächsten 4 Wochen an jedem dieser Tage an (Symbol ↻). Einzelne Termine
  lassen sich abhaken, verschieben oder löschen; beim Löschen fragt Leitstern: nur diese, diese und folgende oder alle. Änderungen an Titel/Kategorie/Wochentagen
  gelten für alle späteren offenen Termine; „Nie“ beendet die Serie.
- **To-Do-Liste** – nicht dringende Aufgaben ohne festen Tag (in „Heute“ und als Spalte im Plan). Play macht
  daraus die erste Aufgabe für heute (Kategorie „To-Do's“) und startet den Timer; erledigt verschwindet sie von der Liste.
- **Kurze Pausen:** Startest du dieselbe Aufgabe nach höchstens 5 Min. 1 s wieder, bleibt es im Kalender ein
  Zeitblock (inkl. Pause). Gezählt wird nur die Arbeitszeit, die Pause wird im Rückblick herausgerechnet.
- **Kalender** – Wochenansicht: Termine (feste Zeitblöcke, z. B. Zahnarzt; Start und Ende jeweils mit Datum und
  Uhrzeit, also auch über mehrere Tage) als volle Blöcke und die
  tatsächlich gearbeitete Zeit schraffiert. Auf eine freie Uhrzeit tippen oder „+ Termin“ legt einen Termin an.
  „Im Rückblick zählen“ am Termin (auch bei Serien): Nach dem Termin fragt Leitstern in „Heute“ „Stattgefunden?“
  (Ja/Nein, Minuten anpassbar). Nur bei Ja zählt die Zeit in der Kategorie des Termins. Im Termin lässt sich die Antwort ändern.
  Zoom in Kalender und Logbuch: stufenlos, Knöpfe − / + in 35-%-Schritten (Klick auf die Prozentzahl setzt zurück) oder Strg + Mausrad bzw. Zwei-Finger-Zoom.
  Mit der Maus lassen sich Termine verschieben (auch auf andere Tage) und am unteren Rand verlängern/verkürzen.
  Termine erscheinen auch in „Heute“ und im Logbuch (nicht im Plan). Wiederholen: nie, täglich, wöchentlich,
  alle 2 Wochen, monatlich, jährlich oder eigen (alle N Tage/Wochen/Monate/Jahre, bei Wochen mit Wochentagen),
  optional mit Enddatum. Bei Serien: nur diesen, diesen und folgende oder alle Termine ändern/löschen.
- **Fokus** – Vollbild mit nur der aktuellen Aufgabe und großem Timer (Start/Pause), Notizen. Optional
  **Pomodoro** (läuft klein oben rechts mit, Klick darauf zum Anhalten/Beenden): Fokus und Pause im Wechsel, Standard 25/5 Min., Zeiten einstellbar,
  Gong + kurzer Hinweis + Systembenachrichtigung am Ende jeder Phase, „Erledigt“ → die nächste kommt
  automatisch (ihr Timer startet erst mit „Start“).
- **Kategorien** – farbige Kategorien anlegen, bearbeiten, archivieren; Stunden pro Woche/gesamt.
- **Rückblick** – erfasste Zeit, Tagesschnitt, Stunden pro Tag (Tag antippen = Statistik für diesen Tag: Kategorien, Aufgaben, Zeitblöcke, Erledigtes) und Kategorie, Verlauf der letzten Wochen,
  Reflexionsfragen und Done-Liste der Woche.
- Dunkles Design mit Goldakzent (Hell optional), offline nutzbar, Export/Import als JSON-Backup.
- Tastatur am Computer: `N` neue Aufgabe, `F` Fokus, `Strg/⌘ + Enter` im Fokus erledigen.

## Daten

Alles bleibt lokal im Browser (localStorage) auf dem jeweiligen Gerät. Es gibt keinen Server und keine
Synchronisation. Sichere die Daten ab und zu über ⚙︎ → Exportieren.

## Aufs iPhone

1. Die GitHub-Pages-Adresse in **Safari** öffnen.
2. Teilen-Symbol → **Zum Home-Bildschirm**.
3. Leitstern startet danach wie eine App im Vollbild.

## Lokal starten

Am einfachsten: `Leitstern starten.cmd` doppelt anklicken (startet http://localhost:8000 und öffnet den Browser; Fenster offen lassen).
Oder von Hand:

```
python -m http.server 8765
```
und http://localhost:8765 öffnen. Icons neu erzeugen: `node tools/make-icons.js`.
Bei Änderungen an den Dateien die Version in `sw.js` und die `?v=` in `index.html` erhöhen.

## iCloud-Kalender anzeigen (nur lesen)

Leitstern kann einen Kalender aus der iPhone-Kalender-App anzeigen. Er wird beim Öffnen, alle 5 Minuten
und beim Zurückkehren in die App neu geladen. Ändern kannst du ihn weiterhin nur in der Kalender-App.

So funktioniert es: iCloud gibt den Kalender als „Öffentlicher Kalender“ unter einem geheimen Link frei.
Ein kleiner Cloudflare Worker (`worker/worker.js`) in deinem eigenen kostenlosen Cloudflare-Konto holt den
Kalender dort ab und reicht ihn an Leitstern weiter. Der Worker speichert nichts. Der iCloud-Link liegt nur als
Secret im Worker, Leitstern kennt nur die Worker-Adresse und einen Schlüssel.

1. **iCloud-Link holen:** iPhone → Kalender-App → unten „Kalender“ → beim gewünschten Kalender auf ⓘ →
   „Öffentlicher Kalender“ einschalten → „Link teilen …“ → kopieren (beginnt mit `webcal://`).
2. **Cloudflare-Konto:** auf dash.cloudflare.com kostenlos registrieren und E-Mail bestätigen.
3. **Worker anlegen:** „Workers & Pages“ → „Create“ → „Create Worker“ (Hello World) → Name
   `leitstern-kalender` → „Deploy“ → „Edit code“ → Inhalt von `worker/worker.js` einfügen → „Deploy“.
4. **Schlüssel:** in Leitstern ⚙︎ → iCloud-Kalender → „Erzeugen“ → „Kopieren“.
5. **Secrets im Worker:** Worker → „Settings“ → „Variables and Secrets“ → „Add“ → Typ „Secret“:
   `ICS_URL` = iCloud-Link, `ACCESS_KEY` = Schlüssel aus Schritt 4 → „Deploy“.
6. **Verbinden:** Worker-Adresse (`https://leitstern-kalender.<name>.workers.dev`) in Leitstern eintragen →
   „Verbinden & testen“.

Weitere Kalender (z. B. ein abonnierter Kalender): im Worker zusätzlich Secrets `ICS_URL_2`, `ICS_URL_3` … anlegen.
In Leitstern unter ⚙︎ → „Verbinden & testen“ erscheint dann jeder Kalender mit eigenem Namen und eigener Farbe.

## Synchronisation Laptop ↔ iPhone

Leitstern gleicht Aufgaben, Termine, Zeiten und Einstellungen über denselben Cloudflare Worker ab
(Endpunkt `/sync`, gespeichert in Cloudflare KV, geschützt mit `ACCESS_KEY`). Beim Start, alle 30 Sekunden,
beim Zurückkehren in die App und kurz nach jeder Änderung. Änderungen beider Geräte werden zusammengeführt,
gelöschte Einträge kommen nicht zurück.

1. **KV anlegen:** Cloudflare → Storage & Databases → KV → „Create“ → Name `leitstern`.
2. **Binden:** Worker → Settings → Bindings → „Add“ → KV namespace → Variablenname `LEITSTERN_KV`, Namespace `leitstern` → speichern.
3. **Neuen Code:** Worker → „Edit code“ → Inhalt von `worker/worker.js` einfügen → „Deploy“.
4. **Laptop:** Leitstern → ⚙︎ → Synchronisation → Worker-Adresse + Schlüssel (wie beim iCloud-Kalender) → „Verbinden“.
   Ist der Server noch leer, werden die Daten des Laptops hochgeladen.
5. **iPhone:** Auf dem Laptop „Verbindungslink fürs andere Gerät kopieren“, den Link aufs iPhone schicken,
   in Leitstern (Home-Bildschirm-App) unter ⚙︎ → „Verbindungslink einfügen“ → „Verbinden“ → „Server-Daten übernehmen“.

Kostenloses KV-Kontingent: 1.000 Schreibvorgänge pro Tag. Leitstern schreibt nur, wenn sich wirklich etwas geändert hat.

## iPhone-Gesten

- **Ansicht wechseln:** nach links/rechts wischen (Heute → Plan → Kalender → Kategorien → Rückblick → Fokus).
- **Kalender:** Wischen in der Mitte wechselt den Tag. Die Ansicht wechselt man dort über die Menüleiste unten oder ganz am Bildschirmrand.
- **Plan:** Wischen auf den Tagesspalten blättert durch die Tage; Ansicht wechseln über Menüleiste, Rand oder die Überschrift.

## Claude-Connector (Claude liest und schreibt Leitstern)

Derselbe Worker bietet unter `/mcp/<ACCESS_KEY>` eine MCP-Schnittstelle. Damit kann Claude (claude.ai, Claude-App
auf dem iPhone, Claude Code) Aufgaben, To-Dos, Termine und erfasste Zeiten lesen sowie Aufgaben und Termine anlegen,
ändern, abhaken und löschen. Claude arbeitet wie ein weiteres Gerät: Änderungen landen im Sync-Stand und erscheinen
in der App beim nächsten Abgleich (spätestens nach 30 Sekunden). Die eingebundenen iCloud-Kalender sieht Claude nicht.

1. **Worker aktualisieren:** Worker → „Edit code“ → Inhalt von `worker/worker.js` einfügen → „Deploy“.
2. **Connector anlegen:** claude.ai → Einstellungen → Connectors → „Benutzerdefinierten Connector hinzufügen“ →
   Name `Leitstern`, URL `https://leitstern-kalender.<name>.workers.dev/mcp/<Schlüssel>` (Schlüssel wie beim Sync) → „Hinzufügen“.
3. Im Chat über das Werkzeug-Menü „Leitstern“ einschalten und z. B. fragen: „Was steht heute an?“

Werkzeuge: `leitstern_uebersicht`, `aufgaben_lesen`, `aufgabe_anlegen`, `aufgabe_aendern`, `aufgabe_loeschen`,
`aufgaben_serie_beenden`, `muster_lesen` (wann welche Kategorie typischerweise erledigt wird, wie lange Aufgaben wirklich dauern), `termine_lesen`, `termin_anlegen`, `termin_loeschen`, `zeiten_lesen`. Wiederkehrende Aufgaben (jede Woche / alle 2 Wochen an gewählten Wochentagen) und Terminserien kann Claude ebenfalls anlegen. Die URL enthält den Schlüssel, also nicht weitergeben.
