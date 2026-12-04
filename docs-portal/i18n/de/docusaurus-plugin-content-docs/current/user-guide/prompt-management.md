---
title: Prompts verwalten
sidebar_position: 1
---

# Prompts verwalten

Die Hauptseite von PromptVault ist ein Karten-Raster: Jeder sichtbare Prompt wird als Karte angezeigt, und die tägliche Arbeit — Erstellen, Bearbeiten, Löschen und Favorisieren — erfolgt direkt aus diesem Raster.

## Orientierung in PromptVault {#finding-your-way-around}

Jede Seite der angemeldeten Anwendung zeigt dieselbe obere Leiste, sodass die Navigation immer am gleichen Ort ist.

- **Ansichten.** **Bibliothek**, **Favoriten**, **Mit mir geteilt** und **Skills** stehen nebeneinander in der Leiste. Jede Ansicht hat eine eigene Adresse (`/favorites`, `/shared` und `/skills`; die Bibliothek ist die Startseite), sodass Sie sie als Lesezeichen speichern, in einem neuen Tab öffnen oder die Seite neu laden können, ohne Ihre Position zu verlieren. Die Bibliothek listet Prompts und Skills gemeinsam; die drei anderen Ansichten zeigen einen Ausschnitt davon.
- **Neu.** Die blaue Schaltfläche öffnet ein Menü zum Erstellen eines Prompts oder zum Importieren eines [Skills](./skills.md).
- **Einstellungen.** Dieses Menü enthält **Organisieren** ([**Kategorien**](./categories.md) und [**Tags**](./tags.md)), [**Importieren/Exportieren**](./import-export.md), [**Sicherungen**](./backups.md), **Profil**, **Verwaltung** (nur für Administratoren) und **Dokumentation**.
- **Konto.** Dieses Menü enthält die Sprachauswahl, **Profil** und **Abmelden**. Ist die Authentifizierung deaktiviert, entfallen **Mit mir geteilt**, **Profil** und **Abmelden**, und das Menü bietet nur noch die Sprache an.
- **Kleine Bildschirme.** Die Schaltfläche **Menü** öffnet eine Schublade mit denselben Einträgen. Die Such- und Filtersteuerung wandert in ein Feld **Filter** am Anfang der Liste.

## Einen Prompt erstellen {#creating-a-prompt}

Das Erstellen eines Prompts erfordert einen Titel und den eigentlichen Prompt-Inhalt; Kategorie und Tags sind optional. Das erste Speichern erzeugt außerdem die erste Version des Prompts mit einer Commit-Nachricht (standardmäßig „Initial commit", falls keine angegeben wird), sodass sie von Anfang an im [Versionsverlauf](./versioning.md) dieses Prompts erscheint.

## Einen Prompt bearbeiten {#editing-a-prompt}

Das Bearbeiten von Titel, Inhalt, Kategorie oder Tags eines Prompts erzeugt eine neue Version, statt die alte stillschweigend zu überschreiben — jedes Speichern wird nachverfolgt, und Sie können jederzeit eine frühere Version einsehen (oder zu ihr zurückkehren). Sie wählen die Commit-Nachricht für jede Bearbeitung, genauso wie bei der ursprünglichen Erstellung.

## Einen Prompt löschen {#deleting-a-prompt}

Das Löschen eines Prompts ist ein weiches Löschen: Der Prompt wird aus dem Raster ausgeblendet, aber seine Daten und der vollständige Versionsverlauf bleiben erhalten, statt endgültig zerstört zu werden, sodass eine Wiederherstellung weiterhin möglich bleibt. Nur der Eigentümer des Prompts oder ein Administrator kann ihn löschen.

## Favorisieren {#favoriting}

Jeder Prompt kann über seine Karte als Favorit markiert werden. Öffnen Sie **Favoriten** in der oberen Leiste, um nur die von Ihnen am häufigsten genutzten Prompts zu sehen. Nur der Eigentümer des Prompts kann dessen Favoritenstatus umschalten — Favorisieren ist eine persönliche Markierung, keine geteilte.

## Filtern und Durchsuchen {#filtering-and-browsing}

In jeder Ansicht kann das Raster nach [Kategorie](./categories.md), nach [Tag](./tags.md) oder nach einer [Such](./search.md)-Anfrage gefiltert werden, und die Ergebnisse werden paginiert — siehe [Pagination](./pagination.md) für die Funktionsweise von „Mehr laden" bei großen Bibliotheken.
