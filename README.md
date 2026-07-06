# qagent — adversarial frontend QA agent

A Claude Code setup that plays the role of a malicious human QA tester. It picks up a
task **after** code review, merge, and staging deploy — and **before** production — then:

1. **Verifies the implemented scenario** by driving a real browser (Playwright MCP).
2. **Computes the blast radius** from the repo: finds every place the changed
   components/styles are used and tests the scenarios *around* the change that the
   ticket never mentioned.
3. **Actively tries to break the feature** using a general adversarial method
   (not per-component checklists — it derives attacks from the implementation's
   implicit assumptions).
4. **Audits visual quality** with a three-layer approach: deterministic layout checks
   (`layout-audit.js`), baseline diffing, and model judgment on cropped screenshots.
5. **Fabricates extreme data** when the UI can't produce it (backend-config mutation,
   MSW/route interception, ephemeral Storybook stories).

This is *not* a replacement for unit/e2e suites — those are assumed to exist and pass.

## Layout

```
.mcp.json                                  Playwright MCP server config
.claude/
├── agents/
│   └── qa-tester.md                       Subagent: runs a QA pass in its own context
└── skills/
    └── qa-frontend/
        ├── SKILL.md                       The phased QA procedure
        ├── references/
        │   ├── adversarial-method.md      How to derive attacks (the malice)
        │   ├── visual-audit.md            How to judge "does it look broken"
        │   └── mocking-and-fixtures.md    Fabricating data the UI can't produce
        └── scripts/
            └── layout-audit.js            Deterministic layout defect detector
good-to-know.md                            Tooling facts, techniques, links
```

## Setup (fresh machine)

Prerequisites:

- **Node.js 18+** (for `npx`, which runs the Playwright MCP server and downloads
  browsers).
- **Claude Code** installed and logged in (`npm i -g @anthropic-ai/claude-code`,
  then `claude` once to authenticate).

Steps:

1. **Copy into the frontend repo** — the skill greps the product code for blast-radius
   analysis, so it must run *inside* the repo it tests:
   - `.claude/agents/qa-tester.md` → `<frontend-repo>/.claude/agents/`
   - `.claude/skills/qa-frontend/` → `<frontend-repo>/.claude/skills/`
   - `.mcp.json` → repo root. If the repo already has one, merge the
     `playwright` server entry instead of overwriting.

   Do **not** copy `.beads/`, `AGENTS.md`, or `CLAUDE.md` — those track the
   development of qagent itself, not its runtime.

2. **Approve the MCP server.** On the first `claude` start in the repo, Claude Code
   asks whether to trust the project-scoped `playwright` MCP server from `.mcp.json` —
   approve it. (Check it's up with `/mcp`.)

3. **Pre-download the browser** (optional but avoids a ~130 MB download mid-QA-run):

   ```
   npx playwright install chromium
   ```

4. **Tame permission prompts** (optional). A QA pass makes dozens of browser calls;
   either accept prompts as they come, or allowlist the Playwright MCP tools in the
   repo's `.claude/settings.local.json`:

   ```json
   { "permissions": { "allow": ["mcp__playwright__*"] } }
   ```

## Usage

In Claude Code, inside the frontend repo:

```
/qa-frontend TICKET-123 on https://staging.example.com
```

(a branch name, PR number, or plain description of the change works too — plus the
URL to test against, or ask it to start the app locally.)

To keep the long browser transcript out of your main conversation, run it as the
subagent instead:

```
Use the qa-tester agent to QA TICKET-123 on https://staging.example.com
```

The deliverable is a report: verdict, ranked findings with reproduction steps and
screenshots, coverage, and saved attack scripts worth promoting into the regression
suite. For running this headlessly in CI after a staging deploy, see
`good-to-know.md`.

## Planning

Development of qagent itself is tracked in beads (`bd list`) — not needed to *use* it.
