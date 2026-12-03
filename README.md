# Leitstern

Ein ruhiger Tagesplaner als Webapp (PWA) fürs iPhone – frei nachempfunden dem Workflow aus dem Video
„Der beste Task Manager aller Zeiten“: Aufgaben nach **Tagen** statt nach Uhrzeiten planen, immer nur
**eine Aufgabe im Fokus**, Zeit **messen**, eine **Done-Liste**, wöchentliche **Reflexion**,
**Input-Ziele** (Ziel-Stunden) und **vertikale Kohärenz** von der Vision bis zur einzelnen Aufgabe.

## Funktionen

- **Heute** – Ziel-Arbeit oben, „Sonstiges“ eingeklappt, Done-Liste. Daneben das **Logbuch**: keine
  Zeitblöcke, sondern die tatsächlich gearbeitete Zeit. Ziel-Stunden heute und Wochenfortschritt.
- **Plan** – die nächsten 7 Tage plus „Später“. Reihenfolge per ▲▼, Tag im Bearbeiten-Dialog ändern.
  Unerledigtes von gestern wandert automatisch auf heute.
- **Fokus** – nur die aktuelle Aufgabe, Timer (Start/Pause), Notizen, „Erledigt“ → die nächste kommt
  automatisch (läuft der Timer, läuft er für die nächste Aufgabe weiter).
- **Ziele** – Vision, Jahresziel und wenige farbige Ziele („Quests“) mit Stunden pro Woche/gesamt.
- **Rückblick** – Ziel-Stunden vs. Wochenziel, Stunden pro Tag und Ziel, Wochen-Logbuch,
  Reflexionsfragen und Done-Liste der Woche.
- Hell/Dunkel, offline nutzbar, Export/Import als JSON-Backup.
- Tastatur am Computer: `N` neue Aufgabe, `F` Fokus, `Strg/⌘ + Enter` im Fokus erledigen.

## Daten

Alles bleibt lokal im Browser (localStorage) auf dem jeweiligen Gerät. Es gibt keinen Server und keine
Synchronisation. Sichere die Daten ab und zu über ⚙︎ → Exportieren.

## Aufs iPhone

1. Die GitHub-Pages-Adresse in **Safari** öffnen.
2. Teilen-Symbol → **Zum Home-Bildschirm**.
3. Leitstern startet danach wie eine App im Vollbild.

## Lokal starten

```
python -m http.server 8765
```
und http://localhost:8765 öffnen. Icons neu erzeugen: `node tools/make-icons.js`.
Bei Änderungen an den Dateien die Version in `sw.js` und die `?v=` in `index.html` erhöhen.
