// Collects, per browser project, which patterns proved red and green, into ci-results/<project>.json.
// CI uploads the folder as a workflow artifact; it is never committed. Safe with parallel workers:
// the reporter runs in the main process and sees every result.
import { mkdirSync, writeFileSync } from 'node:fs';
import type { FullConfig, Reporter, Suite, TestCase, TestResult } from '@playwright/test/reporter';

// One test per pattern asserts red AND green, so a passed test proves both.
type Row = { id: string; proven: boolean; status: string };

export default class PatternResultsReporter implements Reporter {
  private rows = new Map<string, Row[]>();
  private version = '';

  onBegin(config: FullConfig, _suite: Suite) {
    this.version = config.version;
  }

  onTestEnd(test: TestCase, result: TestResult) {
    const id = test.annotations.find((a) => a.type === 'pattern')?.description ?? result.annotations.find((a) => a.type === 'pattern')?.description;
    if (!id) return;
    const project = test.parent.project()?.name ?? 'unknown';
    const ok = result.status === 'passed';
    const list = this.rows.get(project) ?? [];
    // A retry replaces the earlier row for the same pattern.
    this.rows.set(project, [...list.filter((r) => r.id !== id), { id, proven: ok, status: result.status }]);
  }

  onEnd() {
    if (this.rows.size === 0) return;
    mkdirSync('ci-results', { recursive: true });
    for (const [project, patterns] of this.rows) {
      const body = { browser: project, playwright: this.version, patterns: patterns.sort((a, b) => a.id.localeCompare(b.id)) };
      writeFileSync(`ci-results/${project}.json`, `${JSON.stringify(body, null, 2)}\n`);
    }
  }
}
