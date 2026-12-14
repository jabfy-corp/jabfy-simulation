# `sim/dashboard/static/state-view.js`

> **Rôle** — Rend l’état de l’agent à chaque étape, dans un seul langage visuel (pas de JSON brut, pas de menus dépliants).

Dépôt : [jabfy-simulation](README.md) · statut : **actif**

## À retenir

- `kindOf(node)` classe l’étape : Modèle (appels_llm augmente), Guard (sous-graphe de sécurité), Outil (nouveaux messages avec appel d’outil), Code sinon.
- `headline(node)` : une ligne qui dit ce que l’étape a fait.
- `renderStep(box, node, view)` : vues Changements (diff avant/après), Reçu, Rendu, État complet.
- Logique pure testée par `tests/state_view.test.mjs` (lancé par pytest).
- Le prompt système brut et la réflexion interne du modèle ne sont pas dans le flux du core : non affichés.

## Relations

- **Utilise** : [sim/dashboard/static/ui.js](static-ui-js.md)
- **Utilisé par** : `graph.js`
