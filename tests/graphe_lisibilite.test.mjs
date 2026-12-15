import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

class N {
  constructor(tag) { this.tag = tag; this.children = []; this.className = ""; this._t = ""; this.dataset = {}; this.classList = { add: (c) => { this.className += ` ${c}`; } }; }
  get textContent() { return this._t + this.children.map((c) => c.textContent).join(""); }
  set textContent(v) { this._t = String(v); this.children = []; }
  append(...c) { this.children.push(...c); }
  prepend(...c) { this.children.unshift(...c); }
  replaceChildren(...c) { this._t = ""; this.children = c; }
  get childElementCount() { return this.children.length; }
  get lastChild() { return this.children.at(-1); }
  find(cls) { const out = []; const walk = (n) => { for (const c of n.children) { if (c.className.split(" ").includes(cls)) out.push(c); walk(c); } }; walk(this); return out; }
}
globalThis.document = { createElement: (t) => new N(t) };
const { headline, renderStep } = await import("../sim/dashboard/static/state-view.js");
const css = readFileSync(new URL("../sim/dashboard/static/app.css", import.meta.url), "utf8");

// Bug 3 : la phrase de l'étape n'est plus coupée au milieu d'un mot.
const long = "Déverrouiller la serrure de la porte d'entrée et éteindre les alarmes de la maison, puis vérifier que plus rien ne reste allumé dans le salon.";
const plan = { before: { plan: null }, after: { plan: { demande_comprise: long } }, fields: ["plan"] };
assert.equal(headline(plan), long);

// Bug 2 : « Avant » vide => table marquée pour que sa colonne soit étroite.
const nodeVide = { before: { plan: null }, after: { plan: { commander: { demande_comprise: "x", cibles: { salon_lamp: { action: "turn_on" } } } } }, fields: ["plan"] };
const box = new N("div");
renderStep(box, nodeVide, "changes");
const [table] = box.find("diff");
assert.ok(table, "table Champ/Avant/Après attendue");
assert.match(table.className, /avant-vide/);

// « Avant » rempli => pas de marque.
const rempli = { before: { plan: { a: 1 } }, after: { plan: { a: 2 } }, fields: ["plan"] };
const box2 = new N("div");
renderStep(box2, rempli, "changes");
assert.doesNotMatch(box2.find("diff")[0].className, /avant-vide/);

// Bug 1 : dans le tableau, les valeurs imbriquées s'empilent (libellé au-dessus) et l'imbrication ne mange pas la largeur.
assert.match(css, /table\.diff \.kv-row\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)/);
assert.match(css, /table\.diff \.nested\s*\{[^}]*margin-left:\s*0/);
assert.match(css, /table\.diff\.avant-vide th:nth-child\(2\)/);
assert.doesNotMatch(css, /\.v\s*\{[^}]*overflow-wrap:\s*anywhere/);
// Un objet vide (ex. Paramètres {}) ne dessine plus un cadre vide ; les valeurs n'ont plus la marge par défaut de <dd>.
const vide = { before: { courante: { action: "unlock", params: {} } }, after: { courante: null }, fields: ["courante"] };
const box3 = new N("div");
renderStep(box3, vide, "changes");
assert.equal(box3.textContent.includes("Paramètres"), false);
assert.match(css, /\.kv-row > dd\s*\{[^}]*margin:\s*0/);
console.log("graphe-lisibilite ok");
