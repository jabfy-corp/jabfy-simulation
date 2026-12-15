/** Entry point: connects the editor, 3D view and real simulation state. */
import { api } from "./api.js";
import { HouseScene } from "./scene.js";
import { HouseEditor } from "./editor.js";
import { DeviceControls, describeState } from "./controls.js";
import { AIInspector } from "./ai.js";
import { GraphView } from "./graph.js";
import { Observation } from "./obs.js";
import { $, el, text, clock } from "./ui.js";
import { load as loadSaved, attach, WIDTH_KEYS, GRAPH_HEIGHT_KEY, GRAPH_COLLAPSED_KEY, widthBounds, clampWidth, readNumber, writeValue } from "./persist.js";
import { makeResizable } from "./resize.js";

let scene;
let editor;
let controls;
let ai;
let graph;
let state;
let online = false;
let saving = false;
let userError = "";
let lastReceived;
let revision;
let timer;
let polling = false;

function notice(message, error = false) {
  $("notice").hidden = !message;
  $("notice").dataset.error = String(error);
  text($("notice"), message);
}

const docks = { ai: "dock-ai", graph: "dock-graph", gear: "dock-gear" };
let activeTab = "home";

function setDock(name, open) {
  $(docks[name]).hidden = !open;
  $("toggle-" + name).setAttribute("aria-pressed", String(open));
  const stage = $("main");
  if (name === "graph") stage.dataset.graph = open ? "open" : "closed";
  if (name === "ai") stage.dataset.ai = open ? "open" : "closed";
  if (name === "gear") stage.dataset.gear = open ? "open" : "closed";
  if (open && name === "ai") ai?.open();
  if (open && name === "graph") { ai?.open(); graph?.open(); requestAnimationFrame(() => graph?.fit()); }
}

function toggleDock(name) { setDock(name, $(docks[name]).hidden); }

function showTab(name, focus = false) {
  activeTab = name;
  for (const tab of document.querySelectorAll("[data-tab]")) {
    const selected = tab.dataset.tab === name;
    tab.setAttribute("aria-selected", String(selected));
    tab.tabIndex = selected ? 0 : -1;
    $("panel-" + tab.dataset.tab).hidden = !selected;
    if (selected && focus) tab.focus();
  }
  setDock("gear", true);
}

function showGraphTab(name, focus = false) {
  for (const tab of document.querySelectorAll("[data-gtab]")) {
    const selected = tab.dataset.gtab === name;
    tab.setAttribute("aria-selected", String(selected));
    tab.tabIndex = selected ? 0 : -1;
    $("gpanel-" + tab.dataset.gtab).hidden = !selected;
    if (selected && focus) tab.focus();
  }
}

for (const name of Object.keys(docks)) $("toggle-" + name).addEventListener("click", () => toggleDock(name));
for (const button of document.querySelectorAll("[data-close]")) {
  button.addEventListener("click", () => { setDock(button.dataset.close, false); $("toggle-" + button.dataset.close).focus(); });
}
for (const tab of document.querySelectorAll("[data-gtab]")) tab.addEventListener("click", () => showGraphTab(tab.dataset.gtab));
for (const group of [["data-tab", "dataset.tab", ["home", "device"], showTab], ["data-gtab", "dataset.gtab", ["steps", "track"], showGraphTab]]) {
  const [attr, , order, show] = group;
  for (const tab of document.querySelectorAll(`[${attr}]`)) {
    if (attr === "data-tab") tab.addEventListener("click", () => showTab(tab.dataset.tab));
    tab.addEventListener("keydown", (event) => {
      if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
      event.preventDefault();
      const current = attr === "data-tab" ? tab.dataset.tab : tab.dataset.gtab;
      let index = order.indexOf(current);
      if (event.key === "Home") index = 0;
      else if (event.key === "End") index = order.length - 1;
      else index = (index + (event.key === "ArrowRight" ? 1 : -1) + order.length) % order.length;
      show(order[index], true);
    });
  }
}

function setMode(mode) {
  $("orbit-mode").classList.toggle("active", mode === "orbit");
  $("visit-mode").classList.toggle("active", mode === "visit");
  $("orbit-mode").setAttribute("aria-pressed", String(mode === "orbit"));
  $("visit-mode").setAttribute("aria-pressed", String(mode === "visit"));
  $("walk-pad").hidden = mode !== "visit";
  text($("navigation-help"), mode === "visit"
    ? "Glissez pour regarder · ZQSD / WASD / flèches pour marcher · Échap pour sortir"
    : "Glissez pour tourner · Molette pour zoomer · Cliquez sur un appareil");
}

try {
  scene = new HouseScene($("scene"), {
    onSelect: (id) => { editor?.selectDevice(id); },
    onMode: setMode,
  });
  $("scene-loading").hidden = true;
} catch (error) {
  text($("scene-loading"), "La vue 3D nécessite WebGL. L’éditeur et les commandes restent disponibles dans l’engrenage.");
  console.error("Impossible d’initialiser la vue 3D", error);
}

$("orbit-mode").addEventListener("click", () => scene?.fit());
$("fit-view").addEventListener("click", () => scene?.fit());
$("visit-mode").addEventListener("click", () => scene?.visit(editor?.roomId));
for (const button of $("walk-pad").querySelectorAll("button")) {
  button.addEventListener("pointerdown", (event) => {
    event.preventDefault(); button.setPointerCapture(event.pointerId);
    scene?.move(button.dataset.walk, true);
  });
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
    button.addEventListener(type, () => scene?.move(button.dataset.walk, false));
  }
}

function selectDevice(device) {
  scene?.select(device?.id || null);
  controls?.select(device);
  if (device) showTab("device");
}

function draftChanged(home, dirty) {
  userError = "";
  scene?.setHome(home);
  $("scene-empty").hidden = Boolean(home.rooms.length);
  setSaveDisabled(!dirty || saving);
  $("save-status").dataset.dirty = String(dirty);
  text($("save-status"), saving ? "Enregistrement et reconfiguration de la simulation…" : dirty ? "Modifications locales · Enregistrez pour les appliquer." : "Maison enregistrée · Les états évoluent en direct.");
  $("discard-changes").disabled = !dirty;
  $("room-shortcuts").replaceChildren();
  for (const room of home.rooms) {
    const button = el("button", "", room.name);
    button.type = "button";
    button.title = `Visiter ${room.name}`;
    button.addEventListener("click", () => scene?.visit(room.id));
    $("room-shortcuts").append(button);
  }
  controls?.select(editor?.selected);
  ai?.update();
}

function setSaveDisabled(value) { $("save-home").disabled = value; $("save-home-device").disabled = value; }

async function saveHome() {
  if (!editor?.dirty || saving || !editor.validate()) return;
  saving = true; userError = "";
  setSaveDisabled(true);
  $("dock-gear").inert = true;
  text($("save-status"), "Enregistrement et reconfiguration de la simulation…");
  notice("La simulation se reconfigure pour prendre en compte la maison.");
  try {
    const result = await api.save(editor.home);
    const home = result.home || result;
    editor.load(home);
    revision = undefined;
    ai.loaded = false;
    notice("");
    text($("save-status"), "Maison enregistrée. La simulation reprend avec cette configuration.");
    if (!$("dock-ai").hidden) ai.refresh();
  } catch (error) {
    userError = `Enregistrement non confirmé : ${error.message}`;
    notice(userError, true);
    text($("save-status"), "Modifications conservées dans l’éditeur.");
  } finally {
    saving = false;
    $("dock-gear").inert = false;
    setSaveDisabled(!editor.dirty);
    refreshSoon();
  }
}
$("save-home").addEventListener("click", saveHome);
$("save-home-device").addEventListener("click", saveHome);

function renderHealth() {
  const running = online && state?.status === "running";
  const connected = running && state?.broker?.connected;
  text($("connection"), !online ? "Connexion perdue" : state.status === "starting" ? "Démarrage…" : state.status === "reconfiguring" ? "Reconfiguration…" : state.status === "error" ? "Simulation en erreur" : state.status === "stopped" ? "Simulation arrêtée" : connected ? "Simulation en cours" : "MQTT déconnecté");
  $("connection").dataset.status = connected ? "running" : "error";
  document.body.dataset.offline = String(!online);
  text($("scene-status"), lastReceived ? `${online ? "Actualisé" : "Derniers états"} à ${clock.format(lastReceived)}` : "En attente");
  text($("simulation-summary"), state ? `${state.devices.length} appareils` : "");
  if (saving) return;
  const message = !online ? "Le simulateur ne répond plus. Les derniers états restent affichés. Reconnexion automatique…"
    : userError || state.error || (state.status === "error" ? "La simulation est en erreur." : state.status === "stopped" ? "La simulation est arrêtée." : !state.broker?.connected ? "Connexion MQTT en attente. Les commandes seront disponibles dès la connexion rétablie." : "");
  notice(message, !online || Boolean(userError) || state?.status === "error");
}

function refreshSoon() {
  clearTimeout(timer);
  if (!polling) void poll();
}

async function poll() {
  if (polling) return;
  polling = true;
  try {
    const next = await api.state();
    if (!Array.isArray(next.devices)) throw new Error("Réponse invalide du simulateur.");
    state = next; online = true; lastReceived = new Date();
    if (revision && revision !== state.home_revision && !saving) {
      if (!editor.dirty) editor.load(await api.home());
      else {
        editor.baseline = await api.home();
        userError = "La maison a changé sur le serveur. Votre brouillon reste ouvert ; annulez les modifications pour recharger la version enregistrée.";
      }
    }
    revision = state.home_revision;
    scene?.updateState(state.devices);
    controls?.update(state, true);
    ai?.update(state.home_revision);
    for (const [id, row] of editor.deviceRows) {
      const live = state.devices.find((device) => device.id === id);
      text(row.status, live ? describeState(live) : "À enregistrer");
    }
  } catch (error) {
    online = false;
    controls?.update(state, false);
  } finally {
    renderHealth();
    polling = false;
    timer = setTimeout(poll, document.hidden ? 3000 : 800);
  }
}

const storage = (() => { try { return window.localStorage; } catch { return null; } })();
let flushSaved = () => {};
addEventListener("pagehide", () => flushSaved());

const PANELS = {
  graph: { handle: "graph-handle", side: "right", min: 320, share: 0.7, fallback: 560, prop: "--graph-w" },
  ai: { handle: "ai-handle", side: "left", min: 320, share: 0.5, fallback: 380, prop: "--ai-w" },
};
for (const [name, panel] of Object.entries(PANELS)) {
  const stage = $("main");
  const apply = (value) => {
    const { min, max } = widthBounds(innerWidth, panel.min, panel.share);
    const width = clampWidth(value, min, max, panel.fallback);
    stage.style.setProperty(panel.prop, `${width}px`);
    return width;
  };
  let width = apply(readNumber(storage, WIDTH_KEYS[name]) ?? panel.fallback);
  makeResizable($(panel.handle), {
    side: panel.side,
    get: () => width,
    set: (value) => { width = apply(value); if (name === "graph") graph?.fit(); },
    commit: () => writeValue(storage, WIDTH_KEYS[name], width),
  });
  addEventListener("resize", () => { width = apply(width); });
}

{
  const body = document.querySelector(".graph-body");
  const canvas = $("graph-canvas");
  const button = $("graph-collapse");
  const apply = (value) => {
    const max = Math.max(120, body.clientHeight - 200);
    const height = clampWidth(value, 120, max, 280);
    body.style.setProperty("--graph-h", `${height}px`);
    body.dataset.sized = "true";
    return height;
  };
  let height = readNumber(storage, GRAPH_HEIGHT_KEY);
  if (height != null) height = apply(height);
  makeResizable($("graph-split"), {
    side: "bottom",
    get: () => height ?? canvas.offsetHeight,
    set: (value) => { height = apply(value); graph?.fit(); },
    commit: () => writeValue(storage, GRAPH_HEIGHT_KEY, height),
  });
  const collapse = (collapsed) => {
    body.dataset.collapsed = String(collapsed);
    button.setAttribute("aria-expanded", String(!collapsed));
    text(button, collapsed ? "Afficher le graphe" : "Replier le graphe");
    if (!collapsed) requestAnimationFrame(() => graph?.fit());
  };
  collapse(readNumber(storage, GRAPH_COLLAPSED_KEY) === 1);
  button.addEventListener("click", () => {
    const collapsed = body.dataset.collapsed !== "true";
    collapse(collapsed);
    writeValue(storage, GRAPH_COLLAPSED_KEY, collapsed ? 1 : 0);
  });
  addEventListener("resize", () => { if (height != null) height = apply(height); });
}

{
  const toggle = $("help-toggle"), help = $("navigation-help");
  toggle.addEventListener("click", () => {
    help.hidden = !help.hidden;
    toggle.setAttribute("aria-expanded", String(!help.hidden));
  });
}

async function start() {
  try {
    const [home, catalog] = await Promise.all([api.home(), api.catalog()]);
    controls = new DeviceControls(catalog, refreshSoon);
    editor = new HouseEditor(catalog, {
      onChange: draftChanged, onSelect: selectDevice,
      onError: (message) => { userError = message; notice(message, true); },
    });
    ai = new AIInspector({ getHome: () => editor.home, getDirty: () => editor.dirty, onAction: refreshSoon, onGraph: (n) => { setDock("graph", true); ai?.focusTurn(n); } });
    ai.storage = storage;
    ai.live.readDevices = () => (state ? Object.fromEntries(state.devices.map((device) => [device.id, device.state || {}])) : null);
    graph = new GraphView(ai.live);
    new Observation(ai.live, "graph", { panel: "dock-graph", nameOf: (id) => state?.devices?.find((device) => device.id === id)?.name || id });
    ai.graph = graph;
    const saved = loadSaved(storage);
    if (saved) ai.restoreSaved(saved);
    flushSaved = attach(ai.live, storage);
    editor.load(home);
    setDock("ai", !$("dock-ai").hidden);
    void poll();
  } catch (error) {
    notice(`Chargement impossible : ${error.message} Nouvelle tentative automatique…`, true);
    text($("save-status"), "En attente du serveur local.");
    setTimeout(start, 5000);
  }
}

document.addEventListener("visibilitychange", () => { if (!document.hidden && editor) refreshSoon(); });
void start();
