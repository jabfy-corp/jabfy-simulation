# Interfaces

## API HTTP

Servie par `sim/dashboard/app.py`. Les routes qui modifient l'état refusent les requêtes dont l'en-tête `Origin` diffère de l'adresse du serveur (403).

| Méthode | Route | Rôle |
|---|---|---|
| GET | `/api/state` | États, connexion, événements récents, révision de la maison |
| GET | `/api/home` | Document de la maison enregistrée |
| PUT | `/api/home` | Valide, applique et sauvegarde une maison complète |
| GET | `/api/catalog` | Types d'appareils, commandes, schémas de paramètres, événements |
| POST | `/api/devices/{id}/commands` | `{action, params, context_revision?}` ; résultat `executed`, `rejected` ou `failed` |
| POST | `/api/devices/{id}/events` | `{event}` : `motion`, `smoke_on`, `smoke_off` (202) |
| POST | `/api/devices/{id}/motion` | Compatibilité : détection avec `duration_ms` (202) |
| GET | `/api/ai/context` | Inventaire complet pour l'IA, avec révision |
| GET | `/api/ai/models` | Modèles disponibles, via `GET /models` de Core |
| POST | `/api/ai/propose` | `{model, prompt}` transmis à `POST /simulation/propose` de Core |
| POST | `/api/ai/prompt` | `{model, prompt}` transmis à `POST /prompt` de Core (202) |
| POST | `/api/ai/prompt/stream` | `{model, prompt}` transmis à `POST /prompt/stream` de Core ; flux SSE : trame `accepte` puis les événements de l'agent jusqu'à `fin` (vue « Ce que fait l'agent » de l'onglet IA) |
| GET | `/api/ai/runs/{run_id}` | Suivi d'une exécution, via `GET /prompts/{id}` de Core |

`prompt` fait de 1 à 4000 caractères. `conversation_id` (facultatif, lettres, chiffres et `-`, 64 au plus) est transmis tel quel à Core : les demandes qui portent le même identifiant forment une conversation, et l'agent répond à « oui » en tenant compte de sa question précédente. L'onglet IA en garde un par page ; le bouton « Nouvelle conversation » en tire un neuf (Core ≥ jabfy-core-demo 0e58fdf ; un Core plus ancien refuse le champ). `reflexion` (facultatif : `aucune`, `faible`, `moyenne` ou `elevee`) est transmis à Core, qui règle le temps de réflexion du modèle pour ce message (Core ≥ a80cd62) ; sans lui, Core garde son réglage. Le flux `/api/ai/prompt/stream` porte alors des évènements `pensee` (le texte de réflexion du modèle, en direct). L'onglet IA est un fil de conversation : bulles de l'utilisateur et de l'agent, sélecteur « Réflexion », bloc « Pensée » repliable et actions de l'agent (étapes, commandes, verdict du contrôle de sécurité) repliables sous chaque réponse. Les actions sont écrites en phrases (« Allumer Lampe du salon ») et le verdict du Core (`executee`, `refusee`, `invalide`, `echec`, en minuscules) est lu sans tenir compte de la casse. L'indicateur d'attente reste visible à « Aucune ». Le libellé « Réfléchi N s » mesure la durée entre le premier et le dernier morceau de pensée reçus ; sans pensée mesurable il dit « Répondu en N s ». Si le flux se ferme sans évènement de fin, la bulle se ferme avec un message d'interruption. `/api/ai/prompt` et `/api/ai/runs/{id}` passent par `POST /prompt` et `GET /prompts/{id}` de Core, sur `main` depuis jabfy-corp/jabfy-core#13. `/api/ai/propose` passe par `POST /simulation/propose`, toujours présente sur `main` de Core. Le détail du contrat est dans [Architecture du prototype de maison](house-architecture.md).

## Types d'appareils

| Type | Domaine | Commandes ou événements |
|---|---|---|
| `on_off_light` | switch | allumer, éteindre, basculer |
| `dimmer_light` | switch | + luminosité |
| `rgb_bulb` | switch | + luminosité, couleur |
| `smart_plug` | switch | allumer, éteindre ; mesure la puissance (W) et l'énergie cumulée (kWh), en lecture seule |
| `motion_sensor` | binary_sensor | événement `motion` |
| `door_lock` | lock | verrouiller, déverrouiller |
| `smoke_sensor` | binary_sensor | événements `smoke_on`, `smoke_off` |
| `alarm_siren` | alarm | armer, désarmer |
| `temperature_sensor` | sensor | lecture seule |
| `thermostat` | climate | régler la consigne |
| `smart_tv` | switch | allumer, éteindre |

La liste de référence est servie par `GET /api/catalog`.

## MQTT

- Télémétrie : `zigbee2mqtt/<id>`
- Commandes : `zigbee2mqtt/<id>/set` (abonnement en qos 1)
- Pour une maison créée dans l'interface, le serveur construit lui-même le topic : `zigbee2mqtt/sim_<home.id>_<device.id>`. Une commande ne peut pas fournir sa destination.

## Modbus et HTTP

- Modbus TCP, port 5020 : registres de climat (température, humidité, consigne, chauffage).
- HTTP, port 8001 : faux serveur de télévision (`/api/v2/state`, `/api/v2/power`) ; port 5000 : faux NAS en lecture seule.

## Configuration YAML

`jabfy-sim run` et `ui --config` lisent un fichier YAML (broker, `tick_interval_ms`, `audit_path`, `devices`, `reflex_rules`). Exemple commenté : `scenarios/sim.example.yaml`.
