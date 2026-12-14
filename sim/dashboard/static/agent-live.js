/** Data model of one agent run: follows POST /api/ai/prompt/stream and keeps every step with the state before and after it. No DOM here. */

export class AgentLive {
  constructor() {
    this.token = 0;
    this.listeners = [];
    this.view = "changes";
    this.newConversation();
    this.reset();
  }

  /** Every request until the next call shares this id, so Core answers a follow-up (« oui ») in context. */
  newConversation() {
    this.conversation = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
  }

  reset() {
    this.nodes = []; this.open = {}; this.lastByPath = {}; this.last = null; this.final = null;
    this.thought = ""; this.thoughtStart = null; this.thoughtEnd = null; this.streamEnded = false; this.selected = null; this.follow = true; this.started = null; this.token += 1;
    this.notify();
  }

  setView(value) { this.view = value; this.notify(); }

  notify() { for (const listener of this.listeners) listener(this); }

  /** A manual choice stops the automatic follow of the newest step. Choosing null goes back to following. */
  select(index, manual = true) {
    this.selected = index;
    if (manual) this.follow = index == null;
    this.notify();
  }

  move(delta) {
    if (!this.nodes.length) return;
    const from = this.selected ?? this.nodes.length - 1;
    this.select(Math.max(0, Math.min(this.nodes.length - 1, from + delta)));
  }

  goto(edge) { if (this.nodes.length) this.select(edge === "start" ? 0 : this.nodes.length - 1); }

  async start(model, prompt, reflexion) {
    this.reset();
    const token = this.token;
    const response = await fetch("/api/ai/prompt/stream", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ model, prompt, conversation_id: this.conversation, ...(reflexion ? { reflexion } : {}) }),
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
    pump().then(() => { rejectAccepted(new Error("Le flux s’est fermé avant l’acceptation de la demande.")); if (token === this.token) { this.streamEnded = true; this.notify(); } }, rejectAccepted);
    return accepted;
  }

  apply(event) {
    const path = event.chemin || [];
    const key = path.join();
    if (event.kind === "en_file") this.started = event.t;
    if (event.kind === "debut") { this.last = event.etat; this.lastByPath[""] = event.etat; this.started ??= event.t; }
    if (event.kind === "tache_debut") {
      const node = { id: event.tache, name: event.noeud, path, t0: event.t, t1: null, error: null, fields: [], before: this.lastByPath[key] ?? this.last, after: null, update: null };
      this.nodes.push(node); this.open[event.tache] = node;
      if (this.follow) this.selected = this.nodes.length - 1;
    }
    if (event.kind === "maj") {
      const node = [...this.nodes].reverse().find((n) => n.name === event.noeud && n.after == null && n.path.join() === key);
      if (node) { node.update = event.maj; node.fields = event.champs || []; node.after = event.etat; }
      this.lastByPath[key] = event.etat;
      if (!path.length) this.last = event.etat;
    }
    if (event.kind === "tache_fin") {
      const node = this.open[event.tache];
      if (node) { node.t1 = event.t; node.error = event.erreur || null; }
    }
    if (event.kind === "pensee") { this.thought += event.texte; const now = performance.now(); this.thoughtStart ??= now; this.thoughtEnd = now; }
    if (event.kind === "fin") this.final = event;
    this.notify();
  }
}
