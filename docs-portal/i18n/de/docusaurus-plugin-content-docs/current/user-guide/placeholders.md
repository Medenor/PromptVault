---
title: Platzhalter
sidebar_position: 4
---

# Platzhalter

Platzhalter verwandeln einen statischen Prompt in eine wiederverwendbare Vorlage: Schreiben Sie ein Token in eckigen Klammern wie `[DURATION]` oder in geschweiften Klammern wie `{DURATION}` irgendwo im Inhalt eines Prompts, und der Lesebereich bietet Ihnen ein Feld, um es vor dem Kopieren auszufüllen.

## Erkannte Syntax {#recognized-syntax}

Ein Platzhaltername muss aus 2 oder mehr Zeichen bestehen — Großbuchstaben, Ziffern, Unterstriche oder Leerzeichen — zum Beispiel `[DURATION]`, `[TYPE OF PRESENTATION]` oder `{MAX_RETRIES}`. Kleinbuchstaben, gemischte Groß-/Kleinschreibung und Bindestrich-Tokens (wie `[Duration]` oder `[YYYY-MM-DD]`) werden **nicht** als Platzhalter erkannt und bleiben als reiner Text stehen, ebenso wie einzelne Klammern, die kein passendes Paar bilden.

`[DURATION]` und `{DURATION}` werden als zwei unterschiedliche Platzhalter behandelt, obwohl sie sich einen Namen teilen — die Klammer- und Geschweifte-Klammer-Syntax verschmelzen nicht.

## Werte beim Kopieren ausfüllen {#filling-in-values-on-copy}

Enthält ein Prompt Platzhalter, zeigt der Lesebereich über dem Text ein Feld zum Ausfüllen mit einem Eingabefeld pro eindeutigem Platzhalter. Kommt derselbe Platzhalter mehrfach vor, erhält er trotzdem nur ein Feld — der eingegebene Wert ersetzt jedes Vorkommen. Der Text darunter ändert sich beim Tippen: offene Platzhalter sind bernsteinfarben hervorgehoben, ausgefüllte Werte blau. **Kopieren** kopiert genau den angezeigten Text. Das Token eines leeren Feldes wird unverändert kopiert.

Prompts ohne Platzhalter haben dieses Feld nicht und werden sofort kopiert. Die Werte werden nie gespeichert und beim Wechsel zu einem anderen Prompt gelöscht.

## Platzhalter an anderer Stelle in PromptVault {#placeholders-elsewhere-in-promptvault}

Außerhalb des Lesebereichs wird ein Platzhalter-Token überall als gewöhnlicher Text behandelt: Der [Versionsverlauf](./versioning.md) speichert den Rohinhalt jeder Version mit unveränderten Tokens, die [Suche](./search.md) sowie die Kategorie-/Tag-Filterung behandeln Platzhaltertext wie jeden anderen Text, und [exportierter](./import-export.md) Inhalt enthält die ursprünglichen, nicht ersetzten Tokens. Die Versionsverlaufs- und Vergleichsansichten sind schreibgeschützt und bieten keine Platzhalterfelder — um eine ältere Version mit ausgefüllten Werten zu kopieren, stellen Sie diese zuerst wieder her und verwenden dann die normale Kopieren-Aktion.
