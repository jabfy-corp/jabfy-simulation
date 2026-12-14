/** French names for the agent's graph nodes, so the graph reads without knowing the code. */
export const LABELS = {
  contexte: ["Lit la maison", "Charge les pièces et les appareils"],
  confirmation: ["Vérifie ta réponse", "Un « oui » ou un « non » à une question posée avant"],
  reflechir: ["Réfléchit au plan", "Le modèle comprend la demande"],
  trouver: ["Trouve les appareils", "Associe le plan aux appareils"],
  agir: ["Prépare les commandes", "Écrit les commandes à envoyer"],
  lire: ["Choisit quoi lire", "Prépare la lecture d’un appareil"],
  lecture: ["Lit l’appareil", "Relève la valeur demandée (température, état…)"],
  maison: ["Interroge la maison", "Lit l’état réel des appareils"],
  repondre: ["Rédige la réponse", "Conclut et répond"],
  guard: ["Contrôle de sécurité", "Chaque commande est contrôlée avant d’agir"],
  prendre_commande_suivante: ["Prend une commande", "Une à la fois"],
  verifier_schema_et_capacites: ["Vérifie la commande", "Format et capacités de l’appareil"],
  attendre_delai: ["Attend le délai", "Si la commande est différée"],
  publier_et_lire_verdict: ["Lit le verdict", "Le Guard autorise ou refuse"],
  renvoyer_verdicts: ["Rend les verdicts", "Retour vers l’agent"],
};
const bare = (id) => String(id).split(":").pop();
export const frenchName = (id) => LABELS[bare(id)]?.[0] || bare(id).replaceAll("_", " ");
export const frenchHint = (id) => LABELS[bare(id)]?.[1] || "";
export const AGENT_MODELS = ["qwen4", "lfm3-omni"];
const NOT_TEXT = /^(stt|image|image[-_]edit|gpt-image-1|scene3d)$/;
export const isTextModel = (id) => Boolean(id) && !NOT_TEXT.test(id);
export function explainError(raw, model) {
  const message = String(raw || "");
  if (/model backend is unavailable|401|jeton|unauthorized|not found|404/i.test(message)) {
    if (AGENT_MODELS.includes(model)) return `Le modèle « ${model} » ne répond pas pour le moment. Réessayez dans un instant ; si cela continue, vérifiez qu’AgentOS tourne.`;
    return `Le modèle « ${model || "choisi"} » n’est pas utilisable par l’agent. Choisissez « qwen4 » dans la liste, puis renvoyez la demande.`;
  }
  if (/timeout|trop de temps/i.test(message)) return "Le modèle met trop de temps à répondre. Réessayez dans un instant ; si cela continue, vérifiez qu’AgentOS tourne.";
  return message ? `L’agent s’est arrêté : ${message}` : "La séquence n’a pas abouti. Renvoyez la demande.";
}
