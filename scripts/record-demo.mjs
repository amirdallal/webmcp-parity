// Records a demo GIF from a real test run: red on the broken page, one word changed, green.
//   npm run demo:record           docs/media/demo.gif (effect parity, the tutorial's test)
//   npm run demo:record:honesty   docs/media/demo-result-honesty.gif (result honesty)
// Needs Chromium from `npx playwright install chromium`, and Python 3 + Pillow; the honesty scene also needs
// Node 22.18 or later, which loads its .ts page directly. The scenes are in
// scripts/demo-scenes.mjs. Every line in the terminal pane is real output: this script runs `npx playwright test`
// on the scene's example (saved as a .spec.ts) in a scratch folder, once as written and once with the word
// changed, and refuses to record unless the first run is red with the scene's reason code and the second is
// green. The page pictures are real screenshots. Frames go to Pillow (scripts/demo_gif.py).
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from '@playwright/test';
import { scenes } from './demo-scenes.mjs';

const name = process.argv[2] ?? 'parity';
const sc = scenes[name];
if (!sc) throw new Error(`unknown scene ${JSON.stringify(name)}; one of: ${Object.keys(scenes).join(', ')}`);
const root = new URL('../', import.meta.url);
const at = (p) => fileURLToPath(new URL(p, root));
const work = at(sc.work);
const frames = `${work}frames/`;
rmSync(work, { recursive: true, force: true });
mkdirSync(frames, { recursive: true });

// 1. Run the example for real, as a reader would: `npx playwright test`, no config, then with the word changed.
const example = readFileSync(at(sc.example), 'utf8').replace(/\r\n/g, '\n');
if (example.split(sc.from).length !== 2) throw new Error(`${sc.example} must contain ${sc.from} exactly once`);
const cli = createRequire(import.meta.url).resolve('@playwright/test/cli');
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(TEST_|PW_|PLAYWRIGHT_)/.test(k)));
function runTest(source) {
  const dir = `${work}run/`;
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  writeFileSync(`${dir}${sc.spec}`, source);
  for (const helper of sc.helpers ?? []) copyFileSync(at(helper), `${dir}${basename(helper)}`);
  // An explicit config with what a reader's config-less folder gets (one chromium project), so Playwright
  // never picks up this repo's own config from the folder above.
  const config = { testDir: dir, outputDir: `${dir}test-results`, projects: [{ name: 'chromium', use: { browserName: 'chromium' } }] };
  writeFileSync(`${work}run.config.mjs`, `export default ${JSON.stringify(config)};\n`);
  const args = [cli, 'test', '--config', `${work}run.config.mjs`, '--reporter=list', '--workers=1'];
  const r = spawnSync(process.execPath, args, { cwd: dir, encoding: 'utf8', env: { ...env, FORCE_COLOR: '0' }, timeout: 120_000 });
  return { status: r.status, lines: tidy(`${r.stdout}${r.stderr}`) };
}
/** Drops what only this machine would show (stack paths, the error-context file) and repeated blank lines. */
function tidy(out) {
  const kept = out.replace(/\r\n/g, '\n').split('\n').filter((l) => !/^\s*(at |Error Context:)/.test(l));
  return kept.filter((l, i) => l.trim() !== '' || (i > 0 && kept[i - 1].trim() !== '')).map((l) => l.replace(/\s+$/, ''));
}
const red = runTest(example);
const green = runTest(example.replace(sc.from, sc.to));
// The guard: a recording with no red, or red for another reason, is never made.
if (red.status === 0 || !red.lines.some((l) => l.includes(sc.code))) throw new Error(`broken run was not red with ${sc.code}:\n${red.lines.join('\n')}`);
if (green.status !== 0) throw new Error(`fixed run was not green:\n${green.lines.join('\n')}`);

// 2. Real pictures of the page, from the shipped files.
const browser = await chromium.launch({ args: ['--enable-features=WebMCP', ...(sc.launchArgs ?? [])] });
const context = await browser.newContext({ viewport: sc.viewport, deviceScaleFactor: 1 });
const shots = await sc.pictures(context, at);
// Saved as files the scene (a file:// page) loads, not inlined as data URIs.
const picture = {};
for (const [run, png] of Object.entries(shots)) {
  const file = run === 'red' ? `${work}store.png` : `${work}store-${run}.png`;
  writeFileSync(file, png);
  picture[run] = pathToFileURL(file).href;
}

// 3. The scene, stepped frame by frame. Each frame: a state and how long it stays on screen (ms).
const scene = await context.newPage();
await scene.setViewportSize({ width: 1280, height: 720 });
await scene.goto(pathToFileURL(at('scripts/demo-scene.html')).href);
const layout = { codeTab: sc.codeTab, storeTab: sc.storeTab, columns: sc.columns };
// setup waits for the first picture to decode, so the first frame never catches it half loaded.
await scene.evaluate((s) => window.setup(s), { code: example.replace(sc.from, '__WORD__'), store: picture.red, ...layout });

const plan = [];
const frame = (state, ms) => plan.push({ state: { word: sc.from, highlight: false, term: [], cursor: false, ...state }, ms });
const fit = (lines) => lines.slice(-35);
const typing = (cmd, base) => [...cmd].map((_, i) => ({ term: fit([...base, `$ ${cmd.slice(0, i + 1)}`]), cursor: true }));
const c = sc.captions;
const cmd = 'npx playwright test';
// The green run's last frame shows the green picture, where the scene has one.
const after = picture.green ? { store: picture.green } : {};

frame({ caption: c.intro, term: ['$ '], cursor: true }, 5500);
for (const [i, s] of typing(cmd, []).entries()) frame({ caption: c.intro, ...s }, i === cmd.length - 1 ? 600 : 70);
for (let n = 4; n <= red.lines.length; n += 6) frame({ caption: c.running, term: fit([`$ ${cmd}`, ...red.lines.slice(0, n)]) }, 220);
frame({ caption: c.red, term: fit([`$ ${cmd}`, ...red.lines]) }, 11000);
const wordSteps = [sc.from, sc.from, ...[...sc.to].map((_, i) => sc.to.slice(0, i + 1))];
for (const [i, word] of wordSteps.entries()) {
  frame({ caption: c.change, word, highlight: true, term: fit([`$ ${cmd}`, ...red.lines]) }, i < 2 ? 900 : 110);
}
frame({ caption: c.change, word: sc.to, highlight: true, term: ['$ '], cursor: true }, 1200);
for (const [i, s] of typing(cmd, []).entries()) frame({ caption: c.again, word: sc.to, ...s }, i === cmd.length - 1 ? 600 : 70);
frame({ caption: c.again, word: sc.to, term: [`$ ${cmd}`, ...green.lines.slice(0, 2)] }, 900);
frame({ caption: c.green, word: sc.to, term: [`$ ${cmd}`, ...green.lines], ...after }, 8000);

for (const [i, f] of plan.entries()) {
  await scene.evaluate((s) => window.show(s), f.state);
  await scene.screenshot({ path: `${frames}${String(i).padStart(4, '0')}.png` });
}
writeFileSync(`${frames}durations.json`, JSON.stringify(plan.map((f) => f.ms)));
await browser.close();
const total = plan.reduce((s, f) => s + f.ms, 0);
console.log(`${plan.length} frames, ${(total / 1000).toFixed(1)} s`);

// 4. Frames to GIF.
mkdirSync(at('docs/media/'), { recursive: true });
const py = spawnSync(process.platform === 'win32' ? 'python' : 'python3', [at('scripts/demo_gif.py'), frames, at(sc.out), ...(sc.keep ?? [])], { stdio: 'inherit' });
process.exit(py.status ?? 1);
