# Mocking and fixtures — producing data the UI can't

Some attacks need data no user can type: a 400-char field label, a form config with
50 nested groups, a payload variant the backend only sends on rare accounts. When the
app is configured by a separate backend (e.g. it receives complex form configurations
over the network), fabricate the data instead of skipping the attack.

## Rule one: capture, then mutate

Don't invent payloads from the schema alone — you'll get the shape right and the
semantics wrong. Instead:

1. Load the real screen once and capture the actual config/response (network tab,
   MCP network requests, or a Playwright `page.on('response')` hook). Save it as the
   base fixture.
2. Mutate the captured payload for the attack: stretch one string to 400 chars,
   multiply one array by 50, empty one field. One mutation per fixture — otherwise
   you can't attribute the breakage.

## Delivering the fixture

Choose the lightest mechanism that works:

- **Playwright `page.route()`** — intercept the config endpoint and respond with the
  mutated fixture. Zero app changes, works against staging directly. Default choice.
- **MSW (Mock Service Worker)** — when the project already uses it (common with
  Storybook via `msw-storybook-addon`), add a handler returning the fixture. Better
  for fixtures the team should keep.
- **Ephemeral Storybook story** — for component-level isolation: write a story that
  feeds the fixture as props, then drive the naked component at
  `/iframe.html?id=<story-id>` (no Storybook chrome around it). Delete the story
  afterwards, or propose keeping it if it captures a valuable edge case.

## Generating fixtures from types/schemas

- If the config has a **JSON Schema**: `json-schema-faker` generates valid instances —
  useful for *bulk* and for discovering optional branches you didn't know existed.
- If types are **zod**: `@anatine/zod-mock` or `zod-fixture`.
- If only **TypeScript types** exist: read the types and hand-write the fixture.

Note the limit of generators: they produce *valid, random* data, while attacks need
*valid, extreme* data. Use generators to get a correct skeleton, then apply the
mutation by hand (that's where the adversarial method decides what "extreme" means
for this feature).

## Verifying the mock is actually in effect

Before drawing any conclusion from a mocked run, confirm the fixture landed: assert
on a marker value visible in the UI (e.g. the mutated label). A silently failed
interception makes every downstream "finding" false.
