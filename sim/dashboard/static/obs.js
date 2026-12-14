/** Observation of one agent run: status, one-sentence summary, timeline and chosen-step detail. */
import { $, el, text } from "./ui.js";
import { frenchName, frenchHint } from "./labels.js";
import { commandCounts, trackRows } from "./tracking.js";
import { kindOf, KINDS, VIEWS, headline, renderStep, seconds as secs } from "./state-view.js";

export const seconds = (ms) => (ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`);

export const nodeId = (node) => (node.path.length ? `${node.path.join(":")}:${node.name}` : node.name);

export class Observation {
  constructor(live, prefix, { panel = null, nameOf } = {}) {
    this.live = live;
    this.nameOf = nameOf;
    this.p = prefix;
    this.panel = panel;
    live.listeners.push(() => this.render());
    if (panel) document.addEventListener("keydown", (event) => this.keyboard(event));
    setInterval(() => { if (this.live.nodes.some((n) => n.t1 == null) && !this.live.final) this.renderTimeline(); }, 250);
    this.render();
  }

  idOf(node) { return nodeId(node); }

  render() { this.renderTurns(); this.renderStatus(); this.renderTimeline(); this.renderDetail(); this.renderTrack(); }

  /** One button per kept turn: the graph and the steps below show the chosen one. */
  renderTurns() {
    const bar = document.getElementById(`${this.p}-turns`);
    if (!bar) return;
    const live = this.live;
    bar.hidden = live.turns.length < 2;
    bar.replaceChildren(el("span", "turns-label", "Tour"), ...live.turns.map((turn, index) => {
      const button = el("button", live.shown === index ? "active" : "", String(turn.n));
      button.type = "button";
      button.setAttribute("aria-pressed", String(live.shown === index));
      button.title = turn.ask ? `Tour ${turn.n} : ${turn.ask}` : `Tour ${turn.n}`;
      button.addEventListener("click", () => live.showTurn(index));
      return button;
    }));
  }

  /** What the agent follows, element by element: its value before the first turn and after each turn. */
  renderTrack() {
    const box = document.getElementById(`${this.p}-track`);
    if (!box) return;
    const live = this.live;
    const { columns, rows } = trackRows(live.turns, this.nameOf);
    box.replaceChildren();
    if (!rows.length) { box.append(el("p", "empty", "Envoyez une demande à l’agent : ce qu’il suit apparaîtra ici, tour après tour.")); return; }
    const table = el("table", "diff track");
    const head = el("tr");
    for (const name of ["Ce que l’agent suit", "Avant", ...columns.map((n) => `Après tour ${n}`)]) head.append(el("th", "", name));
    const thead = el("thead");
    thead.append(head);
    const body = el("tbody");
    for (const row of rows) {
      const tr = el("tr", `k-${row.kind}`);
      const label = el("th", "", row.label);
      label.scope = "row";
      tr.append(label, el("td", "", row.before), ...row.afters.map((value) => el("td", "", value)));
      body.append(tr);
    }
    table.append(thead, body);
    box.append(table);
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
    const status = $(`${this.p}-status`);
    status.dataset.mode = mode;
    text(status, message);
    this.renderSummary();
  }

  /** One plain sentence: what the agent understood and what happened to the commands. */
  renderSummary() {
    const box = $(`${this.p}-summary`), live = this.live;
    const final = live.final;
    box.hidden = !final;
    if (!final) return;
    if (final.statut === "failed") { text(box, `Rien n’a été fait : ${final.erreur || final.message_final || "la demande a échoué"}.`); return; }
    const state = live.last || {};
    const plan = final.plan ?? state.plan;
    const verdicts = final.verdicts || state.verdicts || [];
    const { ok, refused } = commandCounts(verdicts);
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
    const list = $(`${this.p}-events`);
    const live = this.live;
    const keep = list.scrollTop;
    list.replaceChildren();
    if (!live.nodes.length) {
      list.append(el("p", "empty", live.started ? "En file d’attente chez AgentOS…" : "Les actions de l’agent s’afficheront ici, dans l’ordre."));
      text($(`${this.p}-total`), "");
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
    text($(`${this.p}-total`), `${live.nodes.length} étape${live.nodes.length > 1 ? "s" : ""} · ${secs(span * 1000)}`);
    list.scrollTop = keep;
    const chosen = list.querySelector(".selected");
    if (chosen) {
      if (chosen.offsetTop < list.scrollTop) list.scrollTop = chosen.offsetTop;
      else if (chosen.offsetTop + chosen.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = chosen.offsetTop + chosen.offsetHeight - list.clientHeight;
    }
  }

  /** The single state panel: header of the chosen action, a four-way switch, then the uniform view. */
  renderDetail() {
    const box = $(`${this.p}-detail`);
    const live = this.live;
    const node = live.nodes[live.selected];
    const body = box.querySelector(".step-body");
    const keep = body ? body.scrollTop : 0;
    const view = live.view;
    const sameNode = box.dataset.node === String(live.selected) && box.dataset.view === view;
    box.replaceChildren();
    if (!node) {
      box.append(el("p", "empty", this.p === "home" ? "Envoyez une demande à l’agent : son état apparaîtra ici, action après action." : "Choisissez une action dans la liste ou sur le graphe : vous verrez ce que l’agent savait, ce qu’il a reçu et ce qu’il a changé."));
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
      const tab = el("button", view === value ? "active" : "", name);
      tab.type = "button"; tab.setAttribute("role", "tab"); tab.setAttribute("aria-selected", String(view === value));
      tab.addEventListener("click", () => live.setView(value));
      tabs.append(tab);
    }
    const content = el("div", "step-body");
    renderStep(content, node, view);
    box.dataset.node = String(live.selected); box.dataset.view = view;
    box.append(head, tabs, content);
    if (sameNode) content.scrollTop = keep;
  }

  keyboard(event) {
    if (!$(this.panel) || $(this.panel).hidden) return;
    if (event.target.closest("input, textarea, select") || event.metaKey || event.ctrlKey || event.altKey) return;
    const live = this.live;
    const moves = { ArrowLeft: () => live.move(-1), ArrowUp: () => live.move(-1), ArrowRight: () => live.move(1), ArrowDown: () => live.move(1), Home: () => live.goto("start"), End: () => live.goto("end") };
    const views = { 1: "changes", 2: "input", 3: "output", 4: "state" };
    if (moves[event.key]) { event.preventDefault(); moves[event.key](); }
    else if (views[event.key]) live.setView(views[event.key]);
  }
}
