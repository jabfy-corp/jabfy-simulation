# `sim/dashboard/static/ai.js`

> **Rôle** — Onglet IA minimaliste : une zone de demande, un statut discret, la réponse mise en forme. Le détail des étapes vit dans le Graphe (bouton « Voir chaque étape dans le Graphe »).

Dépôt : [jabfy-simulation](README.md) · statut : **actif**

## À retenir

- Utilise `AgentLive` (flux `/api/ai/prompt/stream`) : plus de sondage ni de menus dépliants.
- Ctrl+Entrée envoie la demande.

## Relations

- **Utilise** : [sim/dashboard/static/api.js](static-api-js.md), [sim/dashboard/static/ui.js](static-ui-js.md), [sim/dashboard/static/agent-live.js](static-agent-live-js.md)
- **Utilisé par** : [sim/dashboard/static/app.js](static-app-js.md)
