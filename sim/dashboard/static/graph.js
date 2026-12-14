/** « Graphe » tab: draws the agent's real LangGraph structure (from Core) and lights it from the live run. */
import { api } from "./api.js";
import { $, el, text, options } from "./ui.js";
import { frenchName, frenchHint } from "./labels.js";
import { kindOf, KINDS, VIEWS, headline, renderStep, seconds as secs } from "./state-view.js";

const NS = "http://www.w3.org/2000/svg";
const NW = 140, NH = 60, ROW = 16, PADX = 10, SIDE = 50, TITLE = 36, COLGAP = 22, MARGIN = 12, TOPLANE = 26, BOTLANE = 40, SAT = 34, STACK = 24;
const wrap = (words, max) => {
  const lines = [];
  for (const word of words.split(" ")) {
    if (lines.length && `${lines.at(-1)} ${word}`.length <= max) lines[lines.length - 1] += ` ${word}`;
    else lines.push(word);
  }
  return lines;
};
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
  const innerOnly = (id) => names.includes(id);
  const outerIds = [...new Set(nodes.map((n) => outerOf(n.id)))];
  const outerEdges = [];
  for (const e of edges) {
    const a = outerOf(e.source), b = outerOf(e.target);
    if (a !== b) outerEdges.push([a, b]);
  }
  const succ = (id) => [...new Set(outerEdges.filter(([a]) => a === id).map(([, b]) => b))];
  const pred = (id) => [...new Set(outerEdges.filter(([, b]) => b === id).map(([a]) => a))];
  const stack = new Map(), stacked = new Set();
  for (const host of outerIds) {
    for (const first of succ(host)) {
      if (innerOnly(first) || stacked.has(first) || pred(first).length !== 1) continue;
      const chain = [first];
      for (let cur = first; succ(cur).length === 1 && pred(succ(cur)[0]).length === 1 && !innerOnly(succ(cur)[0]); ) { cur = succ(cur)[0]; chain.push(cur); }
      const end = succ(chain[chain.length - 1]);
      if (end.some((t) => !chain.includes(t) && succ(host).includes(t))) {
        stack.set(host, (stack.get(host) || []).concat(chain));
        for (const id of chain) stacked.add(id);
      }
    }
  }
  const mainIds = outerIds.filter((id) => !stacked.has(id));
  const outerLevel = layers(mainIds, outerEdges.filter(([a, b]) => !stacked.has(a) && !stacked.has(b)));
  const satellite = new Map();
  for (const [a, b] of outerEdges) {
    if (!innerOnly(a) && !innerOnly(b) && outerEdges.some(([x, y]) => x === b && y === a) && outerLevel.get(b) > outerLevel.get(a)) {
      outerLevel.set(b, outerLevel.get(a));
      satellite.set(b, a);
    }
  }
  const boxes = new Map(), frames = new Map();
  const innerLayout = {};
  for (const name of names) {
    const inner = nodes.filter((n) => n.groupe === name).map((n) => n.id);
    const innerEdges = edges.filter((e) => group.get(e.source) === name && group.get(e.target) === name).map((e) => [e.source, e.target]);
    innerLayout[name] = { inner, level: layers(inner, innerEdges) };
  }
  const columns = new Map();
  for (const id of outerIds) {
    if (satellite.has(id) || stacked.has(id)) continue;
    const col = outerLevel.get(id);
    if (!columns.has(col)) columns.set(col, []);
    columns.get(col).push(id);
  }
  const heightOf = (id) => {
    if (!innerLayout[id]) return NH + (stack.get(id) || []).length * (NH + STACK);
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
    let y = MARGIN + TOPLANE + (total - colHeight(ids)) / 2;
    for (const id of ids.sort((a, b) => Number(Boolean(innerLayout[a])) - Number(Boolean(innerLayout[b])))) {
      if (innerLayout[id]) {
        const frame = { id, x: colX[col], y, w: colWidth(col), h: heightOf(id), col };
        frames.set(id, frame);
        for (const inner of innerLayout[id].inner) {
          const row = innerLayout[id].level.get(inner);
          boxes.set(inner, { id: inner, x: frame.x + PADX, y: y + TITLE + row * (NH + ROW), w: NW, h: NH, col, row });
        }
      } else {
        boxes.set(id, { id, x: colX[col], y, w: NW, h: NH, col, row: 0 });
        (stack.get(id) || []).forEach((sid, i) => boxes.set(sid, { id: sid, x: colX[col], y: y + (i + 1) * (NH + STACK), w: NW, h: NH, col, row: 0, stackRow: i + 1 }));
      }
      y += heightOf(id) + 30;
    }
  }
  for (const [id, host] of satellite) {
    const h = boxes.get(host);
    boxes.set(id, { id, x: h.x, y: h.y - NH - SAT, w: NW, h: NH, col: h.col, row: -1, satellite: host });
    h.hasSatellite = true;
  }
  return { boxes, frames, edges, width: cursor - COLGAP + MARGIN, height: total + MARGIN * 2 + TOPLANE + BOTLANE, group };
}

/** Orthogonal path with rounded corners through the given points. */
function rounded(points, radius = 14) {
  let d = `M${points[0][0]} ${points[0][1]}`;
  for (let i = 1; i < points.length - 1; i += 1) {
    const [px, py] = points[i - 1], [x, y] = points[i], [nx, ny] = points[i + 1];
    const r = Math.min(radius, Math.hypot(x - px, y - py) / 2, Math.hypot(nx - x, ny - y) / 2);
    const ux = Math.sign(x - px), uy = Math.sign(y - py), vx = Math.sign(nx - x), vy = Math.sign(ny - y);
    d += ` L${x - ux * r} ${y - uy * r} Q${x} ${y} ${x + vx * r} ${y + vy * r}`;
  }
  const [lx, ly] = points[points.length - 1];
  return `${d} L${lx} ${ly}`;
}

/** Returns { d, loop? } for an edge, or null when it is a shortcut left undrawn (keeps the picture readable). */
function route(a, b, layout) {
  const cx = (box) => box.x + box.w / 2;
  const frameA = layout.frames.get(layout.group.get(a.id)), frameB = layout.frames.get(layout.group.get(b.id));
  if (frameA && frameA === frameB) {
    if (b.row === a.row + 1) return { d: `M${cx(a)} ${a.y + a.h} L${cx(b)} ${b.y}` };
    if (b.row < a.row) {
      const x1 = a.x + a.w, bulge = x1 + 30;
      return { d: `M${x1} ${a.y + a.h / 2} C${bulge} ${a.y + a.h / 2}, ${bulge} ${b.y + b.h / 2}, ${x1} ${b.y + b.h / 2}`, loop: { x: x1 + 23, y: (a.y + b.y + a.h) / 2 } };
    }
    return null;
  }
  if (a.col === b.col) {
    const up = b.y < a.y, dx = up ? -20 : 20;
    const from = up ? a.y : a.y + a.h, to = up ? b.y + b.h : b.y;
    return { d: `M${cx(a) + dx} ${from} L${cx(b) + dx} ${to}` };
  }
  if (b.col < a.col) {
    const lane = (frameA ? frameA.y + frameA.h : a.y + a.h) + 24;
    const x1 = frameA ? frameA.x + frameA.w / 2 : cx(a);
    return { d: rounded([[x1, a.y + a.h], [x1, lane], [cx(b) + 20, lane], [cx(b) + 20, b.y + b.h]]) };
  }
  if (b.col - a.col > 1) {
    if (a.hasSatellite || a.stackRow) {
      const lane = layout.height - 14;
      return { d: rounded([[cx(a) - 20, a.y + a.h], [cx(a) - 20, lane], [cx(b), lane], [cx(b), b.y + b.h]]) };
    }
    return { d: rounded([[cx(a), a.y], [cx(a), 14], [cx(b), 14], [cx(b), b.y]]) };
  }
  const x1 = a.x + a.w, y1 = a.y + a.h / 2, x2 = b.x, y2 = b.y + b.h / 2;
  const k = (x2 - x1) / 2;
  return { d: `M${x1} ${y1} C${x1 + k} ${y1}, ${x2 - k} ${y2}, ${x2} ${y2}` };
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
    document.addEventListener("keydown", (event) => this.keyboard(event));
    $("graph-form").addEventListener("submit", (event) => { event.preventDefault(); this.onSend($("graph-model").value, $("graph-prompt").value); });
    this.wireCanvas();
    this.renderDetail();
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
    this.content = { w: layout.width, h: layout.height };
    this.touched = false;
    this.fit();
    const defs = svg("defs");
    for (const [name, color] of [["flèche", "#9aa88f"], ["flèche-prise", "#2a6546"]]) {
      const marker = svg("marker", { id: name, viewBox: "0 0 10 10", refX: 9, refY: 5, markerWidth: 9, markerHeight: 9, markerUnits: "userSpaceOnUse", orient: "auto-start-reverse" });
      marker.append(svg("path", { d: "M0 1 L9 5 L0 9 z", fill: color }));
      defs.append(marker);
    }
    root.append(defs);
    const frameLayer = svg("g"), edgeLayer = svg("g"), nodeLayer = svg("g");
    root.append(frameLayer, edgeLayer, nodeLayer);
    for (const frame of layout.frames.values()) {
      const g = svg("g", { class: "g-frame", tabindex: 0, role: "button", "aria-label": `${frenchName(frame.id)} : voir les détails` });
      g.append(svg("rect", { x: frame.x, y: frame.y, width: frame.w, height: frame.h, rx: 16 }),
        svg("text", { x: frame.x + PADX, y: frame.y + 26, class: "g-frame-title" }, frenchName(frame.id)),
        svg("g", { class: "g-pill g-badge", transform: `translate(${frame.x + frame.w - PADX} ${frame.y - 10})` }, undefined));
      g.lastChild.append(svg("rect", { height: 20, rx: 10, y: 0 }), svg("text", { "text-anchor": "middle", y: 14.5 }, ""));
      g.addEventListener("click", () => this.pick(frame.id));
      g.addEventListener("keydown", (event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); this.pick(frame.id); } });
      frameLayer.append(g);
      this.frameEls.set(frame.id, g);
    }
    for (const edge of layout.edges) {
      const a = layout.boxes.get(edge.source), b = layout.boxes.get(edge.target);
      if (!a || !b) continue;
      const shape = route(a, b, layout);
      if (!shape) continue;
      const path = svg("path", { d: shape.d, class: `g-edge${edge.conditional ? " cond" : ""}`, "marker-end": "url(#flèche)" });
      edgeLayer.append(path);
      let label = null;
      if (shape.loop) {
        label = svg("g", { class: "g-pill g-loop", transform: `translate(${shape.loop.x} ${shape.loop.y})` });
        label.append(svg("rect", { x: -20, y: -10, width: 40, height: 20, rx: 10 }), svg("text", { "text-anchor": "middle", y: 4.5 }, "↻"));
        edgeLayer.append(label);
      }
      this.edgeEls.push({ edge, path, label });
    }
    for (const box of layout.boxes.values()) {
      const g = svg("g", { class: "g-node", tabindex: 0, role: "button", transform: `translate(${box.x} ${box.y})`, "aria-label": `${frenchName(box.id)} : voir l’état de l’agent` });
      const title = svg("title", {}, frenchHint(box.id));
      const lines = wrap(frenchName(box.id), 15);
      g.append(title, svg("rect", { width: box.w, height: box.h, rx: 12 }));
      lines.forEach((line, i) => g.append(svg("text", { x: 10, y: 19 + i * 16, class: "g-name" }, line)));
      g.append(svg("text", { x: 10, y: box.h - 8, class: "g-time" }, ""), svg("g", { class: "g-count" }, undefined));
      const count = g.lastChild;
      count.append(svg("circle", { cx: box.w - 4, cy: 2, r: 12 }), svg("text", { x: box.w - 4, y: 6.5, "text-anchor": "middle" }, ""));
      g.addEventListener("click", () => this.pick(box.id));
      g.addEventListener("keydown", (event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); this.pick(box.id); } });
      nodeLayer.append(g);
      this.nodeEls.set(box.id, { g, time: g.querySelector(".g-time"), count, countText: count.querySelector("text") });
    }
  }

  /** Fit the whole graph in its frame (small margin); mouse wheel zooms, dragging pans, « Ajuster » comes back. */
  fit() {
    const root = $("graph-svg"), box = root.getBoundingClientRect();
    if (!this.content || !box.width || !box.height) return;
    const scale = Math.min(box.width / this.content.w, box.height / this.content.h, 1.4);
    const w = box.width / scale, h = box.height / scale;
    this.vb = { x: (this.content.w - w) / 2, y: (this.content.h - h) / 2, w, h };
    this.touched = false;
    this.applyView();
  }

  applyView() { $("graph-svg").setAttribute("viewBox", `${this.vb.x} ${this.vb.y} ${this.vb.w} ${this.vb.h}`); }

  zoom(factor, px = 0.5, py = 0.5) {
    if (!this.vb) return;
    const w = Math.max(this.content.w / 10, Math.min(this.content.w * 2, this.vb.w * factor)), f = w / this.vb.w;
    const h = this.vb.h * f;
    this.vb = { x: this.vb.x + px * (this.vb.w - w), y: this.vb.y + py * (this.vb.h - h), w, h };
    this.touched = true;
    this.applyView();
  }

  wireCanvas() {
    const root = $("graph-svg");
    new ResizeObserver(() => { if (!this.touched) this.fit(); }).observe(root);
    $("graph-fit").addEventListener("click", () => this.fit());
    $("graph-zoom-in").addEventListener("click", () => this.zoom(1 / 1.3));
    $("graph-zoom-out").addEventListener("click", () => this.zoom(1.3));
    root.addEventListener("wheel", (event) => {
      event.preventDefault();
      const box = root.getBoundingClientRect();
      this.zoom(event.deltaY < 0 ? 1 / 1.15 : 1.15, (event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height);
    }, { passive: false });
    let drag = null;
    root.addEventListener("pointerdown", (event) => { if (event.button === 0 && this.vb) drag = { x: event.clientX, y: event.clientY, moved: false, id: event.pointerId }; });
    root.addEventListener("pointermove", (event) => {
      if (!drag) return;
      const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) < 5) return;
      if (!drag.moved) { drag.moved = true; root.setPointerCapture(drag.id); root.classList.add("panning"); }
      const box = root.getBoundingClientRect();
      this.vb.x -= dx * this.vb.w / box.width; this.vb.y -= dy * this.vb.h / box.height;
      drag.x = event.clientX; drag.y = event.clientY;
      this.touched = true;
      this.applyView();
    });
    const end = () => { drag = null; root.classList.remove("panning"); };
    root.addEventListener("pointerup", end);
    root.addEventListener("pointercancel", end);
  }

  idOf(node) { return node.path.length ? `${node.path.join(":")}:${node.name}` : node.name; }

  pick(id) {
    const index = this.live.nodes.map((n) => this.idOf(n)).lastIndexOf(id);
    if (index < 0) return;
    this.live.select(index);
  }

  tick() {
    const now = Date.now() / 1000;
    for (const [id, refs] of this.nodeEls) {
      const running = this.live.nodes.filter((n) => this.idOf(n) === id && n.t1 == null);
      if (running.length) text(refs.time, seconds((now - running[running.length - 1].t0) * 1000));
    }
    this.renderTimeline();
  }

  update() {
    this.updateDevices();
    if (!this.layout) { this.renderDetail(); return; }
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
      refs.count.style.display = visits.length > 1 && !this.layout.group.get(id) ? "" : "none";
    }
    for (const [id, g] of this.frameEls) {
      const parent = nodes.filter((n) => !n.path.length && n.name === id);
      const inner = nodes.filter((n) => n.path[0] === id);
      const running = parent.some((n) => n.t1 == null);
      const passes = inner.filter((n) => n.name === "prendre_commande_suivante").length;
      g.setAttribute("class", `g-frame ${running ? "actif" : inner.length ? "fait" : ""}${this.selectedId() === id ? " choisi" : ""}`);
      const badge = g.querySelector(".g-badge");
      const words = passes ? `${passes} passage${passes > 1 ? "s" : ""}` : "";
      badge.style.display = words ? "" : "none";
      if (words) {
        const width = words.length * 8 + 16;
        badge.firstChild.setAttribute("width", width); badge.firstChild.setAttribute("x", -width);
        badge.lastChild.setAttribute("x", -width / 2);
        text(badge.lastChild, words);
      }
    }
    const order = nodes.filter((n) => !(n.path.length === 0 && this.layout.frames.has(n.name))).map((n) => this.idOf(n));
    const taken = new Set();
    for (let i = 1; i < order.length; i += 1) taken.add(`${order[i - 1]}|${order[i]}`);
    for (const { edge, path, label } of this.edgeEls) {
      const used = taken.has(`${edge.source}|${edge.target}`);
      if (label) {
        const passes = nodes.filter((n) => n.path.length && `${n.path.join(":")}:${n.name}` === edge.target).length;
        label.setAttribute("class", `g-pill g-loop${used ? " pris" : ""}`);
        text(label.lastChild, used ? `×${passes}` : "↻");
      }
      path.setAttribute("class", `g-edge${edge.conditional ? " cond" : ""}${used ? " pris" : ""}`);
      path.setAttribute("marker-end", used ? "url(#flèche-prise)" : "url(#flèche)");
    }
    this.renderStatus();
    this.renderTimeline();
    this.renderDetail();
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
    this.renderSummary();
  }

  /** One plain sentence: what the agent understood and what happened to the commands. */
  renderSummary() {
    const box = $("graph-summary"), live = this.live;
    const final = live.final;
    box.hidden = !final;
    if (!final) return;
    if (final.statut === "failed") { text(box, `Rien n’a été fait : ${final.erreur || final.message_final || "la demande a échoué"}.`); return; }
    const state = live.last || {};
    const plan = final.plan ?? state.plan;
    const verdicts = final.verdicts || state.verdicts || [];
    const refused = verdicts.filter((v) => /refus|reject|den|block|interdit/i.test(String(v.verdict || v.status || v.decision || ""))).length;
    const ok = verdicts.length - refused;
    const plural = (n, word) => `${n} ${word}${n > 1 ? "s" : ""}`;
    let outcome;
    if (!verdicts.length) outcome = "aucune commande envoyée à la maison";
    else if (!refused) outcome = `${plural(ok, "commande")} vérifiée${ok > 1 ? "s" : ""} et exécutée${ok > 1 ? "s" : ""}`;
    else outcome = `${plural(ok, "commande")} exécutée${ok > 1 ? "s" : ""}, ${plural(refused, "refusée")} par la vérification`;
    const understood = plan?.demande_comprise ? `A compris : ${plan.demande_comprise}` : "Demande traitée";
    box.replaceChildren(el("span", "", understood), el("b", "", ` → ${outcome}`));
  }

  /** Gantt-like list of every action in order: kind, name, a bar placed on the run's time scale, duration. */
  renderTimeline() {
    const list = $("graph-events");
    const live = this.live;
    const keep = list.scrollTop;
    list.replaceChildren();
    if (!live.nodes.length) {
      list.append(el("p", "empty", live.started ? "En file d’attente chez AgentOS…" : "Les actions de l’agent s’afficheront ici, dans l’ordre."));
      text($("timeline-total"), "");
      return;
    }
    const t0 = live.nodes[0].t0;
    const now = Date.now() / 1000;
    const end = Math.max(...live.nodes.map((n) => n.t1 ?? now), t0 + 0.001);
    const span = end - t0;
    live.nodes.forEach((node, index) => {
      const running = node.t1 == null;
      const kind = kindOf(node);
      const row = el("button", `tl-row k-${kind}${running ? " running" : node.error ? " error" : ""}${live.selected === index ? " selected" : ""}${node.path.length ? " inner" : ""}`);
      row.type = "button";
      row.setAttribute("role", "option");
      row.setAttribute("aria-selected", String(live.selected === index));
      row.tabIndex = -1;
      const track = el("span", "tl-track");
      const bar = el("i", "tl-bar");
      bar.style.left = `${((node.t0 - t0) / span) * 100}%`;
      bar.style.width = `max(4px, ${(((node.t1 ?? now) - node.t0) / span) * 100}%)`;
      track.append(bar);
      row.append(el("span", "tl-dot"), el("span", "tl-name", frenchName(this.idOf(node))), track, el("span", "tl-time", running ? "…" : secs(((node.t1 ?? now) - node.t0) * 1000)));
      row.title = `${KINDS[kind]} · ${frenchHint(this.idOf(node))}`;
      row.addEventListener("click", () => live.select(index));
      list.append(row);
    });
    text($("timeline-total"), `${live.nodes.length} étape${live.nodes.length > 1 ? "s" : ""} · ${secs(span * 1000)}`);
    list.scrollTop = keep;
    const chosen = list.querySelector(".selected");
    if (chosen) {
      if (chosen.offsetTop < list.scrollTop) list.scrollTop = chosen.offsetTop;
      else if (chosen.offsetTop + chosen.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = chosen.offsetTop + chosen.offsetHeight - list.clientHeight;
    }
  }

  /** The single state panel: header of the chosen action, a four-way switch, then the uniform view. */
  renderDetail() {
    for (const id of ["graph-detail", "home-detail"]) this.renderDetailInto($(id));
  }

  renderDetailInto(box) {
    const live = this.live;
    const node = live.nodes[live.selected];
    const body = box.querySelector(".step-body");
    const keep = body ? body.scrollTop : 0;
    this.view ??= "changes";
    const sameNode = box.dataset.node === String(live.selected) && box.dataset.view === this.view;
    box.replaceChildren();
    if (!node) {
      box.append(el("p", "empty", box.id === "home-detail" ? "Envoyez une demande à l’agent : son état apparaîtra ici, action après action." : "Choisissez une action dans la liste ou sur le graphe : vous verrez ce que l’agent savait, ce qu’il a reçu et ce qu’il a changé."));
      return;
    }
    const id = this.idOf(node), kind = kindOf(node);
    const head = el("header", `step-head k-${kind}`);
    const title = el("div", "step-title");
    title.append(el("span", `kind-chip k-${kind}`, KINDS[kind]), el("h3", "", frenchName(id)),
      el("span", "step-time", node.t1 == null ? "en cours…" : secs((node.t1 - node.t0) * 1000)));
    const nav = el("div", "step-nav");
    const prev = el("button", "icon-button", "←"), next = el("button", "icon-button", "→");
    prev.type = next.type = "button";
    prev.title = "Action précédente (←)"; next.title = "Action suivante (→)";
    prev.disabled = live.selected === 0; next.disabled = live.selected >= live.nodes.length - 1;
    prev.addEventListener("click", () => live.move(-1)); next.addEventListener("click", () => live.move(1));
    nav.append(el("span", "step-count", `${live.selected + 1} / ${live.nodes.length}`), prev, next);
    title.append(nav);
    head.append(title);
    const line = headline(node);
    head.append(el("p", "step-line", line || frenchHint(id)));
    const tabs = el("div", "view-switch");
    tabs.setAttribute("role", "tablist");
    for (const [value, name] of VIEWS) {
      const tab = el("button", this.view === value ? "active" : "", name);
      tab.type = "button"; tab.setAttribute("role", "tab"); tab.setAttribute("aria-selected", String(this.view === value));
      tab.addEventListener("click", () => { this.view = value; this.renderDetail(); });
      tabs.append(tab);
    }
    const content = el("div", "step-body");
    renderStep(content, node, this.view);
    box.dataset.node = String(live.selected); box.dataset.view = this.view;
    box.append(head, tabs, content);
    if (sameNode) content.scrollTop = keep;
  }

  keyboard(event) {
    if (!$("panel-graph") || $("panel-graph").hidden) return;
    if (event.target.closest("input, textarea, select") || event.metaKey || event.ctrlKey || event.altKey) return;
    const live = this.live;
    const moves = { ArrowLeft: () => live.move(-1), ArrowUp: () => live.move(-1), ArrowRight: () => live.move(1), ArrowDown: () => live.move(1), Home: () => live.goto("start"), End: () => live.goto("end") };
    const views = { 1: "changes", 2: "input", 3: "output", 4: "state" };
    if (moves[event.key]) { event.preventDefault(); moves[event.key](); }
    else if (views[event.key]) { this.view = views[event.key]; this.renderDetail(); }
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
