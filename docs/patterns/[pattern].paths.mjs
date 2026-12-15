// One docs-site page per pattern folder, built from patterns/<name>/README.md. Nothing is committed here
// except this loader and its page template, so a new pattern folder gets its page with no docs change.
import { readPatterns } from '../.vitepress/site.mjs';

export default {
  paths: () => readPatterns().map((p) => ({ params: { pattern: p.name }, content: p.body })),
};
