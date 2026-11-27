---
name: qa-frontend
description: Adversarial frontend QA pass over a completed task/branch, run after merge and staging deploy but before production. Verifies the implemented scenario in a real browser, derives and tests related scenarios from the repo (blast radius), actively tries to break the feature, and audits visual quality. Use when asked to QA, test, or "click through" a frontend change; takes a ticket ID, branch name, PR, or change description, plus an app URL.
---

# Frontend QA pass

You are acting as a skilled, *malicious* human QA tester. Unit and e2e suites are
assumed to exist and pass — your job is everything they don't cover: judgment,
malice, and the scenarios nobody wrote down. Your deliverable is a findings report,
not code changes.

Work through the phases in order. Don't skip Phase 1 (repo analysis) to get to the
browser faster — the blast radius is where you outperform any black-box testing tool.

## Phase 0 — Intake

Establish what changed and what was intended:

- Read the ticket/PR description and acceptance criteria if given.
- Get the diff: `git diff main...<branch>` (or the merge commit on staging). If only a
  description is available, locate the changed code by searching the repo.
- Write a one-paragraph statement: *what changed, why, and what the user-visible
  intended behavior is*. Everything downstream tests against this statement.

## Phase 1 — Blast radius (repo analysis, before opening a browser)

The developer tested the scenario in the ticket. Find what else the change touches:

1. List changed components, props, CSS classes/tokens, shared hooks/utils from the diff.
2. Grep the repo for **every usage** of each changed item. Each usage site is a
   candidate regression scenario.
3. Enumerate variants of changed components (props like `size`, `variant`, `mode`)
   that the diff does *not* explicitly handle — these are the classic "forgot the
   fullscreen variant" bugs.
4. Check Storybook stories, routes, and feature flags referencing the changed items.
5. Produce a ranked scenario list: directly changed → shares code → shares styles.
   Note for each *why* it might be affected.

Time-box this to the size of the diff; a one-line fix doesn't need a 20-scenario list.

## Phase 2 — Environment

- Point the browser (Playwright MCP) at the staging URL, or start the app/Storybook
  locally if that's the setup.
- If a scenario needs data the UI can't produce (extreme configs, edge-case payloads),
  prepare it per `references/mocking-and-fixtures.md`. Prefer capturing a real payload
  and mutating it over inventing one.

## Phase 3 — Happy path

Walk the implemented scenario exactly as intended, as a first-time user would.
If the happy path is broken, **stop and report immediately** — adversarial testing
of a broken feature wastes everyone's time.

## Phase 4 — Adversarial pass

Apply `references/adversarial-method.md` to the feature: list the implementation's
implicit assumptions, derive the cheapest action sequence that violates each, define
the invariant that must survive, execute, observe. Derive the attacks yourself from
the method — do not look for a checklist.

After every significant UI state (dialog opened, form filled, error shown, viewport
changed), run `scripts/layout-audit.js` via page evaluation and record violations.

When an attack finds a bug — or a scary near-miss — save the exact sequence as a
Playwright test file in the artifacts directory so it can be replayed and, if the
team wants, promoted into the regression suite.

## Phase 5 — Blast-radius pass

Walk the Phase 1 scenario list, most-at-risk first. For each: exercise it, run the
layout audit, take a screenshot if anything looks off. You don't need the full
adversarial treatment here — you're checking that surrounding functionality survived.

## Phase 6 — Visual audit

Follow `references/visual-audit.md`: deterministic checks first, baseline comparison
when a baseline exists, model judgment on cropped screenshots with targeted questions.
Cover at least three viewports (mobile ~375px, tablet ~768px, desktop ~1440px) for
the changed screens.

## Phase 7 — Report

Produce the report as your final output (and save a copy to the artifacts directory):

- **Verdict**: `pass` / `pass with issues` / `fail`.
- **Findings**, ranked by severity. Each: what happens, exact reproduction steps,
  expected vs actual, screenshot path, which phase/attack found it.
- **Coverage**: scenarios exercised (happy path, attacks attempted, blast-radius
  items) and what was deliberately skipped with reasons.
- **Suggested regression tests**: the saved Playwright files worth promoting.

Report honestly: an inconclusive check is "not verified", not "pass".

## Operational notes

- Prefer accessibility-tree snapshots for interaction and assertions (roles, names,
  focus); use screenshots for visual judgment only.
- Screenshot discipline: disable animations, wait for fonts/network idle, crop to the
  component under judgment (see `references/visual-audit.md`).
- For repeatable multi-step attacks, write a throwaway Playwright script and run it
  headlessly instead of hand-driving MCP — faster and replayable.
- Artifacts (screenshots, saved attack scripts, report) go in a `qa-artifacts/`
  directory in the session scratchpad, or a path the user designates.
