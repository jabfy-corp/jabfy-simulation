import assert from "node:assert/strict";

class Node {
  constructor(tag) { this.tag = tag; this.children = []; this.dataset = {}; this.listeners = {}; this.parent = null; this.value = ""; this.textContent = ""; this.className = ""; }
  append(...items) { for (const item of items) { item.parent = this; this.children.push(item); } }
  replaceChildren(...items) { this.children = []; this.append(...items); }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this); this.parent = null; }
  addEventListener(name, fn) { this.listeners[name] = fn; }
}
const byId = {};
for (const id of ["ai-thread", "ai-empty", "ai-level", "ai-form", "ai-prompt", "ai-model", "ask-ai", "new-conversation", "ai-feedback", "graph-feedback", "ai-status"]) byId[id] = new Node("x");
byId["ai-thread"].append(byId["ai-empty"]);
globalThis.document = { getElementById: (id) => (id === "ai-empty" && !byId[id].parent ? null : byId[id]), createElement: (tag) => new Node(tag) };
globalThis.performance = { now: () => 0 };
globalThis.window = globalThis;
globalThis.ResizeObserver = class { observe() {} disconnect() {} };
globalThis.fetch = async () => { throw new Error("pas de réseau"); };

const { AIInspector } = await import("../sim/dashboard/static/ai.js");
const ai = new AIInspector({ getHome: () => ({}), getDirty: () => false, onAction() {}, onGraph() {} });

ai.addTurn("allume la lampe");
ai.addTurn("oui");
assert.equal(byId["ai-thread"].children.filter((c) => c.className === "msg user").length, 2);
assert.equal(byId["ai-thread"].children.includes(byId["ai-empty"]), false);

ai.newConversation();
assert.deepEqual(byId["ai-thread"].children, [byId["ai-empty"]]);
ai.addTurn("après la remise à zéro");
assert.equal(byId["ai-thread"].children.length, 2);

const hiddenOf = (turn) => turn.think.hidden;
let clock = 0;
globalThis.performance = { now: () => clock };

ai.live.reset(); clock = 0;
ai.turn = ai.addTurn("sans pensée");
ai.renderTurn();
assert.equal(hiddenOf(ai.turn), false, "à Aucune, l'attente reste visible");
assert.equal(ai.turn.summary.textContent, "L’agent réfléchit…");

ai.live.reset(); clock = 0;
ai.turn = ai.addTurn("flux coupé");
ai.live.streamEnded = true;
ai.renderTurn();
assert.equal(ai.turn.done, true);
assert.equal(ai.turn.agent.dataset.mode, "echec");
assert.match(ai.turn.reply.textContent, /interrompu/);

ai.live.reset(); clock = 0;
ai.turn = ai.addTurn("pensée mesurée");
clock = 1000; ai.live.apply({ kind: "pensee", texte: "a" });
clock = 5000; ai.live.apply({ kind: "pensee", texte: "b" });
clock = 9000; ai.live.apply({ kind: "fin", statut: "ok", message_final: "fait" });
ai.renderTurn();
assert.equal(ai.turn.summary.textContent, "Réfléchi 4 s");

ai.live.reset(); clock = 0;
ai.turn = ai.addTurn("sans pensée mesurable");
clock = 3000; ai.live.apply({ kind: "fin", statut: "ok", message_final: "fait" });
ai.renderTurn();
assert.equal(ai.turn.summary.textContent, "Répondu en 3 s");
console.log("ok tours");
