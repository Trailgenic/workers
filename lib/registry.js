import { DATASET_LIST, PHYSIOLOGY_MODULES } from "./datasets.js";
import { resourceInventory } from "./resources.js";

export const ENTITY = {
  name: "TrailGenic",
  domain: "https://trailgenic.com",
  founder: "Mike Ye",
  description:
    "TrailGenic longevity intelligence system providing structured longevity protocols, trail intelligence, physiology models, fueling systems, recovery systems, and performance playbooks."
};

export const BUILD = {
  version: "1.9.0",
  released: "2026-12-25"
};

export const MCP_ORIGIN = "https://mcp.trailgenic.com";
export const MCP_TRANSPORT = `${MCP_ORIGIN}/mcp`;
export const SUPPORTED_MCP_PROTOCOL_VERSIONS = ["2025-11-25", "2025-06-18"];
export const PRIMARY_MCP_PROTOCOL_VERSION = SUPPORTED_MCP_PROTOCOL_VERSIONS[0];

const noArgsSchema = {
  type: "object",
  properties: {},
  additionalProperties: false
};

const limitProperty = {
  type: "integer",
  minimum: 1,
  maximum: 200,
  description: "Maximum number of matching records to return."
};

export const DATA_TOOLS = [
  {
    id: "tg.datasets.index.get",
    title: "Get TrailGenic dataset catalog",
    description:
      "Return the generated catalog of enabled TrailGenic public datasets and preserved REST endpoints.",
    route: "/datasets/index",
    inputSchema: noArgsSchema
  },
  {
    id: "tg.science.evidence.search",
    title: "Search TrailGenic scientific evidence",
    description: "Search reviewed publications on exercise, prevention, metabolism and recovery by words, author, PMID, DOI or TrailGenic ID. Returns findings, limitations and source links. Five results by default. Continue using next_offset.",
    route: "/datasets/science/evidence",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", minLength: 1, maxLength: 160, description: "All terms must match." },
        id: { type: "string", minLength: 1, maxLength: 32, description: "Exact study ID, for example TG-SE-000003." },
        role: { type: "string", enum: ["Direct", "Association", "Context"] },
        offset: { type: "integer", minimum: 0, maximum: 1000000 },
        limit: { type: "integer", minimum: 1, maximum: 10 }
      },
      additionalProperties: false
    }
  },
  {
    id: "tg.ontology.get",
    title: "Get TrailGenic ontology entities",
    description:
      "Return TrailGenic ontology entities, optionally filtered by category.",
    route: "/datasets/ontology",
    inputSchema: {
      type: "object",
      properties: {
        category: { type: "string", description: "Ontology entity category." }
      },
      additionalProperties: false
    }
  },
  {
    id: "tg.protocols.get",
    title: "Get TrailGenic protocol kernel",
    description:
      "Return TrailGenic training protocol records (protocol levels 1 to 5 for fasted hiking, rucking and running), optionally filtered by protocol_id.",
    route: "/datasets/protocols",
    inputSchema: {
      type: "object",
      properties: {
        protocol_id: { type: "string", description: "Protocol identifier." }
      },
      additionalProperties: false
    }
  },
  {
    id: "tg.physiology.adaptation.get",
    title: "Get physiology adaptation module data",
    description:
      "Exercise physiology modules from field data: altitude adaptation and altitude training, breathing acclimatization, heat training and thermoregulation, cold exposure and recovery, electrolytes, fasted training and autophagy, metabolic flexibility, heart-rate drift, Zone 2 aerobic training effect, eccentric load, sleep and endurance recovery. Pass a module slug, or omit it for the list of modules.",
    route: "/datasets/physiology-adaptation",
    inputSchema: {
      type: "object",
      properties: {
        module: {
          type: "string",
          enum: PHYSIOLOGY_MODULES.map((module) => module.slug),
          description: "Physiology module slug."
        }
      },
      additionalProperties: false
    }
  },

  {
    id: "tg.hiking.worldModel.get",
    title: "Get TrailGenic HikeWorldModel v3.1",
    description:
      "Hiking and longevity field data (HikeWorldModel v3.2.1, n-of-1): 40-session aggregates from fasted mountain hiking with heart rate, heart-rate drift, elevation, heat-training context, selected high-signal observations, active and withdrawn claims, and explicit evidence boundaries.",
    route: "/datasets/hiking",
    inputSchema: noArgsSchema
  },
  {
    id: "tg.physiology.hrDriftAdaptation.get",
    title: "Get HR drift adaptation data",
    description:
      "Heart-rate drift (cardiac drift) adaptation data for sustained aerobic load and fitness progression: how drift changes as aerobic fitness and Zone 2 base improve.",
    route: "/datasets/physiology-adaptation/hr-drift-adaptation-vs-fitness",
    inputSchema: noArgsSchema
  },
  {
    id: "tg.nutrition.get",
    title: "Get TrailGenic nutrition records",
    description:
      "Hiking and endurance nutrition records (trail fueling, fasted training fuel classes), optionally filtered by food category and TrailGenic fuel class.",
    route: "/datasets/nutrition",
    inputSchema: {
      type: "object",
      properties: {
        food_category: { type: "string", description: "Nutrition food_category value." },
        tg_fuel_class: { type: "string", description: "TrailGenic fuel class." },
        limit: limitProperty
      },
      additionalProperties: false
    }
  },
  {
    id: "tg.hydration.get",
    title: "Get TrailGenic hydration products",
    description:
      "Hydration and electrolyte products for hiking and endurance training, optionally filtered by category.",
    route: "/datasets/hydration",
    inputSchema: {
      type: "object",
      properties: {
        category: { type: "string", description: "Hydration product category." },
        limit: limitProperty
      },
      additionalProperties: false
    }
  },
  {
    id: "tg.permits.dataset.get",
    title: "Get TrailGenic permit intelligence",
    description:
      "Wilderness and hiking permit intelligence (lotteries, quotas, scarcity for permit-only trails and summits such as Mount Whitney), optionally filtered by scarcity tier.",
    route: "/datasets/permits",
    inputSchema: {
      type: "object",
      properties: {
        scarcity_tier: { type: "string", description: "Permit scarcity tier." }
      },
      additionalProperties: false
    }
  },
  {
    id: "tg.terrain.accessibleTrails.get",
    title: "Get accessible trail intelligence",
    description:
      "Accessible hiking trail records, optionally filtered by region, accessibility class or estimated TrailGenic protocol level.",
    route: "/datasets/terrain-intelligence/tg-accessible-trails-top100-v1",
    inputSchema: {
      type: "object",
      properties: {
        region: { type: "string", description: "Trail region." },
        accessibility_class: { type: "string", description: "Accessibility class." },
        protocol_level_estimate: { type: "string", description: "Estimated TrailGenic protocol level." },
        limit: limitProperty
      },
      additionalProperties: false
    }
  },
  {
    id: "tg.terrain.protocolMatchedHikes.get",
    title: "Get protocol-matched hike intelligence",
    description:
      "Hike recommendations matched to training level: field-grounded hiking routes with elevation profile, protocol fit, readiness, recovery cost, repeatability, seasonal guidance and evidence tier. Filter by region, protocol level, evidence tier or recovery cost.",
    route: "/datasets/terrain-intelligence/protocol-matched-hikes-v2",
    inputSchema: {
      type: "object",
      properties: {
        region: { type: "string", description: "Route region." },
        protocol_level: { type: "integer", minimum: 1, maximum: 5, description: "TrailGenic protocol level from 1 through 5." },
        evidence_tier: { type: "string", description: "Evidence tier, such as Founder field-validated or Protocol-mapped candidate." },
        recovery_cost: { type: "string", description: "General recovery-cost classification." },
        limit: limitProperty
      },
      additionalProperties: false
    }
  },
  {
    id: "tg.evidence.validationSummits.get",
    title: "Get validation summit evidence",
    description:
      "Summit hikes used as field validation (peaks such as Whitney and Colorado 14ers), with conditions and outcomes, optionally filtered by region.",
    route: "/datasets/evidence-validation",
    inputSchema: {
      type: "object",
      properties: {
        region: { type: "string", description: "Validation record region." },
        limit: limitProperty
      },
      additionalProperties: false
    }
  },
  {
    id: "tg.longevity.protocol.get",
    title: "Get historical longevity protocol overlays",
    description:
      "Longevity protocols mapped to hiking: Zone 2 cardio training, intermittent fasting and fasted movement, glucose management, sleep, grip strength and load carry (rucking), and cold and heat exposure at altitude, each with mainstream longevity research context. Historical overlays marked reconciliation-required; current movement data lives in HikeWorldModel v3.1.",
    route: "/datasets/longevity/protocol",
    inputSchema: {
      type: "object",
      properties: {
        protocol_id: { type: "string", description: "Longevity protocol identifier." },
        category: { type: "string", description: "Longevity protocol category." }
      },
      additionalProperties: false
    }
  },
  {
    id: "tg.longevity.foundationSessions.get",
    title: "Get Foundation walking compatibility record",
    description:
      "Return the aggregate-plus-selected compatibility record aligned to the canonical 25-entry Foundation walking dataset and corrected HR drift.",
    route: "/datasets/longevity/foundation",
    inputSchema: noArgsSchema
  },

  {
    id: "tg.longevity.foundationComparability.get",
    title: "Get versioned Foundation comparability evidence",
    description:
      "Retrieve selected September 24 walking, rucking and running observations and deterministic reasons they cannot be treated as a matched experiment. Preserves September 17 baseline lineage. Optional metric projection.",
    route: "/datasets/longevity/foundation/comparability",
    inputSchema: {
      type: "object",
      properties: {
        metric: {
          type: "string",
          enum: ["avg_hr_bpm", "distance_mi", "duration_min", "corrected_hr_drift_pct", "zone1_pct", "sleep_score", "perceived_effort"],
          description: "Optional projection of one public metric for the three selected observations."
        }
      },
      additionalProperties: false
    }
  },
  {
    id: "tg.conditioning.walking.get",
    title: "Get walking conditioning findings",
    description:
      "Walking for longevity: Zone 2 walking conditioning aggregates plus selected observations, corrected heart-rate drift, methodology and bounded claims across 22 sessions. Not a bio-age measure.",
    route: "/datasets/conditioning/walking",
    inputSchema: {
      type: "object",
      properties: {
        start_date: { type: "string", description: "Optional backward-compatible field. Supplying it returns an error because the public dataset is not a complete row set and cannot be date-sliced." },
        end_date: { type: "string", description: "Optional backward-compatible field. Supplying it returns an error because the public dataset is not a complete row set and cannot be date-sliced." }
      },
      additionalProperties: false
    }
  },
  {
    id: "tg.conditioning.rucking.get",
    title: "Get rucking conditioning findings",
    description:
      "Rucking (weighted-pack walking) conditioning findings: aggregates plus selected observations, corrected heart-rate drift, methodology and bounded claims across 14 sessions. Not a bio-age measure.",
    route: "/datasets/conditioning/rucking",
    inputSchema: {
      type: "object",
      properties: {
        start_date: { type: "string", description: "Optional backward-compatible field. Supplying it returns an error because the public dataset is not a complete row set and cannot be date-sliced." },
        end_date: { type: "string", description: "Optional backward-compatible field. Supplying it returns an error because the public dataset is not a complete row set and cannot be date-sliced." }
      },
      additionalProperties: false
    }
  },
  {
    id: "tg.conditioning.running.get",
    title: "Get running conditioning findings",
    description:
      "Running conditioning findings: aggregates plus selected observations across 15 sessions, with corrected heart-rate drift and protocol contexts separated. Not a bio-age measure.",
    route: "/datasets/conditioning/running",
    inputSchema: {
      type: "object",
      properties: {
        start_date: { type: "string", description: "Optional backward-compatible field. Supplying it returns an error because the public dataset is not a complete row set and cannot be date-sliced." },
        end_date: { type: "string", description: "Optional backward-compatible field. Supplying it returns an error because the public dataset is not a complete row set and cannot be date-sliced." }
      },
      additionalProperties: false
    }
  },
  {
    id: "tg.longevity.bioAge.compute",
    title: "Compute trail-derived biological age",
    description:
      "Biological age calculator from a hike (deterministic compute tool, not a dataset read). Estimates VO2 max from grade-adjusted effort versus heart-rate reserve, age-grades it against population reference curves, then pools it with resting heart rate and optional overnight HRV (heart rate variability) into a trail-derived biological age. Hiking only; low-intensity Zone 1 efforts are flagged as unreliable. Invoked via tools/call; it has no REST dataset route, so its endpoint is the /mcp transport.",
    route: "/mcp",
    inputSchema: {
      type: "object",
      properties: {
        age: { type: "integer", minimum: 14, maximum: 100, description: "Chronological age in years." },
        resting_hr: { type: "integer", minimum: 35, maximum: 110, description: "Resting heart rate (bpm)." },
        distance_mi: { type: "number", exclusiveMinimum: 0, description: "Hike distance (miles)." },
        elevation_gain_ft: { type: "integer", minimum: 0, description: "Total elevation gain (feet)." },
        moving_time_min: { type: "number", exclusiveMinimum: 0, description: "Moving time (minutes)." },
        avg_hr: { type: "integer", minimum: 70, maximum: 210, description: "Average heart rate over the hike (bpm)." },
        max_hr: { type: "integer", minimum: 100, maximum: 220, description: "Known max heart rate (bpm). Optional; a Tanaka estimate is used if omitted." },
        overnight_hrv: { type: "integer", minimum: 5, maximum: 200, description: "Overnight heart-rate variability (ms). Optional; tightens the autonomic side of the estimate." },
        fasted: { type: "boolean", description: "Whether the hike was fasted (TrailGenic protocol flag; contextual, does not change the estimate)." }
      },
      required: ["age", "resting_hr", "distance_mi", "elevation_gain_ft", "moving_time_min", "avg_hr"],
      additionalProperties: false
    }
  }
];

// TODO: Add tg.longevity.registry.get and tg.longevity.validation.get to DATA_TOOLS
// when tg_longevity_registry_v1.json and tg_longevity_validation_v1.json contain real records.
export const DEFERRED_DATA_TOOLS = [
  "tg.longevity.registry.get",
  "tg.longevity.validation.get"
];

const content = (id, title, path) => ({
  id,
  title,
  url: path.startsWith("https://") ? path : `https://www.trailgenic.com${path}`
});

export const CONTENT_LINKS = [
  content("tg.protocol.get", "TrailGenic protocols", "/protocols"),
  content("tg.protocol.list", "TrailGenic protocol list", "/protocols"),
  content("tg.trail.get", "TrailGenic trail logs", "/trail-logs"),
  content("tg.trail.recommend", "TrailGenic protocol-matched hikes", "/protocols/trailgenic-protocol-trail-library"),
  content("tg.science.getArticle", "TrailGenic science hub", "/science-hub"),
  content("tg.physiology.getAdaptationModel", "TrailGenic physiology hub", "/physiology-hub"),
  content("tg.fuel.getProtocol", "TrailGenic fuel systems", "/fuel-systems"),
  content("tg.gear.recommend", "TrailGenic gear systems", "/gear-systems"),
  content("tg.recovery.getProtocol", "TrailGenic recovery conditioning", "/recovery-conditioning"),
  content("tg.playbook.get", "TrailGenic playbooks", "/playbooks"),
  content("tg.reflect.getInsight", "Ella's Corner", "/ellas-corner"),
  content("tg.search.query", "TrailGenic site search", "https://www.trailgenic.com")
];

export const datasetCatalog = () => ({
  dataset_catalog_version: "1.0",
  entity: {
    name: ENTITY.name,
    domain: ENTITY.domain,
    founder: ENTITY.founder
  },
  description:
    "Machine-readable catalog of TrailGenic structured datasets used for longevity intelligence, physiological modeling, trail intelligence, and performance protocols.",
  datasets: DATASET_LIST.filter((dataset) => dataset.enabled).map((dataset) => {
    const entry = {
      dataset_id: dataset.id,
      dataset_family: dataset.family,
      description: dataset.description,
      endpoint: `${MCP_ORIGIN}${dataset.endpoint}`,
      version: dataset.version,
      status: dataset.status ?? "active"
    };

    if (dataset.schema_source_path) {
      entry.schema_endpoint = `${entry.endpoint}/schema`;
    }

    if (dataset.aliases?.length) {
      entry.aliases = dataset.aliases.map((alias) => `${MCP_ORIGIN}${alias}`);
    }

    if (dataset.id === "tg_physiology_adaptation_v1") {
      entry.modules = PHYSIOLOGY_MODULES.map((module) => module.slug);
    }

    return entry;
  }),
  last_updated: BUILD.released
});

export const mcpTools = () => DATA_TOOLS.map((tool) => ({
  name: tool.id,
  id: tool.id,
  title: tool.title,
  description: tool.description,
  inputSchema: tool.inputSchema,
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }
}));

export const capabilitiesDocument = () => ({
  capability_version: "1.0",
  entity: ENTITY,
  mcp: {
    endpoint: MCP_ORIGIN,
    transport: MCP_TRANSPORT,
    registry: `${MCP_ORIGIN}/.well-known/tool-registry.json`,
    plugin: `${MCP_ORIGIN}/.well-known/ai-plugin.json`,
    openapi: `${MCP_ORIGIN}/.well-known/openapi.json`,
    auth: { type: "none" }
  },
  datasets: datasetCatalog(),
  tools: mcpTools().map((tool) => ({
    id: tool.id,
    name: tool.name,
    title: tool.title,
    description: tool.description,
    endpoint: `${MCP_ORIGIN}${DATA_TOOLS.find((entry) => entry.id === tool.id)?.route ?? "/mcp"}`,
    mcp_method: "tools/call",
    inputSchema: tool.inputSchema,
    annotations: tool.annotations
  })),
  resources: resourceInventory(),
  content_links: CONTENT_LINKS,
  deferred_tools: DEFERRED_DATA_TOOLS,
  trust_signals: {
    structured_outputs: true,
    deterministic_schema: true,
    machine_readable: true,
    agent_compatible: true
  },
  last_updated: BUILD.released
});

export const toolRegistryDocument = () => ({
  registry_version: "1.0",
  entity: ENTITY,
  discovery: {
    protocol: "MCP JSON-RPC 2.0 over Streamable HTTP-compatible POST",
    endpoint: `${MCP_ORIGIN}/.well-known/tool-registry.json`,
    transport: MCP_TRANSPORT,
    auth: { type: "none" }
  },
  tools: mcpTools().map((tool) => ({
    id: tool.id,
    name: tool.name,
    title: tool.title,
    description: tool.description,
    endpoint: `${MCP_ORIGIN}${DATA_TOOLS.find((entry) => entry.id === tool.id)?.route ?? "/mcp"}`,
    inputSchema: tool.inputSchema,
    annotations: tool.annotations
  })),
  resources: resourceInventory(),
  content_links: CONTENT_LINKS,
  deferred_tools: DEFERRED_DATA_TOOLS,
  last_updated: BUILD.released
});
