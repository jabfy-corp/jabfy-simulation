/** Observation of one agent run: status, one-sentence summary, timeline and chosen-step detail. */
import { $, el, text } from "./ui.js";
import { frenchName, frenchHint } from "./labels.js";
import { commandCounts, commandsLabel, verdictsOf, trackRows } from "./tracking.js";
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

  render() { this.renderStatus(); this.renderTimeline(); this.renderDetail(); this.renderTrack(); }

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

  /** Every kept turn, one under the other: question, summary, then its steps. The chosen turn and step are highlighted. */
  renderTimeline() {
    const list = $(`${this.p}-events`);
    const live = this.live;
    const keep = list.scrollTop;
    list.replaceChildren();
    const used = live.turns.filter((t) => t.ask !== null || t.nodes.length);
    if (!used.length) {
      list.append(el("p", "empty", live.started ? "En file d’attente chez AgentOS…" : "Les tours de la conversation s’afficheront ici."));
      text($(`${this.p}-total`), "");
      return;
    }
    const now = Date.now() / 1000;
    live.turns.forEach((turn, index) => {
      if (turn.ask === null && !turn.nodes.length) return;
      const chosen = live.shown === index;
      const row = el("div", `turn-row${chosen ? " chosen" : ""}`);
      row.setAttribute("role", "option");
      row.setAttribute("aria-selected", String(chosen));
      const head = el("button", "turn-head");
      head.type = "button";
      const summary = turn.final ? commandsLabel(verdictsOf(turn)).text : "en cours…";
      head.append(el("strong", "", turn.ask ? `Tour ${turn.n} · ${turn.ask}` : `Tour ${turn.n}`), el("span", "turn-sum", summary));
      head.addEventListener("click", () => live.showTurn(index));
      const steps = el("div", "turn-steps");
      turn.nodes.forEach((node, j) => {
        const running = node.t1 == null;
        const kind = kindOf(node);
        const pick = chosen && live.selected === j;
        const chip = el("button", `step-chip k-${kind}${running ? " running" : node.error ? " error" : ""}${pick ? " selected" : ""}`);
        chip.type = "button";
        chip.title = `${KINDS[kind]} · ${frenchHint(this.idOf(node))}`;
        chip.append(el("span", "tl-dot"), el("span", "", frenchName(this.idOf(node))), el("span", "chip-time", running ? "…" : secs(((node.t1 ?? now) - node.t0) * 1000)));
        chip.addEventListener("click", () => { if (!chosen) live.showTurn(index); live.select(j); });
        steps.append(chip);
      });
      row.append(head, steps);
      list.append(row);
    });
    const stepCount = used.reduce((sum, t) => sum + t.nodes.length, 0);
    text($(`${this.p}-total`), `${used.length} tour${used.length > 1 ? "s" : ""} · ${stepCount} étape${stepCount > 1 ? "s" : ""}`);
    list.scrollTop = keep;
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
