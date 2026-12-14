import assert from "node:assert/strict";
import { commandCounts, commandsLabel, trackRows } from "../sim/dashboard/static/tracking.js";

assert.deepEqual(commandCounts([]), { total: 0, ok: 0, confirm: 0, refused: 0, fail: 0 });
assert.deepEqual(
  commandCounts([{ verdict: "executee" }, { verdict: "refusee" }, { verdict: "a_confirmer" }, { verdict: "echec" }, { verdict: "invalide" }]),
  { total: 5, ok: 1, confirm: 1, refused: 1, fail: 2 },
);
assert.deepEqual(commandCounts([{ verdict: "lu" }, { verdict: "non_tentee" }]), { total: 1, ok: 0, confirm: 0, refused: 0, fail: 1 });
assert.equal(commandsLabel([{ verdict: "lu" }]).text, "aucune commande");
assert.equal(commandsLabel([]).text, "aucune commande");
assert.equal(commandsLabel([]).done, false);
assert.equal(commandsLabel([{ verdict: "executee" }]).text, "1 commande exécutée");
assert.equal(commandsLabel([{ verdict: "executee" }]).state, "ok");
assert.equal(commandsLabel([{ verdict: "executee" }, { verdict: "executee" }]).text, "2 commandes exécutées");
const confirm = commandsLabel([{ verdict: "a_confirmer" }]);
assert.deepEqual([confirm.text, confirm.done, confirm.state], ["1 à confirmer", false, "confirm"]);
const echec = commandsLabel([{ verdict: "echec" }]);
assert.deepEqual([echec.text, echec.done, echec.state], ["1 en échec", false, "fail"]);
assert.equal(commandsLabel([{ verdict: "refusee" }]).text, "1 refusée");
assert.equal(commandsLabel([{ verdict: "invalide" }]).state, "fail");

const turns = [
  { n: 1, nodes: [{}], realBefore: { d1: { state: "OFF" } }, real: { d1: { state: "ON" } }, final: { verdicts: [{ verdict: "executee", device_id: "d1" }] } },
  { n: 2, nodes: [{}], realBefore: { d1: { state: "ON" } }, real: { d1: { state: "ON" } }, final: { verdicts: [{ verdict: "a_confirmer", device_id: "d1" }] } },
  { n: 3, nodes: [{}], real: { d1: { state: "OFF" } }, final: { verdicts: [{ verdict: "echec", device_id: "d1" }] } },
];
const { columns, rows } = trackRows(turns, () => "Lampe salon");
assert.deepEqual(columns, [1, 2, 3]);
assert.equal(rows[0].label, "Lampe salon");
assert.equal(rows[0].before, "éteinte");
assert.deepEqual(rows[0].afters, ["allumée", "allumée", "éteinte"]);
assert.deepEqual(rows.find((r) => r.kind === "commandes").afters, ["1 commande exécutée", "1 à confirmer", "1 en échec"]);
const garde = rows.find((r) => r.kind === "garde").afters.join(" | ");
assert.equal(garde, "exécutée · Lampe salon | à confirmer · Lampe salon | échec · Lampe salon");
assert.doesNotMatch(garde, /a_confirmer|echec/);
assert.deepEqual(trackRows([{ n: 1, nodes: [], final: null }]), { columns: [], rows: [] });
console.log("tracking ok");
