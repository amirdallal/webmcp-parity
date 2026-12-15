// The newcomer's first run, from a clean folder, against what `npm pack` ships (not the repo's src/):
//   1. npm i -D <tarball> @playwright/test     2. npx playwright install chromium (CI has it already)
//   3. npx webmcp-parity demo                   -> red with effect-parity/state-diverged, then green
// Usage: node scripts/pack-smoke.mjs [--keep]. CI runs it in the chromium job.
import { execSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = fileURLToPath(new URL('../', import.meta.url));
const pw = JSON.parse(readFileSync(join(repo, 'package.json'), 'utf8')).devDependencies['@playwright/test'];
const dir = mkdtempSync(join(tmpdir(), 'webmcp-parity-first-run-'));
const sh = (cmd, cwd = dir) => execSync(cmd, { cwd, stdio: ['ignore', 'pipe', 'inherit'], encoding: 'utf8' });

try {
  const tgz = sh(`npm pack --silent --pack-destination "${dir}"`, repo).trim().split('\n').pop();
  sh('npm init -y');
  console.log(`$ npm i -D ${tgz} @playwright/test@${pw}`);
  sh(`npm i -D "${join(dir, tgz)}" @playwright/test@${pw} --no-audit --no-fund`);
  console.log('$ npx webmcp-parity demo');
  const r = spawnSync('npx webmcp-parity demo', { cwd: dir, shell: true, encoding: 'utf8' });
  const out = `${r.stdout}${r.stderr}`;
  process.stdout.write(out);
  const ok = r.status === 0 && out.includes('Error: effect-parity/state-diverged') && out.includes('1 passed');
  console.log(ok ? '\npack-smoke: red then green from a clean folder' : `\npack-smoke: FAILED (exit ${r.status})`);
  process.exitCode = ok ? 0 : 1;
} finally {
  if (!process.argv.includes('--keep')) rmSync(dir, { recursive: true, force: true });
}
