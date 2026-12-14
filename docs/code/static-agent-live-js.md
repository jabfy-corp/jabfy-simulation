# `sim/dashboard/static/agent-live.js`

> **Rôle** — Suit une demande en direct (flux SSE) et garde la liste des étapes de l'agent, chacune avec l'état avant et après.

Dépôt : [jabfy-simulation](README.md) · statut : **actif**

## À retenir

- `select(index)` choisit une étape (désactive le suivi), `select(null)` le réactive ; `move(delta)`, `goto("start"|"end")`.
- Nœud = `{id, name, path, t0, t1, error, fields, before, after, update}`.
- Pas de DOM : les vues s'abonnent par `listeners`.
