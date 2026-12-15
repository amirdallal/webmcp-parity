// Sources the WebMCP watcher reads, and one parser per source.
// Fetched text is data: parsers only pull heading text, ids and version numbers out of it with regular
// expressions. Nothing in it is executed, and links in the report are built from fixed base URLs.

const CHROME_URL = 'https://developer.chrome.com/docs/ai/webmcp/updates';
const PW_NOTES_URL = 'https://playwright.dev/docs/release-notes';
const PW_API_URL = 'https://playwright.dev/docs/api/class-webmcp';
const SPEC_REPO = 'https://github.com/webmachinelearning/webmcp';
const FIREFOX_META_BUG = 2018306;

/** Plain, printable text: no tags, no control or bidi characters, one line, at most 200 characters. */
export function cleanText(s) {
  return String(s)
    .replace(/<[^>]*>/g, ' ')
    .replace(/&#(\d+);/g, (_, n) => safeChar(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => safeChar(parseInt(n, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁦-⁩﻿]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200);
}

function safeChar(code) {
  return Number.isInteger(code) && code >= 32 && code <= 0x10ffff ? String.fromCodePoint(code) : ' ';
}

/** An id that is safe to put after a fixed URL's "#". Anything else is dropped. */
export function safeId(id) {
  return /^[A-Za-z0-9_-]{1,100}$/.test(id ?? '') ? id : '';
}

/** Every <h2>/<h3> in order, with its id (quoted or not, as minified pages write it) and its text. */
function headings(html, levels = '23') {
  const re = new RegExp(`<h([${levels}])\\b([^>]*)>([\\s\\S]*?)</h\\1>`, 'g');
  return [...html.matchAll(re)].map((m) => {
    const id = (m[2].match(/\bid=(?:"([^"]*)"|'([^']*)'|([^\s>]+))/) || []).slice(1).find((x) => x !== undefined);
    return { level: Number(m[1]), id: safeId(id), text: cleanText(m[3]), index: m.index, end: m.index + m[0].length };
  });
}

function parseChrome(html) {
  const items = {};
  let version = null;
  for (const h of headings(html)) {
    if (h.level === 2) {
      const v = h.id.match(/^chrome-(\d{3,4})$/);
      version = v ? v[1] : null;
      if (version) items[h.id] = { t: `Chrome ${version}` };
    } else if (version && h.id) {
      items[`chrome-${version}#${h.id}`] = { t: h.text };
    }
  }
  return items;
}

function parsePlaywrightNotes(html) {
  const items = {};
  const hs = headings(html, '2');
  hs.forEach((h, i) => {
    const v = h.id.match(/^version-(\d{2,5})$/);
    if (!v) return;
    const section = html.slice(h.end, hs[i + 1]?.index ?? html.length);
    const chromium = section.match(/>\s*Chromium (\d+(?:\.\d+){1,3})\s*</);
    const firefox = section.match(/>\s*(?:Mozilla )?Firefox (\d+(?:\.\d+){0,3})\s*</);
    const v2 = [chromium && `Chromium ${chromium[1]}`, firefox && `Firefox ${firefox[1]}`].filter(Boolean);
    items[h.id] = { t: cleanText(h.text), v: v2.join(', ') };
  });
  return items;
}

function parsePlaywrightApi(html) {
  const items = {};
  const hs = headings(html, '3');
  hs.forEach((h, i) => {
    if (!/^web-mcp-/.test(h.id)) return;
    const section = html.slice(h.end, hs[i + 1]?.index ?? html.length);
    const added = section.match(/Added in: v(\d+\.\d+)/);
    items[h.id] = { t: h.text, v: added ? `Added in v${added[1]}` : '' };
    for (const f of section.matchAll(/<p><code>([A-Za-z_][A-Za-z0-9_]{0,60})<\/code>/g)) {
      items[`${h.id}:${f[1]}`] = { t: `${h.text}: ${f[1]}` };
    }
  });
  return items;
}

function parseSpecCommits(xml) {
  const items = {};
  for (const e of xml.split('<entry>').slice(1)) {
    const sha = (e.match(/<id>[^<]*Commit\/([0-9a-f]{40})<\/id>/) || [])[1];
    const title = (e.match(/<title>([\s\S]*?)<\/title>/) || [])[1];
    if (sha && title !== undefined) items[sha] = { t: cleanText(title) };
  }
  return items;
}

function parseImplementationStatus(md) {
  const items = {};
  for (const m of md.matchAll(/^# (.+)$/gm)) {
    const text = cleanText(m[1]);
    const key = text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    if (key) items[key] = { t: text };
  }
  return items;
}

function parseFirefoxBugs(json) {
  const items = {};
  for (const b of JSON.parse(json).bugs ?? []) {
    if (!Number.isInteger(b.id)) continue;
    const status = [b.status, b.resolution, b.target_milestone !== '---' && b.target_milestone]
      .filter(Boolean)
      .map(cleanText);
    items[String(b.id)] = { t: cleanText(b.summary ?? ''), v: status.join(' ') };
  }
  return items;
}

/**
 * kind "action": something new means the maintainer must look (exit 10).
 * kind "info": printed, never changes the exit code (spec work ships in browsers later).
 * window: the source only shows its latest entries, so keys that drop off are not "removed".
 * canary: a key that has been on the page for months; if it vanishes, the parser is probably broken.
 */
export const SOURCES = [
  {
    key: 'chrome',
    kind: 'action',
    url: CHROME_URL,
    fixture: 'chrome-updates.html',
    canary: 'chrome-152',
    parse: parseChrome,
    link: (k) => `${CHROME_URL}#${safeId(k.split('#')[1] ?? k)}`,
    line: (k, it) => (k.includes('#') ? `Chrome ${k.slice(7, k.indexOf('#'))}: ${it.t}` : `${it.t}: new version section`),
  },
  {
    key: 'playwright-notes',
    kind: 'action',
    url: PW_NOTES_URL,
    fixture: 'playwright-release-notes.html',
    canary: 'version-164',
    parse: parsePlaywrightNotes,
    link: (k) => `${PW_NOTES_URL}#${safeId(k)}`,
    line: (k, it) => `Playwright ${it.t.replace(/^Version /, '')}: ${it.v ? `bundles ${it.v}` : 'new release'}`,
  },
  {
    key: 'playwright-api',
    kind: 'action',
    url: PW_API_URL,
    fixture: 'playwright-class-webmcp.html',
    canary: 'web-mcp-tools',
    parse: parsePlaywrightApi,
    link: (k) => `${PW_API_URL}#${safeId(k.split(':')[0])}`,
    line: (k, it) => (k.includes(':') ? `Playwright API: ${it.t}` : `Playwright API: method ${it.t}${it.v ? ` (${it.v})` : ''}`),
  },
  {
    key: 'spec-commits',
    kind: 'info',
    window: true,
    url: `${SPEC_REPO}/commits/main.atom`,
    fixture: 'spec-commits.atom',
    parse: parseSpecCommits,
    link: (k) => `${SPEC_REPO}/commit/${/^[0-9a-f]{40}$/.test(k) ? k : ''}`,
    line: (k, it) => `Spec: ${it.t}`,
  },
  {
    key: 'implementation-status',
    kind: 'info',
    url: 'https://raw.githubusercontent.com/webmachinelearning/webmcp/main/implementation-status.md',
    fixture: 'implementation-status.md',
    canary: 'chrome',
    parse: parseImplementationStatus,
    link: () => `${SPEC_REPO}/blob/main/implementation-status.md`,
    line: (k, it) => `Implementation status: ${it.t}`,
  },
  {
    key: 'firefox',
    kind: 'action',
    url: `https://bugzilla.mozilla.org/rest/bug?blocks=${FIREFOX_META_BUG}&include_fields=id,summary,status,resolution,target_milestone`,
    fixture: 'firefox-bugs.json',
    canary: '2018320',
    parse: parseFirefoxBugs,
    link: (k) => `https://bugzilla.mozilla.org/show_bug.cgi?id=${/^\d+$/.test(k) ? k : ''}`,
    line: (k, it) => `Firefox: bug ${k} "${it.t}" (${it.v})`,
  },
];
