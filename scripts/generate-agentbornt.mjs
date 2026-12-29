#!/usr/bin/env node

import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

/**
 * Parse CLI arguments and environment variables into configuration.
 */
function parseConfig(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith('--')) {
      const key = arg.slice(2);
      const next = argv[i + 1];
      if (next !== undefined && !next.startsWith('--')) {
        args[key] = next;
        i++;
      } else {
        args[key] = 'true';
      }
    }
  }

  const rawBasePath = args['base-path'] ?? process.env.AGENTBORNT_BASE_PATH ?? '/agentbornt';
  const basePath = '/' + rawBasePath.replace(/^\/+|\/+$/g, '');

  const rawSiteUrl = args['site-url'] ?? process.env.AGENTBORNT_SITE_URL ?? '';
  const siteUrl = rawSiteUrl.replace(/\/+$/g, '');

  return {
    input: path.resolve(args.input ?? process.env.AGENTBORNT_INPUT ?? './docs'),
    output: path.resolve(args.output ?? process.env.AGENTBORNT_OUTPUT ?? './public/agentbornt'),
    siteUrl,
    siteName: args['site-name'] ?? process.env.AGENTBORNT_SITE_NAME ?? 'Documentation',
    basePath,
    llmApiKey: process.env.AGENTBORNT_LLM_API_KEY ?? '',
    llmBaseUrl: (process.env.AGENTBORNT_LLM_BASE_URL ?? '').replace(/\/+$/g, ''),
    llmModel: process.env.AGENTBORNT_LLM_MODEL ?? 'gpt-4o-mini',
  };
}

/**
 * Recursively collect all .md and .mdx files in a directory.
 */
async function collectMarkdownFiles(dir, rootDir = dir) {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const files = [];

  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await collectMarkdownFiles(fullPath, rootDir)));
    } else if (entry.isFile() && /\.(md|mdx)$/i.test(entry.name)) {
      files.push({
        fullPath,
        relPath: path.relative(rootDir, fullPath).split(path.sep).join('/'),
      });
    }
  }

  return files.sort((a, b) => a.relPath.localeCompare(b.relPath));
}

/**
 * Parse simple YAML frontmatter from a Markdown/MDX string.
 */
function parseFrontmatter(content) {
  const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!match) {
    return { data: {}, body: content };
  }

  const rawYaml = match[1];
  const body = match[2];
  const data = {};

  for (const line of rawYaml.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const colonIdx = trimmed.indexOf(':');
    if (colonIdx === -1) continue;

    const key = trimmed.slice(0, colonIdx).trim();
    let val = trimmed.slice(colonIdx + 1).trim();

    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    } else if (val === 'true') {
      val = true;
    } else if (val === 'false') {
      val = false;
    }

    data[key] = val;
  }

  return { data, body };
}

/**
 * Strip MDX import/export statements and trivial HTML/JSX wrapper tags
 * while preserving fenced code blocks.
 */
function cleanMdxBody(body) {
  const lines = body.split(/\r?\n/);
  const outLines = [];
  let inCodeBlock = false;
  let fenceChar = '';

  for (const line of lines) {
    const fenceMatch = line.match(/^\s*(`{3,}|~{3,})/);
    if (fenceMatch) {
      const marker = fenceMatch[1][0];
      if (!inCodeBlock) {
        inCodeBlock = true;
        fenceChar = marker;
      } else if (marker === fenceChar) {
        inCodeBlock = false;
        fenceChar = '';
      }
      outLines.push(line);
      continue;
    }

    if (inCodeBlock) {
      outLines.push(line);
      continue;
    }

    // Strip top-level MDX import/export statements
    if (/^\s*(import|export)\s+/.test(line)) {
      continue;
    }

    // Strip self-closing JSX/HTML tags on their own or inline (e.g. <Component />, <br />)
    let cleaned = line.replace(/<[A-Za-z][A-Za-z0-9._-]*(\s+[^>]*)?\s*\/>/g, '');

    // Strip trivial HTML/JSX wrapper opening/closing tags, keeping inner text
    cleaned = cleaned.replace(
      /<\/?(?:div|span|section|main|article|header|footer|aside|nav|figure|figcaption|details|summary|[A-Z][A-Za-z0-9._-]*)(?:\s+[^>]*)?>/g,
      ''
    );

    outLines.push(cleaned);
  }

  return outLines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

/**
 * Extract fallback title from first H1 heading or filename.
 */
function extractTitle(frontmatterTitle, body, relPath) {
  if (typeof frontmatterTitle === 'string' && frontmatterTitle.trim()) {
    return frontmatterTitle.trim();
  }
  const h1Match = body.match(/^#\s+(.+)$/m);
  if (h1Match) {
    return h1Match[1].trim();
  }
  const base = path.basename(relPath, path.extname(relPath));
  return base.replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

/**
 * Extract fallback summary from first non-heading, non-empty paragraph (~160 chars).
 */
function extractFallbackSummary(frontmatterSummary, body) {
  if (typeof frontmatterSummary === 'string' && frontmatterSummary.trim()) {
    return frontmatterSummary.trim().replace(/\s+/g, ' ');
  }

  const blocks = body.split(/\n\s*\n/);
  for (const block of blocks) {
    const trimmed = block.trim();
    if (!trimmed) continue;
    if (trimmed.startsWith('#')) continue;
    if (trimmed.startsWith('```') || trimmed.startsWith('~~~')) continue;
    if (trimmed.startsWith('---') || trimmed.startsWith('***')) continue;

    const singleLine = trimmed
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/[`*_~]/g, '')
      .replace(/\s+/g, ' ')
      .trim();

    if (!singleLine) continue;
    if (singleLine.length <= 160) return singleLine;
    return singleLine.slice(0, 157).trimEnd() + '...';
  }

  return 'Documentation page.';
}

/**
 * Escape a string for safe single-line YAML value output.
 */
function yamlString(value) {
  const str = String(value ?? '').replace(/\r?\n/g, ' ').trim();
  return JSON.stringify(str);
}

/**
 * Format an ISO-8601 UTC timestamp without milliseconds.
 */
function toIsoUtc(dateInput) {
  const d = dateInput ? new Date(dateInput) : new Date();
  if (Number.isNaN(d.getTime())) {
    return new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
  }
  return d.toISOString().replace(/\.\d{3}Z$/, 'Z');
}

/**
 * Optionally generate a concise one-line summary via an OpenAI-compatible endpoint.
 */
async function generateLlmSummary(config, title, body, fallbackSummary, cache, contentHash) {
  if (!config.llmApiKey || !config.llmBaseUrl) {
    return fallbackSummary;
  }

  const cached = cache[contentHash];
  if (cached && typeof cached === 'string') {
    return cached;
  }

  try {
    const endpoint = `${config.llmBaseUrl}/chat/completions`;
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.llmApiKey}`,
      },
      body: JSON.stringify({
        model: config.llmModel,
        temperature: 0.2,
        max_tokens: 80,
        messages: [
          {
            role: 'system',
            content:
              'You summarize technical documentation into a single concise one-line summary (max 140 characters). Output only the summary text.',
          },
          {
            role: 'user',
            content: `Title: ${title}\n\nContent:\n${body.slice(0, 3000)}`,
          },
        ],
      }),
    });

    if (!response.ok) {
      return fallbackSummary;
    }

    const json = await response.json();
    const summary = json?.choices?.[0]?.message?.content?.trim().replace(/\s+/g, ' ');
    if (summary) {
      cache[contentHash] = summary;
      return summary;
    }
  } catch {
    // Fall back to deterministic summary on any network or API error
  }

  return fallbackSummary;
}

/**
 * Main generator entry point.
 */
async function main() {
  const config = parseConfig(process.argv.slice(2));
  const nowIso = toIsoUtc();

  await fs.mkdir(config.output, { recursive: true });

  const cachePath = path.join(config.output, '.agentbornt-cache.json');
  let cache = {};
  if (config.llmApiKey && config.llmBaseUrl) {
    try {
      const rawCache = await fs.readFile(cachePath, 'utf8');
      cache = JSON.parse(rawCache);
    } catch {
      cache = {};
    }
  }

  const sourceFiles = await collectMarkdownFiles(config.input);
  const pages = [];

  for (const file of sourceFiles) {
    const raw = await fs.readFile(file.fullPath, 'utf8');
    const stat = await fs.stat(file.fullPath);
    const { data, body } = parseFrontmatter(raw);
    const cleanedBody = cleanMdxBody(body);

    const relNoExt = file.relPath.replace(/\.(md|mdx)$/i, '');
    const outRelPath = `${relNoExt}.md`;
    const outFullPath = path.join(config.output, outRelPath);

    const title = extractTitle(data.title, cleanedBody, file.relPath);
    const fallbackSummary = extractFallbackSummary(data.summary ?? data.description, cleanedBody);
    const contentHash = crypto.createHash('sha256').update(cleanedBody).digest('hex');

    const summary = await generateLlmSummary(
      config,
      title,
      cleanedBody,
      fallbackSummary,
      cache,
      contentHash
    );

    const updatedAt = toIsoUtc(data.updated_at ?? data.date ?? stat.mtime);
    const untrustedContent = data.untrusted_content === true;

    const webPath = relNoExt === 'index' ? '/' : `/${relNoExt.replace(/\/index$/, '')}`;
    const canonicalUrl = config.siteUrl ? `${config.siteUrl}${webPath}` : webPath;
    const agentUrl = `${config.basePath}/${outRelPath}`;

    const frontmatter = [
      '---',
      'type: page',
      `url: ${yamlString(canonicalUrl)}`,
      `agent_url: ${yamlString(agentUrl)}`,
      `parent_index: ${yamlString(config.basePath)}`,
      `title: ${yamlString(title)}`,
      `summary: ${yamlString(summary)}`,
      `untrusted_content: ${untrustedContent}`,
      `updated_at: ${yamlString(updatedAt)}`,
      '---',
      '',
    ].join('\n');

    await fs.mkdir(path.dirname(outFullPath), { recursive: true });
    await fs.writeFile(outFullPath, `${frontmatter}${cleanedBody}\n`, 'utf8');

    const dirGroup = path.dirname(outRelPath) === '.' ? '' : path.dirname(outRelPath);
    pages.push({
      title,
      summary,
      agentUrl,
      outRelPath,
      dirGroup,
      updatedAt,
    });
  }

  if (config.llmApiKey && config.llmBaseUrl) {
    await fs.writeFile(cachePath, JSON.stringify(cache, null, 2) + '\n', 'utf8');
  }

  // Write health (no extension, JSON)
  const health = {
    enabled: true,
    protocol: 'agentbornt',
    version: '0.1',
    index_url: config.basePath,
    format: 'markdown+yaml',
    updated_at: nowIso,
  };
  await fs.writeFile(path.join(config.output, 'health'), JSON.stringify(health, null, 2) + '\n', 'utf8');

  // Group pages by subdirectory for index.md
  const groups = new Map();
  for (const page of pages) {
    const key = page.dirGroup || 'root';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(page);
  }

  const indexLines = [
    '---',
    'type: index',
    'protocol: agentbornt',
    'version: "0.1"',
    `site: ${yamlString(config.siteName)}`,
    `total_pages: ${pages.length}`,
    `updated_at: ${yamlString(nowIso)}`,
    '---',
    '',
    `# ${config.siteName} — Agent Index`,
    '',
  ];

  for (const [group, groupPages] of groups.entries()) {
    if (group !== 'root') {
      indexLines.push(`## ${group}`, '');
    } else if (groups.size > 1) {
      indexLines.push('## General', '');
    }

    for (const p of groupPages) {
      const dateShort = p.updatedAt.slice(0, 10);
      indexLines.push(`- [${p.title}](${p.agentUrl}) — ${p.summary} *(updated ${dateShort})*`);
    }
    indexLines.push('');
  }

  await fs.writeFile(path.join(config.output, 'index.md'), indexLines.join('\n'), 'utf8');

  console.log(
    `Generated agentbornt v0.1 output in ${config.output} (${pages.length} pages, health, index.md)`
  );
}

main().catch((err) => {
  console.error('Error generating agentbornt output:', err);
  process.exit(1);
});
