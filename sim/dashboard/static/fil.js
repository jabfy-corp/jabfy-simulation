/** What the conversation thread shows of one agent answer: the reasoning levels and the agent's actions, as plain data. */

export const LEVELS = [
  { value: "", label: "Par défaut" }, { value: "aucune", label: "Aucune" }, { value: "faible", label: "Faible" },
  { value: "moyenne", label: "Moyenne" }, { value: "elevee", label: "Élevée" },
];

const VERDICTS = { executee: ["ok", "exécutée"], refusee: ["refuse", "refusée par le contrôle de sécurité"], invalide: ["refuse", "commande invalide"], echec: ["echec", "échec"] };
const VERBS = { turn_on: "Allumer", turn_off: "Éteindre", toggle: "Basculer" };
const sentence = (args, nameOf) => (args?.commandes || []).map((c) => `${VERBS[c.action] || c.action} ${nameOf(c.device_id)}`).join(", ");

/** `final.etapes` becomes a list of { label, detail, state }. `nameOf(device_id)` gives the device's name. */
export function actionsOf(final, nameOf = (id) => id) {
  const out = [];
  for (const step of final?.etapes || []) {
    if (step.type === "trouver") out.push({ label: "Recherche des appareils", detail: (step.appareils || []).map(nameOf).join(", ") || step.intention || "", state: "ok" });
    else if (step.type === "question") out.push({ label: "Question posée", detail: step.texte || "", state: "ok" });
    else if (step.type === "appel_outil") out.push({ label: sentence(step.args, nameOf) || `Commande préparée (${step.outil})`, detail: "préparée", state: "ok" });
    else if (step.type === "hors_plan") out.push({ label: sentence(step.args, nameOf) || "Commande hors du plan", detail: "hors du plan, non envoyée", state: "refuse" });
    else if (step.type === "verdict") {
      const [state, word] = VERDICTS[String(step.verdict).toLowerCase()] || ["ok", String(step.verdict)];
      const params = Object.values(step.params || {}).join(", ");
      out.push({ label: `${nameOf(step.device_id)} : ${step.action}${params ? ` ${params}` : ""}`, detail: `${word}${step.raison ? ` : ${step.raison}` : ""}`, state });
    }
  }
  return out;
}
