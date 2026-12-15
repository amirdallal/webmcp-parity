// Helpers for the VitePress docs site (docs/.vitepress/config.mjs). Node standard library only.
//
// The docs stay plain GitHub markdown, the canonical form. The site reads the same files, so
// this file only does what GitHub does for free:
//   - one page per pattern folder, from patterns/<name>/README.md (nothing is committed under docs/patterns/);
//   - links to files that are not site pages (specs, fixtures, CI files) go to the file on GitHub;
//   - llms.txt is written at build time from the docs map and the pattern folders, never committed.
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, posix, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
export const REPO = 'https://github.com/amirdallal/webmcp-parity';
export const SITE = 'https://amirdallal.github.io/webmcp-parity/';
/** Folders under docs/ that stay on GitHub only: code the pages embed, maintainer notes, media. */
export const NOT_ON_SITE = ['examples/', 'maintainers/', 'media/'];

/** Each pattern folder with a README, as { name, title, summary, body }. Folders starting with _ are tooling. */
export function readPatterns() {
  const dir = join(ROOT, 'patterns');
  return readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !d.name.startsWith('_') && existsSync(join(dir, d.name, 'README.md')))
    .map((d) => {
      const text = readFileSync(join(dir, d.name, 'README.md'), 'utf8').replace(/\r\n/g, '\n');
      const fm = text.match(/^---\n([\s\S]*?)\n---\n/);
      const meta = {};
      for (const line of fm ? fm[1].split('\n') : []) {
        const kv = line.match(/^(\w+):\s*(.*)$/);
        if (kv) meta[kv[1]] = kv[2].trim();
      }
      return { name: d.name, title: meta.title ?? d.name, summary: meta.summary ?? '', body: fm ? text.slice(fm[0].length) : text };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

const PATTERN_NAMES = new Set(readPatterns().map((p) => p.name));

/** The repo path of the file a site page was built from. Pattern pages come from patterns/<name>/README.md. */
function sourceOf(relativePath) {
  const m = relativePath.match(/^patterns\/([^/]+)\.md$/);
  return m && PATTERN_NAMES.has(m[1]) ? `patterns/${m[1]}/README.md` : `docs/${relativePath}`;
}

/** The site page (path relative to docs/) for a repo path, or null when the target is not a site page. */
function pageOf(repoPath) {
  const pattern = repoPath.match(/^patterns\/([^/]+)\/?(README\.md)?$/);
  if (pattern && PATTERN_NAMES.has(pattern[1])) return `patterns/${pattern[1]}.md`;
  if (!repoPath.startsWith('docs/') || !repoPath.endsWith('.md')) return null;
  const inDocs = repoPath.slice('docs/'.length);
  return NOT_ON_SITE.some((f) => inDocs.startsWith(f)) ? null : inDocs;
}

/**
 * Rewrites one relative link (or image source) from a page. Absolute URLs, site-root paths and #anchors are left
 * alone. A link to a file that does not exist throws, so the docs build fails on it: VitePress itself checks only
 * links between pages, and this turns every other relative link into an external one.
 */
export function rewriteLink(href, relativePath, { image = false } = {}) {
  if (!href || /^([a-z][a-z0-9+.-]*:|\/|#)/i.test(href)) return href;
  const cut = href.search(/[?#]/);
  const path = cut < 0 ? href : href.slice(0, cut);
  const suffix = cut < 0 ? '' : href.slice(cut);
  let decoded;
  try { decoded = decodeURI(path); } catch { throw new Error(`${relativePath}: link "${href}" is not a valid URL`); }
  const repoPath = posix.normalize(posix.join(posix.dirname(sourceOf(relativePath)), decoded)).replace(/\/$/, '');
  if (repoPath.startsWith('..')) throw new Error(`${relativePath}: link "${href}" points outside the repo`);
  const page = image ? null : pageOf(repoPath);
  if (page) return posix.relative(posix.dirname(relativePath), page) + suffix;
  const onDisk = join(ROOT, repoPath);
  if (!existsSync(onDisk)) throw new Error(`${relativePath}: link "${href}" points at ${repoPath}, which does not exist`);
  if (image && repoPath.startsWith('docs/')) return href; // Vite bundles images that sit inside docs/
  const kind = image ? 'raw' : statSync(onDisk).isDirectory() ? 'tree' : 'blob';
  const target = repoPath === '.' ? REPO : `${REPO}/${kind}/main/${encodeURI(repoPath)}`;
  return target + suffix;
}

/** markdown-it plugin: run rewriteLink on every Markdown link and image before VitePress renders it. */
export function linksToGitHub(md) {
  md.core.ruler.push('webmcp-parity-links', (state) => {
    const relativePath = state.env?.relativePath;
    if (!relativePath) return;
    for (const block of state.tokens) {
      for (const token of block.children ?? []) {
        const attr = token.type === 'link_open' ? 'href' : token.type === 'image' ? 'src' : null;
        if (!attr) continue;
        const value = token.attrGet(attr);
        const next = rewriteLink(value, relativePath, { image: attr === 'src' });
        if (next !== value) token.attrSet(attr, next);
      }
    }
  });
}

/** Writes llms.txt into the built site: H1, a one-paragraph summary, then each docs page and each pattern. */
export function writeLlmsTxt(outDir, sidebar, description) {
  const url = (link) => SITE + link.replace(/^\//, '');
  const lines = ['# webmcp-parity', '', `> ${description}`, ''];
  for (const group of sidebar) {
    lines.push(`## ${group.text}`, '');
    for (const item of group.items) {
      const summary = item.summary ? `: ${item.summary}` : '';
      lines.push(`- [${item.text}](${url(item.link)})${summary}`);
    }
    lines.push('');
  }
  writeFileSync(join(outDir, 'llms.txt'), lines.join('\n'));
}
