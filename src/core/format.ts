// Turns a Verdict into the report a person reads. The structure (code line, what it means, the tool
// call, the evidence, the next step) is part of the public contract; the exact words are not.
//
// Page text reaches a report through tool names, inputs, results, evidence lines and error messages. Each
// line is escaped (src/core/text.ts) just before the lines are joined, so no page text can add a line,
// move the cursor or reorder what a person reads. One element of `evidence.lines` is one printed line:
// a newline inside an element is shown as `\n`, never as a break.
import { describeResult } from '../surface/result.js';
import { safeText } from './text.js';
import type { Verdict } from './types.js';

const indent = (lines: string[], by = '  ') => lines.map((l) => by + l);
const join = (lines: string[]) => lines.map(safeText).join('\n');

export function formatVerdict(v: Verdict): string {
  // A check with no tool in its case (contract snapshots) calls nothing, so it prints no call line.
  const call = v.trace.toolName === undefined ? undefined : `${v.trace.toolName} ${JSON.stringify(v.trace.toolInput)}`;
  if (v.status === 'pass') return join([call ? `${v.check}: passed (tool ${call})` : `${v.check}: passed`]);
  if (v.status === 'blocked') {
    return join([
      `${v.code}: the ${v.check} check could not run, so nothing was judged.`,
      ...indent([v.says]),
      ...(v.hint ? ['Next step:', ...indent(v.hint.split('\n'))] : []),
    ]);
  }
  const lines = [`${v.code} (default severity: ${v.severity})`, ...indent(call ? [v.says, `tool call:   ${call}`] : [v.says])];
  if (v.trace.result) lines.push(`  tool result: ${describeResult(v.trace.result)}`);
  if (v.evidence.lines?.length) lines.push(...indent(v.evidence.lines));
  lines.push('Next step:', ...indent(v.hint.split('\n')));
  return join(lines);
}
