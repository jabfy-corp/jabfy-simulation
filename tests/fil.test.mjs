import assert from "node:assert/strict";
import { actionsOf, LEVELS } from "../sim/dashboard/static/fil.js";

assert.deepEqual(LEVELS.map((l) => l.value), ["", "aucune", "faible", "moyenne", "elevee"]);
const final = { etapes: [
  { type: "debut" },
  { type: "reflexion", texte: "ignoré" },
  { type: "trouver", intention: "lampe salon", appareils: ["lamp-1"] },
  { type: "appel_outil", outil: "allumer", args: { device_id: "lamp-1" } },
  { type: "verdict", device_id: "lamp-1", action: "turn_on", verdict: "EXECUTEE" },
  { type: "verdict", device_id: "lamp-2", action: "turn_off", verdict: "REFUSEE", raison: "hors plan" },
] };
const actions = actionsOf(final, (id) => ({ "lamp-1": "Lampe salon" })[id] || id);
assert.equal(actions.length, 4);
assert.match(actions[0].label, /Recherche/);
assert.match(actions[1].label, /allumer/);
assert.equal(actions[2].state, "ok");
assert.equal(actions[3].state, "refuse");
assert.match(actions[3].detail, /hors plan/);
assert.deepEqual(actionsOf(null), []);
assert.match(actions[0].detail, /Lampe salon/);
assert.match(actions[2].label, /Lampe salon/);
console.log("fil ok");
