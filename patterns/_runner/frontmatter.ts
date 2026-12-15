// Reads a pattern README's front matter and validates it against schema.json (unknown keys fail).
// The front matter is a small YAML subset on purpose: `key: value` and `key: [a, b]`, one per line.
import { readFileSync } from 'node:fs';

export type FrontMatter = {
  title: string;
  summary: string;
  check: string;
  surface: 'imperative' | 'declarative';
  expect: string;
  also_passes?: string[];
  upstream?: string;
  start_cookies?: string[];
};

type PropSchema = { type: string; minLength?: number; maxLength?: number; pattern?: string; enum?: string[]; items?: PropSchema };
type Schema = { required: string[]; additionalProperties: boolean; properties: Record<string, PropSchema> };

const schema = JSON.parse(readFileSync(new URL('./schema.json', import.meta.url), 'utf8')) as Schema;

const unquote = (s: string) => s.trim().replace(/^(['"])(.*)\1$/, '$2');

/** Splits a README into its front matter (as raw key/values) and its body. */
export function splitFrontMatter(text: string): { data: Record<string, unknown>; body: string } {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(text);
  if (!m) throw new Error('README.md must start with front matter between two `---` lines.');
  const data: Record<string, unknown> = {};
  for (const [n, line] of m[1]!.split(/\r?\n/).entries()) {
    if (line.trim() === '' || line.trim().startsWith('#')) continue;
    const kv = /^([A-Za-z_][\w-]*):\s*(.*)$/.exec(line);
    if (!kv) throw new Error(`front matter line ${n + 1} is not \`key: value\`: ${JSON.stringify(line)}`);
    const [, key, raw] = kv as unknown as [string, string, string];
    if (key in data) throw new Error(`front matter key \`${key}\` appears twice.`);
    const list = /^\[(.*)\]$/.exec(raw.trim());
    data[key] = list ? list[1]!.split(',').map(unquote).filter((s) => s !== '') : unquote(raw);
  }
  return { data, body: m[2]! };
}

function checkValue(key: string, value: unknown, s: PropSchema): string[] {
  if (s.type === 'array') {
    if (!Array.isArray(value)) return [`\`${key}\` must be a list like [a, b].`];
    return value.flatMap((v, i) => checkValue(`${key}[${i}]`, v, s.items!));
  }
  if (typeof value !== 'string') return [`\`${key}\` must be text.`];
  const errs: string[] = [];
  if (s.minLength !== undefined && value.length < s.minLength) errs.push(`\`${key}\` must not be empty.`);
  if (s.maxLength !== undefined && value.length > s.maxLength) errs.push(`\`${key}\` is ${value.length} characters; the limit is ${s.maxLength}.`);
  if (s.pattern && !new RegExp(s.pattern).test(value)) errs.push(`\`${key}\` (${JSON.stringify(value)}) must match ${s.pattern}.`);
  if (s.enum && !s.enum.includes(value)) errs.push(`\`${key}\` must be one of: ${s.enum.join(', ')}.`);
  return errs;
}

/** Validates raw front matter against schema.json. Returns the typed value or throws listing every problem. */
export function validateFrontMatter(data: Record<string, unknown>): FrontMatter {
  const errs: string[] = [];
  for (const key of Object.keys(data)) {
    if (!(key in schema.properties)) {
      errs.push(`unknown key \`${key}\`. Allowed: ${Object.keys(schema.properties).join(', ')} (id, severity, browsers and since are derived).`);
    }
  }
  for (const key of schema.required) if (!(key in data)) errs.push(`missing required key \`${key}\`.`);
  for (const [key, value] of Object.entries(data)) {
    const s = schema.properties[key];
    if (s) errs.push(...checkValue(key, value, s));
  }
  if (errs.length) throw new Error(`Invalid front matter:\n- ${errs.join('\n- ')}`);
  return data as FrontMatter;
}
