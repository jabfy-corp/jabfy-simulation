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
console.log("ok");
