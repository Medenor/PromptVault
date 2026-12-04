---
title: Tags
sidebar_position: 3
---

# Tags

Anders als Kategorien kann ein Prompt gleichzeitig mehrere Tags tragen, was Tags besser für bereichsübergreifende Markierungen geeignet macht — wie `kundensichtbar` oder `zu-überprüfen` — als die einzelne grobe Gruppierung, die eine Kategorie bietet.

## Tags erstellen und zuweisen {#creating-and-assigning-tags}

Ein Tag hat einen Namen, eine optionale Beschreibung, eine optionale Farbe und kann optional einen übergeordneten Tag haben, wodurch sich eine einfache Tag-Hierarchie aufbauen lässt (ein Tag kann nicht sein eigener übergeordneter Tag sein, und Zyklen werden abgelehnt). Tags werden einem Prompt beim Erstellen oder Bearbeiten zugewiesen; die Eingabe eines noch nicht existierenden Tag-Namens erstellt ihn.

## Nach Tag filtern {#filtering-by-tag}

Das Haupt-Prompt-Raster kann nach Tag gefiltert werden, um die Ansicht auf Prompts mit dieser Markierung einzugrenzen.

## Massen-Tag-Pflege {#bulk-tag-maintenance}

Die Seite Tags (**Einstellungen**, dann **Organisieren**, dann **Tags**) bietet mehrere Massenoperationen, um Ihre Tag-Liste übersichtlich zu halten:

- **Zusammenführen** — eine oder mehrere Quell-Tags in einen einzigen Ziel-Tag zusammenfassen und alle Prompts, die einen Quell-Tag hatten, neu zuweisen.
- **Massenlöschung** — mehrere Tags gleichzeitig entfernen; das Löschen eines noch auf Prompts verwendeten Tags erfordert eine explizite „erzwungene" Bestätigung.
- **Suchen und Ersetzen** — einen Tag überall gleichzeitig umbenennen, wobei er mit dem Ersatz-Tag zusammengeführt wird, falls dieser bereits unter diesem Namen existiert.
- **Bereinigung verwaister Einträge** — Tags ohne zugeordnete Prompts (ungenutzte Tags) und Prompts ohne zugeordnete Tags (nicht getaggte Prompts) auflisten, um beide Seiten zu bereinigen.

Zusammenführen, Massenlöschung und Suchen-und-Ersetzen können alle unmittelbar nach ihrer Ausführung rückgängig gemacht werden.

## Tag-Analyse {#tag-analytics}

Eine Tag-Analyseansicht zeigt Ihre am häufigsten und am seltensten verwendeten Tags sowie die Tag-Paare, die am häufigsten gemeinsam auf demselben Prompt auftreten — nützlich, um redundante oder zu eng gefasste Tags zu erkennen.
