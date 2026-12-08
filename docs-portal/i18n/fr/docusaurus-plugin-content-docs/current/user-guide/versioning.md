---
title: Versionnage des prompts
sidebar_position: 1
---

# Versionnage des prompts

PromptVault conserve l’historique de chaque prompt pour vous permettre de suivre ses changements et de restaurer une version antérieure.

## Versionnage automatique {#automatic-versioning}

Chaque enregistrement conserve une copie du prompt et lui attribue le numéro suivant, à partir de #1. Chaque version indique la date, l’auteur et la note de modification.

Remplissez **Qu’avez-vous modifié ? (facultatif)** pour expliquer vos changements. Si vous laissez le champ vide, la note par défaut est « Created » au premier enregistrement ou « Edited » aux suivants.

Ouvrez **Options avancées** pour définir une version sémantique comme `1.0.0`. Le numéro existant apparaît ici lorsque vous modifiez le prompt. Un avertissement s’affiche si vous enregistrez un numéro inférieur.

Dans le menu **⋯** du volet de lecture, **Copier avec le numéro de version** ajoute la version sémantique au prompt copié. Définissez-la dans **Options avancées** pour utiliser cette action. Si le prompt commence par un frontmatter contenant `name` et `description`, comme un `SKILL.md`, la version y est écrite dans `metadata.version`. Sinon, elle est ajoutée en commentaire sur la dernière ligne.

## Consulter l'historique des versions {#viewing-version-history}

Ouvrez l'historique des versions d'un prompt via :

- Le raccourci clavier `Alt+Maj+H`
- Le bouton « Historique des versions » dans l'éditeur de prompt

La fenêtre d'historique liste chaque version de la plus récente à la plus ancienne, avec son message et ses métadonnées, un champ de recherche pour retrouver une version précise, et des actions rapides de comparaison ou de restauration.

## Comparer des versions {#comparing-versions}

Depuis la fenêtre d'historique, sélectionnez deux versions pour voir un diff détaillé sur tous les champs du prompt (titre, contenu, catégorie, tags, notes).

Les champs texte utilisent une mise en évidence des différences au niveau du caractère plutôt qu'au niveau de la ligne, afin que les petites modifications — une correction de faute de frappe, un changement de ponctuation, un mot ajouté — soient faciles à repérer sans être noyées dans un mur de « ligne modifiée ». Les ajouts apparaissent surlignés en vert, les suppressions barrées en rouge, et le texte inchangé reste neutre.

## Revenir à une version antérieure {#reverting-to-a-previous-version}

Depuis la vue de comparaison ou d'historique, vous pouvez restaurer un prompt à une version antérieure. La restauration crée une **nouvelle** version contenant l'ancien contenu — elle ne supprime pas l'historique, donc la restauration elle-même est aussi tracée et peut être annulée en restaurant à nouveau.

## Pourquoi c'est important {#why-this-matters}

Si vous itérez sur un prompt et qu'une nouvelle variante fonctionne moins bien, vous pouvez toujours retrouver ce qui marchait sans avoir à vous souvenir ni à retaper manuellement la formulation précédente.
