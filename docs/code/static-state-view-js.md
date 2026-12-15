# `sim/dashboard/static/state-view.js`

> **Rôle** — Rend l’état de l’agent à chaque étape, dans un seul langage visuel (pas de JSON brut, pas de menus dépliants).

Dépôt : [jabfy-simulation](README.md) · statut : **actif**

## À retenir

- `kindOf(node)` classe l’étape : Modèle (appels_llm augmente), Guard (sous-graphe de sécurité), Outil (nouveaux messages avec appel d’outil), Code sinon.
- `headline(node)` : une ligne qui dit ce que l’étape a fait.
- `renderStep(box, node, view)` : vues Changements (diff avant/après), Reçu, Rendu, État complet.
- Onglet « Étapes » du panneau Graphe, vue Changements : ce qui est nouveau à cette étape est surligné en jaune (pastille d'une liste absente de l'état d'avant, ligne dont la valeur change en gras), les lignes inchangées sont atténuées. Un champ vide avant et rempli après reste visible : côté Avant il affiche « aucun ». Si tout l'Avant est vide, la colonne Avant se rétrécit.
- `outcomeOf(node)` rend `"refus"` quand l'étape ajoute un verdict refusé, `"echec"` sur une erreur ou un verdict `echec`, `invalide` ou `non_tentee`, sinon `""`. `graph.js` s'en sert : le nœud de cette étape reçoit un cadre rouge et une pastille rouge « ! » (classes `refus` et `echec`, `app.css`).
- Les textes sont coupés à 240 caractères (90 avant).
- Logique pure testée par `tests/state_view.test.mjs` (lancé par pytest) et `tests/graphe_lisibilite.test.mjs` (lancé par `node --test tests/*.mjs`).
- Le prompt système brut et la réflexion interne du modèle ne sont pas dans le flux du core : non affichés.

## Relations

- **Utilise** : [sim/dashboard/static/ui.js](static-ui-js.md)
- **Utilisé par** : `graph.js` (qui importe `outcomeOf`)
