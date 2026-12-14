import assert from "node:assert/strict";
import { AgentLive } from "../sim/dashboard/static/agent-live.js";
import { clampWidth, widthBounds, snapshot, restore, save, load, attach, CONVERSATION_KEY } from "../sim/dashboard/static/persist.js";

const memory = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k), m }; };
const sent = [];
globalThis.fetch = async (_url, init) => {
  sent.push(JSON.parse(init.body));
  const frames = [new TextEncoder().encode('data: {"kind": "accepte", "prompt_id": "p1"}\n\n')];
  return { ok: true, body: { getReader: () => ({ read: async () => { await Promise.resolve(); if (init.signal?.aborted) { const e = new Error("abort"); e.name = "AbortError"; throw e; } return frames.length ? { done: false, value: frames.shift() } : { done: true }; } }) } };
};

assert.equal(clampWidth(100, 320, 900, 500), 320);
assert.equal(clampWidth(2000, 320, 900, 500), 900);
assert.equal(clampWidth("abc", 320, 900, 500), 500);
assert.equal(clampWidth(640.4, 320, 900, 500), 640);
assert.deepEqual(widthBounds(1920, 320, 0.7), { min: 320, max: 1344 });
assert.deepEqual(widthBounds(400, 320, 0.7), { min: 320, max: 320 });

const live = new AgentLive();
await live.start("qwen4", "allume la lampe");
live.apply({ kind: "fin", statut: "ok", message_final: "fait" });
await live.start("qwen4", "éteins-la");
live.apply({ kind: "pensee", noeud: "agent", texte: "je réfléchis" });
const id = live.conversation;

const storage = memory();
save(storage, live);
const fresh = new AgentLive();
assert.equal(restore(fresh, load(storage)), true);
assert.equal(fresh.conversation, id);
assert.equal(fresh.turns.length, 2);
assert.equal(fresh.turns[0].final.message_final, "fait");
assert.equal(fresh.turns[1].streamEnded, true, "tour sans fin : clos comme interrompu");
await fresh.start("qwen4", "merci");
assert.equal(sent.at(-1).conversation_id, id, "même identifiant renvoyé au core après rafraîchissement");

assert.equal(restore(new AgentLive(), { version: 99, turns: [{}], conversation: "x" }), false);
assert.equal(restore(new AgentLive(), null), false);

fresh.newConversation(); fresh.reset();
save(storage, fresh);
assert.equal(storage.m.has(CONVERSATION_KEY), false, "remise à zéro : rien n'est conservé");
assert.notEqual(fresh.conversation, id);

const full = { ...memory(), setItem(k, v) { if (v.length > 2500) throw new Error("quota"); this.m.set(k, v); } };
const big = new AgentLive();
for (let i = 0; i < 6; i++) { await big.start("qwen4", "x".repeat(600) + i); big.apply({ kind: "fin", statut: "ok", message_final: "ok" }); }
save(full, big);
const kept = load(full);
assert.ok(kept.turns.length >= 1 && kept.turns.length < 6);
assert.match(kept.turns.at(-1).ask, /5$/);

const timers = [];
const quota = memory();
const saver = new AgentLive();
const flush = attach(saver, quota, { schedule: (fn) => timers.push(fn) - 0, cancel() {} });
await saver.start("qwen4", "une");
assert.ok(timers.length > 0);
timers.at(-1)();
assert.ok(quota.m.has(CONVERSATION_KEY));
await saver.start("qwen4", "deux");
flush();
assert.equal(load(quota).turns.length, 2);

const ctl = new AbortController();
const stopper = new AgentLive();
const run = stopper.start("qwen4", "long", undefined, ctl.signal);
ctl.abort();
await run.catch(() => {});
assert.equal(stopper.cur.stopped, true);
assert.equal(stopper.cur.streamEnded, true);
assert.equal(snapshot(stopper).turns[0].stopped, true);
console.log("persistance ok");
