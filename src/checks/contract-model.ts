// The contract snapshot: what is saved, how it is ordered, and how two snapshots differ.
// Pure functions, no browser. Tool text comes from the page under test and is untrusted (D-005):
// it is stored and compared, and printed only JSON-quoted (control characters escaped), never acted on.
import { compareText, safeText } from '../core/text.js';

/** The hints an agent reads to judge a call. Only the keys the page set are kept. */
export type ContractAnnotations = { readOnly?: boolean; untrustedContent?: boolean; consequential?: boolean };

/** One tool's contract: what an agent reads before it calls the tool. */
export type ToolContract = { name: string; description: string; inputSchema: unknown; annotations: ContractAnnotations };

/** A saved snapshot. `webmcpParityContracts` is the file format version. */
export type ContractSnapshot = { webmcpParityContracts: 1; tools: ToolContract[] };

export type ContractChangeKind = 'tool-removed' | 'schema-changed' | 'annotations-changed' | 'description-changed' | 'tool-added';

/** One difference between the saved snapshot and the page, ready to print. */
export type ContractChange = { kind: ContractChangeKind; tool: string; lines: string[] };

/** Most severe first: the verdict's code is the first kind present. */
export const CHANGE_ORDER: readonly ContractChangeKind[] = ['tool-removed', 'schema-changed', 'annotations-changed', 'description-changed', 'tool-added'];

const ANNOTATION_KEYS = ['consequential', 'readOnly', 'untrustedContent'] as const;
/** JSON Schema keywords whose arrays are sets: their order means nothing, so it is sorted away. */
const SET_KEYWORDS = new Set(['required', 'type']);
/** Keywords whose value is a subschema (or, for draft-07 `items`, a list of them). */
const SCHEMA_ONE = new Set(['items', 'additionalItems', 'additionalProperties', 'not', 'if', 'then', 'else', 'contains', 'propertyNames', 'unevaluatedItems', 'unevaluatedProperties', 'contentSchema']);
/** Keywords whose value is a list of subschemas. */
const SCHEMA_LIST = new Set(['allOf', 'anyOf', 'oneOf', 'prefixItems']);
/** Keywords whose value maps names to subschemas, so a property named `const` or `type` is still a schema. */
const SCHEMA_MAP = new Set(['properties', 'patternProperties', '$defs', 'definitions', 'dependentSchemas', 'dependencies']);
const MAX_SHOWN = 160;
const MAX_LINES_PER_TOOL = 12;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const canonical = (v: unknown) => JSON.stringify(v);
const sortedEntries = (v: Record<string, unknown>, map: (value: unknown, key: string) => unknown) =>
  Object.fromEntries(
    Object.keys(v)
      .sort(compareText)
      .map((k) => [k, map(v[k], k)]),
  );

/** Literal data (`const`, `enum`, `default`, `examples`, any keyword not known to hold a schema): keys sorted, array order kept. */
function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys);
  return isRecord(value) ? sortedEntries(value, sortKeys) : value;
}

/**
 * A schema with object keys sorted at every depth. Only at a schema node are `required` and `type` sorted
 * (they are sets there); subschemas are walked by keyword, and every other value is literal data whose
 * array order is kept, so `const: { type: ['A', 'B'] }` and `['B', 'A']` stay different.
 */
export function normaliseSchema(value: unknown): unknown {
  if (!isRecord(value)) return sortKeys(value);
  return sortedEntries(value, (v, k) => {
    if (SET_KEYWORDS.has(k) && Array.isArray(v) && v.every((x) => typeof x === 'string')) return [...v].sort(compareText);
    if (SCHEMA_ONE.has(k)) return Array.isArray(v) ? v.map(normaliseSchema) : normaliseSchema(v);
    if (SCHEMA_LIST.has(k) && Array.isArray(v)) return v.map(normaliseSchema);
    if (SCHEMA_MAP.has(k) && isRecord(v)) return sortedEntries(v, normaliseSchema);
    return sortKeys(v);
  });
}

function normaliseAnnotations(value: unknown): ContractAnnotations {
  const out: ContractAnnotations = {};
  if (!isRecord(value)) return out;
  for (const k of ANNOTATION_KEYS) if (typeof value[k] === 'boolean') out[k] = value[k] as boolean;
  return out;
}

type ListedTool = { name: string; description?: string; inputSchema?: unknown; annotations?: unknown };

/** Builds a snapshot: name, description, input schema and annotations, ordered by name, then by content. */
export function toSnapshot(tools: ReadonlyArray<ListedTool>): ContractSnapshot {
  const contracts: ToolContract[] = tools.map((t) => ({
    name: t.name,
    description: t.description ?? '',
    inputSchema: t.inputSchema === undefined ? null : normaliseSchema(t.inputSchema),
    annotations: normaliseAnnotations(t.annotations),
  }));
  contracts.sort((a, b) => compareText(a.name, b.name) || compareText(canonical(a), canonical(b)));
  return { webmcpParityContracts: 1, tools: contracts };
}

/** The file text: two-space JSON, one trailing newline. */
export function serialiseSnapshot(snapshot: ContractSnapshot): string {
  return `${JSON.stringify(snapshot, null, 2)}\n`;
}

/** Reads a snapshot file's text. Throws an Error that names the problem; the caller adds the file and the fix. */
export function parseSnapshot(text: string): ContractSnapshot {
  if (/^(<{7}|={7}|>{7})( |$)/m.test(text)) throw new Error('it holds git merge-conflict markers.');
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (err) {
    throw new Error(`it is not valid JSON (${(err as Error).message}).`);
  }
  if (!isRecord(data) || !Array.isArray(data.tools)) throw new Error('it is not a webmcp-parity contract snapshot.');
  if (data.webmcpParityContracts !== 1) {
    throw new Error(`it uses snapshot format ${JSON.stringify(data.webmcpParityContracts)}, and this release reads format 1.`);
  }
  for (const t of data.tools) {
    if (!isRecord(t) || typeof t.name !== 'string' || typeof t.description !== 'string' || !('inputSchema' in t)) {
      throw new Error('a tool entry lacks name, description or inputSchema.');
    }
  }
  return toSnapshot(data.tools as ListedTool[]);
}

/** Prints untrusted page text: JSON-quoted (control and ANSI characters escaped) and cut at a readable length. */
export function show(value: unknown): string {
  if (value === undefined) return '(none)';
  // JSON.stringify escapes C0 controls only. Also escape DEL and C1 controls (8-bit CSI is U+009B),
  // line and paragraph separators, and bidi overrides, so page text cannot restyle or reorder a report.
  const text = safeText(JSON.stringify(value) ?? String(value));
  return text.length <= MAX_SHOWN ? text : `${text.slice(0, MAX_SHOWN)}… (${text.length - MAX_SHOWN} more characters)`;
}

/** A tool name as printed: bare when it is a plain identifier, JSON-quoted otherwise. */
export const toolLabel = (name: string) => (/^[A-Za-z0-9_.-]{1,80}$/.test(name) ? name : show(name));

const pointer = (path: string, key: string) => `${path}/${key.replace(/~/g, '~0').replace(/\//g, '~1')}`;

/** Leaf values by JSON Pointer. Arrays are leaves: an insert into `anyOf` shows the whole list, not shifted indexes. */
function leaves(value: unknown, path: string, out: Map<string, unknown>): Map<string, unknown> {
  if (isRecord(value) && Object.keys(value).length > 0) {
    for (const key of Object.keys(value)) leaves(value[key], pointer(path, key), out);
  } else {
    out.set(path, value);
  }
  return out;
}

/** The differences between two values, one line per JSON Pointer: `/properties/qty/minimum: 1 → 2`. */
export function valueLines(before: unknown, after: unknown): string[] {
  const a = leaves(before, '', new Map());
  const b = leaves(after, '', new Map());
  const lines: string[] = [];
  const all = [...new Set([...a.keys(), ...b.keys()])].sort(compareText);
  // An empty object is a leaf on one side only; when the other side has keys under it, those lines say it all.
  const hasChildren = (p: string) => all.some((q) => q.startsWith(`${p}/`));
  for (const p of all) {
    if (canonical(a.get(p)) === canonical(b.get(p)) && a.has(p) === b.has(p)) continue;
    if (hasChildren(p) && [a.get(p), b.get(p)].every((v) => v === undefined || (isRecord(v) && Object.keys(v).length === 0))) continue;
    // A pointer is built from the page's own property names: escape it like any other page text.
    lines.push(`${safeText(p) || '(whole value)'}: ${a.has(p) ? show(a.get(p)) : '(none)'} → ${b.has(p) ? show(b.get(p)) : '(none)'}`);
  }
  return lines;
}

const capped = (lines: string[]) =>
  lines.length <= MAX_LINES_PER_TOOL ? lines : [...lines.slice(0, MAX_LINES_PER_TOOL), `… and ${lines.length - MAX_LINES_PER_TOOL} more`];

function compareTool(a: ToolContract, b: ToolContract, label: string): ContractChange[] {
  const out: ContractChange[] = [];
  const schema = valueLines(a.inputSchema, b.inputSchema);
  if (schema.length) out.push({ kind: 'schema-changed', tool: label, lines: ['input schema changed', ...capped(schema)] });
  const notes = valueLines(a.annotations, b.annotations);
  if (notes.length) out.push({ kind: 'annotations-changed', tool: label, lines: ['annotations changed', ...capped(notes)] });
  if (a.description !== b.description) {
    out.push({ kind: 'description-changed', tool: label, lines: ['description changed', `before: ${show(a.description)}`, `after:  ${show(b.description)}`] });
  }
  return out;
}

/** Groups tools by name. Two frames may register one name; copies stay in canonical order. */
function byName(tools: ToolContract[]): Map<string, ToolContract[]> {
  const map = new Map<string, ToolContract[]>();
  for (const t of tools) map.set(t.name, [...(map.get(t.name) ?? []), t]);
  return map;
}

/** Every difference between the saved snapshot and the page, most severe first, then by tool name. */
export function diffSnapshots(saved: ContractSnapshot, current: ContractSnapshot): ContractChange[] {
  const before = byName(saved.tools);
  const after = byName(current.tools);
  const changes: ContractChange[] = [];
  for (const name of [...new Set([...before.keys(), ...after.keys()])].sort(compareText)) {
    // Same-name copies are a multiset: identical copies pair off first, the rest are compared in order.
    const was = [...(before.get(name) ?? [])];
    const now = [...(after.get(name) ?? [])];
    for (let i = was.length - 1; i >= 0; i--) {
      const j = now.findIndex((t) => canonical(t) === canonical(was[i]));
      if (j !== -1) {
        was.splice(i, 1);
        now.splice(j, 1);
      }
    }
    const many = (before.get(name)?.length ?? 0) > 1 || (after.get(name)?.length ?? 0) > 1;
    const label = toolLabel(name) + (many ? ' (registered more than once)' : '');
    for (let i = 0; i < Math.max(was.length, now.length); i++) {
      const a = was[i];
      const b = now[i];
      if (!b) changes.push({ kind: 'tool-removed', tool: label, lines: ['removed: it is in the snapshot, but the page no longer registers it'] });
      else if (!a) changes.push({ kind: 'tool-added', tool: label, lines: ['added: the page registers it, but the snapshot does not have it'] });
      else changes.push(...compareTool(a, b, label));
    }
  }
  const rank = (k: ContractChangeKind) => CHANGE_ORDER.indexOf(k);
  return changes.sort((x, y) => rank(x.kind) - rank(y.kind) || compareText(x.tool, y.tool));
}
