import assert from "node:assert/strict";

class Node_ {
  constructor(tag) { this.tag = tag; this.children = []; this.dataset = {}; this.attrs = {}; this.hidden = false; this.scrollTop = 0; this.offsetTop = 0; this.offsetHeight = 0; this.clientHeight = 0; this.className = ""; this.style = {}; this._text = ""; this.listeners = {}; }
  get textContent() { return this._text + this.children.map((c) => c.textContent).join(""); }
  set textContent(v) { this._text = String(v); this.children = []; }
  append(...c) { this.children.push(...c); }
  replaceChildren(...c) { this._text = ""; this.children = c; }
  setAttribute(k, v) { this.attrs[k] = v; }
  addEventListener(name, fn) { (this.listeners[name] ||= []).push(fn); }
  querySelector(sel) { const cls = sel.slice(1); const walk = (n) => { for (const c of n.children) { if (c.className.split(" ").includes(cls)) return c; const f = walk(c); if (f) return f; } return null; }; return walk(this); }
  querySelectorAll() { return []; }
  click() { (this.listeners.click || []).forEach((f) => f()); }
}
const byId = new Map();
for (const id of ["home-status", "home-summary", "home-events", "home-total", "home-detail", "graph-status", "graph-summary", "graph-events", "timeline-total", "graph-detail"]) byId.set(id, new Node_("div"));
globalThis.document = { getElementById: (id) => byId.get(id) ?? null, createElement: (t) => new Node_(t), addEventListener() {} };

const { Observation } = await import("../sim/dashboard/static/obs.js");
const { AgentLive } = await import("../sim/dashboard/static/agent-live.js");

const live = new AgentLive();
assert.equal(live.view, "changes");
live.setView("recu");
assert.equal(live.view, "recu");

new Observation(live, "home");
assert.match(byId.get("home-status").textContent, /Prêt/);
assert.match(byId.get("home-detail").textContent, /Envoyez une demande/);
assert.equal(byId.get("home-summary").hidden, true);

live.nodes = [{ name: "comprendre", path: [], t0: 1, t1: 2, error: null, input: {}, output: {}, state: {} }];
live.selected = 0;
live.final = { statut: "done", t: 3, verdicts: [{ verdict: "ok" }] };
live.listeners.forEach((f) => f());
assert.match(byId.get("home-total").textContent, /1 étape/);
assert.equal(byId.get("home-events").children.length, 1);
assert.match(byId.get("home-summary").textContent, /1 commande vérifiée/);
assert.equal(byId.get("graph-status").textContent, "", "le préfixe graph n'est pas touché par home");
console.log("obs ok");
process.exit(0);
