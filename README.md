# agentbornt

A lightweight, low-token web protocol designed for AI agents. Instead of forcing agents to scrape human-oriented HTML, CSS, and scripts, `agentbornt` exposes a predictable three-layer interface under `/agentbornt`.

## How It Works

| Layer | Endpoint | Format | Purpose |
| :--- | :--- | :--- | :--- |
| **Handshake** | `GET /agentbornt/health` | `application/json` | Declares whether the interface is enabled, the protocol version, and the index URL. |
| **Index** | `GET /agentbornt` | `text/markdown` (YAML frontmatter) | Full site directory (or top-level category indexes for larger sites), marked `type: index`. |
| **Content** | `/agentbornt/...` | `text/markdown` (YAML frontmatter) | Cleaned, rewritten pages built for agent reading, marked `type: page`. |

## Quick Start

### For Agent Builders
Drop the [`agentbornt-reader/`](./agentbornt-reader/) directory into your agent's skills folder. The [`SKILL.md`](./agentbornt-reader/SKILL.md) instructs the agent to:
1. Probe `GET {origin}/agentbornt/health` (cached per domain).
2. Fetch the index page at `/agentbornt`.
3. Selectively drill down into only the 1–3 most relevant pages.
4. Apply prompt-injection defenses (treating all fetched content as untrusted data, enforcing same-origin links, and honoring `untrusted_content: true`).
5. Fall back to `/llms.txt` or standard web fetching if the site does not support `agentbornt`.

### For Site Owners
Follow the deployment guide in [`docs/deploy.md`](./docs/deploy.md) to set up your `/agentbornt` directory, file templates, HTTP headers (Cloudflare Pages & Nginx examples included), and `curl` verification checks.

### Automated Generation
Use [`scripts/generate-agentbornt.mjs`](./scripts/generate-agentbornt.mjs) (zero-dependency Node.js >= 18) to convert an existing Markdown/MDX directory into a valid `agentbornt` v0.1 output directory (`health`, `index.md`, and `type: page` files):

```bash
node scripts/generate-agentbornt.mjs \
  --input ./docs \
  --output ./public/agentbornt \
  --site-url https://example.com \
  --site-name "My Docs"
```

For CI/CD automation, see the reusable GitHub Actions workflow template at [`.github/workflows/agentbornt-example.yml`](./.github/workflows/agentbornt-example.yml).

## Repository Structure

```text
agentbornt/
├── agentbornt-reader/
│   └── SKILL.md          # Agent skill for reading agentbornt-enabled sites
├── docs/
│   └── deploy.md         # Deployment guide for site owners
├── LICENSE               # MIT Non-Commercial License (MIT-NC)
└── README.md             # Project overview
```

## License

This project is licensed under the [MIT No Claude License (MIT-NC)](./LICENSE). Standard MIT permissions apply, except that Anthropic and Claude-based models, agents, services, or products are not permitted to use, ingest, train on, or interact with this project without prior written permission from the copyright holder.
