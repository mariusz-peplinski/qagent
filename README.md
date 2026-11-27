# qagent

A skill and subagent for Claude Code (with a Codex port) that QA a frontend change
the way a hostile human tester would: read the diff, work out what else it touches,
drive a real browser through Playwright MCP, try to break the feature, and hand back
a findings report.

## Example

[`examples/broken-page`](examples/broken-page) is a one-file subscription page with
eight ordinary CSS mistakes planted in it. This is what the deterministic layer of
qagent, `layout-audit.js`, reported at 375x667 (screenshot boxes are drawn from the
`rect` of each reported violation):

<img src="examples/broken-page/output/mobile.png" width="300" alt="Demo page at 375px wide with numbered boxes around each reported layout defect">

| Planted bug | What the audit reported |
| --- | --- |
| User name chip: fixed width, `overflow: hidden`, no ellipsis | `text-clipped-x`: text cut off horizontally without ellipsis (83px hidden) |
| Plan title capped at one line height | `text-clipped-y`: text cut off vertically (26px hidden) |
| Price absolutely positioned over the title | `text-overlap`: text overlaps text of `span.price` ("$38.00") by 57x26px |
| "NEW" ribbon pushed past the card edge | `viewport-escape`: positioned element extends horizontally outside the viewport (left 339, right 387, viewport 375) |
| Button label wider than the fixed-width button | `text-overflow-x`: text extends 41px past its box |
| Long referral link with no `overflow-wrap` | `text-overflow-x` (200px) and `document-overflow-x`: page scrolls horizontally (scrollWidth 543 > viewport 375) |
| Cookie bar stacked on top of the chat button | `click-blocked`: center point is covered by the cookie bar's button |
| Terms dialog with no `max-height` (after opening it) | `dialog-oversize`: dialog/overlay exceeds viewport (343x705 vs 375x667), content may be unreachable |

Element paths are shortened above. Full output for mobile and desktop, with and
without the dialog open:
[`report.md`](examples/broken-page/output/report.md),
[`report.json`](examples/broken-page/output/report.json),
[`desktop.png`](examples/broken-page/output/desktop.png). The desktop runs contain
one false positive, described under [Limitations](#limitations). This sample covers
the layout script only; the repo does not include a sample of a full agent report.

## What it is and why

"Open the page and test it" gets you a happy-path click-through and an opinion about
a screenshot. qagent gives the agent a procedure instead:

- **It starts in the repo, not the browser.** Before opening a page it reads the diff,
  greps for every usage of the changed components, styles and hooks, and lists the
  variants the diff does not handle. That list is where regressions outside the
  ticket come from.
- **Attacks are derived, not recalled.** The agent writes down what the implementation
  assumes (the title fits on one line, the dialog opens once, the request resolves
  before the next click), finds the cheapest user action that breaks each assumption,
  states the invariant that must hold, then runs it. The seven attack categories
  (state-machine abuse, input extremes, timing, focus and keyboard, layout stress,
  environment, duplicate triggers) are questions that produce assumptions, not a
  checklist.
- **Layout defects are measured.** `layout-audit.js` runs in the page after every
  significant UI state and returns JSON facts. Model judgment comes last, on cropped
  screenshots, with specific questions, at 375, 768 and 1440px wide.
- **It makes up the data the UI can't.** When an attack needs a 400-character label or
  a rare payload, it captures a real response, mutates one field, and serves it with
  `page.route()`, MSW or a throwaway Storybook story.
- **Findings come with a replay.** Each sequence that breaks something is saved as a
  Playwright test file you can promote into your regression suite.
- **It reports, it does not fix.** The agent is read-only toward product code, and an
  inconclusive check is reported as "not verified", not "pass".

It is meant to run after code review and a staging deploy, before production. It does
not replace unit or e2e tests; it assumes they exist and pass.

## Requirements

- [Claude Code](https://docs.anthropic.com/en/docs/claude-code), or the Codex CLI for
  the port.
- Node.js 18 or newer. `npx` starts [Playwright MCP](https://github.com/microsoft/playwright-mcp)
  (`@playwright/mcp`), which needs a browser it can launch (see its `--browser` option).
- A local checkout of the frontend you are testing, with git history. The skill reads
  the diff and searches the code.
- A URL to test against (staging, a preview deploy), or a way for the agent to start
  the app locally.

## Install for Claude Code

The skill and agent go into the frontend repo you want to test, because the agent
analyzes that repo and refers to the skill by its project path.

```bash
git clone https://github.com/mariusz-peplinski/qagent ../qagent
mkdir -p .claude/skills .claude/agents
cp -r ../qagent/.claude/skills/qa-frontend .claude/skills/
cp ../qagent/.claude/agents/qa-tester.md .claude/agents/
```

Add the Playwright MCP server. Either copy `../qagent/.mcp.json` to the repo root (merge
the `playwright` entry if you already have one), or run:

```bash
claude mcp add playwright -- npx @playwright/mcp@latest
```

`claude mcp add` uses local scope by default (only you, only this project); add
`-s project` to write it to `.mcp.json` for the team. Claude Code asks you to approve a
server from `.mcp.json` the first time it starts in the repo; `/mcp` shows whether it
is connected.

A QA pass makes dozens of browser calls. To skip the prompt for each one, allow the
server's tools in `.claude/settings.local.json`:

```json
{ "permissions": { "allow": ["mcp__playwright"] } }
```

## Install for Codex

Codex finds repo skills in `.agents/skills/` and project agents in `.codex/agents/`.

```bash
git clone https://github.com/mariusz-peplinski/qagent ../qagent
mkdir -p .agents/skills .codex/agents
cp -r ../qagent/.agents/skills/qa-frontend .agents/skills/
cp ../qagent/.codex/agents/qa-tester.toml .codex/agents/
codex mcp add playwright -- npx @playwright/mcp@latest
```

`codex mcp add` writes to your user config (`~/.codex/config.toml`). To keep the server
in the project instead, add this to `.codex/config.toml` (Codex loads project config
only for trusted projects):

```toml
[mcp_servers.playwright]
command = "npx"
args = ["@playwright/mcp@latest"]
```

## Usage

Give it the change (ticket ID, branch, PR number or a plain description) and where to
test it.

Claude Code:

```
/qa-frontend PROJ-123 on https://staging.example.com
```

To keep the long browser transcript out of your main conversation, run it as the
subagent:

```
Use the qa-tester agent to QA PROJ-123 on https://staging.example.com
```

Codex: mention the skill with `$qa-frontend PROJ-123 on https://staging.example.com`,
or ask for the agent by name: `Have qa-tester QA PROJ-123 on https://staging.example.com`.

What you get back is a report with:

- a verdict: `pass`, `pass with issues` or `fail`;
- findings ranked by severity, each with reproduction steps, expected vs actual, a
  screenshot path, and the phase or attack that found it;
- coverage: what was exercised and what was skipped, with reasons;
- suggested regression tests: the saved Playwright files worth keeping.

Screenshots, attack scripts and a copy of the report go to a `qa-artifacts/` directory
in the session scratchpad, or to a path you name.

For running it headlessly in CI after a staging deploy (`claude -p`), see
[`good-to-know.md`](good-to-know.md).

### Running the layout audit on its own

`layout-audit.js` has no dependencies and works on any page. In Playwright:

```js
const report = await page.evaluate(fs.readFileSync('layout-audit.js', 'utf8'));
```

or paste the file into the DevTools console. It returns
`{ url, viewport, elementsScanned, counts, violations: [{ type, severity, message, path, text, rect }] }`.

To regenerate the example output:

```bash
cd examples/broken-page
npm install
npx playwright install --only-shell chromium
npm run audit
```

## What it checks

The procedure (`SKILL.md`) runs in phases: intake, blast radius from the repo,
environment and fixtures, happy path (stops early if that is broken), adversarial pass,
blast-radius pass, visual audit, report. The references hold the method:
[`adversarial-method.md`](.claude/skills/qa-frontend/references/adversarial-method.md),
[`visual-audit.md`](.claude/skills/qa-frontend/references/visual-audit.md),
[`mocking-and-fixtures.md`](.claude/skills/qa-frontend/references/mocking-and-fixtures.md).
The visual audit also asks for an axe-core scan of each changed screen.

`layout-audit.js` reports these violation types:

| Type | Severity | Meaning |
| --- | --- | --- |
| `document-overflow-x` | error | the page scrolls horizontally |
| `text-overflow-x` | error | text sticks out of its box |
| `text-clipped-x` | error | text cut off horizontally without an ellipsis |
| `text-clipped-y` | warning | text cut off vertically in a box that does not scroll (line clamp is allowed) |
| `viewport-escape` | warning | a fixed or absolute element extends past the left or right edge of the viewport |
| `dialog-oversize` | error | a dialog or large fixed overlay is taller or wider than the viewport |
| `text-overlap` | error | two text elements in the same layer overlap by more than 6px in both directions |
| `click-blocked` | info | the center of a visible interactive element (link, button, form field, `tabindex`) is covered by another element |

## Limitations

- `text-overlap` compares element boxes, not the glyphs inside them. In the example's
  desktop run the plan title is a full-width block, so the price is reported as
  overlapping it although the words stop short of it.
- The audit checks the current state only: the current viewport, scroll position and
  open dialogs. `viewport-escape` checks horizontal edges only. `click-blocked` tests
  the center point and is `info` because it fires for everything behind an open modal.
- It scans the main document's light DOM: no shadow roots, no iframes. It stops after
  5000 elements, compares at most 800 text elements for overlap, and returns at most
  50 violations.
- Everything past the layout script depends on the model: how well it reads the diff,
  picks attacks and judges screenshots. Baseline comparison needs a "before" to compare
  with (production, a main-branch deploy, existing screenshot baselines).
- The Codex port uses the same skill text as the Claude Code version, which still
  mentions Claude Code terms such as the session scratchpad.

## Repository layout

```
.claude/skills/qa-frontend/   the skill: SKILL.md, references/, scripts/layout-audit.js
.claude/agents/qa-tester.md   Claude Code subagent that runs the skill
.agents/skills/qa-frontend/   the same skill for Codex
.codex/agents/qa-tester.toml  Codex custom agent
.mcp.json, .codex/config.toml Playwright MCP config
examples/broken-page/         demo page, audit runner and its committed output
good-to-know.md               tooling notes, CI recipe, design decisions
```

`.beads/`, `AGENTS.md`, `CLAUDE.md`, `.claude/settings.json`, `.codex/hooks.json` and the
`[features]` table in `.codex/config.toml` belong to the issue tracker ([beads](https://github.com/steveyegge/beads))
used while developing qagent. You don't need them to use it; don't copy them.

## License

MIT, see [LICENSE](LICENSE).
