/** Reads one step of the agent run: what kind of action it was, what it changed, and a uniform way to show any state value. */
import { el } from "./ui.js";

export const FIELD_LABELS = {
  messages: "Messages", maison: "Maison", appels_llm: "Appels au modèle", statut: "Statut", lot: "Commandes du lot",
  courante: "Commande en cours", verdicts: "Verdicts du Guard", plan: "Plan", deja_fait: "Déjà fait",
  direct: "Sans modèle", etapes: "Étapes", reponse: "Réponse",
};
export const KINDS = { modele: "Modèle", outil: "Outil", code: "Code", guard: "Guard" };
const KEY_LABELS = {
  intention: "Intention", demande_comprise: "Demande comprise", cibles: "Cibles", question: "Question", device_id: "Appareil",
  action: "Action", valeur: "Valeur", unite: "Unité", attente_ms: "Attente (ms)", appareils: "Appareils", message: "Message",
  nom: "Nom", grandeur: "Grandeur", resultat: "Résultat", raison: "Raison", texte: "Texte", outil: "Outil", args: "Arguments",
  direct: "Sans modèle", params: "Paramètres", statut: "Statut", verdict: "Verdict", valeur_appareil: "Valeur de l’appareil",
  echelle_appareil: "Échelle de l’appareil", type: "Type", state: "État", brightness: "Luminosité",
};
const label = (key) => KEY_LABELS[key] || String(key).replaceAll("_", " ");
const seconds = (ms) => (ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`);
export { seconds };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const isEmpty = (value) => value == null || value === "" || (Array.isArray(value) && !value.length) || (isObject(value) && !Object.keys(value).length);

/** Modèle when the model was called, Outil when a tool ran, Guard inside the safety sub-graph, Code otherwise. */
export function kindOf(node) {
  const before = node.before || {}, after = node.after || {};
  if ((after.appels_llm ?? 0) > (before.appels_llm ?? 0)) return "modele";
  if (node.path?.length || node.name === "guard") return "guard";
  const added = (after.messages || []).slice((before.messages || []).length);
  if (added.some((m) => m.tool_calls?.length || m.type === "tool")) return "outil";
  return "code";
}

export function changedKeys(node) { return node.fields || []; }

const clip = (text, max = 240) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);
const argsText = (args) => Object.values(args || {}).map((v) => (typeof v === "object" ? JSON.stringify(v) : String(v))).join(", ");

/** One short line saying what the step did, from its real output. */
export function headline(node) {
  const after = node.after;
  if (!after) return "";
  const before = node.before || {};
  const added = (after.messages || []).slice((before.messages || []).length);
  const call = added.flatMap((m) => m.tool_calls || [])[0];
  if (call) return clip(`${call.name}(${argsText(call.args)})`);
  const tool = added.find((m) => m.type === "tool");
  if (tool) return clip(typeof tool.content === "string" ? tool.content : JSON.stringify(tool.content));
  const fields = changedKeys(node);
  if (fields.includes("reponse") && after.reponse?.message) return clip(after.reponse.message);
  if (fields.includes("plan") && after.plan?.demande_comprise) return clip(after.plan.demande_comprise);
  if (fields.includes("verdicts") && (after.verdicts || []).length) {
    const last = after.verdicts.at(-1);
    return clip(`${last.verdict || last.status || last.decision || "verdict"}${last.device_id ? ` · ${last.device_id}` : ""}`);
  }
  if (fields.includes("maison")) return "Maison lue";
  return fields.map((f) => FIELD_LABELS[f] || f).join(", ");
}

function title(item) {
  for (const key of ["nom", "name", "outil", "intention", "verdict", "type", "id", "device_id"]) {
    if (typeof item[key] === "string" && item[key]) return [key, item[key]];
  }
  return [null, ""];
}

function scalar(value, className = "v") {
  if (value === null || value === undefined || value === "") return el("span", `${className} none`, "—");
  if (typeof value === "boolean") return el("span", className, value ? "oui" : "non");
  return el("span", className, String(value));
}

/** Uniform rendering of any value: scalars, chip lists, key/value grids and small cards. `other` marks leaves that differ. */
export function renderValue(value, other, depth = 0) {
  const changed = other !== undefined && !same(value, other);
  if (Array.isArray(value)) {
    if (!value.length) return scalar("aucun", "v none");
    if (value.every((v) => v === null || typeof v !== "object")) {
      const box = el("div", "chips");
      const known = Array.isArray(other) ? other.map(String) : null;
      for (const v of value) {
        const chip = el("span", "chip", String(v));
        if (known && !known.includes(String(v))) chip.classList.add("chg");
        box.append(chip);
      }
      return box;
    }
    const box = el("div", "cards");
    value.forEach((item, i) => box.append(renderCard(item, Array.isArray(other) ? other[i] : undefined, depth)));
    return box;
  }
  if (isObject(value)) return renderCard(value, other, depth);
  const node = scalar(value);
  if (changed) node.classList.add("chg");
  return node;
}

function renderCard(item, other, depth) {
  if (!isObject(item)) return renderValue(item, other, depth);
  const [titleKey, titleText] = title(item);
  const card = el("div", `card${depth ? " nested" : ""}`);
  if (titleText) card.append(el("div", "card-title", titleText));
  const grid = el("dl", "kv");
  for (const [key, value] of Object.entries(item)) {
    if (key === titleKey) continue;
    const counterpart = isObject(other) ? other[key] : undefined;
    if (isEmpty(value) && (!isObject(other) || isEmpty(counterpart))) continue;
    const row = el("div", "kv-row");
    if (isObject(other)) row.classList.add(same(value, counterpart) ? "inchange" : "chg-row");
    row.append(el("dt", "", label(key)), el("dd", "", ""));
    row.lastChild.append(renderValue(value, isObject(other) ? counterpart ?? null : undefined, depth + 1));
    grid.append(row);
  }
  if (grid.childElementCount) card.append(grid);
  return card;
}

function bubble(message, isNew) {
  const role = message.type === "human" ? "Habitant" : message.type === "tool" ? "Outil" : message.name === "reflexion" ? "Modèle · analyse" : "Modèle";
  const box = el("div", `bubble ${message.type}${isNew ? " new" : ""}`);
  box.append(el("div", "bubble-role", role));
  const content = typeof message.content === "string" ? message.content : JSON.stringify(message.content);
  if (content) box.append(el("p", "bubble-text", content));
  for (const call of message.tool_calls || []) {
    const chip = el("div", "call");
    chip.append(el("b", "", call.name), el("span", "", ` (${argsText(call.args)})`));
    box.append(chip);
  }
  return box;
}

/** The Maison blob is huge (schemas, geometry): show rooms and device states, nothing else. */
function renderMaison(maison) {
  const devices = maison?.devices || [];
  const box = el("div", "cards");
  if (!devices.length) return scalar("aucun appareil", "v none");
  const rooms = new Map();
  for (const device of devices) {
    const key = device.room_name || device.room_id || "—";
    if (!rooms.has(key)) rooms.set(key, []);
    rooms.get(key).push(device);
  }
  for (const [room, list] of rooms) {
    const card = el("div", "card");
    card.append(el("div", "card-title", room));
    const grid = el("dl", "kv");
    for (const device of list) {
      const row = el("div", "kv-row");
      const state = Object.entries(device.state || {}).map(([k, v]) => `${label(k)} ${v}`).join(" · ");
      row.append(el("dt", "", device.name || device.id), el("dd", "", state || "—"));
      grid.append(row);
    }
    card.append(grid);
    box.append(card);
  }
  return box;
}

function renderField(key, value, { before, isChanged, newMessages }) {
  const section = el("section", `field-block${isChanged ? " changed" : ""}`);
  const head = el("h4", "", "");
  head.append(el("span", "", FIELD_LABELS[key] || label(key)));
  if (isChanged) head.append(el("em", "", "modifié"));
  section.append(head);
  if (key === "messages") {
    const known = newMessages === undefined ? (before?.messages || []).length : newMessages;
    const list = el("div", "bubbles");
    (value || []).forEach((m, i) => { if (newMessages === "all" || i >= (newMessages ?? known) || !isChanged) list.append(bubble(m, isChanged && i >= known)); });
    section.append(list.childElementCount ? list : scalar("aucun", "v none"));
  } else if (key === "maison") section.append(renderMaison(value));
  else section.append(renderValue(value, isChanged && before ? before[key] : undefined));
  return section;
}

/** Diff view: only what the step changed. New list items and new messages first, before/after for the rest. */
function renderChanges(box, node) {
  const before = node.before || {}, after = node.after || {};
  const keys = changedKeys(node).filter((k) => !same(before[k], after[k]));
  if (!keys.length) { box.append(el("p", "empty", "Cette étape n’a rien changé à l’état de l’agent : elle n’a fait que passer.")); return; }
  const rows = [];
  for (const key of keys) {
    const a = after[key], b = before[key];
    const section = el("section", "field-block changed");
    const head = el("h4", "", "");
    head.append(el("span", "", FIELD_LABELS[key] || label(key)), el("em", "", "modifié"));
    section.append(head);
    if (key === "messages") {
      const known = (b || []).length;
      const list = el("div", "bubbles");
      (a || []).slice(known).forEach((m) => list.append(bubble(m, true)));
      section.append(list);
      section.append(el("p", "foot", `${(a || []).length - known} nouveau${(a || []).length - known > 1 ? "x" : ""} message${(a || []).length - known > 1 ? "s" : ""}, ${(a || []).length} au total`));
    } else if (key === "maison") {
      section.append(isEmpty(b) ? renderMaison(a) : el("p", "foot", "La maison a changé."));
      if (isEmpty(b)) section.append(el("p", "foot", "Chargée dans l’état de l’agent."));
    } else if (Array.isArray(a) && Array.isArray(b) && a.length > b.length && same(a.slice(0, b.length), b)) {
      section.append(renderValue(a.slice(b.length)));
      section.append(el("p", "foot", `${a.length - b.length} ajouté${a.length - b.length > 1 ? "s" : ""} à la liste (${a.length} au total)`));
    } else {
      rows.push([FIELD_LABELS[key] || label(key), isEmpty(b) ? scalar("—", "v none") : renderValue(b, a), renderValue(a, b)]);
      continue;
    }
    box.append(section);
  }
  if (rows.length) box.prepend(diffTable(rows));
}

/** Fixed-width Champ / Avant / Après table: long values wrap inside their column instead of squeezing it. */
function diffTable(rows) {
  const table = el("table", `diff${rows.every(([, before]) => before.className.includes("none")) ? " avant-vide" : ""}`);
  const head = el("tr");
  for (const name of ["Champ", "Avant", "Après"]) head.append(el("th", "", name));
  const thead = el("thead");
  thead.append(head);
  table.append(thead);
  const body = el("tbody");
  for (const [name, before, after] of rows) {
    const row = el("tr");
    const [a, b, c] = [el("th", "", name), el("td"), el("td")];
    a.scope = "row";
    b.append(before); c.append(after);
    row.append(a, b, c);
    body.append(row);
  }
  table.append(body);
  return table;
}

function renderFull(box, state, node, { markChanges }) {
  if (!state) { box.append(el("p", "empty", "Rien à montrer pour le moment.")); return; }
  const before = node.before || {}, fields = changedKeys(node);
  for (const key of Object.keys(state)) {
    const isChanged = markChanges && fields.includes(key);
    box.append(renderField(key, state[key], { before, isChanged, newMessages: key === "messages" ? "all" : undefined }));
  }
}

function renderOutput(box, node) {
  if (!node.update) { box.append(el("p", "empty", "Cette étape n’a pas encore rendu de résultat.")); return; }
  for (const key of Object.keys(node.update)) box.append(renderField(key, node.update[key], { before: node.before || {}, isChanged: false, newMessages: "all" }));
}

export const VIEWS = [
  ["changes", "Changements"], ["input", "Reçu"], ["output", "Rendu"], ["state", "État complet"],
];

/** Fills `box` with the uniform state panel of one step. `view` is one of VIEWS. */
export function renderStep(box, node, view) {
  box.replaceChildren();
  if (!node) return;
  if (!node.after) { box.append(el("p", "empty", node.t1 == null ? "L’étape est en cours : son résultat arrive." : "Cette étape n’a pas rendu d’état.")); return; }
  if (view === "changes") renderChanges(box, node);
  else if (view === "input") renderFull(box, node.before, node, { markChanges: false });
  else if (view === "output") renderOutput(box, node);
  else renderFull(box, node.after, node, { markChanges: true });
}

/** "refus" when this step brought a new refused verdict, "echec" on an error or a new failed verdict, "" otherwise. */
export function outcomeOf(node) {
  if (node.error) return "echec";
  const known = (node.before?.verdicts || []).length;
  const added = (node.after?.verdicts || []).slice(known);
  const kinds = added.map((v) => {
    const word = String(v.verdict || v.status || v.decision || "");
    if (/^refus|reject|den|block|interdit/i.test(word)) return "refus";
    if (["echec", "invalide", "non_tentee"].includes(word)) return "echec";
    return "";
  });
  return kinds.includes("refus") ? "refus" : kinds.includes("echec") ? "echec" : "";
}
