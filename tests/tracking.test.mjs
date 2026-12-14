import assert from "node:assert/strict";
import { commandCounts, commandsLabel, trackRows } from "../sim/dashboard/static/tracking.js";

assert.deepEqual(commandCounts([]), { total: 0, refused: 0, ok: 0 });
assert.deepEqual(commandCounts([{ verdict: "approved" }, { verdict: "refusé" }]), { total: 2, refused: 1, ok: 1 });
assert.equal(commandsLabel([]).text, "aucune commande");
assert.equal(commandsLabel([]).done, false);
assert.equal(commandsLabel([{ verdict: "ok" }]).text, "1 commande exécutée");
assert.equal(commandsLabel([{ verdict: "ok" }, { verdict: "ok" }]).text, "2 commandes exécutées");

const dev = (on) => ({ maison: { devices: [{ id: "d1", name: "Lampe", state: { on } }] } });
const turns = [
  { n: 1, nodes: [{ before: dev(false), after: dev(true) }], last: dev(true), final: { verdicts: [{ verdict: "approved", device_id: "d1" }] } },
  { n: 2, nodes: [{ before: dev(true), after: dev(false) }], last: dev(false), final: { verdicts: [] } },
];
const { columns, rows } = trackRows(turns, () => "Lampe salon");
assert.deepEqual(columns, [1, 2]);
assert.equal(rows[0].label, "Lampe salon");
assert.equal(rows[0].before, "on false");
assert.deepEqual(rows[0].afters, ["on true", "on false"]);
assert.deepEqual(rows.find((r) => r.kind === "commandes").afters, ["1 exécutée(s)", "aucune"]);
assert.deepEqual(trackRows([{ n: 1, nodes: [], final: null }]), { columns: [], rows: [] });
console.log("tracking ok");
