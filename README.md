# Leitstern

Ein ruhiger Tagesplaner als Webapp (PWA) fürs iPhone – frei nachempfunden dem Workflow aus dem Video
„Der beste Task Manager aller Zeiten“: Aufgaben nach **Tagen** statt nach Uhrzeiten planen, immer nur
**eine Aufgabe im Fokus**, Zeit **messen**, eine **Done-Liste** und wöchentliche **Reflexion**.
Statt Zielen gibt es **Kategorien** (z. B. Studium, Sport, Haushalt).

## Funktionen

- **Heute** – Aufgabenliste mit Filter nach Kategorie, Done-Liste. Daneben das **Logbuch**: keine
  Zeitblöcke, sondern die tatsächlich gearbeitete Zeit. Stunden heute und diese Woche.
- **Plan** – Wochen-Board mit einer Spalte pro Tag (seitlich wischen) plus „Später“. Aufgaben per Ziehen
  in einen anderen Tag verschieben (iPhone: lange drücken, dann ziehen). Reihenfolge per Ziehen oder ▲▼,
  Tag im Bearbeiten-Dialog ändern. Unerledigtes von gestern wandert automatisch auf heute.
- **Kalender** – Wochenansicht: Termine (feste Zeitblöcke, z. B. Zahnarzt; Start und Ende jeweils mit Datum und
  Uhrzeit, also auch über mehrere Tage) als volle Blöcke und die
  tatsächlich gearbeitete Zeit schraffiert. Auf eine freie Uhrzeit tippen oder „+ Termin“ legt einen Termin an.
  Termine erscheinen auch in „Heute“, im Logbuch und in den Plan-Spalten. Wiederholen: nie, täglich, wöchentlich,
  alle 2 Wochen, monatlich, jährlich oder eigen (alle N Tage/Wochen/Monate/Jahre, bei Wochen mit Wochentagen),
  optional mit Enddatum. Bei Serien: nur diesen, diesen und folgende oder alle Termine ändern/löschen.
- **Fokus** – Vollbild mit nur der aktuellen Aufgabe und großem Timer (Start/Pause), Notizen, „Erledigt“ → die nächste kommt
  automatisch (läuft der Timer, läuft er für die nächste Aufgabe weiter).
- **Kategorien** – farbige Kategorien anlegen, bearbeiten, archivieren; Stunden pro Woche/gesamt.
- **Rückblick** – erfasste Zeit, Tagesschnitt, Stunden pro Tag und Kategorie, Verlauf der letzten Wochen,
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

```
python -m http.server 8765
```
und http://localhost:8765 öffnen. Icons neu erzeugen: `node tools/make-icons.js`.
Bei Änderungen an den Dateien die Version in `sw.js` und die `?v=` in `index.html` erhöhen.
