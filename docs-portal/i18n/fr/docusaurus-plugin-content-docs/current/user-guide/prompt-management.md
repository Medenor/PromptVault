---
title: Gérer les prompts
sidebar_position: 1
---

# Gérer les prompts

La page principale de PromptVault est une grille de cartes : chaque prompt visible apparaît sous forme de carte, et le travail quotidien — création, modification, suppression et mise en favori — se fait directement depuis cette grille.

## S'orienter dans PromptVault {#finding-your-way-around}

Chaque page de l'application, une fois connecté, affiche la même barre supérieure : la navigation est toujours au même endroit.

- **Vues.** **Bibliothèque**, **Favoris**, **Partagés avec moi** et **Skills** se suivent dans la barre. Chaque vue a sa propre adresse (`/favorites`, `/shared` et `/skills` ; la bibliothèque est la page d'accueil), ce qui permet de l'enregistrer comme signet, de l'ouvrir dans un nouvel onglet ou de recharger la page sans perdre sa place. La bibliothèque liste ensemble les prompts et les skills ; les trois autres vues en montrent une partie.
- **Nouveau.** Le bouton bleu ouvre un menu pour créer un prompt ou importer un [skill](./skills.md).
- **Paramètres.** Ce menu contient **Organiser** ([**Catégories**](./categories.md) et [**Étiquettes**](./tags.md)), [**Importer/Exporter**](./import-export.md), [**Sauvegardes**](./backups.md), **Profil**, **Administration** (administrateurs uniquement) et **Documentation**.
- **Compte.** Ce menu contient le choix de la langue, **Profil** et **Se déconnecter**. Lorsque l'authentification est désactivée, **Partagés avec moi**, **Profil** et **Se déconnecter** n'apparaissent pas et le menu ne propose plus que la langue.
- **Petits écrans.** Le bouton **Menu** ouvre un tiroir avec les mêmes éléments. Les commandes de recherche et de filtrage passent dans un panneau **Filtres** en haut de la liste.

## Créer un prompt {#creating-a-prompt}

Pour créer un prompt, indiquez un titre et un contenu. La catégorie, les tags et la note de modification sont facultatifs. Le premier enregistrement crée la version #1 dans l’[historique des versions](./versioning.md).

## Modifier un prompt {#editing-a-prompt}

Chaque modification enregistre automatiquement la version numérotée suivante. Utilisez **Qu’avez-vous modifié ? (facultatif)** pour ajouter une note à l’historique.

## Supprimer un prompt {#deleting-a-prompt}

Mettre un prompt ou un skill à la corbeille le masque dans les vues actives et conserve son historique, ses fichiers et ses autorisations de partage. Utilisez **Annuler** après l’action ou ouvrez **Paramètres → Corbeille** pour le restaurer.

La suppression automatique peut intervenir après 30 jours. **Supprimer définitivement** efface immédiatement l’élément, ses versions, ses fichiers et ses autorisations de partage après confirmation. Chaque propriétaire gère ses éléments, les administrateurs les gèrent tous et, lorsque l’authentification est désactivée, tout utilisateur peut gérer la corbeille.

## Mise en favori {#favoriting}

N'importe quel prompt peut être marqué comme favori depuis sa carte. Ouvrez **Favoris** dans la barre supérieure pour n'afficher que les prompts que vous utilisez le plus. Seul le propriétaire du prompt peut basculer son statut de favori — la mise en favori est un marqueur personnel, pas un marqueur partagé.

## Filtrer et parcourir {#filtering-and-browsing}

Dans chaque vue, la grille peut être filtrée par [catégorie](./categories.md), par [tag](./tags.md), ou par requête de [recherche](./search.md), et les résultats sont paginés — voir [Pagination](./pagination.md) pour le fonctionnement du bouton « Charger plus » sur les grandes bibliothèques.
