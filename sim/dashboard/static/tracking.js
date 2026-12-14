/** What the agent did over several turns, computed from the kept turns. No DOM here. */

const verdictWord = (v) => String(v.verdict || v.status || v.decision || "");

/** The core's words (guard.py, reponse.py): a reading is not a command; any other unknown word counts as done, as before. */
const kindOf = (word) => {
  if (word === "lu") return "read";
  if (word === "a_confirmer") return "confirm";
  if (/^refus|reject|den|block|interdit/i.test(word)) return "refused";
  if (["echec", "invalide", "non_tentee"].includes(word)) return "fail";
  return "ok";
};

/** Commands by outcome, from a turn's verdicts. */
export function commandCounts(verdicts) {
  const list = (verdicts || []).filter((v) => kindOf(verdictWord(v)) !== "read");
  const n = (kind) => list.filter((v) => kindOf(verdictWord(v)) === kind).length;
  return { total: list.length, ok: n("ok"), confirm: n("confirm"), refused: n("refused"), fail: n("fail") };
}

export const verdictsOf = (turn) => turn.final?.verdicts || turn.last?.verdicts || [];

const plural = (n, word) => `${n} ${word}${n > 1 ? "s" : ""}`;

const summary = (c) => {
  const parts = [];
  if (c.ok) parts.push(`${plural(c.ok, "commande")} exécutée${c.ok > 1 ? "s" : ""}`);
  if (c.confirm) parts.push(`${c.confirm} à confirmer`);
  if (c.refused) parts.push(plural(c.refused, "refusée"));
  if (c.fail) parts.push(`${c.fail} en échec`);
  return parts.join(", ");
};

/** Pill under a reply: text, `done` (everything executed) and `state` (none, ok, confirm, fail) for its colour. */
export function commandsLabel(verdicts) {
  const c = commandCounts(verdicts);
  if (!c.total) return { text: "aucune commande", done: false, state: "none" };
  const state = c.fail || c.refused ? "fail" : c.confirm ? "confirm" : "ok";
  return { text: summary(c), done: state === "ok", state };
}

const VERDICT_FR = { executee: "exécutée", refusee: "refusée", invalide: "invalide", echec: "échec", a_confirmer: "à confirmer" };
const verdictFr = (word) => VERDICT_FR[word] || word.replace(/_/g, " ");

const stateParts = (key, value) => {
  if (key === "state") return value === "ON" ? "allumée" : value === "OFF" ? "éteinte" : String(value);
  if (key === "brightness") return `luminosité ${Math.round(value / 254 * 100)} %`;
  return `${key} ${typeof value === "object" ? JSON.stringify(value) : value}`;
};

export const stateText = (state) => Object.entries(state || {}).map(([k, v]) => stateParts(k, v)).join(" · ");

/**
 * One row per thing the agent follows: the devices it touched, the commands it sent, the safety verdicts.
 * Device values are the real states read from the simulator: `turn.realBefore` before the turn,
 * `turn.real` when its reply arrived (id -> state).
 */
export function trackRows(turns, nameOf = (id) => id) {
  const used = turns.filter((t) => t.nodes.length || t.final);
  if (!used.length) return { columns: [], rows: [] };
  const columns = used.map((t) => t.n);
  const rows = [];
  const touched = new Set();
  for (const turn of used) for (const v of verdictsOf(turn)) if (v.device_id) touched.add(v.device_id);
  for (const id of touched) {
    const show = (map) => (map?.[id] ? stateText(map[id]) || "—" : "—");
    rows.push({ kind: "appareil", label: nameOf(id) || id, before: show(used[0].realBefore), afters: used.map((t) => show(t.real)) });
  }
  rows.push({
    kind: "commandes", label: "Commandes envoyées", before: "—",
    afters: used.map((t) => { const list = verdictsOf(t); return list.length ? commandsLabel(list).text : "aucune"; }),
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
