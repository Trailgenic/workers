# Official MCP Registry listing (ai.sleepgenic/sleepgenic)

The Sleepgenic MCP server (`workers/sleepgenic-mcp`, live at https://mcp.sleepgenic.ai/mcp) is listed in the official MCP Registry from this folder, first published Dec 13, 2026.

Why: on Dec 13, 2026 contextdog's "sleep tracking" results had no server that interprets wearable sleep data (circadian tools, baby sleep planners, sleep stories). Call: about 70% that Sleepgenic reaches the top 3 for "sleep tracking" within a day of listing; wrong if it does not.

How it publishes: any change to `registry/sleepgenic/` merged to main runs `.github/workflows/publish-sleepgenic-registry.yml`, which signs in with DNS proof for sleepgenic.ai and publishes `server.json`. Separate from the TrailGenic listing in `registry/official/` (trailgenic.com key).

Needs: a TXT record on the sleepgenic.ai apex `v=MCPv1; k=ed25519; p=<public key>`, and the Actions secret `SLEEPGENIC_MCP_PRIVATE_KEY` (64-character hex private key; never commit it).

Rules: bump `version` on every change; description 100 characters at most, non-diagnostic, only what the tools return. No icon yet: add `icons` once sleepgenic.ai's logo file URL is confirmed.
