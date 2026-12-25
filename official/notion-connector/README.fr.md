# Connecteur Notion

Connecteur officiel Notion sans dépendance externe pour **Vibex**. Recherchez, lisez, créez et complétez vos pages Notion dans le panneau GPUI natif ou le lecteur flottant, envoyez une page à votre Agent actif en un clic et exposez 4 outils Notion en pur JS à tous les Agents.

## Points forts

- **Proxy HTTP hôte adossé au trousseau** : les jetons restent dans le trousseau du système et ne sont injectés que vers `https://api.notion.com/v1/*`.
- **Double authentification** : jeton d'intégration interne ou Notion OAuth 2.0.
- **4 outils Agent pur JS** : `search_pages`, `get_page`, `create_page`, `append_blocks`.
- **Palette de commandes, Skills, Prompts, barre d'état et UI 10 langues**.

## Démarrage rapide

1. Créez une intégration interne sur [Notion Integrations](https://www.notion.so/profile/integrations) et copiez le jeton.
2. Connectez vos pages Notion via **⋯ → Connections**.
3. Enregistrez le jeton dans **Centre de config → Plugins → Connecteur Notion → Paramètres**.
