# Good to know

Facts, techniques, and links worth keeping around for this project.

## Browser control

- **Playwright MCP** (`@playwright/mcp`, Microsoft, official) is the browser arm of
  the agent. Its killer feature for QA is **accessibility-tree snapshots**: the agent
  sees roles, names, and focus state as structured text — ideal for focus-trap and
  keyboard checks, and far cheaper/more reliable than vision for interaction. It also
  does element-scoped screenshots (needed for the crop-to-component technique).
  Docs: https://playwright.dev/docs/getting-started-mcp
- **Chrome DevTools MCP** (Google) adds performance traces, console, and network
  inspection if we ever need deeper diagnostics than Playwright MCP exposes.
- Hybrid pattern that works best: *explore interactively via MCP; persist anything
  worth repeating as a throwaway Playwright script run via Bash*. Scripts are
  replayable, reportable, and can be promoted into the team's regression suite.

## Playwright Test Agents (official, complementary)

`npx playwright init-agents --loop=claude` (Playwright ≥ 1.59) generates three
subagent definitions into `.claude/agents/`: **planner** (explores the app, writes a
Markdown test plan), **generator** (turns the plan into verified test files),
**healer** (re-runs failures, diagnoses via console/network/snapshot, repairs the
test or marks the functionality broken). Useful for the "promote found attacks into
durable tests" step; does not replace the adversarial pass.
Docs: https://playwright.dev/docs/test-agents

## Visual judgment — what actually works

- **Heuristics first.** Most "looks broken" defects (overflow, clipping, overlap,
  off-screen) are mechanically detectable; research consistently shows simple
  detectors beat LLM judgment for this class. LLM judgment is the *third* layer,
  not the first.
- **Models judge change better than quality.** Given a before/after pixel diff, the
  question becomes "is every changed region explained by the ticket?" — much more
  tractable than "is this good design?".
- **Crop to the component** before asking a model anything; full-page screenshots
  bury the defect.
- **Ask targeted questions** ("is any text cut off? does anything overlap?") instead
  of "does this look right".
- **Stabilize screenshots**: kill animations, await `document.fonts.ready` and
  network idle — otherwise diffs drown in noise.

## Useful tools

| Tool | What for |
| --- | --- |
| `@axe-core/playwright` | a11y scan; contrast + ARIA findings feed both visual and focus testing |
| `odiff` / `pixelmatch` | fast standalone pixel diffing when not using `toHaveScreenshot` |
| Chromatic / Percy / Argos / Lost Pixel | hosted visual baselines per Storybook story — use instead of building baseline storage |
| MSW + `msw-storybook-addon` | network mocking the team can keep; Storybook integration |
| `json-schema-faker`, `@anatine/zod-mock` | valid-but-random fixtures from schemas (skeletons for hand-tuned extreme fixtures) |
| Playwright `page.route()` | zero-integration payload interception against staging |

## CI / staging integration (post-deploy, pre-production gate)

Pattern for running the QA pass headlessly after a staging deploy:

```yaml
# after the staging-deploy job
- run: |
    claude -p "/qa-frontend ${{ github.event.pull_request.number }} \
      --url https://staging.example.com" \
      --output-format json > qa-report.json
```

- `claude -p` (print/headless mode) runs the skill non-interactively; the MCP servers
  from `.mcp.json` are available. Use `--permission-mode acceptEdits` or a tailored
  `settings.json` allowlist so browser/Bash calls don't prompt.
- Post the Phase 7 report as a PR comment (`gh pr comment`) and upload `qa-artifacts/`
  (screenshots, attack scripts) as a build artifact.
- Exit gating: parse the verdict from the report; `fail` blocks the production
  promote job, `pass with issues` warns.
- Keep the QA run **non-blocking at first** (report-only) until false-positive rate
  is known; only then wire it as a gate.

## Design decisions (and why)

- **No custom MCP server.** Everything needed already exists: browser (Playwright
  MCP), repo access + scripts (built-in tools), screenshot reading (built-in Read).
  A custom MCP would only make sense to expose this outside Claude Code.
- **Adversarial knowledge is a method, not a checklist.** Per-component recipes would
  require a human to pre-invent every attack, defeating the agent's purpose. The
  skill teaches derivation (assumptions → violations → invariants); examples appear
  only as illustrations. (Decision from 2026-07-06 review.)
- **Deterministic checks are a script, judgment is the agent.** `layout-audit.js`
  returns facts; the agent decides where to point it and interprets results.
- **Subagent for the QA pass.** Browser transcripts are long; running QA as the
  `qa-tester` subagent keeps them out of the main conversation and returns only the
  report.
