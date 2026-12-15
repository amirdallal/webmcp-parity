# Media

## demo.gif

Caption: The tutorial's six-line test fails on the broken demo store, one word changes to `fixed`, and it passes.

Alt text (use it wherever the GIF is embedded):

> A 34-second screen recording. On the left, a six-line Playwright test opens a made-up store with
> openDemo(page, 'broken'), and a picture of the store shows a Blue mug with 0 in stock. On the right, a
> terminal runs npx playwright test. It fails in red with effect-parity/state-diverged: the tool path's cart
> shows 1 and says "Added the Blue mug", while the UI path's cart shows 0 and says "Sorry, the Blue mug is out
> of stock." The word 'broken' in the test is then retyped as 'fixed', the test runs again, and it passes in green.

How it is made: `npm run demo:record` (needs `npx playwright install chromium` and Python 3 with Pillow).
[`scripts/record-demo.mjs`](../../scripts/record-demo.mjs) runs `npx playwright test` on
[`docs/examples/first-red-check.example.ts`](../examples/first-red-check.example.ts) (saved as a `.spec.ts`) for real, once as written and
once with `'fixed'`, and shows that output; the store picture is a real screenshot of the shipped store. The
script steps [`scripts/demo-scene.html`](../../scripts/demo-scene.html) frame by frame, and
[`scripts/demo_gif.py`](../../scripts/demo_gif.py) turns the frames into the GIF. Nothing is edited by hand.
Rerun it whenever the store, the example test or the report wording changes.

## demo-result-honesty.gif

Caption: The tool says "Added" and the page still shows an empty cart; the test fails, one word changes to
`fixed`, and it passes.

Alt text (use it wherever the GIF is embedded):

> A 34-second screen recording. On the left, a short Playwright test opens a made-up page at broken.html and
> checks it with toHaveHonestToolResult, and a picture of the page after the add_to_cart tool was called shows a
> Sample mug and "Cart: 0 items". On the right, a terminal runs npx playwright test. It fails in red with
> result-honesty/claim-not-shown: the tool result says "Added. Cart has 1 items.", but the page looks exactly
> as it did before the call. The word broken in the test is then retyped as fixed, the test runs again and
> passes in green, and the picture now shows "Cart: 1 items".

How it is made: `npm run demo:record:honesty`. It uses the same script as `demo.gif` and needs the same tools,
plus Node 22.18 or later. The script runs `npx playwright test` on
[`docs/examples/honest-result.example.ts`](../examples/honest-result.example.ts) (saved as a `.spec.ts`, with
its page [`honest-shop.ts`](../examples/honest-shop.ts) next to it) once as written and once with `fixed`. The
two pictures are real screenshots of each page right after the tool call. It refuses to record unless the first
run fails with `result-honesty/claim-not-shown` and the second passes. The scenes, captions included, are in
[`scripts/demo-scenes.mjs`](../../scripts/demo-scenes.mjs). CI runs the same red and green on both browsers
([`honest-result.recording.spec.ts`](../examples/honest-result.recording.spec.ts)). Nothing is edited by hand.
Rerun it whenever the page, the example test or the report wording changes.

Both GIFs show Playwright's real timings, such as `(1.1s)`, which differ on every run, so a rerun never gives
the same bytes as the committed file.
