// Ready-made workflows (MCP prompts). AI apps show these as one-click actions; each tells the
// assistant which TrailGenic tools to call and what a finished answer contains. Prompts name
// only tools in DATA_TOOLS (tests check this) and stay non-diagnostic: training guidance from
// n-of-1 field data, not medical advice. Public text: no internal workflow or vendor names.

export const PROMPTS = [
  {
    name: "biological-age-from-a-hike",
    title: "Estimate my biological age from a hike",
    description: "Estimate biological (fitness) age and VO2 max from one hike's distance, climb, time and heart rate, plus resting heart rate and optional HRV.",
    arguments: [
      { name: "age", description: "Age in years", required: true },
      { name: "resting_hr", description: "Resting heart rate (beats per minute)", required: true },
      { name: "distance_mi", description: "Hike distance in miles", required: true },
      { name: "elevation_gain_ft", description: "Elevation gain in feet", required: true },
      { name: "moving_time_min", description: "Moving time in minutes", required: true },
      { name: "avg_hr", description: "Average heart rate during the hike", required: true },
      { name: "overnight_hrv", description: "Optional overnight HRV (ms)", required: false }
    ],
    tools: ["tg.longevity.bioAge.compute", "tg.longevity.protocol.get"],
    build: (a) => `Estimate biological age from this hike.

Age: ${a.age ?? ""} | Resting HR: ${a.resting_hr ?? ""} | Distance: ${a.distance_mi ?? ""} mi | Elevation gain: ${a.elevation_gain_ft ?? ""} ft | Moving time: ${a.moving_time_min ?? ""} min | Average HR: ${a.avg_hr ?? ""}${a.overnight_hrv ? ` | Overnight HRV: ${a.overnight_hrv} ms` : ""}

Steps:
1. Call tg.longevity.bioAge.compute with these numbers (as numbers). Use its result; do not compute your own.
2. Call tg.longevity.protocol.get for the training levers that move the result (Zone 2 volume, fasted movement, load carry).

Answer with: the estimated VO2 max and biological age, how confident the estimate is and why, the two inputs that moved it most, and a four-week training focus to improve it. Say it is a fitness estimate, not a medical test.`
  },
  {
    name: "zone-2-training-plan",
    title: "Build a Zone 2 training plan",
    description: "Build a weekly Zone 2 aerobic plan around hiking, walking, rucking or running, with how to tell the aerobic base is improving (heart-rate drift).",
    arguments: [
      { name: "current_training", description: "What you do now, e.g. walk 3x a week, run 10 miles a week", required: true },
      { name: "days_per_week", description: "Days available to train", required: false },
      { name: "goal", description: "e.g. longevity, a summit, a race", required: false }
    ],
    tools: ["tg.longevity.protocol.get", "tg.physiology.hrDriftAdaptation.get", "tg.protocols.get", "tg.conditioning.walking.get"],
    build: (a) => `Build a Zone 2 training plan.

Current training: ${a.current_training ?? ""}${a.days_per_week ? `\nDays per week: ${a.days_per_week}` : ""}${a.goal ? `\nGoal: ${a.goal}` : ""}

Steps:
1. Call tg.longevity.protocol.get for the Zone 2 protocol and its research context.
2. Call tg.physiology.hrDriftAdaptation.get for how heart-rate drift shows the aerobic base improving.
3. Call tg.protocols.get to place the person at a protocol level (1 to 5), and tg.conditioning.walking.get for what the walking data shows.

Answer with: how to find their Zone 2 heart rate, a week-by-week plan for 6 weeks, the drift test to run every two weeks, and when to move up a level. Keep claims to what the data supports.`
  },
  {
    name: "plan-a-training-hike",
    title: "Pick a hike that fits my training level",
    description: "Pick hikes matched to training level and region, with permits, fueling and hydration for the day.",
    arguments: [
      { name: "region", description: "Where you want to hike", required: true },
      { name: "level", description: "Training level 1 (new) to 5 (summit-ready), or describe your fitness", required: false },
      { name: "fasted", description: "yes if you plan to hike fasted", required: false }
    ],
    tools: ["tg.terrain.protocolMatchedHikes.get", "tg.permits.dataset.get", "tg.nutrition.get", "tg.hydration.get"],
    build: (a) => `Pick a training hike.

Region: ${a.region ?? ""}${a.level ? `\nLevel: ${a.level}` : ""}${a.fasted ? `\nFasted: ${a.fasted}` : ""}

Steps:
1. Call tg.terrain.protocolMatchedHikes.get filtered by region (and protocol_level if known) for matched routes.
2. Call tg.permits.dataset.get to flag any permit or lottery the route needs.
3. Call tg.nutrition.get and tg.hydration.get for fuel and electrolytes${a.fasted ? ", fasted classes first" : ""}.

Answer with: the top three hikes and why each fits, permits and timing, what to carry to eat and drink, and the recovery cost to plan around.`
  }
];

export function registerPrompts(server, z) {
  for (const prompt of PROMPTS) {
    const argsSchema = Object.fromEntries(
      prompt.arguments.map((a) => {
        const base = z.string().max(500).describe(a.description);
        return [a.name, a.required ? base.min(1) : base.optional()];
      })
    );
    server.registerPrompt(
      prompt.name,
      { title: prompt.title, description: prompt.description, argsSchema },
      (args) => ({
        description: prompt.description,
        messages: [{ role: "user", content: { type: "text", text: prompt.build(args || {}) } }]
      })
    );
  }
}
