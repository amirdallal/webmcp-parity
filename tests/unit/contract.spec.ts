// Contract snapshots, pure parts: normalisation, the file format, and the diff a person reads.
import { expect, test, type TestInfo } from '@playwright/test';
import { contract, defineContractCase } from '../../src/checks/contract.js';
import { formatVerdict } from '../../src/core/format.js';
import { contractSnapshotPath } from '../../src/test/contract-snapshot.js';
import { diffSnapshots, parseSnapshot, serialiseSnapshot, show, toSnapshot, valueLines } from '../../src/checks/contract-model.js';

const qty = { type: 'object', properties: { qty: { type: 'integer', minimum: 1 } }, required: ['qty'] };
const base = toSnapshot([
  { name: 'search', description: 'Find products by name.', inputSchema: { type: 'object', properties: { q: { type: 'string' } } }, annotations: { readOnly: true } },
  { name: 'add_to_cart', description: 'Add items to the cart.', inputSchema: qty },
]);
type Tools = { name: string; description: string; inputSchema: unknown; annotations: Record<string, boolean> }[];
const edit = (fn: (tools: Tools) => void) => {
  const tools = structuredClone(base.tools) as Tools;
  fn(tools);
  return toSnapshot(tools);
};

test.describe('normalisation', () => {
  test('orders tools by name, sorts keys at every depth, and sorts set-like arrays', () => {
    const shuffled = toSnapshot([
      { name: 'search', description: 'Find products by name.', inputSchema: { properties: { q: { type: 'string' } }, type: 'object' }, annotations: { readOnly: true } },
      { name: 'add_to_cart', description: 'Add items to the cart.', inputSchema: { required: ['qty'], properties: { qty: { minimum: 1, type: 'integer' } }, type: 'object' } },
    ]);
    expect(serialiseSnapshot(shuffled)).toBe(serialiseSnapshot(base));
    expect(base.tools.map((t) => t.name)).toEqual(['add_to_cart', 'search']);
    const sets = toSnapshot([{ name: 'a', inputSchema: { required: ['b', 'a'], type: ['string', 'null'], enum: ['z', 'y'] } }]);
    expect(sets.tools[0]!.inputSchema).toEqual({ enum: ['z', 'y'], required: ['a', 'b'], type: ['null', 'string'] });
  });

  test('literal data keeps its order; only schema set keywords are sorted', () => {
    const route = (order: string[]) =>
      toSnapshot([{
        name: 'route',
        inputSchema: {
          type: ['object', 'null'],
          required: ['b', 'a'],
          properties: {
            mode: { const: { type: order, required: order }, enum: [order], default: order, examples: [order] },
            const: { type: ['string', 'null'], required: ['y', 'x'] },
          },
        },
      }]);
    const ab = route(['A', 'B']);
    expect(diffSnapshots(ab, route(['B', 'A'])).map((c) => c.kind)).toEqual(['schema-changed']);
    const literal = (key: string) =>
      diffSnapshots(toSnapshot([{ name: 'r', inputSchema: { [key]: { type: ['A', 'B'] } } }]), toSnapshot([{ name: 'r', inputSchema: { [key]: { type: ['B', 'A'] } } }]));
    for (const key of ['const', 'default']) expect(literal(key), key).toHaveLength(1);
    const s = ab.tools[0]!.inputSchema as { type: string[]; required: string[]; properties: Record<string, Record<string, unknown>> };
    expect(s.type).toEqual(['null', 'object']);
    expect(s.required).toEqual(['a', 'b']);
    expect(s.properties.const).toEqual({ required: ['x', 'y'], type: ['null', 'string'] }); // a property named const is a schema
    expect(s.properties.mode).toEqual({ const: { required: ['A', 'B'], type: ['A', 'B'] }, default: ['A', 'B'], enum: [['A', 'B']], examples: [['A', 'B']] });
  });

  test('keeps name, description, schema and known annotations only; no schema is null, {} stays {}', () => {
    const s = toSnapshot([
      { name: 'ping', annotations: { readOnly: true, colour: 'red' }, frame: {} } as never,
      { name: 'pong', inputSchema: {} },
    ]);
    expect(s.tools).toEqual([
      { name: 'ping', description: '', inputSchema: null, annotations: { readOnly: true } },
      { name: 'pong', description: '', inputSchema: {}, annotations: {} },
    ]);
  });

  test('the file round-trips and ends in one newline', () => {
    const text = serialiseSnapshot(base);
    expect(text.endsWith('}\n')).toBe(true);
    expect(parseSnapshot(text)).toEqual(base);
  });

  test('a corrupt, conflicted or foreign file says what is wrong', () => {
    expect(() => parseSnapshot('{')).toThrow(/not valid JSON/);
    expect(() => parseSnapshot('<<<<<<< HEAD\n{}\n=======\n{}\n>>>>>>> main\n')).toThrow(/merge-conflict markers/);
    expect(() => parseSnapshot('{"tools":[]}')).toThrow(/uses snapshot format undefined, and this release reads format 1/);
    expect(() => parseSnapshot('{"webmcpParityContracts":1,"tools":[{"name":"a"}]}')).toThrow(/lacks name, description or inputSchema/);
  });
});

test.describe('diff', () => {
  test('no change, no lines', () => {
    expect(diffSnapshots(base, edit(() => undefined))).toEqual([]);
  });

  test('a changed description shows before and after', () => {
    expect(diffSnapshots(base, edit((t) => (t[1]!.description = 'Search the catalogue.')))).toEqual([
      { kind: 'description-changed', tool: 'search', lines: ['description changed', 'before: "Find products by name."', 'after:  "Search the catalogue."'] },
    ]);
  });

  test('a changed schema names each JSON Pointer that moved', () => {
    const [c] = diffSnapshots(base, edit((t) => {
      const s = t[0]!.inputSchema as typeof qty;
      s.properties.qty.minimum = 2;
      s.required = [];
    }));
    expect(c).toEqual({ kind: 'schema-changed', tool: 'add_to_cart', lines: ['input schema changed', '/properties/qty/minimum: 1 → 2', '/required: ["qty"] → []'] });
  });

  test('a flipped annotation is its own change', () => {
    const [c] = diffSnapshots(base, edit((t) => (t[1]!.annotations = {})));
    expect(c).toEqual({ kind: 'annotations-changed', tool: 'search', lines: ['annotations changed', '/readOnly: true → (none)'] });
  });

  test('added and removed tools; the most severe change comes first', () => {
    const changes = diffSnapshots(base, edit((t) => {
      t.splice(1, 1);
      t.push({ name: 'checkout', description: 'Pay.', inputSchema: null, annotations: {} });
      t[0]!.description = 'Add to basket.';
    }));
    expect(changes.map((c) => `${c.kind} ${c.tool}`)).toEqual(['tool-removed search', 'description-changed add_to_cart', 'tool-added checkout']);
  });

  test('copies of one name (two frames) compare as a multiset', () => {
    const twice = toSnapshot([...base.tools, base.tools[1]!]);
    expect(diffSnapshots(twice, base)).toEqual([
      { kind: 'tool-removed', tool: 'search (registered more than once)', lines: ['removed: it is in the snapshot, but the page no longer registers it'] },
    ]);
    expect(diffSnapshots(twice, toSnapshot([...base.tools.slice().reverse(), base.tools[1]!]))).toEqual([]);
  });

  test('pointers escape / and ~; arrays show whole, so an insert is not shifted indexes', () => {
    expect(valueLines({ properties: { 'a/b~c': { type: 'string' } } }, { properties: { 'a/b~c': { type: 'number' } } })).toEqual([
      '/properties/a~1b~0c/type: "string" → "number"',
    ]);
    expect(valueLines({ anyOf: [{ type: 'string' }] }, { anyOf: [{ type: 'null' }, { type: 'string' }] })).toEqual([
      '/anyOf: [{"type":"string"}] → [{"type":"null"},{"type":"string"}]',
    ]);
    expect(valueLines(null, {})).toEqual(['(whole value): null → {}']);
  });

  test('a long schema change is capped per tool', () => {
    const wide = (n: number) => ({ properties: Object.fromEntries(Array.from({ length: 20 }, (_, i) => [`p${String(i).padStart(2, '0')}`, n])) });
    const [c] = diffSnapshots(toSnapshot([{ name: 'a', inputSchema: wide(1) }]), toSnapshot([{ name: 'a', inputSchema: wide(2) }]));
    expect(c!.lines.length).toBe(14);
    expect(c!.lines.at(-1)).toBe('… and 8 more');
  });
});

test.describe('untrusted text', () => {
  test('control characters are escaped and long text is cut', () => {
    expect(show('red\u001b[31m\nnext')).toBe('"red\\u001b[31m\\nnext"');
    const c1 = String.fromCharCode(0x9b); // 8-bit CSI
    const rlo = String.fromCharCode(0x202e); // right-to-left override
    const ls = String.fromCharCode(0x2028); // line separator
    expect(show(`a${c1}31m${rlo}b${ls}c`)).toBe('"a\\u009b31m\\u202eb\\u2028c"');
    expect(show('x'.repeat(500))).toMatch(/^"x{159}… \(342 more characters\)$/);
    expect(diffSnapshots(toSnapshot([]), toSnapshot([{ name: 'evil\n\u001b[2J' }]))[0]!.tool).toBe('"evil\\n\\u001b[2J"');
  });

  test('a property key with control characters cannot reach the report raw', async () => {
    const key = `q\u001b[2J\nX\u009b31m${String.fromCharCode(0x202e)}`;
    const schema = (t: string) => ({ properties: { [key]: { type: t } } });
    const baseline = toSnapshot([{ name: 'search', inputSchema: schema('string') }]);
    expect(valueLines(schema('string'), schema('number'))).toEqual(['/properties/q\\u001b[2J\\nX\\u009b31m\\u202e/type: "string" → "number"']);
    const v = await contract.runCase(fakeContext([{ name: 'search', inputSchema: schema('number') }]), { baseline });
    const report = formatVerdict(v);
    expect(report).toContain('/properties/q\\u001b[2J\\nX');
    expect(report).not.toMatch(UNSAFE_IN_REPORT);
  });
});

/** Any control, C1, line-separator or bidi character, other than the newlines formatVerdict puts between lines. */
const range = (from: number, to: number) => `${String.fromCharCode(from)}-${String.fromCharCode(to)}`;
const UNSAFE_IN_REPORT = new RegExp(`[\\x00-\\x09\\x0b-\\x1f\\x7f-\\x9f${range(0x200e, 0x200f)}${range(0x2028, 0x2029)}${range(0x202a, 0x202e)}${range(0x2066, 0x2069)}]`);

type Listed = { name: string; description?: string; inputSchema?: unknown; annotations?: unknown };
/** The parts of the check context the contract check uses, reading from a fixed list of tools. */
function fakeContext(tools: Listed[]) {
  const trace = { toolInput: {} };
  return {
    startFresh: async () => ({}),
    listTools: async () => tools,
    pass: () => ({ status: 'pass', check: 'contract', trace }),
    fail: (code: string, evidence: object) => ({ status: 'fail', check: 'contract', code: `contract/${code}`, ...contract.reasons[code as 'no-snapshot'], evidence, trace }),
  } as never;
}

test.describe('the check', () => {
  test('is a built-in check with stable codes and severities', () => {
    const codes = Object.entries(contract.reasons).map(([r, v]) => `${contract.name}/${r} ${v.severity}`);
    expect(codes).toEqual([
      'contract/tool-removed high',
      'contract/schema-changed high',
      'contract/annotations-changed high',
      'contract/description-changed medium',
      'contract/tool-added low',
      'contract/no-snapshot high',
    ]);
  });

  test('parseCase needs a baseline, and rejects one that is not a snapshot', () => {
    expect(contract.parseCase(defineContractCase({ baseline: null }))).toEqual({ baseline: null });
    expect(() => contract.parseCase({ kind: 'webmcp-parity/case', version: 1 })).toThrow(/no saved snapshot/);
    expect(() => contract.parseCase(defineContractCase({ baseline: { tools: 'x' } as never }))).toThrow(/not a contract snapshot/);
  });

  test('a page with no tools never passes: no snapshot or an empty one blocks, a non-empty one is tool-removed', async () => {
    const empty = { webmcpParityContracts: 1 as const, tools: [] };
    for (const baseline of [null, empty]) {
      await expect(contract.runCase(fakeContext([]), { baseline })).rejects.toMatchObject({ code: 'setup/no-tools' });
    }
    const v = await contract.runCase(fakeContext([]), { baseline: base });
    expect(v).toMatchObject({ status: 'fail', code: 'contract/tool-removed' });
    expect(await contract.runCase(fakeContext([{ name: 'a' }]), { baseline: empty })).toMatchObject({ code: 'contract/tool-added' });
  });
});

test.describe('snapshot names', () => {
  /** A TestInfo with only what contractSnapshotPath reads: the snapshot path is the file name. */
  const info = () => ({ titlePath: ['spec.ts', 'shop page'], snapshotSuffix: '', snapshotPath: (n: string) => n }) as unknown as TestInfo;
  const names = (calls: (string | undefined)[]) => {
    const t = info();
    return calls.map((n) => contractSnapshotPath(t, n));
  };

  test('two calls in one test never share a file, whatever the order: the second throws', () => {
    const orders: (string | undefined)[][] = [
      ['shop', 'shop-2', 'shop'],
      ['shop-2', 'shop', 'shop'],
      [undefined, 'shop-page-contracts'],
      ['shop-page-contracts-2', undefined, undefined],
      ['a b', 'a-b'],
    ];
    for (const calls of orders) {
      expect(() => names(calls), JSON.stringify(calls)).toThrow(/both save to the snapshot .*\.json, so one would overwrite the other[\s\S]*its own name/);
    }
  });

  test('an explicit name is the exact file; unnamed calls count up from the title', () => {
    expect(names(['shop', 'shop-2', 'cart'])).toEqual(['shop.json', 'shop-2.json', 'cart.json']);
    expect(names([undefined, undefined, 'shop'])).toEqual(['shop-page-contracts.json', 'shop-page-contracts-2.json', 'shop.json']);
  });
});
