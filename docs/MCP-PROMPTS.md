# Ready-made workflows (MCP prompts), Dec 12, 2026

The TrailGenic MCP server offers three prompts, defined in `lib/prompts.js` and registered in `lib/mcp-server.js`. AI apps show them as one-click actions.

- `biological-age-from-a-hike`: runs the biological age calculator on one hike and gives a training focus.
- `zone-2-training-plan`: a 6-week Zone 2 plan with the heart-rate drift test.
- `plan-a-training-hike`: matched hikes by region and level, with permits, fuel and hydration.

Rules: prompts name only tools in `DATA_TOOLS` (`tests/worker.vitest.mjs` checks this), keep to what the n-of-1 data supports, and say the biological age result is a fitness estimate, not a medical test.
