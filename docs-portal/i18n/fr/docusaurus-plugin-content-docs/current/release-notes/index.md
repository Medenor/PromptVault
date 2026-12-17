---
title: Notes de version
sidebar_position: 1
---

# Notes de version

Points forts des versions récentes de PromptVault. Pour l'historique complet et intégral, consultez `docs/CHANGELOG.md` dans le dépôt.

Pour les étapes de mise à jour, consultez [Mettre à jour PromptVault](../installation/update.md).

## 1.21.0

- **Organiser** : catégories et tags côte à côte, avec renommage, changement de couleur, suppression, création, fusion et Annuler. Il remplace les pages séparées Gérer les catégories et Gérer les tags.
- **Bibliothèque** : défilement continu avec une ligne **Affichage de X sur Y**, un mode **Sélectionner** pour étiqueter, déplacer vers une catégorie ou supprimer en lot, une bascule Brut / Rendu, un onglet Historique, et la visibilité et le partage affichés sur chaque prompt. Les skills s'ouvrent désormais dans le volet de lecture.
- **Administration** : une page Observabilité avec le trafic et la latence des endpoints, la réinitialisation de la 2FA d'un autre compte, le téléchargement des sauvegardes et la suppression de son propre compte.
- **Sécurité** : en production, Swagger UI et ReDoc sont masqués par défaut (`API_DOCS_ENABLED=true` les rétablit), changer de mot de passe déconnecte les autres sessions, l'export CSV neutralise les formules de tableur, et l'application ne charge plus de scripts ni de polices depuis des CDN externes. Mettez à jour dès que possible.
- **Supprimé** : l'écran de hiérarchie des tags, l'ordre des catégories, les analyses, la suppression en lot et la recherche-remplacement, avec leurs routes d'API.
- **Mise à jour** : sauvegardez, reconstruisez les images, appliquez les migrations de base de données et redémarrez. Les noms d'utilisateur qui ne diffèrent que par la casse doivent être résolus par un administrateur avant que la mise à jour se poursuive.

## 1.20.0

- **Correctifs de sécurité** (authentification activée) : un visiteur non connecté pouvait lister et rechercher les prompts marqués « Public (ancien) » ; il ne voit plus rien. La déconnexion ou la révocation d'une session invalide désormais immédiatement son jeton d'accès. Le code utilisé pour activer l'authentification à deux facteurs ne peut plus être réutilisé. Mettez à jour dès que possible.
- **Bibliothèque** : la grille de cartes devient une liste avec un volet de lecture. Les variables se remplissent dans le volet, et chaque prompt a sa propre adresse, conservée après un rechargement ou une connexion.
- **Clavier et tactile** : parcourez la bibliothèque avec les flèches ; les zones tactiles et la gestion du focus sont améliorées.
- **Mise à jour** : sauvegardez, reconstruisez les images et redémarrez. Aucune migration de base de données n'est nécessaire.

## 1.19.0

- **Correctif de sécurité** : lorsque l'authentification est activée, Copier avec le numéro de version exige désormais l'accès au prompt, et la création de prompts exige une connexion. Seuls les éditeurs et les administrateurs peuvent gérer les catégories et les étiquettes ; les visualiseurs ne le peuvent plus. Les scripts qui appellent ces routes doivent s'authentifier. Mettez à jour dès que possible.
- **Corbeille** : les prompts et compétences supprimés vont dans la Corbeille, avec annulation. Ils sont purgés après 30 jours.
- **Recherche** : la nouvelle option **Recherche partielle** trouve le texte n'importe où. **Sensible à la casse** ne concerne plus que les majuscules et les minuscules.
- **Copier avec le numéro de version** : les prompts au format compétence reçoivent la version dans leur frontmatter.
- **Mise à jour** : sauvegardez, reconstruisez les images, appliquez la migration de base de données et redémarrez. La restauration d'une sauvegarde PostgreSQL antérieure à cette version exige un rôle de base de données disposant de `CREATEDB`.

## 1.18.0

- **Correctif de sécurité** : lorsque l'authentification est activée, l'import, l'export et leurs statistiques exigent désormais une connexion. L'export et les statistiques ne couvrent que les prompts que vous pouvez voir, les prompts importés vous appartiennent et seul un administrateur peut utiliser l'import en mode Remplacer. Les scripts qui appellent ces routes doivent s'authentifier.
- **Navigation** : toutes les pages connectées partagent la même barre de navigation, avec un tiroir sur téléphone. Favoris, Partagés avec moi et Compétences ont leur propre page.
- **Thèmes** : choisissez Système, Clair ou Sombre dans votre profil.
- **Enregistrement et raccourcis** : chaque enregistrement crée la version suivante, avec une note de modification facultative. Appuyez sur `/` ou Ctrl/Cmd + K pour rechercher. Nouveau prompt passe à Alt + Maj + N et l'historique à Alt + Maj + H.
- **Corrections** : l'import en mode Remplacer et l'enregistrement d'un prompt ne peuvent plus rester à moitié faits. L'éditeur demande confirmation avant d'abandonner des modifications, et la recherche, les traductions et l'accessibilité sont améliorées.
- **Mise à jour** : sauvegardez, reconstruisez les images, appliquez la migration de base de données et redémarrez.

## 1.17.1

- **Correction de l’API**. Lorsque la limitation de débit est activée, la création et la suppression de prompts ainsi que l’importation et le remplacement d’archives de compétences renvoient désormais le statut attendu et les en-têtes de limitation.
- **Déploiement**. Le guide de production explique comment utiliser un fichier `.env.production` séparé, remplacer le mot de passe par défaut de la base de données et revenir à l’image précédente.

## 1.17.0

- **Correction** : les installations PostgreSQL en 1.16.0 ne démarraient plus (`No module named 'psycopg'`). PromptVault embarque désormais le pilote psycopg v3. Votre `DATABASE_URL` n'a pas besoin de changer : `postgresql://` et `postgresql+psycopg2://` fonctionnent tous deux. SQLite n'est pas concerné.
- **Correctif de sécurité** : PyJWT passe en 2.15.1. Un jeton contenant du JSON très imbriqué faisait répondre les points d'accès de rafraîchissement, de déconnexion et de double authentification par une erreur serveur au lieu d'un 401. Les jetons envoyés dans le corps d'une requête sont désormais limités à 4096 caractères. PromptVault n'accepte que les jetons ES256 : les autres avis de sécurité PyJWT ne s'appliquent pas.
- **Renforcement** : la réinitialisation du mot de passe ne renvoie plus le jeton en clair à l'appelant et journalise une adresse e-mail masquée plutôt que l'adresse réelle.
- **Interface** : sur chaque carte de prompt, Copier est désormais l'action principale (bleue) et Modifier l'action secondaire. Historique, Copier + version, Partager et Supprimer sont dans un menu « Plus d'actions ». L'en-tête est neutre sur toutes les pages. Le mode sombre est corrigé pour les badges, les bannières, les boutons, les liens du pied de page et l'étoile des favoris. Un premier chargement raté de la liste des prompts affiche maintenant une erreur avec un bouton « Réessayer ».
- **Mise à jour** : reconstruisez les images et redémarrez. Aucune migration de base de données n'est nécessaire.

## 1.16.0

- **Correctif de sécurité** : la demande de réinitialisation du mot de passe répond désormais de la même façon que le compte existe ou non, et le lien de réinitialisation n'est plus écrit dans les journaux de l'application. Les liens expirent après une heure, mais vous pouvez purger les anciennes lignes de journal contenant `reset-password?token=`.
- **Correction** : `setup_env.py --from-file` accepte désormais les valeurs YAML sans guillemets (`true`, `20`) et conserve la valeur par défaut des clés absentes du fichier. `DB_POOL_SIZE` est vérifié comme un nombre positif et non plus comme un port.
- **Assistant d'installation** : ses dépendances (`click`, `rich`, `httpx`) passent dans l'extra `setup`, et l'image Docker ne les installe plus. Exécutez `pip install -e ".[setup]"` (ou `make install`) avant `scripts/setup/setup.py`.
- **Build** : la construction du frontend nécessite désormais Node.js 26 ou supérieur.
- **Mise à jour** : reconstruisez les images et redémarrez. Aucune migration de base de données n'est nécessaire.

## 1.15.0

- **Guides pour développeurs d'API** : un nouvel espace Développeur / API explique comment appeler l'API de PromptVault : premiers appels (connexion avec 2FA, lecture, création, recherche, historique) et référence des routes, des permissions, de la pagination et des erreurs. Consultez [Développeur / API](../developer-api/index.md).
- **Guide de mise à jour** : le portail propose désormais un guide pour sauvegarder, mettre à jour, vérifier et restaurer une installation Docker Compose. Consultez [Mettre à jour PromptVault](../installation/update.md).
- **Retour à PromptVault** : chaque page comporte un lien vers l'application. Définissez `DOCS_APP_URL` lors de la construction de l'image de documentation pour pointer vers votre instance.
- **Désormais sur GitHub** : le code source, les tickets et les versions ont quitté Codeberg pour https://github.com/Medenor/PromptVault, et le lien du pied de page suit.

## 1.14.1

- **Correctif** : les fenêtres d'import et de modification de skill respectent désormais le mode nuit au lieu de s'afficher sur fond blanc.

## 1.14.0

- **Skills** : PromptVault stocke désormais des skills (un fichier `SKILL.md` avec scripts, références et autres fichiers) à côté de vos prompts. Importez un skill depuis un `.zip` avec **Nouveau ▾ → Importer un skill**, parcourez ses instructions rendues et son arborescence, modifiez ses détails, remplacez ses fichiers, téléchargez-le en `.zip` ou supprimez-le. Les skills sont recherchables, filtrables par type et inclus dans les sauvegardes de la base. L'historique des versions, le partage, les placeholders et l'import/export en masse ne s'appliquent pas encore aux skills. Consultez la nouvelle page Skills du guide utilisateur.
- **Menus de l'en-tête** : « Nouveau prompt » et « Importer un skill » partagent désormais un menu **Nouveau ▾**, et les liens secondaires passent dans un menu **Plus ▾** sur les écrans de largeur moyenne, pour que la navigation tienne sur une ligne.
- **Correctif de sécurité** : la mise à jour groupée des tags vérifie désormais que vous êtes propriétaire (ou administrateur) de chaque élément sélectionné.
- **Mise à jour** : appliquez la migration de la base et reconstruisez les images. Un rechargement de la page peut être nécessaire une fois pour obtenir les nouvelles traductions.

## 1.13.1

- **Correction** : la reconstruction de l'image Docker sans cache n'échoue plus avec `No module named 'psycopg'` (la dépendance SQLAlchemy est désormais limitée à une version inférieure à 2.1).
- **Correction** : le lien Documentation du menu de l'application fonctionne désormais dans les déploiements Docker. La pile Docker inclut un service `docs` qui sert le portail sur le port 7876. Après la mise à jour, reconstruisez les deux images : `docker-compose build web docs && docker-compose up -d docs web`.

## 1.13.0

- **Authentification à deux facteurs (mot de passe à usage unique temporel, TOTP), facultative** : les utilisateurs peuvent activer une application d'authentification depuis leur profil et recevoir des codes de récupération à usage unique. Les administrateurs peuvent imposer le 2FA par rôle.
- **Lien vers le portail documentaire** : le menu de l’application pointe désormais vers le portail documentaire. L’URL de déploiement est configurée avec `VITE_DOCS_PORTAL_URL` ; le développement local utilise `http://localhost:7876`.
- **Recherche en texte intégral avec classement par pertinence** : la recherche s'appuie désormais sur un véritable index de texte intégral plutôt que sur un simple balayage de sous-chaîne, avec des résultats classés par pertinence et des extraits de correspondance mis en évidence.
- **Version de l'application affichée dans le pied de page**.
- Diverses corrections de fiabilité backend (plantage du rapport de couverture sur les templates, portabilité des migrations, nettoyage de code mort).

## 1.12.0

- **Partage de prompts et collaboration d'équipe** : les propriétaires de prompts peuvent accorder à des collègues un accès en lecture ou en édition sur des prompts individuels, avec un filtre « Partagés avec moi » et un badge distinct entre un partage explicite et un prompt visible par héritage. L'état de partage n'est volontairement pas inclus dans l'export/import — utilisez une sauvegarde/restauration complète si vous avez besoin de le conserver.
- **Changement de visibilité** : les nouveaux prompts sont désormais privés par défaut ; les prompts existant avant cette version ont été considérés « Public (hérité) » et peuvent être rendus privés (de façon irréversible) par leur propriétaire ou un administrateur.
- Refonte interne importante des templates surdimensionnés et des modules TypeScript — aucun changement de comportement visible pour l'utilisateur.
- **Sécurité** : la limitation de débit a été étendue des points de terminaison d'authentification à toutes les actions modifiant l'état et coûteuses (import/export, sauvegardes, actions en masse), désormais réellement par utilisateur plutôt qu'accidentellement globale. Plusieurs risques de XSS stockées liés à un usage non sécurisé d'`innerHTML` ont été corrigés.

## 1.11.0

- Correctifs de sécurité des dépendances (Jinja2, python-multipart, et d'autres) fermant 24 CVE connues.
- Nouvelle tâche CI d'audit de sécurité exécutant des analyses de vulnérabilités des dépendances à chaque push/PR.
- **Espaces réservés dynamiques dans les prompts** : le contenu d'un prompt peut désormais contenir des jetons de type `[NOM]`/`{NOM}`, remplis au moment de la copie.

## 1.10.0

- Pagination côté serveur pour la liste des prompts, afin que les bibliothèques volumineuses se chargent page par page plutôt que la totalité du jeu de données.
- **Système de sauvegarde et restauration amélioré** : chiffrement, stockage cloud (compatible S3, Google Drive, Dropbox), planification et journalisation d'audit pour les sauvegardes, ainsi que plusieurs correctifs de sécurité liés aux sauvegardes (traversée de chemin, XSS stockée, points de terminaison non authentifiés).
- Sélecteur de langue global ajouté à l'en-tête de chaque page.
- Nouveau Makefile de flux de développement (`make install`, `make dev`, `make test`, `make lint`, `make build`) comme point d'entrée unique pour les tâches courantes.
- Améliorations de l'interface adaptée au mobile : navigation optimisée au toucher, prise en charge hors ligne, et possibilité d'installation en tant qu'application web progressive.

## 1.9.0

- **Versionnage sémantique des prompts** : les prompts peuvent désormais se voir attribuer un numéro de version sémantique optionnel (`MAJEUR.MINEUR.CORRECTIF`) à la création ou à l'édition.
