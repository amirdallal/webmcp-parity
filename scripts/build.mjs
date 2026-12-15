// Builds the published package: TypeScript in src/ to JS + .d.ts in dist/, then copies the demo store's
// HTML, CSS and JS beside the built demo module. Runs on `npm run build` and before `npm pack` (prepack).
// In-repo tests and patterns never need it: tsconfig.json's `paths` point them at src/.
import { spawnSync } from 'node:child_process';
import { cpSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const root = new URL('../', import.meta.url);
rmSync(new URL('dist/', root), { recursive: true, force: true });

// typescript's exports map hides bin/tsc, so find it through its package.json's `bin` field.
const pkgJson = createRequire(import.meta.url).resolve('typescript/package.json');
const tsc = join(dirname(pkgJson), JSON.parse(readFileSync(pkgJson, 'utf8')).bin.tsc);
const r = spawnSync(process.execPath, [tsc, '-p', 'tsconfig.build.json'], { cwd: root, stdio: 'inherit' });
if (r.status !== 0) process.exit(r.status ?? 1);

cpSync(new URL('src/demo/store/', root), new URL('dist/demo/store/', root), { recursive: true });
console.log('built dist/ (JS, types, demo store)');
