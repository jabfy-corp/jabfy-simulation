import assert from "node:assert/strict";
import { kindOf, headline, seconds } from "../sim/dashboard/static/state-view.js";

const base = { messages: [], appels_llm: 0 };
assert.equal(kindOf({ before: base, after: { ...base, appels_llm: 1 }, path: [] }), "modele");
assert.equal(kindOf({ before: base, after: base, path: ["guard"] }), "guard");
assert.equal(kindOf({ before: base, after: { ...base, messages: [{ type: "ai", tool_calls: [{ name: "set", args: {} }] }] }, path: [] }), "outil");
assert.equal(kindOf({ before: base, after: base, path: [], name: "contexte" }), "code");

const call = { before: base, after: { ...base, messages: [{ type: "ai", content: "", tool_calls: [{ name: "allumer", args: { device_id: "lampe" } }] }] }, fields: ["messages"] };
assert.equal(headline(call), "allumer(lampe)");
assert.equal(headline({ before: base, after: { ...base, reponse: { message: "Fait." } }, fields: ["reponse"] }), "Fait.");
assert.equal(headline({ fields: [] }), "");
assert.equal(seconds(420), "420 ms");
assert.equal(seconds(4210), "4.2 s");
console.log("state-view ok");
