/** Jabfy Core reasons and acts through the bus; this panel asks, then shows the answer and what was done. */
import { api } from "./api.js";
import { $, el, text, options, feedback } from "./ui.js";
import { AgentLive } from "./agent-live.js";
import { AGENT_MODELS, explainError } from "./labels.js";
import { LEVELS, actionsOf } from "./fil.js";
import { commandsLabel, verdictsOf } from "./tracking.js";
import { restore, MODEL_KEY, writeValue } from "./persist.js";

const TERMINAL = new Set(["completed", "failed", "rejected", "no_action"]);

export class AIInspector {
  constructor({ getHome, getDirty, onAction, onGraph }) {
    this.getHome = getHome;
    this.getDirty = getDirty;
    this.onAction = onAction;
    this.onGraph = onGraph;
    this.emptyNote = $("ai-empty");
    this.loaded = false;
    this.loading = false;
    this.busy = false;
    this.runId = null;
    this.run = null;
    this.modelsAvailable = false;
    this.live = new AgentLive();
    this.graph = null;
    this.turn = null;
    this.stopped = false;
    this.abort = null;
    this.storage = null;
    this.confirmTimer = null;
    options($("ai-level"), LEVELS);
    this.users = [];
    this.focus = null;
    this.shownSeen = 0;
    this.live.listeners.push(() => {
      this.renderTurn();
      if (this.live.shown !== this.shownSeen && !this.busy && this.users.length) this.focusTurn(this.live.shown + 1);
      this.shownSeen = this.live.shown;
    });
    new ResizeObserver(() => this.keepView()).observe($("ai-thread"));
    $("ai-form").addEventListener("submit", (event) => { event.preventDefault(); this.send(); });
    $("ai-prompt").addEventListener("keydown", (event) => { if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) { event.preventDefault(); this.send(); } });
    $("ask-ai").addEventListener("click", (event) => { if (this.busy) { event.preventDefault(); this.stop(); } });
    $("ai-model").addEventListener("change", () => { writeValue(this.storage, MODEL_KEY, $("ai-model").value); this.showModelStatus(); });
    $("new-conversation").addEventListener("click", () => this.askReset());
  }

  /** First click asks to confirm, second click (within 4 s) resets the agent. */
  askReset() {
    const button = $("new-conversation");
    if (this.busy) return;
    if (button.dataset.confirm !== "oui") {
      button.dataset.confirm = "oui";
      button.textContent = "Confirmer la remise à zéro ?";
      this.confirmTimer = setTimeout(() => this.cancelReset(), 4000);
      return;
    }
    this.cancelReset();
    this.newConversation();
  }

  cancelReset() {
    const button = $("new-conversation");
    clearTimeout(this.confirmTimer);
    button.dataset.confirm = "";
    button.textContent = "Réinitialiser l’agent";
  }

  /** Puts back the conversation saved before the refresh: bubbles, turns and the conversation id sent to Core. */
  restoreSaved(data) {
    if (!restore(this.live, data)) return false;
    this.users = [];
    this.live.turns.forEach((own, index) => {
      this.turn = this.addTurn(own.ask, index + 1);
      this.renderTurn();
    });
    this.shownSeen = this.live.shown;
    this.focus = null;
    this.keepView();
    return true;
  }

  /** Cuts the stream of the running answer. Core is not told to stop: a command already sent may still run. */
  stop() {
    if (!this.busy || !this.abort) return;
    this.stopped = true;
    this.abort.abort();
  }

  /** The agent forgets the exchange: the next request starts a new conversation. */
  newConversation() {
    if (this.busy) return;
    this.live.newConversation();
    this.runId = null; this.run = null; this.turn = null;
    this.users = []; this.focus = null; this.shownSeen = 0;
    this.live.reset();
    $("ai-thread").replaceChildren(this.emptyNote);
    $("ai-prompt").value = "";
    this.say("Agent réinitialisé : il ne tient plus compte des échanges précédents.");
  }

  /** Brings the question of turn n (and its reply below) to the top of the thread. */
  focusTurn(n) {
    this.focus = n;
    this.keepView();
  }

  keepView() {
    const thread = $("ai-thread");
    const user = this.focus ? this.users[this.focus - 1] : null;
    if (user && user.isConnected) thread.scrollTop += user.getBoundingClientRect().top - thread.getBoundingClientRect().top;
    else thread.scrollTop = thread.scrollHeight;
  }

  async open() { if (!this.loaded && !this.loading) await this.refresh(); }

  async refresh() {
    if (this.loading) return;
    this.loading = true;
    text($("ai-status"), "Vérification du modèle…");
    const [models] = await Promise.allSettled([api.models()]);
    if (models.status === "fulfilled") {
      const data = models.value;
      const items = Array.isArray(data) ? data : data.models || [];
      const modelOptions = items.map((model) => typeof model === "string" ? { value: model, label: model } : { value: model.id || model.name, label: model.name || model.id });
      this.modelsAvailable = data.available !== false && modelOptions.length > 0;
      const known = modelOptions.filter((model) => AGENT_MODELS.includes(model.value));
      const chosen = known.length ? known : this.modelsAvailable ? [{ value: "qwen4", label: "qwen4" }] : [];
      const list = chosen.length ? chosen : [{ value: "", label: "Aucun modèle disponible" }];
      const saved = this.storage?.getItem?.(MODEL_KEY);
      const wanted = chosen.some((m) => m.value === saved) ? saved : chosen.some((m) => m.value === "qwen4") ? "qwen4" : undefined;
      options($("ai-model"), list, wanted);
      const unavailableReason = data.available === false && /ollama/i.test(String(data.reason || ""))
        ? "Ollama est indisponible. Démarrez Ollama avec un modèle local."
        : data.reason || "Aucun modèle local disponible.";
      if (this.modelsAvailable) this.showModelStatus(); else text($("ai-status"), unavailableReason);
    } else {
      this.modelsAvailable = false;
      options($("ai-model"), [{ value: "", label: "IA indisponible" }]);
      text($("ai-status"), `IA indisponible : ${models.reason.message}`);
    }
    this.loading = false; this.loaded = true;
    this.update();
  }

  showModelStatus() { if (this.modelsAvailable) text($("ai-status"), `${$("ai-model").value || "qwen4"} · prêt`); }

  update(revision) {
    if (revision !== undefined) this.revision = revision;
    const blocked = !this.modelsAvailable || this.busy || this.getDirty();
    $("ask-ai").disabled = this.busy ? false : blocked;
    $("ask-ai").textContent = this.busy ? "Arrêter" : "Envoyer";
    $("ask-ai").dataset.mode = this.busy ? "arret" : "envoi";
    $("ai-model").disabled = this.busy;
    $("new-conversation").disabled = this.busy;
    if (this.getDirty()) this.say("Enregistrez la maison avant d’envoyer une consigne.");
  }

  say(message, error = false) {
    feedback("ai-feedback", message, error);
    feedback("graph-feedback", message, error);
  }

  async send(model = $("ai-model").value, prompt = $("ai-prompt").value) {
    if (this.busy || this.getDirty() || !model || !prompt.trim()) return;
    this.busy = true;
    this.stopped = false;
    this.abort = new AbortController();
    this.focus = null;
    this.run = null;
    const level = $("ai-level").value;
    this.update(); this.say("");
    this.turn = this.addTurn(prompt);
    $("ai-prompt").value = "";
    try {
      const { prompt_id: id } = await this.live.start(model, prompt, level || undefined, this.abort.signal);
      this.runId = id;
      let run = await api.run(id);
      while (this.runId === id && !TERMINAL.has(run.status) && !this.turn.done) {
        this.render(run);
        await new Promise((resolve) => setTimeout(resolve, 500));
        run = await api.run(id);
      }
      this.render(run);
      if (run.status === "failed" || run.status === "rejected") this.say(explainError(run.error, model), true);
    } catch (error) {
      if (this.stopped) this.markStopped();
      else this.say(explainError(error.message, model), true);
      if (!this.stopped && this.turn && !this.turn.done) { this.turn.done = true; this.turn.agent.dataset.mode = "echec"; this.turn.summary.textContent = "Sans réponse"; this.turn.reply.textContent = explainError(error.message, model); }
    }
    finally { this.busy = false; this.abort = null; this.update(); this.onAction?.(); }
  }

  markStopped() {
    const own = this.live.turns[this.turn.number - 1];
    if (own && !own.final) { own.stopped = true; own.streamEnded = true; this.live.notify(); }
  }

  render(run) {
    this.run = run;
    this.renderTurn();
  }

  /** A new exchange: the user's bubble, then the agent's reply that fills in as the stream arrives. */
  addTurn(prompt, number = this.live.cur.ask === null ? 1 : this.live.turns.length + 1) {
    const thread = $("ai-thread");
    this.emptyNote.remove();
    const think = el("details", "ai-think");
    const summary = el("summary", "", "Réflexion…");
    const body = el("pre", "ai-think-body");
    think.append(summary, body);
    think.addEventListener("toggle", () => { turn.touched = true; });
    const actions = el("details", "ai-actions-log");
    const actionsSummary = el("summary", "", "Actions");
    const list = el("ul", "ai-steps");
    actions.append(actionsSummary, list);
    const reply = el("p", "ai-reply");
    const pill = el("span", "cmd-pill");
    const dot = el("span", "cmd-dot");
    const pillText = el("span", "cmd-text");
    pill.append(dot, pillText);
    const link = el("button", "turn-graph", `Tour ${number}`);
    link.type = "button";
    link.title = `Voir le tour ${number} dans le graphe`;
    link.addEventListener("click", () => { this.live.showTurn(number - 1); this.onGraph?.(number); });
    const foot = el("div", "msg-foot");
    foot.append(pill, link);
    foot.hidden = true;
    const agent = el("div", "msg agent");
    agent.dataset.mode = "travail";
    agent.append(think, actions, reply, foot);
    const user = el("div", "msg user", prompt);
    this.users[number - 1] = user;
    thread.append(user, agent);
    const turn = { agent, think, summary, body, actions, actionsSummary, list, reply, link: foot, pill, pillText, number, started: performance.now(), touched: false, done: false };
    thread.scrollTop = thread.scrollHeight;
    return turn;
  }

  renderTurn() {
    const turn = this.turn, live = this.live, own = live.turns[turn?.number - 1] || live.cur, final = own?.final;
    if (!turn || turn.done) return;
    if (own.stopped && !final) {
      turn.done = true; turn.agent.dataset.mode = "arret";
      turn.summary.textContent = "Réponse arrêtée";
      turn.reply.textContent = "Réponse arrêtée. Une commande déjà envoyée à la maison peut quand même s’exécuter.";
      turn.think.hidden = !own.thought.trim();
      return;
    }
    if (own.streamEnded && !final) {
      turn.done = true; turn.agent.dataset.mode = "echec";
      turn.summary.textContent = "Sans réponse";
      turn.reply.textContent = "La connexion avec l’agent a été interrompue avant la fin de la réponse.";
      turn.think.hidden = !own.thought.trim();
      return;
    }
    const thought = own.thought.trim();
    turn.body.textContent = thought;
    turn.think.hidden = !!final && !thought;
    if (thought && !turn.touched) turn.think.open = !final;
    const list = actionsOf(final, (id) => this.getHome()?.devices.find((d) => d.id === id)?.name || id);
    turn.actions.hidden = !list.length;
    turn.actionsSummary.textContent = `Actions (${list.length})`;
    turn.list.replaceChildren(...list.map((a) => {
      const li = el("li", `step-${a.state}`);
      li.append(el("span", "ai-step-label", a.label), el("span", "ai-step-detail", a.detail));
      return li;
    }));
    turn.link.hidden = !final;
    if (final) {
      const label = commandsLabel(verdictsOf(own));
      turn.pillText.textContent = label.text;
      turn.pill.dataset.done = label.done ? "oui" : "non";
      turn.pill.dataset.etat = label.state;
    }
    if (!final) {
      turn.summary.textContent = thought ? "Réflexion en cours…" : "L’agent réfléchit…";
      turn.reply.textContent = "";
    } else {
      const thinkSeconds = own.thoughtEnd != null ? Math.round((own.thoughtEnd - own.thoughtStart) / 1000) : 0;
      own.took ??= Math.max(1, Math.round((performance.now() - turn.started) / 1000));
      const seconds = own.took;
      turn.summary.textContent = thought && thinkSeconds >= 1 ? `Réfléchi ${thinkSeconds} s` : `Répondu en ${seconds} s`;
      turn.agent.dataset.mode = final.statut === "failed" ? "echec" : "fini";
      turn.reply.textContent = final.message_final || final.erreur || "—";
      turn.done = true;
    }
    this.keepView();
  }
}
