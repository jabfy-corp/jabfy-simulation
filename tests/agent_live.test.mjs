import assert from "node:assert/strict";
import { AgentLive } from "../sim/dashboard/static/agent-live.js";

const bodies = [];
globalThis.fetch = async (_url, init) => {
  bodies.push(JSON.parse(init.body));
  const frames = [new TextEncoder().encode('data: {"kind": "accepte", "prompt_id": "p1"}\n\n')];
  return { ok: true, body: { getReader: () => ({ read: async () => frames.length ? { done: false, value: frames.shift() } : { done: true } }) } };
};

const live = new AgentLive();
await live.start("qwen4", "allume la lampe du salon");
await live.start("qwen4", "oui");
assert.match(bodies[0].conversation_id, /^[0-9a-f]{32}$/);
assert.equal(bodies[1].conversation_id, bodies[0].conversation_id);
assert.deepEqual(Object.keys(bodies[1]).sort(), ["conversation_id", "model", "prompt"]);
live.newConversation();
await live.start("qwen4", "bonjour");
assert.notEqual(bodies[2].conversation_id, bodies[0].conversation_id);
await live.start("qwen4", "éteins-la", "aucune");
assert.equal(bodies[3].reflexion, "aucune");
live.apply({ kind: "tache_debut", tache: "t1", noeud: "agent", chemin: [], t: 1 });
live.apply({ kind: "pensee", noeud: "agent", texte: "Je regarde " });
live.apply({ kind: "pensee", noeud: "agent", texte: "la lampe." });
assert.equal(live.thought, "Je regarde la lampe.");
live.reset();
assert.equal(live.thought, "");
console.log("agent-live ok");
