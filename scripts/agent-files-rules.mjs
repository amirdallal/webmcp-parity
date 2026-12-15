// Code-level rules for scripts/agent-files-check.mjs: default imports, matchers called on expect(), and the
// keys written inside defineToolCase({ … }) and webmcpParity: { … }. Standard library only.

/** The top-level keys of the object literal whose `{` is at `open` in `code` (shorthand keys included). */
export function topLevelKeys(code, open) {
  const keys = [];
  let depth = 0;
  let quote = null;
  let token = '';
  for (let i = open; i < code.length; i++) {
    const c = code[i];
    if (quote) {
      if (c === '\\') i++;
      else if (c === quote) quote = null;
      continue;
    }
    if (c === "'" || c === '"' || c === '`') { quote = c; continue; }
    if (c === '{' || c === '(' || c === '[') { depth++; token = ''; continue; }
    if (c === '}' || c === ')' || c === ']') {
      if (depth === 1 && /^[A-Za-z_$][\w$]*$/.test(token.trim())) keys.push(token.trim());
      depth--;
      if (depth === 0) break;
      token = '';
      continue;
    }
    if (depth !== 1) continue;
    if (c === ':') { if (/^[A-Za-z_$][\w$]*$/.test(token.trim())) keys.push(token.trim()); token = '\0'; continue; }
    if (c === ',') { if (token !== '\0' && /^[A-Za-z_$][\w$]*$/.test(token.trim())) keys.push(token.trim()); token = ''; continue; }
    if (token !== '\0') token += c;
  }
  return keys;
}

const DEFAULT_IMPORT = /import\s+([A-Za-z_$][\w$]*)\s*(?:,\s*\{[^}]*\})?\s*from\s*['"]([^'"]+)['"]/g;
const EXPECT_CALL = /expect\((?:[^()]|\([^()]*\))*\)\s*(?:\.not\s*)?\.(to[A-Z]\w*)\s*\(/g;
const OBJECTS = [
  { re: /defineToolCase\(\s*\{/g, keys: 'caseKeys', what: 'a case (ToolCase)' },
  { re: /webmcpParity\s*:\s*\{/g, keys: 'settingKeys', what: 'the settings (ParitySettings)' },
];

/** Problems in one code span `{ text, at }`. `say(index, message)` records one. */
export function checkCode(span, src, say) {
  for (const m of span.text.matchAll(DEFAULT_IMPORT)) {
    const names = src.entries.get(m[2]);
    if (m[2].startsWith(src.name) && names && !names.has('default')) {
      say(span.at + m.index, `'${m[2]}' has no default export: import { … } from '${m[2]}'`);
    }
  }
  for (const m of span.text.matchAll(EXPECT_CALL)) {
    const n = m[1];
    if (src.matchers.has(n) || src.playwrightMatchers.has(n) || src.playwrightMatchers.size === 0) continue;
    say(span.at + m.index, `matcher \`${n}\` is neither one of this package's (${[...src.matchers].join(', ')}) nor Playwright's`);
  }
  for (const { re, keys, what } of OBJECTS) {
    if (!src[keys]?.size) continue;
    for (const m of span.text.matchAll(re)) {
      for (const k of topLevelKeys(span.text, m.index + m[0].length - 1)) {
        if (!src[keys].has(k)) say(span.at + m.index, `\`${k}\` is not a field of ${what} (fields: ${[...src[keys]].join(', ')})`);
      }
    }
  }
}
