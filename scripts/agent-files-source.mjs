// What the package really exports, read from the source, for scripts/agent-files-check.mjs.
// Standard library only. It reads the TypeScript as text: export lists, matcher names and reason tables.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const read = (path) => readFileSync(path, 'utf8');

/** Names a module file exports: `export { a, type B, c as d } from`, `export const|function|class|type|interface x`. */
export function exportedNames(file) {
  const text = read(file);
  const names = new Set();
  for (const m of text.matchAll(/^export\s+(?:type\s+)?\{([^}]*)\}/gm)) {
    for (const part of m[1].split(',')) {
      const bare = part.replace(/\/\/.*$/gm, '').trim().replace(/^type\s+/, '');
      if (!bare) continue;
      const alias = bare.split(/\s+as\s+/);
      names.add(alias[alias.length - 1].trim());
    }
  }
  for (const m of text.matchAll(/^export\s+(?:declare\s+)?(?:async\s+)?(?:const|let|function\*?|class|type|interface|enum)\s+([A-Za-z_$][\w$]*)/gm)) {
    names.add(m[1]);
  }
  // `export * from './x.js'`: follow it, resolving .js to the .ts source.
  for (const m of text.matchAll(/^export\s+\*\s+from\s+['"]([^'"]+)['"]/gm)) {
    const target = resolve(dirname(file), m[1].replace(/\.js$/, '.ts'));
    if (existsSync(target)) for (const n of exportedNames(target)) names.add(n);
  }
  return names;
}

/** Module specifier -> exported names, from package.json `exports` (e.g. 'webmcp-parity', 'webmcp-parity/demo'). */
export function packageEntries(root) {
  const pkg = JSON.parse(read(join(root, 'package.json')));
  const map = typeof pkg.exports === 'string' ? { '.': pkg.exports } : pkg.exports ?? {};
  const entries = new Map();
  for (const [sub, target] of Object.entries(map)) {
    let path = typeof target === 'string' ? target : target.import ?? target.default ?? target.types;
    if (typeof path !== 'string' || !/\.(ts|mts|js|mjs)$/.test(path)) continue;
    // The published build lives in dist/ (scripts/build.mjs); read its TypeScript source in src/ instead.
    if (/^\.?\/?dist\//.test(path)) path = path.replace(/^\.?\/?dist\//, './src/').replace(/(\.d)?\.(m?js|ts)$/, '.ts');
    const spec = sub === '.' ? pkg.name : `${pkg.name}/${sub.replace(/^\.\//, '')}`;
    entries.set(spec, exportedNames(join(root, path)));
  }
  return { name: pkg.name, entries };
}

function walk(dir, out = []) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (/\.ts$/.test(e.name)) out.push(p);
  }
  return out;
}

/** The custom expect matchers: every `async toX(this: ExpectMatcherState` in src. */
export function matcherNames(root) {
  const names = new Set();
  for (const f of walk(join(root, 'src'))) {
    for (const m of read(f).matchAll(/async\s+(to[A-Z]\w*)\s*\(\s*this\s*:\s*ExpectMatcherState/g)) names.add(m[1]);
  }
  return names;
}

const STRING = String.raw`'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)"`;
const unquote = (m, i) => (m[i] ?? m[i + 1] ?? '').replace(/\\(.)/g, '$1');

/**
 * Every reason code with its severity and meaning, sorted: `<check>/<reason>` from each defineCheck's
 * `reasons` table, and the `setup/...` codes of checks that could not run (severity "blocked").
 */
export function reasonCodes(root) {
  const codes = new Map();
  for (const f of walk(join(root, 'src'))) {
    const text = read(f);
    for (const def of text.matchAll(/defineCheck\(\{\s*name:\s*'([a-z0-9-]+)'/g)) {
      const start = text.indexOf('reasons:', def.index);
      if (start === -1) continue;
      const end = text.indexOf('parseCase', start);
      const block = text.slice(start, end === -1 ? undefined : end);
      const entry = new RegExp(String.raw`'([a-z0-9-]+)':\s*\{\s*severity:\s*'(low|medium|high)',\s*says:\s*(?:${STRING})`, 'g');
      for (const r of block.matchAll(entry)) {
        codes.set(`${def[1]}/${r[1]}`, { severity: r[2], says: unquote(r, 3) });
      }
    }
    // Setup codes carry situation-specific words, so the table gives one shared meaning for them.
    for (const s of text.matchAll(/'(setup\/[a-z0-9-]+)'/g)) codes.set(s[1], { severity: 'blocked', says: '' });
  }
  return new Map([...codes].sort(([a], [b]) => a.localeCompare(b)));
}

/** The member names of `export type <name> = { … }` or `export interface <name> { … }` in `file`. */
export function typeMembers(file, typeName) {
  const text = read(file);
  const m = new RegExp(String.raw`export\s+(?:type\s+${typeName}(?:<[^>]*>)?\s*=|interface\s+${typeName}(?:<[^>]*>)?)\s*\{`).exec(text);
  if (!m) return new Set();
  const names = new Set();
  let depth = 1;
  let i = m.index + m[0].length;
  let lineStart = i;
  for (; i < text.length && depth > 0; i++) {
    const c = text[i];
    if (c === '{' || c === '(' || c === '[') depth++;
    else if (c === '}' || c === ')' || c === ']') depth--;
    else if (c === '\n') {
      if (depth === 1) {
        const line = text.slice(lineStart, i);
        const member = line.match(/^\s*(?:readonly\s+)?([A-Za-z_$][\w$]*)\??\s*[:(]/);
        if (member) names.add(member[1]);
      }
      lineStart = i + 1;
    }
  }
  return names;
}

/** Playwright's own expect matchers, from its installed types (empty when node_modules is missing). */
export function playwrightMatchers(root) {
  const file = join(root, 'node_modules', 'playwright', 'types', 'test.d.ts');
  if (!existsSync(file)) return new Set();
  return new Set([...read(file).matchAll(/^\s+(to[A-Z]\w*)\s*[<(]/gm)].map((m) => m[1]));
}

/** Everything the agent files may name, in one object. */
export function readSource(root) {
  const { name, entries } = packageEntries(root);
  const allExports = new Set([...entries.values()].flatMap((s) => [...s]));
  const codes = reasonCodes(root);
  const checkNames = new Set([...codes.keys()].map((c) => c.split('/')[0]));
  // Internal exports anywhere in the repo's TypeScript, for the contributor file only.
  const repoExports = new Set(
    ['src', 'patterns', 'tests'].filter((d) => existsSync(join(root, d))).flatMap((d) => walk(join(root, d))).flatMap((f) => [...exportedNames(f)]),
  );
  const core = (f) => join(root, 'src', 'core', f);
  // Members of the public types an agent writes code against: they may be named as code too.
  const members = new Set(
    [['types.ts', 'ToolCase'], ['types.ts', 'ParitySettings'], ['check.ts', 'CheckContext'], ['check.ts', 'CheckDefinition']]
      .filter(([f]) => existsSync(core(f)))
      .flatMap(([f, t]) => [...typeMembers(core(f), t)]),
  );
  const keysOf = (f, t) => (existsSync(core(f)) ? typeMembers(core(f), t) : new Set());
  return {
    name, entries, allExports, repoExports, matchers: matcherNames(root), codes, checkNames, members,
    caseKeys: keysOf('types.ts', 'ToolCase'), settingKeys: keysOf('types.ts', 'ParitySettings'),
    playwrightMatchers: playwrightMatchers(root),
  };
}
