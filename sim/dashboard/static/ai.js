/** Jabfy Core reasons and acts through the bus; this panel asks, then shows the answer and what was done. */
import { api } from "./api.js";
import { $, el, text, options, feedback } from "./ui.js";
import { AgentLive } from "./agent-live.js";
import { AGENT_MODELS, explainError } from "./labels.js";

const TERMINAL = new Set(["completed", "failed", "rejected", "no_action"]);
const STEP_LABELS = { pending: "en attente", requested: "demandée", approved: "approuvée", rejected: "refusée", executed: "exécutée", failed: "échec" };

export class AIInspector {
  constructor({ getHome, getDirty, onAction, onGraph }) {
    this.getHome = getHome;
    this.getDirty = getDirty;
    this.onAction = onAction;
    this.onGraph = onGraph;
    this.loaded = false;
    this.loading = false;
    this.busy = false;
    this.runId = null;
    this.run = null;
    this.modelsAvailable = false;
    this.live = new AgentLive();
    this.graph = null;
    this.live.listeners.push(() => this.renderAnswer());
    $("ai-form").addEventListener("submit", (event) => { event.preventDefault(); this.send(); });
    $("ai-prompt").addEventListener("keydown", (event) => { if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) { event.preventDefault(); this.send(); } });
    $("new-conversation").addEventListener("click", () => this.newConversation());
  }

  /** The agent forgets the exchange: the next request starts a new conversation. */
  newConversation() {
    if (this.busy) return;
    this.live.newConversation();
    this.runId = null; this.run = null;
    this.live.reset();
    $("ai-prompt").value = "";
    this.say("Nouvelle conversation : l’agent ne tient plus compte des échanges précédents.");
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
      options($("ai-model"), list, chosen.some((m) => m.value === "qwen4") ? "qwen4" : undefined);
      this.graph?.setModels(list, $("ai-model").value);
      const unavailableReason = data.available === false && /ollama/i.test(String(data.reason || ""))
        ? "Ollama est indisponible. Démarrez Ollama avec un modèle local."
        : data.reason || "Aucun modèle local disponible.";
      text($("ai-status"), this.modelsAvailable ? "qwen4 · prêt" : unavailableReason);
    } else {
      this.modelsAvailable = false;
      options($("ai-model"), [{ value: "", label: "IA indisponible" }]);
      this.graph?.setModels([{ value: "", label: "IA indisponible" }]);
      text($("ai-status"), `IA indisponible : ${models.reason.message}`);
    }
    this.loading = false; this.loaded = true;
    this.update();
  }

  update(revision) {
    if (revision !== undefined) this.revision = revision;
    const blocked = !this.modelsAvailable || this.busy || this.getDirty();
    $("ask-ai").disabled = blocked;
    $("new-conversation").disabled = this.busy;
    this.graph?.setBusy(blocked, this.getDirty() ? "Enregistrez la maison avant d’envoyer une demande." : "");
    if (this.getDirty()) this.say("Enregistrez la maison avant d’envoyer une consigne.");
  }

  say(message, error = false) {
    feedback("ai-feedback", message, error);
    feedback("graph-feedback", message, error);
  }

  async send(model = $("ai-model").value, prompt = $("ai-prompt").value) {
    if (this.busy || this.getDirty() || !model || !prompt.trim()) return;
    this.busy = true;
    this.run = null;
    this.update(); this.say("");
    try {
      const { prompt_id: id } = await this.live.start(model, prompt);
      this.runId = id;
      let run = await api.run(id);
      while (this.runId === id && !TERMINAL.has(run.status)) {
        this.render(run);
        await new Promise((resolve) => setTimeout(resolve, 500));
        run = await api.run(id);
      }
      this.render(run);
      if (run.status === "failed" || run.status === "rejected") this.say(explainError(run.error, model), true);
    } catch (error) { this.say(explainError(error.message, model), true); }
    finally { this.busy = false; this.update(); this.onAction?.(); }
  }

  render(run) {
    this.run = run;
    this.renderAnswer();
  }

  /** One calm card: the agent's answer, the commands it ran, and a link to the Graphe. */
  renderAnswer() {
    const box = $("ai-answer"), live = this.live, final = live.final;
    box.hidden = !final && !live.nodes.length;
    if (box.hidden) return;
    box.replaceChildren();
    if (!final) {
      box.dataset.mode = "travail";
      box.append(el("p", "ai-wait", "L’agent réfléchit…"));
      return;
    }
    const failed = final.statut === "failed";
    box.dataset.mode = failed ? "echec" : "fini";
    box.append(el("p", "ai-reply", final.message_final || final.erreur || "—"));
    const steps = this.run?.steps || [];
    if (steps.length) {
      const list = el("ul", "ai-done");
      for (const step of steps) {
        const device = this.getHome()?.devices.find((d) => d.id === step.device_id);
        const delay = step.delay_ms ? `après ${step.delay_ms / 1000} s · ` : "";
        const params = Object.keys(step.params || {}).length ? ` ${Object.values(step.params).join(", ")}` : "";
        const reason = step.reason && step.status !== "executed" ? ` (${step.reason})` : "";
        list.append(el("li", `step-${step.status}`, `${delay}${device?.name || step.device_id} : ${step.action}${params} — ${STEP_LABELS[step.status] || step.status}${reason}`));
      }
      box.append(list);
    }
    const link = el("button", "link-button", "Voir chaque étape dans le Graphe");
    link.type = "button";
    link.addEventListener("click", () => this.onGraph?.());
    box.append(link);
  }
}
