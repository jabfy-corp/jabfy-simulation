/** What the conversation thread shows of one agent answer: the reasoning levels and the agent's actions, as plain data. */

export const LEVELS = [
  { value: "", label: "Par défaut" }, { value: "aucune", label: "Aucune" }, { value: "faible", label: "Faible" },
  { value: "moyenne", label: "Moyenne" }, { value: "elevee", label: "Élevée" },
];

const VERDICTS = { EXECUTEE: ["ok", "exécutée"], REFUSEE: ["refuse", "refusée par le contrôle de sécurité"], INVALIDE: ["refuse", "commande invalide"], ECHEC: ["echec", "échec"] };

/** `final.etapes` becomes a list of { label, detail, state }. `nameOf(device_id)` gives the device's name. */
export function actionsOf(final, nameOf = (id) => id) {
  const out = [];
  for (const step of final?.etapes || []) {
    if (step.type === "trouver") out.push({ label: "Recherche des appareils", detail: (step.appareils || []).map(nameOf).join(", ") || step.intention || "", state: "ok" });
    else if (step.type === "question") out.push({ label: "Question posée", detail: step.texte || "", state: "ok" });
    else if (step.type === "appel_outil") out.push({ label: `Commande préparée (${step.outil})`, detail: JSON.stringify(step.args || {}), state: "ok" });
    else if (step.type === "hors_plan") out.push({ label: "Commande hors du plan", detail: JSON.stringify(step.args || {}), state: "refuse" });
    else if (step.type === "verdict") {
      const [state, word] = VERDICTS[step.verdict] || ["ok", String(step.verdict)];
      const params = Object.values(step.params || {}).join(", ");
      out.push({ label: `${nameOf(step.device_id)} : ${step.action}${params ? ` ${params}` : ""}`, detail: `${word}${step.raison ? ` : ${step.raison}` : ""}`, state });
    }
  }
  return out;
}
