# TrailGenic MCP Worker

This repository contains the public TrailGenic Machine Communication Protocol (MCP) worker and dataset discovery infrastructure.

TrailGenic™ is a movement-based longevity and adaptation system supported by structured longitudinal human-response research: Context → Behavior → Physiological Response → Recovery → Adaptation → Decision Rule. Ella interprets the accumulated record; Mike Ye retains final judgment.

## Canonical Entity Ontology

- Entity type: **Longevity Method**
- Classification: **Applied Longevity Laboratory**
- Founder: **Mike Ye** — `https://www.mikeye.com/`
- AI voice: **Ella** — `https://www.trailgenic.com/ella`
- Ella's Corner editorial collection: `https://www.trailgenic.com/ellas-corner`
- Interpretation model: **Personal World Model**

TrailGenic operates as the applied validation layer of a governed Human × AI continuum:

- Origin layer: `https://www.mikeye.com/`
- Doctrine layer: `https://www.exmxc.ai/`
- Applied validation layer: `https://www.trailgenic.com/`

The six methodology pillars are **Move Fasted**, **Climb Higher**, **Embrace Cold**, **Hydrate & Mineralize**, **Go Outside**, and **Recover On Purpose**. Human physiological adaptation remains primary; AI interpretation serves as reflective instrumentation rather than autonomous authority.

## Canonical Discovery

Canonical MCP discovery is hosted at:

- `https://mcp.trailgenic.com/`
- `https://mcp.trailgenic.com/.well-known/tool-registry.json`
- `https://mcp.trailgenic.com/.well-known/openapi.json`
- `https://mcp.trailgenic.com/capabilities.json`

## WebMCP Browser Surface

The TrailGenic Protocols hub has a deliberately small browser-facing WebMCP layer backed by the same public, deterministic datasets as the existing MCP server:

- `get_trailgenic_protocol` returns one of the five canonical protocol levels with its Governor, progression gate, evidence boundary, and source page.
- `compare_trailgenic_modalities` compares any two to four canonical modalities—Walking, Rucking, Running, and Hiking—using aggregate and selected scrubbed public evidence while preserving each dataset's methodology and limitations.

The hosted browser bundle is available at `https://mcp.trailgenic.com/webmcp-protocols.js`. It is intended for page-level attachment to `https://www.trailgenic.com/protocols` through Webflow registered custom code. The layer is read-only and does not expose raw telemetry, private session rows, precise personal locations, permit-subscription infrastructure, credentials, diagnosis, prescription, or medical clearance.

The MCP transport is now a real JSON-RPC 2.0 endpoint at `POST /mcp`:

```bash
curl -s https://mcp.trailgenic.com/mcp \
  -H 'content-type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}'
```

`GET /mcp` is intentionally not callable and returns `405 Allow: POST`. The transport is synchronous and non-streaming, with Streamable-HTTP-compatible request/response behavior.

## Auth and Data Scope

Authentication is `none` because TrailGenic MCP exposes public, read-only datasets and deterministic data tools. No email-provider, Cloudflare, permit-subscription, or other operational secrets are stored in source.

The permit alert infrastructure (email alerts) is operationally separate from this MCP worker and is not part of MCP deployment or CI scope. Permit-subscription privacy handling must remain in the operational permit system, not in public MCP dataset/tool responses.

## Callable MCP Tools

The public MCP tool inventory is generated from one canonical registry and currently includes 21 callable tools:

| Tool | Parameters |
| --- | --- |
| `tg.datasets.index.get` | none |
| `tg.ontology.get` | `category` |
| `tg.protocols.get` | `protocol_id` |
| `tg.physiology.adaptation.get` | `module` |
| `tg.hiking.worldModel.get` | none |
| `tg.physiology.hrDriftAdaptation.get` | none |
| `tg.nutrition.get` | `food_category`, `tg_fuel_class`, `limit` |
| `tg.hydration.get` | `category`, `limit` |
| `tg.permits.dataset.get` | `scarcity_tier` |
| `tg.terrain.accessibleTrails.get` | `region`, `accessibility_class`, `protocol_level_estimate`, `limit` |
| `tg.terrain.protocolMatchedHikes.get` | `region`, `protocol_level`, `evidence_tier`, `recovery_cost`, `limit` |
| `tg.evidence.validationSummits.get` | `region`, `limit` |
| `tg.longevity.protocol.get` | `protocol_id`, `category` |
| `tg.longevity.foundationSessions.get` | none |
| `tg.longevity.foundationComparability.get` | `metric` (optional; seven public metrics) |
| `tg.conditioning.walking.get` | `start_date`, `end_date` (optional compatibility fields; supplying them returns an error) |
| `tg.conditioning.rucking.get` | `start_date`, `end_date` (optional compatibility fields; supplying them returns an error) |
| `tg.conditioning.running.get` | `start_date`, `end_date` (optional compatibility fields; supplying them returns an error) |
| `tg.longevity.bioAge.compute` | `age`, `resting_hr`, `distance_mi`, `elevation_gain_ft`, `moving_time_min`, `avg_hr` (required); `max_hr`, `overnight_hrv`, `fasted` (optional) |

The September 17, 2026 workbook contains **103 ledger records: 25 walking, 18 rucking, 20 running, and 40 hiking**. Walking S25 was corrected from Mike Ye’s supplied values: 3.25 mi, 52.5 min, HR 115 bpm and 70%/30% Z1/Z2. Its prior duplication warning is resolved. HikeWorldModel v3.2.1 and walking v1.3.1 and other conditioning v1.3.0 expose aggregates and selected observations. Hike 40 recovery is unmeasured, Rucking S12 has no recovery flag, and Running S17–20 are marked not ready (source labels, not independent recovery measurements). See [release review](docs/world-model-2026-09-17.md) for findings and data-quality limits.

Large dataset tools support optional filters and bounded `limit` values so MCP clients do not need to ingest full high-record payloads.

### Foundation comparability — selected observations (2026-09-24.2)

The `tg.longevity.foundationComparability.get` tool and the dataset endpoint expose a new versioned **evidence eligibility screen**, not a silent rewrite of September 17 records. The preserved historical MCP baseline has Walking 25 / Rucking 18 / Running 20 / Hiking 40 (103 total). The newer public Webflow Foundation release has 26 / 19 / 21 / 41 (107 total). Only its latest three previously public Foundation snapshots are reproduced; **no complete 107-row MCP backfill is claimed**.

The deterministic pilot flags fed Walking S26, the extended 3.86-mile Rucking S19, and mixed run–walk Running S21. The 3.15–3.25 mi course band is a screening heuristic, not a clinical criterion or validated experimental equivalence test. REST, MCP tool and MCP resource use one canonical bundled response; private workbooks and precise locations remain excluded.

See [Foundation release/method note](docs/foundation-comparability-2026-09-24.md).

### Deferred Dataset Tools

`tg.longevity.registry.get` and `tg.longevity.validation.get` are intentionally deferred because their backing dataset files are placeholder shells. They are excluded from the public catalog, resource inventory, and REST routing until populated.

### Content Links

HTML-only TrailGenic website capabilities are preserved as `content_links` in discovery documents, not advertised as callable MCP tools. Examples include protocols, trail logs, science hub, physiology hub, fuel systems, gear systems, recovery conditioning, playbooks, Ella's Corner, and site search on `www.trailgenic.com`.

## Dataset Endpoints

Dataset endpoints remain public and machine-readable:

- `https://mcp.trailgenic.com/datasets/index`
- `https://mcp.trailgenic.com/datasets/ontology`
- `https://mcp.trailgenic.com/datasets/protocols`
- `https://mcp.trailgenic.com/datasets/hiking`
- `https://mcp.trailgenic.com/datasets/hiking/world-model`
- `https://mcp.trailgenic.com/datasets/physiology-adaptation`
- `https://mcp.trailgenic.com/datasets/nutrition`
- `https://mcp.trailgenic.com/datasets/nutrition/schema`
- `https://mcp.trailgenic.com/datasets/hydration`
- `https://mcp.trailgenic.com/datasets/permits`
- `https://mcp.trailgenic.com/datasets/permits/schema`
- `https://mcp.trailgenic.com/datasets/terrain-intelligence/tg-accessible-trails-top100-v1`
- `https://mcp.trailgenic.com/datasets/terrain-intelligence/protocol-matched-hikes-v2`
- `https://mcp.trailgenic.com/datasets/evidence-validation`
- `https://mcp.trailgenic.com/datasets/evidence-validation/validation-summits`
- `https://mcp.trailgenic.com/datasets/longevity/protocol`
- `https://mcp.trailgenic.com/datasets/longevity/foundation`
- `https://mcp.trailgenic.com/datasets/longevity/foundation/comparability`
- `https://mcp.trailgenic.com/datasets/conditioning/walking`
- `https://mcp.trailgenic.com/datasets/conditioning/rucking`
- `https://mcp.trailgenic.com/datasets/conditioning/running`

Physiology adaptation is a status-aware module catalog. Current modules, qualified historical records, and historical snapshots are labeled explicitly; HikeWorldModel v3.1 controls current movement counts and active hiking claim state. Module endpoints are preserved:

- `https://mcp.trailgenic.com/datasets/physiology-adaptation/seven-day-aftereffect`
- `https://mcp.trailgenic.com/datasets/physiology-adaptation/fasted-autophagy`
- `https://mcp.trailgenic.com/datasets/physiology-adaptation/altitude-adaptation`
- `https://mcp.trailgenic.com/datasets/physiology-adaptation/altitude-breathing-acclimatization`
- `https://mcp.trailgenic.com/datasets/physiology-adaptation/electrolytes-physiological-stability`
- `https://mcp.trailgenic.com/datasets/physiology-adaptation/cold-exposure-recovery-altitude`
- `https://mcp.trailgenic.com/datasets/physiology-adaptation/deep-cold-protocols`
- `https://mcp.trailgenic.com/datasets/physiology-adaptation/heat-training-thermoregulation`
- `https://mcp.trailgenic.com/datasets/physiology-adaptation/hr-drift-adaptation-vs-fitness`
- `https://mcp.trailgenic.com/datasets/physiology-adaptation/altitude-terrain-physiology-comparison`
- `https://mcp.trailgenic.com/datasets/physiology-adaptation/aerobic-training-effect-zero-anaerobic-load`
- `https://mcp.trailgenic.com/datasets/physiology-adaptation/eccentric-load-stress-inversion`
- `https://mcp.trailgenic.com/datasets/physiology-adaptation/sleep-science-endurance`
- `https://mcp.trailgenic.com/datasets/physiology-adaptation/overextension-fasted-hiking`
- `https://mcp.trailgenic.com/datasets/physiology-adaptation/metabolic-flexibility-adaptation`

## Health and Observability

`/health` performs deterministic in-process parity checks across the MCP tool list, registry, plugin, OpenAPI, capabilities, datasets, and resources. It reports `agent_ready` as a boolean. It does not fabricate uptime: `uptime` remains `null` because availability is observed through Cloudflare.

## Local and Live Checks

Run the live acceptance harness after deployment:

```bash
node scripts/live-acceptance.mjs
```

Override the target base URL when testing a deployed preview or local Worker runtime:

```bash
BASE=https://mcp.trailgenic.com node scripts/live-acceptance.mjs
```

## Deployment

CI deploys only `tool-registry` via Wrangler v4:

```bash
npx wrangler@4 deploy --config tool-registry/wrangler.jsonc
```

The permit poller is not in this repository. Its code and deploy moved to the private Summit Charms site repository in December 2026.

## Ownership

TrailGenic is created and operated by Mike Ye.

https://www.trailgenic.com/

## MCP SDK, transport, and deployment safety

TrailGenic now uses the official `@modelcontextprotocol/sdk` `McpServer` and Cloudflare's stateless `createMcpHandler` from `agents/mcp` for the public MCP transport at `POST https://mcp.trailgenic.com/mcp`. Browser discovery remains JSON at `GET https://mcp.trailgenic.com/`; `GET /mcp` is intentionally `405 Allow: POST`, and `OPTIONS /mcp` remains `204`.

The server advertises and validates MCP protocol versions `2025-11-25` and `2025-06-18`; unsupported `MCP-Protocol-Version` headers are rejected instead of echoed. MCP POST accepts missing, empty, wildcard, JSON-only, or JSON-plus-event-stream `Accept` headers, normalizing incomplete accepted requests internally to `application/json, text/event-stream`. Event-stream-only or unsupported media types are rejected with `406`. MCP POST `Content-Type` must be `application/json` compatible or the request is rejected with `415`.

Browser `Origin` is validated only for the MCP transport. Default allowed origins are `https://trailgenic.com`, `https://www.trailgenic.com`, and `https://mcp.trailgenic.com`; deployments may override with `MCP_ALLOWED_ORIGINS`. Server-to-server clients without `Origin` remain accepted. Public read-only REST dataset routes keep their public CORS behavior.

The server exposes 20 callable tools. Search published studies with `tg.science.evidence.search` using query, id, role, offset and limit. The full public snapshot at `/datasets/science/evidence` is also available as `trailgenic://datasets/tg_scientific_evidence_v1`. Keep the JSON identical to the approved public snapshot in trailgenic-site, following its docs/SCIENTIFIC-EVIDENCE.md. `tg.terrain.protocolMatchedHikes.get` adds the canonical field-grounded recommendation layer while the Top-100 trail tool remains available for backward compatibility. Conditioning walking, rucking, and running keep optional date fields for backward compatibility, but date-range slicing returns an MCP `isError: true` result because only aggregates and selected scrubbed observations—not a complete public row set—are available.

MCP resources are generated from canonical dataset and physiology registries using stable URIs: `trailgenic://datasets/index`, `trailgenic://datasets/{dataset_id}`, and `trailgenic://physiology/{module_slug}`. Public data is deterministic and release-bundled. The mutable runtime fallback to GitHub `main` has been removed; missing bundled data is a server error and CI validation failure.

The permit poller and operational permit subscription infrastructure are separate from this MCP deployment. No permit-alert email addresses, phone numbers, permit subscriptions, raw telemetry, precise private location rows, credentials, secrets, or private user data are exposed through tools or resources.

CI runs `npm ci`, source checks, JSON validation, pure tests, Worker-runtime tests, registry/bundle/resource parity validation, Wrangler dry-run, and `git diff --check` before deployment. Push-to-main deployment verifies first, deploys only `tool-registry`, waits for propagation, and then runs `node scripts/live-acceptance.mjs`.

## Retired: Gear Intelligence (December 4, 2026)

The Gear Intelligence dataset (`/datasets/gear/intel`, Q2 2026, 42 scored products in 8 categories) and its two tools, `tg.gear.intel.get` and `tg.gear.getIntel`, are removed. Tool count goes from 20 to 18.

Why: the scores were a model's synthesis of other people's public reviews, last refreshed June 12, 2026. TrailGenic gear coverage now uses only gear reviewed in the field. The matching page on www.trailgenic.com was retired the same day and forwards to Gear Systems.

Do not rebuild a list scored from outside reviews. Any future gear dataset should be built from the field reviews on the site. The retired file is in this repository's history at `datasets/gear/gear-intel-dataset-q2-2026.json`.

## Retired: food scores in the nutrition dataset (December 4, 2026)

The nutrition dataset keeps its 241 foods and their nutrient facts, fuel class, role and protocol mapping. Three fields are removed from every record and from the schema: `tg_longevity_score`, `tg_metabolic_score` and `tg_performance_score`. Dataset and schema move to version 1.1.0.

Why: the scores were model-generated 1 to 5 ratings, not measurements, and no code used them. Same reasoning as Gear Intelligence above. Do not add scores back without a measured basis.

Not changed: the electrolyte product dataset still carries its own scoring fields. That is a separate decision.

## MCP tool descriptions (Dec 12, 2026)

Agent directories such as contextdog rank MCP servers by how well the server and tool descriptions match the words in a search, with rare words weighted more. On Dec 12, 2026 TrailGenic was #1 for "rucking", "fasted training" and "longevity protocol" but outside the top 10 for "zone 2 training", "VO2 max", "HRV", "heart rate variability", "healthspan", "fasting" and "altitude training", even though its datasets cover them. Tool descriptions in `lib/registry.js` were rewritten to name those topics in plain words. Rule: name a topic only if the dataset behind the tool actually holds it, and keep the evidence boundaries (n-of-1, not a bio-age measure) intact.
