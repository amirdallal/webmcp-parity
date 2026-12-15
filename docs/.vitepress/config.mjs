// The docs site: VitePress, default theme, over the same docs/ folder GitHub shows.
// CI builds it on every pull request (`npm run docs:build`); .github/workflows/pages.yml deploys it to GitHub
// Pages from main, so `base` below must match the repository name.
//
// VitePress runs through `npx vitepress@1.6.4`, not as a devDependency, so it never enters package-lock.json
// (its dependency tree is the docs build's, not the package's). That is also why this file imports nothing from
// 'vitepress': it exports the plain config object that defineConfig would return.
import { NOT_ON_SITE, REPO, linksToGitHub, readPatterns, writeLlmsTxt } from './site.mjs';

const description = "A Playwright helper for developers whose pages register WebMCP tools: it fails a test when a tool and the page's own buttons disagree.";

// The docs map, one group per Diataxis kind. `summary` feeds llms.txt only.
const sidebar = [
  {
    text: 'Tutorial',
    items: [{ text: 'Your first red check', link: '/start', summary: 'See a check catch a real mismatch, then pass.' }],
  },
  {
    text: 'How-to guides',
    items: [
      { text: 'Check your own page', link: '/guides/your-page', summary: 'Write a parity case for your tool and your button.' },
      { text: 'Which check do I need?', link: '/guides/which-check', summary: 'Result honesty, effect parity or contract.' },
      { text: 'Choose what to compare', link: '/guides/state', summary: 'Read the state that matters; ignore ids and times.' },
      { text: 'Start both paths from the same place', link: '/guides/start-state', summary: 'Sign-in, seeded data and resets.' },
      { text: 'Run it in CI', link: '/guides/ci', summary: 'GitHub Actions and which browser build.' },
      { text: 'Read a red check', link: '/guides/red-check', summary: 'What each line of the report means.' },
      { text: 'Snapshot tool contracts', link: '/guides/contracts', summary: "Catch a tool's name, description or schema changing." },
    ],
  },
  {
    text: 'Mismatch patterns',
    items: readPatterns().map((p) => ({ text: p.title, link: `/patterns/${p.name}`, summary: p.summary })),
  },
  {
    text: 'Explanation',
    items: [
      { text: 'How it works', link: '/explanation/how-it-works', summary: 'Same start, settle, normalise, and what green proves.' },
      { text: 'WebMCP changes that affect you', link: '/explanation/webmcp-changes', summary: 'Browser API moves and what to do.' },
    ],
  },
];

/** @type {import('vitepress').UserConfig} */
export default {
  title: 'webmcp-parity',
  description,
  base: '/webmcp-parity/',
  cleanUrls: true,
  lastUpdated: false,
  srcExclude: NOT_ON_SITE.map((folder) => `${folder}**`),
  markdown: { config: (md) => md.use(linksToGitHub) },
  themeConfig: {
    nav: [
      { text: 'Start', link: '/start' },
      { text: 'Guides', link: '/guides/your-page' },
      { text: 'Patterns', link: `/patterns/${readPatterns()[0].name}` },
    ],
    sidebar: sidebar.map((group) => ({ text: group.text, items: group.items.map(({ text, link }) => ({ text, link })) })),
    search: { provider: 'local' },
    socialLinks: [{ icon: 'github', link: REPO }],
    outline: [2, 3],
    footer: { message: 'MIT licence. Part of Amir Dallal’s open-source work.' },
  },
  buildEnd: (site) => writeLlmsTxt(site.outDir, sidebar, description),
};
