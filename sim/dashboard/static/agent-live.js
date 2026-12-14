/** Data model of one agent run: follows POST /api/ai/prompt/stream and keeps every step with the state before and after it. No DOM here. */

const RUN_FIELDS = ["nodes", "open", "lastByPath", "last", "final", "thought", "thoughtStart", "thoughtEnd", "streamEnded", "selected", "follow", "started", "realBefore", "real", "stopped"];

const blankTurn = (n, ask) => ({ n, ask, nodes: [], open: {}, lastByPath: {}, last: null, final: null, thought: "", thoughtStart: null, thoughtEnd: null, streamEnded: false, selected: null, follow: true, started: null, realBefore: null, real: null, stopped: false });

/** Every turn of the conversation is kept: `turns`. The fields below read the turn being shown (`shown`), `cur` is the one still receiving events. */
export class AgentLive {
  constructor() {
    this.token = 0;
    this.listeners = [];
    this.readDevices = () => null;
    this.view = "changes";
    this.newConversation();
    this.reset();
  }

  get cur() { return this.turns[this.turns.length - 1]; }

  get shownTurn() { return this.turns[this.shown]; }

  /** Every request until the next call shares this id, so Core answers a follow-up (« oui ») in context. */
  newConversation() {
    this.conversation = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
  }

  /** Forgets every turn. */
  reset() {
    this.turns = [blankTurn(1, null)];
    this.shown = 0;
    this.token += 1;
    this.notify();
  }

  /** Starts a new turn after the previous ones, which stay readable. */
  beginTurn(ask) {
    if (this.cur.ask === null) this.cur.ask = ask;
    else this.turns.push(blankTurn(this.turns.length + 1, ask));
    this.cur.realBefore = this.readDevices();
    this.shown = this.turns.length - 1;
    this.token += 1;
    this.notify();
  }

  showTurn(index) {
    if (index < 0 || index >= this.turns.length) return;
    this.shown = index;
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

  async start(model, prompt, reflexion, signal) {
    this.beginTurn(prompt);
    const token = this.token;
    const turn = this.cur;
    const response = await fetch("/api/ai/prompt/stream", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ model, prompt, conversation_id: this.conversation, ...(reflexion ? { reflexion } : {}) }), signal,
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
        let chunk;
        try { chunk = await reader.read(); } catch (error) {
          if (error?.name === "AbortError") { if (token === this.token) { turn.stopped = true; turn.streamEnded = true; this.notify(); } return; }
          throw error;
        }
        const { done, value } = chunk;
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
          else if (token === this.token) this.apply(event, turn);
        }
      }
    };
    pump().then(() => { rejectAccepted(new Error("Le flux s’est fermé avant l’acceptation de la demande.")); if (token === this.token) { turn.streamEnded = true; this.notify(); } }, rejectAccepted);
    return accepted;
  }

  apply(event, turn = this.cur) {
    const path = event.chemin || [];
    const key = path.join();
    if (event.kind === "en_file") turn.started = event.t;
    if (event.kind === "debut") { turn.last = event.etat; turn.lastByPath[""] = event.etat; turn.started ??= event.t; }
    if (event.kind === "tache_debut") {
      const node = { id: event.tache, name: event.noeud, path, t0: event.t, t1: null, error: null, fields: [], before: turn.lastByPath[key] ?? turn.last, after: null, update: null };
      turn.nodes.push(node); turn.open[event.tache] = node;
      if (turn.follow) turn.selected = turn.nodes.length - 1;
    }
    if (event.kind === "maj") {
      const node = [...turn.nodes].reverse().find((n) => n.name === event.noeud && n.after == null && n.path.join() === key);
      if (node) { node.update = event.maj; node.fields = event.champs || []; node.after = event.etat; }
      turn.lastByPath[key] = event.etat;
      if (!path.length) turn.last = event.etat;
    }
    if (event.kind === "tache_fin") {
      const node = turn.open[event.tache];
      if (node) { node.t1 = event.t; node.error = event.erreur || null; }
    }
    if (event.kind === "pensee") { turn.thought += event.texte; const now = performance.now(); turn.thoughtStart ??= now; turn.thoughtEnd = now; }
    if (event.kind === "fin") {
      turn.final = event;
      setTimeout(() => { turn.real = this.readDevices(); this.notify(); }, 1200);
    }
    this.notify();
  }
}

for (const field of RUN_FIELDS) {
  Object.defineProperty(AgentLive.prototype, field, {
    get() { return this.shownTurn[field]; },
    set(value) { this.shownTurn[field] = value; },
  });
}
