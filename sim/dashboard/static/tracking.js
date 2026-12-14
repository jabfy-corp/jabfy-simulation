/** What the agent did over several turns, computed from the kept turns. No DOM here. */

const REFUSED = /refus|reject|den|block|interdit/i;
const verdictWord = (v) => String(v.verdict || v.status || v.decision || "");

/** Commands the safety check let through and commands it refused, from a turn's verdicts. */
export function commandCounts(verdicts) {
  const list = verdicts || [];
  const refused = list.filter((v) => REFUSED.test(verdictWord(v))).length;
  return { total: list.length, refused, ok: list.length - refused };
}

export const verdictsOf = (turn) => turn.final?.verdicts || turn.last?.verdicts || [];

const plural = (n, word) => `${n} ${word}${n > 1 ? "s" : ""}`;

/** « aucune commande » or « N commande(s) exécutée(s) » for the pill under a reply. */
export function commandsLabel(verdicts) {
  const { ok, refused } = commandCounts(verdicts);
  if (!ok && !refused) return { text: "aucune commande", done: false };
  if (!refused) return { text: `${plural(ok, "commande")} exécutée${ok > 1 ? "s" : ""}`, done: true };
  return { text: `${plural(ok, "commande")} exécutée${ok > 1 ? "s" : ""}, ${plural(refused, "refusée")}`, done: ok > 0 };
}

const VERDICT_FR = { executee: "exécutée", refusee: "refusée", invalide: "invalide", echec: "échec" };
const verdictFr = (word) => VERDICT_FR[word] || word;

const stateParts = (key, value) => {
  if (key === "state") return value === "ON" ? "allumée" : value === "OFF" ? "éteinte" : String(value);
  if (key === "brightness") return `luminosité ${value} %`;
  return `${key} ${typeof value === "object" ? JSON.stringify(value) : value}`;
};

export const stateText = (state) => Object.entries(state || {}).map(([k, v]) => stateParts(k, v)).join(" · ");

const devicesOf = (state) => state?.maison?.devices || [];

const endState = (turn) => turn.last ?? turn.nodes.at(-1)?.after ?? null;

/**
 * One row per thing the agent follows: the devices it touched, the commands it sent, the safety verdicts.
 * `before` is the value before the first turn, `afters[i]` the value after turn i + 1.
 */
export function trackRows(turns, nameOf = (id) => id) {
  const used = turns.filter((t) => t.nodes.length || t.final);
  if (!used.length) return { columns: [], rows: [] };
  const columns = used.map((t) => t.n);
  const rows = [];
  const touched = new Set();
  for (const turn of used) for (const v of verdictsOf(turn)) if (v.device_id) touched.add(v.device_id);
  const firstBefore = used[0].nodes[0]?.before;
  for (const id of touched) {
    const find = (state) => devicesOf(state).find((d) => d.id === id);
    const initial = find(firstBefore);
    rows.push({
      kind: "appareil", label: nameOf(id) || id,
      before: initial ? stateText(initial.state) || "—" : "—",
      afters: used.map((t) => { const device = find(endState(t)); return device ? stateText(device.state) || "—" : "—"; }),
    });
  }
  rows.push({
    kind: "commandes", label: "Commandes envoyées", before: "—",
    afters: used.map((t) => { const { ok, refused } = commandCounts(verdictsOf(t)); return !ok && !refused ? "aucune" : refused ? `${ok} exécutée(s), ${refused} refusée(s)` : `${ok} exécutée(s)`; }),
  });
  rows.push({
    kind: "garde", label: "Verdicts du garde", before: "—",
    afters: used.map((t) => {
      const list = verdictsOf(t);
      return list.length ? list.map((v) => `${verdictFr(verdictWord(v)) || "verdict"}${v.device_id ? ` · ${nameOf(v.device_id) || v.device_id}` : ""}`).join(" ; ") : "aucun";
    }),
  });
  return { columns, rows };
}
