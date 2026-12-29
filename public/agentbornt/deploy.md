---
type: page
url: "https://example.com/deploy"
agent_url: "/agentbornt/deploy.md"
parent_index: "/agentbornt"
title: "Deploying `agentbornt` v0.1 on Your Site"
summary: "This guide walks through the minimal directory layout, three core file templates, HTTP header and routing configurations, and verification commands needed to..."
untrusted_content: false
updated_at: "2026-12-29T11:11:43Z"
---
# Deploying `agentbornt` v0.1 on Your Site

This guide walks through the minimal directory layout, three core file templates, HTTP header and routing configurations, and verification commands needed to expose an `agentbornt` v0.1 interface on a static or dynamic website.

---

## 1. Directory Structure (Static Site Example)

```text
public/
└── agentbornt/
    ├── health          # GET /agentbornt/health (JSON)
    ├── index.md        # GET /agentbornt (Index page, type: index)
    └── docs.md         # GET /agentbornt/docs (Content page, type: page)
```

> **Tip:** On hosting platforms that support extensionless routes, map `/agentbornt` to `index.md` and `/agentbornt/docs` to `docs.md` so the URLs declared in your index match the live endpoints exactly.

---

## 2. Core File Templates

### 1. `public/agentbornt/health` (Handshake Endpoint)

```json
{
  "enabled": true,
  "protocol": "agentbornt",
  "version": "0.1",
  "index_url": "/agentbornt",
  "format": "markdown+yaml",
  "updated_at": "2026-12-27T07:27:00Z"
}
```

- To temporarily disable the interface without deleting files, set `"enabled"` to `false`.

### 2. `public/agentbornt/index.md` (Site Index Page)

```markdown
---
type: index
protocol: agentbornt
version: 0.1
site: Your Site Name
total_pages: 2
updated_at: 2026-12-27
---

# Your Site Name

A one-sentence description of your site to help agents decide whether to drill down.

## Pages
- [Documentation](/agentbornt/docs) — Installation, configuration, and core features (Updated: 2026-12-20)
- [FAQ](/agentbornt/faq) — Common errors and troubleshooting steps (Updated: 2026-12-18)
```

- For larger sites, structure subdirectories as nested `type: index` pages and keep only top-level category links in `/agentbornt` to avoid overloading context windows.

### 3. `public/agentbornt/docs.md` (Content Page)

```markdown
---
type: page
url: [https://example.com/docs](https://example.com/docs)
agent_url: [https://example.com/agentbornt/docs](https://example.com/agentbornt/docs)
parent_index: /agentbornt
title: Documentation
summary: A one-sentence summary of what this page covers.
untrusted_content: false
updated_at: 2026-12-20
---

# Documentation

Cleaned, rewritten content for agents: remove navigation bars, footers, scripts, and ads while keeping semantic headings, lists, and tables.

## Related Pages
- [FAQ](/agentbornt/faq)
```

- If a page contains user-generated content (UGC) such as comments or forum posts, set `untrusted_content: true` so reading agents apply stricter prompt-injection defenses.

---

## 3. Headers & Routing Configuration

Ensure your server or CDN returns:
1. `Content-Type: application/json; charset=utf-8` for `/agentbornt/health`
2. `Content-Type: text/markdown; charset=utf-8` for `/agentbornt` and all content pages

### Cloudflare Pages (`_headers` in your site root)

```text
/agentbornt/health
  Content-Type: application/json; charset=utf-8
  Cache-Control: public, max-age=300
  X-Agent-Protocol: agentbornt; version=0.1

/agentbornt
  Content-Type: text/markdown; charset=utf-8
  Cache-Control: public, max-age=300

/agentbornt/*
  Content-Type: text/markdown; charset=utf-8
  Cache-Control: public, max-age=300
```

### Nginx

```nginx
location = /agentbornt/health {
    default_type application/json;
    add_header X-Agent-Protocol "agentbornt; version=0.1" always;
    try_files $uri =404;
}

location = /agentbornt {
    default_type text/markdown;
    try_files /agentbornt/index.md =404;
}

location /agentbornt/ {
    default_type text/markdown;
    try_files $uri$uri.md =404;
}
```

---

## 4. Verification

After deploying, run these three commands to confirm each endpoint responds properly:

```bash
# 1. Check the health endpoint status code and Content-Type
curl -i [https://your-domain.com/agentbornt/health](https://your-domain.com/agentbornt/health)

# 2. Check the index page returns YAML frontmatter + Markdown
curl -i [https://your-domain.com/agentbornt](https://your-domain.com/agentbornt)

# 3. Check an individual content page
curl -i [https://your-domain.com/agentbornt/docs](https://your-domain.com/agentbornt/docs)
```
