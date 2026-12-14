/** Jabfy Core reasons and acts through the bus; this panel only follows the run. */
import { api } from "./api.js";
import { $, el, text, options, feedback } from "./ui.js";
import { AgentLive } from "./agent-live.js";
import { AGENT_MODELS, explainError } from "./labels.js";

const TERMINAL = new Set(["completed", "failed", "rejected", "no_action"]);
const STEP_LABELS = { pending: "en attente", requested: "demandée", approved: "approuvée", rejected: "refusée", executed: "exécutée", failed: "échec" };

export class AIInspector {
  constructor({ getHome, getDirty, onAction }) {
    this.getHome = getHome;
    this.getDirty = getDirty;
    this.onAction = onAction;
    this.loaded = false;
    this.loading = false;
    this.busy = false;
    this.runId = null;
    this.modelsAvailable = false;
    this.live = new AgentLive($("agent-live"));
    this.graph = null;
    $("refresh-ai").addEventListener("click", () => this.refresh());
    $("ai-form").addEventListener("submit", (event) => { event.preventDefault(); this.send(); });
  }

  async open() { if (!this.loaded && !this.loading) await this.refresh(); }

  async refresh() {
    if (this.loading) return;
    this.loading = true;
    $("refresh-ai").disabled = true;
    text($("ai-status"), "Recherche des modèles et lecture de l’inventaire…");
    const [context, models] = await Promise.allSettled([api.context(), api.models()]);
    if (context.status === "fulfilled") text($("ai-context"), JSON.stringify(context.value, null, 2));
    else text($("ai-context"), `Inventaire indisponible : ${context.reason.message}`);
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
        ? "Ollama est indisponible. Démarrez Ollama avec un modèle local, puis actualisez."
        : data.reason || "Aucun modèle local disponible. Démarrez Ollama et installez un modèle pour utiliser l’IA.";
      text($("ai-status"), this.modelsAvailable ? `Prêt avec qwen4, le modèle de l’agent.` : unavailableReason);
    } else {
      this.modelsAvailable = false;
      options($("ai-model"), [{ value: "", label: "IA indisponible" }]);
      this.graph?.setModels([{ value: "", label: "IA indisponible" }]);
      text($("ai-status"), `IA indisponible : ${models.reason.message}`);
    }
    this.loading = false; this.loaded = true;
    $("refresh-ai").disabled = false;
    this.update();
  }

  update(revision) {
    if (revision !== undefined) this.revision = revision;
    const blocked = !this.modelsAvailable || this.busy || this.getDirty();
    $("ask-ai").disabled = blocked;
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
    this.update(); this.say("Demande envoyée à l’agent…");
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
      if (run.status === "completed") this.say(`${run.steps.length} action${run.steps.length > 1 ? "s" : ""} exécutée${run.steps.length > 1 ? "s" : ""} dans la maison.`);
      else if (run.status === "no_action") this.say("L’agent n’a lancé aucune action : il a répondu sans toucher à la maison.");
      else this.say(explainError(run.error, model), true);
    } catch (error) { this.say(explainError(error.message, model), true); }
    finally { this.busy = false; this.update(); this.onAction?.(); }
  }

  render(run) {
    if (run.status === "queued" || run.status === "planning") {
      this.say("L’agent analyse la maison…");
      return;
    }
    $("ai-commands").replaceChildren();
    for (const step of run.steps) {
      const device = this.getHome()?.devices.find((d) => d.id === step.device_id);
      const delay = step.delay_ms ? `après ${step.delay_ms / 1000} s · ` : "";
      const params = Object.keys(step.params || {}).length ? ` ${JSON.stringify(step.params)}` : "";
      const reason = step.reason && step.status !== "executed" ? ` (${step.reason})` : "";
      $("ai-commands").append(el("li", "", `${delay}${device?.name || step.device_id} : ${step.action}${params} — ${STEP_LABELS[step.status] || step.status}${reason}`));
    }
    if (run.status === "running") this.say("Exécution des commandes en cours…");
  }
}
