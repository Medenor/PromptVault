---
title: Prompt-Versionierung
sidebar_position: 1
---

# Prompt-Versionierung

PromptVault speichert den Verlauf jedes Prompts. So können Sie Änderungen nachvollziehen und frühere Versionen wiederherstellen.

## Automatische Versionierung {#automatic-versioning}

Bei jedem Speichern legt PromptVault eine Kopie des Prompts mit der nächsten fortlaufenden Nummer ab, beginnend bei #1. Jede Version enthält das Datum, den Namen der Person und die Änderungsnotiz.

Beschreiben Sie Ihre Änderungen unter **Was haben Sie geändert? (optional)**. Wenn das Feld leer bleibt, lautet die Standardnotiz beim ersten Speichern „Created“ und danach „Edited“.

Unter **Erweitert** können Sie eine semantische Version wie `1.0.0` vergeben. Beim Bearbeiten steht dort das aktuelle Label. Beim Speichern eines niedrigeren Labels erscheint eine Warnung.

Im Menü **⋯** des Lesebereichs fügt **Mit Versionslabel kopieren** dem kopierten Prompt das semantische Versionslabel hinzu. Legen Sie dafür unter **Erweitert** ein Label fest. Beginnt der Prompt mit einem Frontmatter, das `name` und `description` enthält, wie bei einer `SKILL.md`, wird das Label dort als `metadata.version` eingetragen. Andernfalls wird es als Kommentar in der letzten Zeile angehängt.

## Versionsverlauf anzeigen {#viewing-version-history}

Öffnen Sie den Versionsverlauf eines beliebigen Prompts über:

- Die Tastenkombination `Alt+Umschalt+H`
- Die Schaltfläche „Versionsverlauf" im Prompt-Editor

Das Verlaufsfenster listet jede Version von der neuesten bis zur ältesten mit Änderungsnotiz und Metadaten auf, bietet ein Suchfeld zum Auffinden einer bestimmten Version sowie Schnellaktionen zum Vergleichen oder Wiederherstellen.

## Versionen vergleichen {#comparing-versions}

Wählen Sie im Versionsverlauf-Fenster zwei beliebige Versionen aus, um einen detaillierten Diff über alle Prompt-Felder (Titel, Inhalt, Kategorie, Tags, Notizen) zu sehen.

Textfelder verwenden eine zeichengenaue statt zeilenweise Hervorhebung von Unterschieden, sodass kleine Änderungen — eine Tippfehlerkorrektur, eine Interpunktionsänderung, ein einzelnes hinzugefügtes Wort — leicht zu erkennen sind, statt in einer Flut „geänderter Zeilen" unterzugehen. Einfügungen erscheinen grün hervorgehoben, Löschungen rot durchgestrichen, und unveränderter Text bleibt neutral.

## Zu einer früheren Version zurückkehren {#reverting-to-a-previous-version}

Aus der Vergleichs- oder Verlaufsansicht können Sie einen Prompt auf eine beliebige frühere Version zurücksetzen. Das Zurücksetzen erstellt eine **neue** Version mit dem alten Inhalt — der Verlauf wird nicht gelöscht, sodass auch das Zurücksetzen selbst protokolliert wird und durch erneutes Zurücksetzen rückgängig gemacht werden kann.

## Warum das wichtig ist {#why-this-matters}

Wenn Sie an einem Prompt experimentieren und eine neue Variante schlechter abschneidet, können Sie jederzeit zu dem zurückkehren, was funktioniert hat, ohne sich die vorherige Formulierung merken oder manuell erneut eingeben zu müssen.
