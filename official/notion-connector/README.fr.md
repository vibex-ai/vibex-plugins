# Notion

Recherchez, lisez, créez et mettez à jour vos pages Notion directement depuis Vibex, sans basculer vers votre navigateur pendant que vous codez.

## Ce que vous pouvez faire

- **Consulter vos docs en codant** : cherchez des pages, ajoutez des favoris dans la barre latérale et ouvrez n'importe quelle page dans une fenêtre de lecture flottante.
- **Envoyer le contexte à votre Agent** : transférez une spec ou une note dans la session Agent en un clic.
- **Laisser votre Agent écrire dans Notion** : demandez par exemple :
  - *« Trouve la doc de connexion dans Notion »*
  - *« Enregistre ce résumé de débogage dans une nouvelle page Notion »*
  - *« Ajoute les actions du jour à la page de compte rendu »*

## Démarrer

1. Rendez-vous sur [Notion Integrations](https://www.notion.so/profile/integrations), créez une intégration interne et copiez le jeton (`ntn_...` ou `secret_...`).
2. Ouvrez les pages Notion concernées, cliquez sur **⋯ → Connections** et ajoutez votre intégration.
3. Ouvrez **Paramètres → Plugins → Notion → Configurer**, collez le jeton et enregistrez. (Vous pouvez aussi renseigner un OAuth Client ID / Secret pour vous connecter via le navigateur.)
4. Cliquez sur l'icône **Notion** dans la barre latérale droite.

> **Sécurité** : votre jeton Notion est conservé dans le trousseau du système et n'est jamais exposé en clair au plugin.
