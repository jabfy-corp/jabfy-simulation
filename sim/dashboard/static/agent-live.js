/** Live view of the agent graph: follows POST /api/ai/prompt/stream and draws nodes, state, plan, commands, Guard and answer. */
import { el } from "./ui.js";
import { frenchName } from "./labels.js";

const pretty = (value) => JSON.stringify(value, null, 2);
const seconds = (ms) => (ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`);

export class AgentLive {
  constructor(root) {
    this.root = root;
    this.frise = root.querySelector("#agent-frise");
    this.stateBox = root.querySelector("#agent-state");
    this.parts = {
      understood: root.querySelector("#agent-understood"), plan: root.querySelector("#agent-plan"),
      commands: root.querySelector("#agent-commands"), guard: root.querySelector("#agent-guard"),
      answer: root.querySelector("#agent-answer"),
    };
    this.token = 0;
    this.listeners = [];
    this.reset();
  }

  reset() {
    this.nodes = []; this.open = {}; this.initial = null; this.last = null; this.final = null;
    this.selected = null; this.started = null; this.token += 1;
    this.render();
  }

  select(index) { this.selected = index; this.render(); }

  async start(model, prompt) {
    this.reset();
    const token = this.token;
    this.root.hidden = false;
    const response = await fetch("/api/ai/prompt/stream", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ model, prompt }),
    });
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(typeof data.detail === "string" ? data.detail : `Le serveur a répondu ${response.status}.`);
    }
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let resolveAccepted;
    let rejectAccepted;
    const accepted = new Promise((resolve, reject) => { resolveAccepted = resolve; rejectAccepted = reject; });
    const pump = async () => {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let cut;
        while ((cut = buffer.indexOf("\n\n")) >= 0) {
          const frame = buffer.slice(0, cut);
          buffer = buffer.slice(cut + 2);
          const data = frame.split("\n").filter((line) => line.startsWith("data:")).map((line) => line.slice(5).trim()).join("");
          if (!data) continue;
          const event = JSON.parse(data);
          if (event.kind === "accepte") resolveAccepted({ prompt_id: event.prompt_id });
          else if (token === this.token) this.apply(event);
        }
      }
    };
    pump().then(() => rejectAccepted(new Error("Le flux s’est fermé avant l’acceptation de la demande.")), rejectAccepted);
    return accepted;
  }

  apply(event) {
    const path = event.chemin || [];
    if (event.kind === "en_file") this.started = event.t;
    if (event.kind === "debut") { this.initial = event.etat; this.last = event.etat; }
    if (event.kind === "tache_debut") {
      const node = { id: event.tache, name: event.noeud, path, t0: event.t, t1: null, error: null, fields: [], before: this.last, after: null, update: null };
      this.nodes.push(node); this.open[event.tache] = node;
    }
    if (event.kind === "maj") {
      const node = [...this.nodes].reverse().find((n) => n.name === event.noeud && n.t1 == null && n.path.join() === path.join());
      if (node) { node.update = event.maj; node.fields = event.champs || []; node.after = event.etat; }
      if (!path.length) this.last = event.etat;
    }
    if (event.kind === "tache_fin") {
      const node = this.open[event.tache];
      if (node) { node.t1 = event.t; node.error = event.erreur || null; }
    }
    if (event.kind === "fin") this.final = event;
    this.render();
  }

  render() {
    this.renderFrise();
    this.renderState(this.stateBox);
    for (const listener of this.listeners) listener(this);
    const final = this.final || {};
    const state = this.last || {};
    const plan = final.plan ?? state.plan;
    const steps = final.etapes || state.etapes || [];
    const reflection = steps.find((s) => s.type === "reflexion");
    const done = Boolean(this.final);
    const understood = this.parts.understood;
    understood.replaceChildren();
    if (plan) understood.append(el("span", "tag", "demande comprise par le modèle"), ` ${plan.demande_comprise} (intention : ${plan.intention})`);
    else if (reflection) understood.append(el("span", "tag", "analyse libre"), ` ${reflection.texte}`);
    else understood.textContent = done ? "—" : "…";
    this.parts.plan.textContent = plan ? pretty(plan) : "—";
    const seen = new Set();
    const calls = steps.filter((s) => {
      if (s.type !== "appel_outil") return false;
      const key = JSON.stringify(s.args);
      if (seen.has(key)) return false;
      seen.add(key); return true;
    });
    this.parts.commands.replaceChildren();
    if (calls.length) {
      for (const call of calls) {
        this.parts.commands.append(el("pre", "", pretty(call.args)),
          el("p", "muted tiny", call.direct ? "Écrites par le code à partir du plan, sans appel au modèle." : "Proposées par le modèle."));
      }
    } else this.parts.commands.textContent = done ? "Aucune commande proposée." : "—";
    const verdicts = final.verdicts || state.verdicts || [];
    this.parts.guard.replaceChildren();
    if (verdicts.length) {
      for (const verdict of verdicts) {
        const label = verdict.verdict || verdict.status || verdict.decision || "verdict";
        const details = el("details", "", "");
        details.open = true;
        details.append(el("summary", "", `${label}${verdict.device_id ? ` · ${verdict.device_id}` : ""}`), el("pre", "", pretty(verdict)));
        this.parts.guard.append(details);
      }
    } else this.parts.guard.textContent = done ? "Le Guard n’a rien eu à juger (aucune commande)." : "—";
    const answer = this.parts.answer;
    answer.replaceChildren();
    if (done) answer.append(el("strong", "", final.message_final || "—"), " ", el("span", "tag", final.statut || ""));
    else answer.textContent = "…";
  }

  renderFrise() {
    this.frise.replaceChildren();
    if (!this.nodes.length) {
      this.frise.append(el("span", "muted small", this.started ? "En file d’attente chez AgentOS…" : "Démarrage…"));
      return;
    }
    const now = Date.now() / 1000;
    this.nodes.forEach((node, index) => {
      const running = node.t1 == null;
      const state = node.error ? "error" : running ? "running" : "done";
      const chip = el("button", `agent-node ${state}${node.path.length ? " inner" : ""}${this.selected === index ? " selected" : ""}`, "");
      chip.type = "button";
      chip.append(frenchName(node.path.concat(node.name).join(":")), el("small", "", running ? "en cours…" : seconds(((node.t1 || now) - node.t0) * 1000)));
      chip.addEventListener("click", () => this.select(index));
      this.frise.append(chip);
    });
  }

  renderState(box) {
    box.replaceChildren();
    const node = this.nodes[this.selected];
    if (!node) { if (box.id !== "graph-detail") box.append(el("p", "muted tiny", "Cliquez sur une étape pour voir l’état de l’agent à ce moment.")); return; }
    if (!node.after) { box.append(el("p", "muted tiny", "Cette étape n’a pas encore rendu son état.")); return; }
    const before = node.before || {};
    box.append(el("p", "muted tiny", `Après « ${frenchName(node.path.concat(node.name).join(":"))} ». Champs modifiés (en vert) : ${node.fields.join(", ") || "aucun"}.`));
    for (const key of Object.keys(node.after)) {
      const changed = node.fields.includes(key);
      const details = el("details", changed ? "changed" : "", "");
      details.open = changed;
      details.append(el("summary", "", `${key}${changed ? " · modifié" : ""}`));
      if (key === "messages") {
        const known = (before.messages || []).length;
        node.after.messages.forEach((message, i) => {
          const line = el("div", `agent-msg${i >= known ? " new" : ""}`, "");
          line.append(el("strong", "", message.type), ` ${typeof message.content === "string" ? message.content : pretty(message.content)}`);
          if (message.tool_calls?.length) line.append(el("pre", "", pretty(message.tool_calls)));
          details.append(line);
        });
      } else {
        details.append(el("pre", "", pretty(node.after[key])));
        if (changed && before[key] !== undefined) {
          const old = el("details", "", "");
          old.append(el("summary", "", "valeur d’avant"), el("pre", "", pretty(before[key])));
          details.append(old);
        }
      }
      box.append(details);
    }
  }
}
