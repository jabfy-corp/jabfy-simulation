/** « Graphe » tab: draws the agent's real LangGraph structure (from Core) and lights it from the live run. */
import { api } from "./api.js";
import { $, el, text, options } from "./ui.js";
import { frenchName, frenchHint } from "./labels.js";

const NS = "http://www.w3.org/2000/svg";
const NW = 160, NH = 52, ROW = 20, PADX = 12, SIDE = 24, TITLE = 34, COLGAP = 26, MARGIN = 14;
const seconds = (ms) => (ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`);
const svg = (tag, attrs = {}, content) => {
  const node = document.createElementNS(NS, tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  if (content !== undefined) node.textContent = content;
  return node;
};

/** Longest-path layers; back edges (found by DFS) are ignored so loops do not break the order. */
function layers(ids, edges) {
  const out = new Map(ids.map((id) => [id, []]));
  for (const [a, b] of edges) if (out.has(a) && out.has(b) && a !== b) out.get(a).push(b);
  const state = new Map(), back = new Set();
  const visit = (id) => {
    state.set(id, 1);
    for (const next of out.get(id)) {
      if (state.get(next) === 1) back.add(`${id}|${next}`);
      else if (!state.has(next)) visit(next);
    }
    state.set(id, 2);
  };
  for (const id of ids) if (!state.has(id)) visit(id);
  const level = new Map(ids.map((id) => [id, 0]));
  for (let pass = 0; pass < ids.length; pass += 1) {
    for (const [a, b] of edges) {
      if (!out.has(a) || !out.has(b) || a === b || back.has(`${a}|${b}`)) continue;
      if (level.get(b) < level.get(a) + 1) level.set(b, level.get(a) + 1);
    }
  }
  return level;
}

export function computeLayout(structure) {
  const real = (id) => !/(^|:)__(start|end)__$/.test(id);
  const nodes = structure.nodes.filter((n) => real(n.id));
  const group = new Map(nodes.map((n) => [n.id, n.groupe]));
  const names = [...new Set(nodes.filter((n) => n.groupe).map((n) => n.groupe))];
  const entry = {};
  for (const e of structure.edges) {
    if (/^(.+):__start__$/.test(e.source) && real(e.target)) entry[e.source.split(":")[0]] = e.target;
  }
  const edges = [];
  for (const e of structure.edges) {
    const source = real(e.source) ? e.source : null;
    let target = real(e.target) ? e.target : null;
    if (!target && /:__start__$/.test(e.target)) target = entry[e.target.split(":")[0]];
    if (source && target) edges.push({ source, target, conditional: e.conditional });
  }
  const outerOf = (id) => group.get(id) || id;
  const outerIds = [...new Set(nodes.map((n) => outerOf(n.id)))];
  const outerEdges = [];
  for (const e of edges) {
    const a = outerOf(e.source), b = outerOf(e.target);
    if (a !== b) outerEdges.push([a, b]);
  }
  const outerLevel = layers(outerIds, outerEdges);
  const boxes = new Map(), frames = new Map();
  const innerLayout = {};
  for (const name of names) {
    const inner = nodes.filter((n) => n.groupe === name).map((n) => n.id);
    const innerEdges = edges.filter((e) => group.get(e.source) === name && group.get(e.target) === name).map((e) => [e.source, e.target]);
    innerLayout[name] = { inner, level: layers(inner, innerEdges) };
  }
  const columns = new Map();
  for (const id of outerIds) {
    const col = outerLevel.get(id);
    if (!columns.has(col)) columns.set(col, []);
    columns.get(col).push(id);
  }
  const heightOf = (id) => {
    if (!innerLayout[id]) return NH;
    const rows = Math.max(...innerLayout[id].level.values()) + 1;
    return TITLE + rows * NH + (rows - 1) * ROW + 16;
  };
  const colHeight = (ids) => ids.reduce((sum, id) => sum + heightOf(id), 0) + (ids.length - 1) * 30;
  const maxCols = Math.max(...columns.keys()) + 1;
  const total = Math.max(...[...columns.values()].map(colHeight));
  const colWidth = (col) => (columns.get(col).some((id) => innerLayout[id]) ? NW + PADX + SIDE : NW);
  const colX = []; let cursor = MARGIN;
  for (let col = 0; col < maxCols; col += 1) { colX[col] = cursor; cursor += colWidth(col) + COLGAP; }
  for (const [col, ids] of columns) {
    let y = MARGIN + (total - colHeight(ids)) / 2;
    for (const id of ids.sort((a, b) => Number(Boolean(innerLayout[a])) - Number(Boolean(innerLayout[b])))) {
      if (innerLayout[id]) {
        const frame = { id, x: colX[col], y, w: colWidth(col), h: heightOf(id), col };
        frames.set(id, frame);
        for (const inner of innerLayout[id].inner) {
          const row = innerLayout[id].level.get(inner);
          boxes.set(inner, { id: inner, x: frame.x + PADX, y: y + TITLE + row * (NH + ROW), w: NW, h: NH, col, row });
        }
      } else boxes.set(id, { id, x: colX[col], y, w: NW, h: NH, col, row: 0 });
      y += heightOf(id) + 30;
    }
  }
  return { boxes, frames, edges, width: cursor - COLGAP + MARGIN, height: total + MARGIN * 2, group };
}

function route(a, b) {
  const mid = (box) => ({ x: box.x + box.w / 2, y: box.y + box.h / 2 });
  if (b.col > a.col) {
    const x1 = a.x + a.w, y1 = a.y + a.h / 2, x2 = b.x, y2 = b.y + b.h / 2;
    if (b.col - a.col > 1) {
      const lift = Math.min(a.y, b.y) - 26;
      return `M${x1} ${y1} C${x1 + 40} ${lift}, ${x2 - 40} ${lift}, ${x2} ${y2}`;
    }
    const k = (x2 - x1) / 2;
    return `M${x1} ${y1} C${x1 + k} ${y1}, ${x2 - k} ${y2}, ${x2} ${y2}`;
  }
  if (b.col < a.col) {
    const x1 = mid(a).x, y1 = a.y + a.h, x2 = mid(b).x, y2 = b.y + b.h;
    const drop = Math.max(y1, y2) + 28;
    return `M${x1} ${y1} C${x1} ${drop}, ${x2} ${drop}, ${x2} ${y2}`;
  }
  if (b.row === a.row + 1 && b.y > a.y) {
    const x = mid(a).x;
    return `M${x} ${a.y + a.h} L${x} ${b.y}`;
  }
  const down = b.y > a.y;
  const x1 = a.x + a.w, y1 = a.y + a.h / 2, y2 = b.y + b.h / 2;
  const bulge = x1 + (down ? 12 : 20);
  return `M${x1} ${y1} C${bulge} ${y1}, ${bulge} ${y2}, ${x1} ${y2}`;
}

export class GraphView {
  constructor(live, { getDevices, onSend }) {
    this.live = live;
    this.getDevices = getDevices;
    this.onSend = onSend;
    this.structure = null;
    this.loading = false;
    this.nodeEls = new Map();
    this.edgeEls = [];
    this.frameEls = new Map();
    this.lastDeviceStates = new Map();
    live.listeners.push(() => this.update());
    $("graph-form").addEventListener("submit", (event) => { event.preventDefault(); this.onSend($("graph-model").value, $("graph-prompt").value); });
    setInterval(() => { if (this.live.nodes.some((n) => n.t1 == null) && !this.live.final) this.tick(); }, 250);
  }

  async open() {
    if (this.structure || this.loading) return;
    this.loading = true;
    try {
      this.structure = await api.graph();
      this.draw();
      this.update();
    } catch (error) {
      text($("graph-status"), `Le graphe n’a pas pu être chargé : ${error.message}`);
    } finally { this.loading = false; }
  }

  draw() {
    const layout = this.layout = computeLayout(this.structure);
    const root = $("graph-svg");
    root.replaceChildren();
    root.setAttribute("viewBox", `0 0 ${layout.width} ${layout.height}`);
    const defs = svg("defs");
    for (const [name, color] of [["flèche", "#9aa88f"], ["flèche-prise", "#2a6546"]]) {
      const marker = svg("marker", { id: name, viewBox: "0 0 10 10", refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: "auto-start-reverse" });
      marker.append(svg("path", { d: "M0 1 L9 5 L0 9 z", fill: color }));
      defs.append(marker);
    }
    root.append(defs);
    const frameLayer = svg("g"), edgeLayer = svg("g"), nodeLayer = svg("g");
    root.append(frameLayer, edgeLayer, nodeLayer);
    for (const frame of layout.frames.values()) {
      const g = svg("g", { class: "g-frame", tabindex: 0, role: "button", "aria-label": `${frenchName(frame.id)} : voir les détails` });
      g.append(svg("rect", { x: frame.x, y: frame.y, width: frame.w, height: frame.h, rx: 16 }),
        svg("text", { x: frame.x + PADX, y: frame.y + 22, class: "g-frame-title" }, frenchName(frame.id)),
        svg("text", { x: frame.x + frame.w - 10, y: frame.y + 22, class: "g-badge", "text-anchor": "end" }, ""));
      g.addEventListener("click", () => this.pick(frame.id));
      g.addEventListener("keydown", (event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); this.pick(frame.id); } });
      frameLayer.append(g);
      this.frameEls.set(frame.id, g);
    }
    for (const edge of layout.edges) {
      const a = layout.boxes.get(edge.source), b = layout.boxes.get(edge.target);
      if (!a || !b) continue;
      const path = svg("path", { d: route(a, b), class: `g-edge${edge.conditional ? " cond" : ""}`, "marker-end": "url(#flèche)" });
      edgeLayer.append(path);
      this.edgeEls.push({ edge, path });
    }
    for (const box of layout.boxes.values()) {
      const g = svg("g", { class: "g-node", tabindex: 0, role: "button", transform: `translate(${box.x} ${box.y})`, "aria-label": `${frenchName(box.id)} : voir l’état de l’agent` });
      const title = svg("title", {}, frenchHint(box.id));
      g.append(title, svg("rect", { width: box.w, height: box.h, rx: 12 }),
        svg("text", { x: 14, y: 22, class: "g-name" }, frenchName(box.id)),
        svg("text", { x: 14, y: 40, class: "g-tech" }, box.id.split(":").pop()),
        svg("text", { x: box.w - 12, y: 40, class: "g-time", "text-anchor": "end" }, ""),
        svg("g", { class: "g-count" }, undefined));
      const count = g.lastChild;
      count.append(svg("circle", { cx: box.w - 6, cy: 4, r: 11 }), svg("text", { x: box.w - 6, y: 8, "text-anchor": "middle" }, ""));
      g.addEventListener("click", () => this.pick(box.id));
      g.addEventListener("keydown", (event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); this.pick(box.id); } });
      nodeLayer.append(g);
      this.nodeEls.set(box.id, { g, time: g.querySelector(".g-time"), count, countText: count.querySelector("text") });
    }
  }

  idOf(node) { return node.path.length ? `${node.path.join(":")}:${node.name}` : node.name; }

  pick(id) {
    const index = this.live.nodes.map((n) => this.idOf(n)).lastIndexOf(id);
    if (index < 0) { this.live.select(null); text($("graph-hint"), `« ${frenchName(id)} » n’a pas encore servi pour cette demande.`); return; }
    this.live.select(index);
  }

  tick() {
    const now = Date.now() / 1000;
    for (const [id, refs] of this.nodeEls) {
      const running = this.live.nodes.filter((n) => this.idOf(n) === id && n.t1 == null);
      if (running.length) text(refs.time, seconds((now - running[running.length - 1].t0) * 1000));
    }
    this.renderEvents();
  }

  update() {
    this.updateDevices();
    if (!this.layout) return;
    const nodes = this.live.nodes;
    const seen = new Map();
    for (const node of nodes) {
      const id = this.idOf(node);
      if (!seen.has(id)) seen.set(id, []);
      seen.get(id).push(node);
    }
    const now = Date.now() / 1000;
    for (const [id, refs] of this.nodeEls) {
      const visits = seen.get(id) || [];
      const running = visits.some((n) => n.t1 == null);
      const failed = visits.some((n) => n.error);
      const state = running ? "actif" : failed ? "erreur" : visits.length ? "fait" : "";
      refs.g.setAttribute("class", `g-node ${state}${this.selectedId() === id ? " choisi" : ""}`);
      const total = visits.reduce((sum, n) => sum + ((n.t1 ?? now) - n.t0) * 1000, 0);
      text(refs.time, visits.length ? seconds(total) : "");
      text(refs.countText, `×${visits.length}`);
      refs.count.style.display = visits.length > 1 ? "" : "none";
    }
    for (const [id, g] of this.frameEls) {
      const parent = nodes.filter((n) => !n.path.length && n.name === id);
      const inner = nodes.filter((n) => n.path[0] === id);
      const running = parent.some((n) => n.t1 == null);
      const passes = inner.filter((n) => n.name === "prendre_commande_suivante").length;
      g.setAttribute("class", `g-frame ${running ? "actif" : inner.length ? "fait" : ""}${this.selectedId() === id ? " choisi" : ""}`);
      text(g.querySelector(".g-badge"), passes ? `${passes} commande${passes > 1 ? "s" : ""} contrôlée${passes > 1 ? "s" : ""}` : "");
    }
    const order = nodes.filter((n) => !(n.path.length === 0 && this.layout.frames.has(n.name))).map((n) => this.idOf(n));
    const taken = new Set();
    for (let i = 1; i < order.length; i += 1) taken.add(`${order[i - 1]}|${order[i]}`);
    for (const { edge, path } of this.edgeEls) {
      const used = taken.has(`${edge.source}|${edge.target}`);
      path.setAttribute("class", `g-edge${edge.conditional ? " cond" : ""}${used ? " pris" : ""}`);
      path.setAttribute("marker-end", used ? "url(#flèche-prise)" : "url(#flèche)");
    }
    this.renderStatus();
    this.renderEvents();
    this.live.renderState($("graph-detail"));
    const picked = nodes[this.live.selected];
    if (picked) text($("graph-hint"), `${frenchName(this.idOf(picked))} — ${frenchHint(this.idOf(picked))}`);
  }

  selectedId() {
    const node = this.live.nodes[this.live.selected];
    return node ? this.idOf(node) : null;
  }

  renderStatus() {
    const live = this.live, nodes = live.nodes;
    const running = [...nodes].reverse().find((n) => n.t1 == null);
    let message = "Prêt. Envoyez une demande pour voir l’agent travailler.", mode = "repos";
    if (live.final) {
      const ok = live.final.statut !== "failed";
      message = ok ? `Terminé en ${seconds(((nodes.at(-1)?.t1 ?? live.final.t) - (live.started ?? nodes[0]?.t0 ?? 0)) * 1000)}.` : "La demande n’a pas abouti.";
      mode = ok ? "fini" : "echec";
    } else if (running) { message = `${frenchName(this.idOf(running))}…`; mode = "travail"; }
    else if (live.started) { message = "En file d’attente chez AgentOS…"; mode = "travail"; }
    $("graph-status").dataset.mode = mode;
    text($("graph-status"), message);
  }

  renderEvents() {
    const list = $("graph-events");
    const live = this.live;
    list.replaceChildren();
    if (!live.nodes.length) { list.append(el("li", "muted small", "Le déroulé s’écrira ici, étape après étape.")); return; }
    const t0 = live.started ?? live.nodes[0].t0;
    const now = Date.now() / 1000;
    live.nodes.forEach((node, index) => {
      const id = this.idOf(node);
      const running = node.t1 == null;
      const row = el("li", `${running ? "actif" : node.error ? "erreur" : "fait"}${live.selected === index ? " choisi" : ""}${node.path.length ? " interne" : ""}`);
      const button = el("button", "");
      button.type = "button";
      button.append(el("time", "", `+${(((node.t0 - t0)) ).toFixed(1)} s`), el("strong", "", frenchName(id)),
        el("span", "", running ? "en cours…" : seconds(((node.t1 || now) - node.t0) * 1000)));
      if (node.fields.length) button.append(el("small", "", `modifie : ${node.fields.join(", ")}`));
      if (node.error) button.append(el("small", "", `erreur : ${node.error}`));
      button.addEventListener("click", () => live.select(index));
      row.append(button);
      list.append(row);
    });
    if (live.final) {
      const row = el("li", live.final.statut === "failed" ? "erreur" : "fait");
      const body = el("div", "fin");
      body.append(el("strong", "", live.final.statut === "failed" ? "Arrêt" : "Réponse"), el("span", "", live.final.message_final || live.final.erreur || "—"));
      row.append(body);
      list.append(row);
    }
    const active = list.querySelector(".actif") || list.lastElementChild;
    if (active && !live.final) active.scrollIntoView({ block: "nearest" });
  }

  setModels(items, value) { options($("graph-model"), items, value); }

  setBusy(busy, reason) {
    $("graph-send").disabled = busy || Boolean(reason);
    $("graph-send").title = reason || "";
  }

  updateDevices() {
    const box = $("graph-devices");
    const devices = (this.getDevices() || []).filter((d) => ["on_off_light", "dimmer_light", "rgb_bulb"].includes(d.type));
    box.replaceChildren();
    for (const device of devices) {
      const on = device.state?.state === "ON";
      const changed = this.lastDeviceStates.has(device.id) && this.lastDeviceStates.get(device.id) !== on;
      this.lastDeviceStates.set(device.id, on);
      const chip = el("span", `lampe ${on ? "on" : "off"}${changed ? " change" : ""}`);
      chip.append(el("i"), el("span", "", device.name || device.id), el("b", "", on ? "allumée" : "éteinte"));
      box.append(chip);
    }
  }
}
