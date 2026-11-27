# Adversarial method — deriving attacks from assumptions

This is a *method*, not a checklist. Do not memorize component-specific attacks;
derive them. A checklist would only cover components someone already thought about —
your value is breaking the ones nobody did.

## The derivation loop

For the feature under test:

1. **List the implicit assumptions.** Read the diff and the UI and write down what the
   implementation silently takes for granted. Assumptions hide in what the code
   *doesn't* handle: every `if` without an `else`, every handler that assumes it runs
   once, every layout that assumes content of a certain size, every async call that
   assumes it resolves before the user acts again. Write them as concrete sentences:
   "assumes the title fits on one line", "assumes the trigger can't fire while the
   dialog is animating open", "assumes the input only ever receives keystrokes".
2. **Design the cheapest violation.** For each assumption, find the shortest
   *user-reachable* action sequence that violates it. If a user can't reach it through
   the UI, check whether data can (then fabricate that data — see
   `mocking-and-fixtures.md`). If neither can, drop it; you're testing the product,
   not the type system.
3. **State the invariant.** Before executing, write down what must remain true no
   matter what: "at most one dialog exists", "focus is always on a visible element",
   "the document never scrolls horizontally", "the stored value equals what's
   displayed". An attack without an invariant is just clicking around.
4. **Execute and observe.** Run the sequence, check the invariant (layout invariants
   via `layout-audit.js`, behavioral ones via the accessibility tree and app state).
   Violated invariant = finding. Survived = note it as covered and move on.

Prioritize assumptions the diff most plausibly disturbed, then assumptions whose
violation would be most severe. Time-box: a handful of well-chosen attacks beats an
exhaustive sweep.

## Attack categories

Use these as *generators* — each is a question that produces assumptions to attack,
for any component you'll ever meet, including ones that don't exist yet.

### 1. State-machine abuse
Every interactive element is a state machine; developers implement the transitions
they imagined, in the order they imagined them. Ask: *what does the code assume about
the order and multiplicity of events?* Attack: perform steps out of order, repeat a
step, trigger a transition while another is mid-flight (animations!), interrupt a flow
(navigate away, refresh, back button) and return, enter a state through a side door
(deep link, browser history).

### 2. Input extremes
Ask: *what does the code assume about the shape and size of what arrives?* Attack
along two independent axes — **value** (empty, enormous, boundary-adjacent,
legal-but-unusual: emoji, RTL text, combining diacritics, zero-width characters,
whitespace-only, strings that look like markup or code) and **delivery** (typed vs
pasted, autofilled, IME-composed, dropped, edited mid-string, selected-and-replaced,
undone/redone). A field that survives typed input often breaks on paste, because paste
skips the keystroke handler.

### 3. Timing and races
Ask: *what does the code assume finishes before the user's next action?* Attack: act
while a request is in flight, repeat the triggering action rapidly, slow the network
(CDP throttling) so in-flight windows get long enough to hit, act before data/hydration
lands, make responses arrive out of order.

### 4. Focus, keyboard, and modality
Ask: *what does the code assume about how the user operates it?* Attack: do the whole
flow keyboard-only; watch where focus goes when things open, close, or the focused
element disappears; walk the Tab cycle forward and backward; try it on touch where
hover doesn't exist. Focus is state too — category 1 applies to it.

### 5. Layout and content stress
Ask: *what content size and shape was this designed around?* Attack with content that
changes the boxes: unbreakable strings (long words, URLs, 400 chars without spaces),
empty content, huge item counts, extreme viewports, 200% zoom, enlarged user font
size. The invariants here are mechanical — run `layout-audit.js` and let it judge.

### 6. Environment and persistence
Ask: *what does the code assume about the world outside the tab?* Attack: refresh in
every interesting state, open a second tab on the same state, let the session expire
mid-flow, go offline at the worst moment, clear or fill storage, change locale and
timezone.

### 7. Duplicate and concurrent triggers
Ask: *how many paths lead to this state, and what if several fire?* Multiple buttons
opening the same surface, click plus keyboard shortcut, the same trigger clicked
through an overlay that should — but might not — block it. This is category 1's
multiplicity question applied across triggers; it deserves its own attention because
each trigger's author assumed theirs was the only one.

## Worked illustration (of the method — not a recipe)

Ticket: "make info modals narrower". Deriving, not recalling:

- Diff touches `Modal`'s width styles → **assumption**: all modal contents fit a
  narrower box → *layout stress*: open every modal variant found in the blast radius
  (grep `Modal` usages — the fullscreen video variant nobody mentioned), audit layout.
- A modal is a state machine → **assumption**: open fires once → *duplicate triggers*:
  click the (i) trigger, then click another (i) behind/near the overlay; invariant:
  at most one dialog in the DOM.
- Opening moves focus → **assumption**: focus lands in the modal and returns on close
  → *focus*: open with keyboard, Tab through, Escape; invariant: focus is always on a
  visible, relevant element.
- Title is rendered text → **assumption**: titles are short → *input extremes* via
  data: fabricate a config with a 400-char title, with and without spaces; invariant:
  no horizontal document scroll, dialog stays within viewport.

Every attack above came from asking a category question about the actual change. Do
that — for whatever component is in front of you.
