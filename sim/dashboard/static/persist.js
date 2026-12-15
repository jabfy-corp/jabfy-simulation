/** What survives a page refresh: the agent conversation (every turn, the conversation id sent to Core), the model choice and the panel widths. Pure functions plus a debounced saver; storage is injected. */

export const CONVERSATION_KEY = "jabfy.agent.conversation";
export const MODEL_KEY = "jabfy.agent.model";
export const GRAPH_HEIGHT_KEY = "jabfy.panel.graph.height";
export const GRAPH_COLLAPSED_KEY = "jabfy.panel.graph.collapsed";
export const WIDTH_KEYS = { graph: "jabfy.panel.graph", ai: "jabfy.panel.ai" };
const VERSION = 1;
const MAX_TURNS = 30;

export function clampWidth(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return Math.min(max, Math.max(min, fallback));
  return Math.min(max, Math.max(min, Math.round(n)));
}

/** Bounds of a resizable side panel: a fixed minimum, a share of the window as maximum (never below the minimum). */
export function widthBounds(windowWidth, min, share) {
  return { min, max: Math.max(min, Math.floor(windowWidth * share)) };
}

export function snapshot(live) {
  const turns = live.turns.filter((turn) => turn.ask !== null).slice(-MAX_TURNS).map((turn) => ({ ...turn, open: {} }));
  if (!turns.length) return null;
  return { version: VERSION, conversation: live.conversation, turns };
}

/** Puts a saved conversation back into `live`. A turn that had no end (page closed mid-answer) is closed as interrupted. */
export function restore(live, data) {
  if (!data || data.version !== VERSION || !Array.isArray(data.turns) || !data.turns.length) return false;
  if (typeof data.conversation !== "string") return false;
  live.conversation = data.conversation;
  live.turns = data.turns.map((turn, index) => ({ ...turn, n: index + 1, streamEnded: turn.streamEnded || !turn.final }));
  live.shown = live.turns.length - 1;
  live.token += 1;
  live.notify();
  return true;
}

function read(storage, key) {
  try {
    const raw = storage?.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}

export function load(storage) { return read(storage, CONVERSATION_KEY); }

/** Writes the conversation; on a full storage the oldest turns go first. */
export function save(storage, live) {
  if (!storage) return;
  const data = snapshot(live);
  try {
    if (!data) { storage.removeItem(CONVERSATION_KEY); return; }
    for (;;) {
      try { storage.setItem(CONVERSATION_KEY, JSON.stringify(data)); return; }
      catch (error) {
        if (data.turns.length <= 1) throw error;
        data.turns.shift();
      }
    }
  } catch { /* storage unavailable: the conversation just does not survive a refresh */ }
}

/** Saves after every change of the conversation (grouped in 250 ms) and when the page is hidden. Returns a flush function. */
export function attach(live, storage, { delay = 250, schedule = setTimeout, cancel = clearTimeout } = {}) {
  let timer = null;
  const flush = () => { if (timer !== null) { cancel(timer); timer = null; } save(storage, live); };
  live.listeners.push(() => {
    if (timer !== null) cancel(timer);
    timer = schedule(() => { timer = null; save(storage, live); }, delay);
  });
  return flush;
}

export function readNumber(storage, key) {
  try { const raw = storage?.getItem(key); return raw == null ? null : Number(raw); } catch { return null; }
}

export function writeValue(storage, key, value) {
  try { storage?.setItem(key, String(value)); } catch { /* ignored */ }
}
