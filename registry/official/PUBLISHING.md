# Official MCP Registry listing (com.trailgenic/trailgenic)

This folder is the live listing in the official MCP Registry, which agent directories such as contextdog read. Directories rank servers partly on this one-line description, so it carries the plain words agents search for.

How it publishes: any change to `registry/official/` merged to main runs `.github/workflows/publish-registry.yml`, which signs in with DNS proof for trailgenic.com and publishes `server.json`.

Needs two things, set Dec 12, 2026:
- A TXT record on the trailgenic.com apex: `v=MCPv1; k=ed25519; p=<public key>`. An older MCPv1 TXT record from the Nov 27 hand publish can stay; the registry accepts any matching key.
- The GitHub Actions secret `MCP_PRIVATE_KEY`: the 64-character hex private key matching that record. Never commit it.

Rules for each update:
- Bump `version`; the registry refuses a version it already has.
- `description` is 100 characters at most and names only what the tools return.

History: the version before this (Nov 27, 2026, published by hand) said "Hiking, rucking and fasted-training protocols, trail data and longevity research."

Icon (Dec 12, 2026): each listing carries `icons` pointing at the site's own logo file (https, under 255 characters). If the site moves that file, update the URL and bump the version.
