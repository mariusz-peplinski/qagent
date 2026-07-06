# Visual audit — judging "does it look broken"

Asking a model "does this page look good?" on a full-page screenshot performs poorly.
Use three layers, cheapest and most reliable first. Most "a human would instantly see
it's crooked" defects are mechanically detectable — reserve model judgment for what
actually needs judgment.

## Layer 1 — Deterministic checks (always)

Run `scripts/layout-audit.js` via page evaluation after every significant UI state.
It returns JSON violations for: horizontal document overflow, clipped/overflowing
text, text-on-text overlap, elements escaping the viewport, oversized fixed/dialog
elements, and click-blocked interactive elements. These map directly to the human
reactions "text is cut off", "something sticks out", "the modal runs off screen".

Also run an axe-core scan (`@axe-core/playwright`, or inject axe.min.js) at least once
per changed screen — contrast and structural violations correlate strongly with
visual mess, and focus/ARIA findings feed the adversarial pass.

Treat layer-1 output as facts, not suggestions. A `text-clipped` violation on a
changed component is a finding even if the screenshot "looks okay" at a glance.

## Layer 2 — Baseline comparison (when a baseline exists)

Models are weak at judging absolute quality but good at judging *change*. If you can
get a "before" — production URL, main-branch deploy, a previous Storybook build, or
existing `toHaveScreenshot` baselines — do:

1. Screenshot the same state before/after at identical viewport and stabilization.
2. Produce a pixel diff (Playwright `toHaveScreenshot`, or `odiff`/`pixelmatch`).
3. Judge the *diff*: is every changed region explained by the ticket's intent?
   Unexplained changed regions are exactly the "developer broke something nearby"
   signal.

If the team uses Chromatic/Percy/Argos, read their results instead of rebuilding this.

## Layer 3 — Model judgment (targeted, cropped)

For what remains — proportions, alignment, "feels off" — look at screenshots yourself,
with discipline:

- **Crop to the component.** Screenshot the element's bounding box (element screenshot
  via Playwright/MCP), not the whole page. Judging a dialog on an 800×600 crop is far
  more reliable than finding it in a full-page shot.
- **Stabilize first.** Disable animations (inject `*, *::before, *::after {
  animation: none !important; transition: none !important; }` or emulate
  `prefers-reduced-motion`), wait for fonts (`document.fonts.ready`) and network idle.
- **Ask targeted questions**, never "does it look good": Is any text cut off or
  overlapping? Does anything stick out of its container? Are paddings/margins
  symmetric where symmetry is expected? Are elements aligned to a common edge or grid?
  Does text wrap awkwardly (single-word lines, broken words, one character orphaned)?
  Is anything unexpectedly empty, doubled, or misplaced? Is contrast sufficient?
- **Sweep viewports.** Mobile ~375px, tablet ~768px, desktop ~1440px minimum, plus
  any width the change specifically targets. Re-run layer 1 at each viewport — most
  layout bugs are viewport-conditional.
- **Judge states, not just the resting page**: hover/focus styles, error states,
  loading states, empty states — screenshot each if the change touches them.

Record every visual finding with the screenshot path and the layer that caught it.
