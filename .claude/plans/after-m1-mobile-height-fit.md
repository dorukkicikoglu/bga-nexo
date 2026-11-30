> Status: approved 2026-11-30. **C built and committed** (`44d50f8`) the same day; **A built** the same day (checked headless with the real fit code, its docs applied; not yet on a phone), waiting for review. B on hold. In priority order: C (the reserve stacks and the other container query units get a fallback: confirmed broken on the reporter's iPhone), A (the board fits a short phone's height), B (a light halo behind the mobile disc count: on hold, see B).

# Nexo: after M1, container query fallback, board fits a short phone's height

## Context

A player on an iPhone 6/7/8 Plus (414 x 736 pt, Safari) sent two portrait screenshots:

1. **The reserve stacks are missing**: next to each avatar, only tiny grey dashes at the board's top edge (the empty stacks' dashed outlines, collapsed), and the disc counts ("5 Discs", "18 Discs") sit just above the board, on the page background, where the left one is lost over the background's dark diagonal stripe. Cause: the stacks' size uses container query units (`50cqw`), and that browser doesn't resolve them (Safari before 16, or a 16.x that fails on our pattern). A custom property accepts any tokens, so `--top-bar-stack-cell` holds `min(..., calc((50cqw ...)))` happily, but every property that reads it (a stack's size, the reserve row's `top`, the label's `top` and width) becomes invalid at computed-value time and falls back to `auto` / `unset`: the stacks have no size, the row collapses to the board's top edge, and the label, bottom-aligned in it, lands just above the edge.
2. **The board's bottom row is cut off**: portrait mobile sizes the board from the width alone (`BoardHandler.computeMobileCellSize()`, the 2026-11-30 rule "nothing above the board shrinks it"). A rough count says the fixed parts alone (BGA's top bar, the 73px reserved status bar, 13px, 10px) leave enough room on this phone, so what pushes the board down is whatever else sits above it at the page's top (BGA's player panels, or a status bar wrapped to two lines with BGA's red "N tables are waiting for you" button). So the fit has to measure where the board really starts.

Constraint from the "Confirm anyway?" fix (commit `964edc5`): WebKit (every iOS browser) still runs CSS zoom's legacy model, so `getBoundingClientRect()` under BGA's mobile zoom (`zoom` on `#page-content`) is divided by that zoom. `offsetTop` / `offsetHeight` are no way out: WebKit adjusts them for zoom too, and summing them crosses the zoom boundary at `#page-content`, where engines may disagree. So positions go through `getScreenRect()` (the engine's model tested once, then corrected), and the zoom itself is the product of computed `zoom` up the chain (`getEffectiveZoom()`), never a ratio of two measurements.

Decisions (the user's, 2026-11-30):
- **C first**, confirmed from the screenshot (no need to wait for the reporter's iOS version). Browsers that resolve container query units keep exactly what they have now; the fallback doesn't depend on the iOS version and also covers a browser that parses the units but gets our pattern wrong.
- **A as planned**: measured room (the board's real top at the page's top), an 80% shrink floor, a settle window (later changes above the board move it, never resize it), guards falling back to width-only, `getScreenRect()` / `getEffectiveZoom()` moved to `Game`.
- **B re-checked once C is in** (below: recommended to hold).

## C. Container query units: a fallback for every use

### The audit

`Game.scss` has four expressions with container query units, all `cqw`, and three `container-type: inline-size`. No `cqh`, `cqi`, `cqb`, `cqmin` / `cqmax`, `@container` or `container-name`. No TS reads or writes any of them; TS only depends on what they size (below).

| # | Where | Container (what `cqw` measures) | Breaks without it | Fallback |
|---|---|---|---|---|
| 1 | `--top-bar-stack-cell` on `#nexo-top-bar` | the top bar (as wide as the board) | every reserve stack's size and discs; through `--top-bar-reserve-end`: each `.top-bar-player`'s width and the scoreboard's left / right; through `--reserve-count-gap`: the label's place; the label's width and both lines; on mobile the reserve row's `top` | its spot term alone: `calc(var(--top-bar-cell) * 0.26 * var(--top-bar-stack-scale))`. **Identical**: the `cqw` term (half the bar beside the avatar, over 5) is the smaller one only below about 5px a spot (desktop `0.5255c - 0.6px` against `0.273c`, mobile `0.4855c - 0.76px` against `0.3276c`, `c` the spot; the minimum spot is 40px) |
| 2 | `--top-bar-stacks-bottom` on `#nexo-top-bar` | the top bar | the reserve row's `top` (desktop): the stacks' place | its inner `min()` replaced by its spot term, `var(--top-bar-cell) * 0.26`. **Identical** for the same reason (`0.5255c - 0.6px` / `0.4855c - 0.6px` against `0.26c`) |
| 3 | `--score-font` on `.top-bar-scoreboard` | the scoreboard (between the reserves) | the scores' font size (an invalid `font-size` inherits: the numbers at BGA's small text size) | its spot term alone, `calc(var(--top-bar-cell) * $top-bar-score-font-ratio)`. **Identical** on desktop; on mobile the `cqw` term is the smaller one only below about 41px a spot (at the 40px minimum, 14.0px against 14.1px, 0.6%), so the same in practice |
| 4 | `--log-tower-size` on `.log-towers` | the log row (`.towers-placed-row`) | every log row's towers (their `--cell-size`), the gaps, the replacement pill and arrow | `$log-cell-size` (30px), the most it ever is. The same wherever the row has room for the turn (a row of about 240px holds the widest turn beside a cut name); in a narrower log the name is cut shorter than usual instead (built: the widest turn still on one line in a 200px log, "A…" instead of "AV…"), and only past that would the icons overflow. No spot to derive it from: `cqw` is the only way to read the row's width in CSS |
| - | `container-type: inline-size` on `#nexo-top-bar`, `.top-bar-scoreboard`, `.towers-placed-row` | | nothing: ignored where unknown; each already has its width from its own position or its parent | none needed |

Other recent CSS checked for the same kind of failure on old iOS: none. `dvh` has a `vh` line before it, `svh` and `color-mix()` are behind `@supports`, `mask-composite` has its `-webkit-` form, `round()` is Sass's. (`text-wrap: balance` and `scrollbar-gutter` are ignored where unknown, harmlessly.)

### Detection: two layers

- **CSS**: `@supports not (width: 1cqw)`. Applies before any script runs, in any browser that doesn't know the unit (Safari before 16).
- **TS**: `Game.detectContainerUnits()`, once in `setup()` before the top bar is built: a hidden 200px box with `container-type: inline-size` that declares `--probe: min(1000px, calc(50cqw - 0px))`, and a child with `width: var(--probe)`: our exact pattern (the unit inside `calc()` inside `min()`, in a custom property declared on the container, resolved on a descendant). The child must measure 100px (`offsetWidth`, within 1px; both boxes in the same zoom, so WebKit's zoom bug doesn't matter). Anything else (0, the whole width, `auto`) puts `nexo-no-container-units` on `<html>`. This catches a browser that parses the unit but gets the pattern wrong (an early Safari 16), whatever its version.
- One SCSS mixin applies each fallback under both: `without-container-units` (`@supports not (width: 1cqw) { @content }` and `@at-root html.nexo-no-container-units #{&} { @content }`). Each fallback sits right after the rule it replaces, so it wins by order (the `@supports` block) or by specificity (the class). The mobile rule (`.mobile_version #nexo-top-bar`: the scale and the gap) is untouched: the fallbacks read both through `var()`.
- Browsers that resolve the units never match either: exactly what they have now.

### Files

| File | Action | What |
|---|---|---|
| `src/scss/Game.scss` | EDIT | The `without-container-units` mixin, with the other mixins. A fallback after each of the four declarations (table above). |
| `src/ts/Game.ts` | EDIT | `detectContainerUnits()` (static, once), called in `setup()` before the top bar is built; `CONTAINER_UNITS_FALLBACK_CLASS`. |

### What else C fixes

Everything that measures the stacks: the flights to and from the reserves start and land on real discs again (`PlayerHandler.takeDiscs()` / `addDiscs()`), the PASSED stamp and the pass banner's landing centre on real stacks, the touch tooltip sits under them, and `updateFilledStacks()` drives a label as wide as the filled stacks.

## A. Board fits a short phone's height

Unchanged from the first version of this plan, except that it now comes after C.

### Where it slots in

`computeMobileCellSize()` ([BoardHandler.ts](../../src/ts/BoardHandler.ts)) today: portrait returns `max(MIN_BOARD_CELL_SIZE, floor(widthFit))`; landscape returns `min(widthFit, heightFit)` from fixed parts, with `zoom` = `containerRect.width / CSS width` (exposed to the WebKit bug: if WebKit divides sizes too, that ratio reads 1). The portrait early return becomes the height-limited fit below; landscape keeps its fixed-parts rule but takes the chain zoom.

### The calculation (portrait, BGA's mobile layout)

All in screen px unless said otherwise.

- `zoom` = `Game.getEffectiveZoom(container)`: the product of `getComputedStyle(el).zoom` from `#nexo-board-container` up to `<html>`.
- A **snapshot** of the room, taken only with the page at its top (`scrollY <= 1`) and only inside the settle window:
  - `columnTop` = `Game.getScreenRect(#nexo-board-column).top + scrollY`: the column's top on the page. It includes everything above the board in the flow (BGA's top bar's room, player panels, the status bar, the container's padding), and never the board's own size.
  - `roomHeight` = `min(window.innerHeight, document.documentElement.clientHeight)`: with the page at its top Safari shows its toolbars, the smallest the room gets there; the `min` covers either way iOS reports `clientHeight`. Not `visualViewport.height`: it shrinks with a pinch zoom and with the keyboard (BGA's chat), so typing would shrink the board.
  - `width` = `document.documentElement.clientWidth`: the snapshot is only used at that width.
- `available` = `roomHeight - columnTop - BOARD_VIEWPORT_MARGIN`
- `heightFit` = `(available / zoom - borders) / (boardSize + extra.y)` (board px per spot; `extra.y` is the column's `--board-extra-span-y`: the avatars above and the top band)
- `floor` = `max(MIN_BOARD_CELL_SIZE, MOBILE_HEIGHT_FIT_MIN_SHARE * widthFit)` (0.8)
- `cell` = `floor(min(widthFit, max(heightFit, floor)))`

**Above the board, counted**: everything in the flow above `#nexo-board-column` when the page is at its top: BGA's top bar's room, BGA's player panels when they are above the game area, the status bar at its height then (two lines and the red button included), the container's top padding (the status bar room: 13px plus whatever the bar is short of 73px), the column's top padding (the avatars' part above the board). **Not counted**: anything that shows up after the settle window (it moves the board down, the page scrolls). **BGA's header hiding on scroll**: the snapshot is only taken at the page's top, where the header and the status bar are in place; measuring in page coordinates (`top + scrollY`) means scrolling never changes it, and a header that hides or a status bar that pins only gives more room.

### Settle window and recalculation

- **Triggers** (unchanged): window `resize` (rotation included), BGA's `onScreenWidthChange`, the container's width observer, `observeLayoutAboveBoard()` (anything above the board changing size, added or removed). All go through `requestFit()`, one fit per frame.
- **When a snapshot may be taken**: until `BOARD_FIT_SETTLE_WINDOW` (3000ms) after `BoardHandler.setup()` (BGA is still laying out the page: the 2026-11-18 lesson, a board measured only at setup sat too low), and until `BOARD_FIT_RESIZE_SETTLE_WINDOW` (1000ms) after a **real** resize (a new width, a rotation, or more than `ADDRESS_BAR_MAX_HEIGHT` of height: `BackgroundHandler` already tells these from an address bar; it will record when, `getLastRealResizeAt()`). Each fit in a window takes a fresh snapshot, so the last one wins and the board settles once BGA's layout does.
- **Outside the windows**, every fit reuses the snapshot: the inputs don't change, so neither does the size. The red tables button coming or going, the status bar wrapping, BGA's "ran out of time" panel: the board moves (the status bar room absorbs the bar up to 73px; past that it moves down by the excess), never resizes.
- **Scrolled during a window**: no snapshot (the status bar may be pinned, the header hidden). A flag, `snapshotPending`, keeps the window open until the next fit with the page at its top, from a `scroll` listener that asks for a fit when `scrollY` reaches 0 while pending (like `BackgroundHandler`'s `pendingFloatingButtonsHeight`). Meanwhile the previous snapshot applies if it has the same width, else width-only.
- **Safari's toolbars**: collapsing or expanding fires `resize` with the same width and a small height change: not a real resize, no window, the snapshot stays. Scrolling never reads anything new.
- **No feedback**: `columnTop` and `roomHeight` never follow the board's size (the gap under the board and the page's height do, and are never read). A new snapshot whose `available` is within `FIT_ROOM_THRESHOLD` (4px) of the last one keeps the last one's numbers, so a pixel of jitter never resizes the board. `--cell-size` is only written when it changes (as now).
- **Desktop and back**: a switch to the desktop layout drops the snapshot; back on mobile, a real resize opens a window.

### Guards (fall back to width-only)

- `zoom` not finite, or outside 0.2 to 3.
- BGA's `--bga-game-zoom` (on the container, which our CSS already reads) is set and differs from `zoom` by more than 5%.
- `columnTop` not finite, negative, or at or past `roomHeight`.
- `roomHeight` not finite or 0 or less.
- `heightFit` not finite or 0 or less.
- No snapshot for the current width.

The floor keeps it from ever getting tiny: never under 80% of the width-fit size, never under `MIN_BOARD_CELL_SIZE` (40px).

### Landscape

Unchanged rule (fixed parts, the stable window height), but its `zoom` becomes `Game.getEffectiveZoom(container)` instead of the rect ratio, with the same zoom guards (else today's ratio). This may also be the small board in the first screenshot, if WebKit divides sizes (unconfirmed). `--board-zoom`, `measureForBackgroundDisc()` and the desktop path keep the rect ratio: the flights, the bubble and the background disc are a separate change, once a phone confirms the popover fix.

### Files

| File | Action | What |
|---|---|---|
| `src/ts/Game.ts` | EDIT | NEW statics moved from `ConfirmPopover`: `getScreenRect()`, `getEffectiveZoom()`, the private `getZoomRectModel()` and its cache, unchanged. Constants: `MOBILE_HEIGHT_FIT_MIN_SHARE` (0.8), `BOARD_FIT_SETTLE_WINDOW` (3000), `BOARD_FIT_RESIZE_SETTLE_WINDOW` (1000), `ZOOM_MIN` / `ZOOM_MAX` (0.2 / 3), `ZOOM_CROSS_CHECK_TOLERANCE` (0.05). |
| `src/ts/ConfirmPopover.ts` | EDIT | Calls `Game.getScreenRect()` / `Game.getEffectiveZoom()`; its own copies and `ZoomRectModel` go. Behaviour unchanged. |
| `src/ts/BoardHandler.ts` | EDIT | `setup()` records its time; `computeMobileCellSize()` portrait: the snapshot and the height-limited fit with its guards; landscape: the chain zoom; a `scroll` listener only while `snapshotPending`. New private `takeRoomSnapshot()`, `getMobileZoom()`, `isInSettleWindow()`. The mobile path still clears `fittedRoom` / `lastShrink`. |
| `src/ts/BackgroundHandler.ts` | EDIT | `onResize()` records `lastRealResizeAt` after its address-bar check; `getLastRealResizeAt()`. |

## B. Light halo behind the mobile disc count: on hold

**Re-checked against C**: the label is only on the page background because the broken stacks collapse its row onto the board's top edge. With C, the row goes back to its place and the label sits inside the board's top band, about 0.47 to 0.65 of a spot below the board's top edge, on the board's marble, which is opaque there. The dark stripe can't reach it.

**Recommendation: don't ship it now.** On the marble a light halo is invisible, so it would only ever show when the label is in the wrong place, and there it would make a layout bug harder to notice (this one was found because the label was unreadable). If a screenshot with C in place still shows the label off the board, that is a layout bug to fix, and the halo can come back as a safety net then. The design, kept for that case:

- **Text**: `text-shadow` in `$reserve-count-halo-color` (`$marble-white`), three layers in em (`$reserve-count-halo`: about `0 0 0.06em`, `0 0 0.15em`, `0 0 0.3em` at decreasing strength).
- **Lines** (both `::after`, `currentColor`, 2px): `box-shadow` in the same color (`$reserve-count-line-halo`, about `0 0 0 0.05em` and `0 0 0.15em`).
- Invisible on light backgrounds (both colors look as they do now); over a dark one, the red label reads red on a light rim. Mobile only, no layout change. Checked headless (both labels over marble, white and the black arc, light and dark theme) before it ships; the label's `clip-path: inset(0px -100vw)` may need a negative bottom inset by the halo's reach.

## Verification

- `npm run build`, no errors.
- **C**, headless Chromium (`reference/scratch/`):
  - The probe in Chromium: no class. With the class forced (`html.nexo-no-container-units`): the page renders the same as without it (top bar, stacks, labels, scoreboard, log rows), compared pixel by pixel at a 40, 45, 60, 97 and 115px spot, desktop and BGA's mobile layout, with 0, 5, 12 and 25 discs in a reserve; log rows the same at 240px and wider.
  - The probe against a fake failure (the child's width forced to `auto`): the class goes on.
  - The `@supports not (width: 1cqw)` blocks: present in `nexo.css`, after their rules.
- **A**, headless Chromium, BGA's mobile layout mocked (`body.mobile_version`, `zoom` on a `#page-content` wrapper):
  - 414 x 622 (an 8 Plus with Safari's toolbars) with 150px of panels above the status bar: the column's bottom within 10px of the window's bottom at the page's top; the size no less than 80% of the width fit.
  - The same with 400px of panels: the board at exactly the floor, the page scrolls.
  - 390 x 844 with nothing above: unchanged from today (width-limited).
  - After the settle window: growing the status bar by 30px moves the board 30px down at the same `--cell-size`; removing it moves it back. A real resize (a new width) refits.
  - Scrolled during the window: no new size until back at the top.
  - Every guard: `zoom` forced to 0, NaN, 5, a `--bga-game-zoom` 10% off; `columnTop` past the window: width-only.
  - The popover still opens under the confirm button (helpers moved, behaviour unchanged).
- Not checkable here: real WebKit, old or new. TESTING.md lists the iPhone checks.

## Questions / conflicts

- **C's log fallback is not identical** in a log narrower than about 240px: the widest turns run past the row's edge instead of shrinking. Only in browsers without the units; phones' logs are wider.
- **C's TS probe** adds a class on `<html>` (like `PrefHandler`'s): it must run before anything measures the stacks; `setup()` builds the top bar after it.
- **A reverses part of the 2026-11-30 rule** (approved): what is above the board when the page settles now shrinks it (to 80% at most); what shows up later still only moves it. SPEC and CLAUDE.md updated below.
- **A status bar taller than 73px after the window** (two lines and the red button showing up mid-game) pushes the board down by the excess and cuts that much off its bottom until the page is scrolled: the price of never resizing mid-game (approved). One taller at load is counted.
- **Landscape's zoom** changes source (chain instead of rect ratio). Same result on Chrome and Firefox; on WebKit it fixes a board that may be half size. Drop it from this change if you'd rather wait for a phone.
- **B on hold** (above): say if you'd rather ship it now anyway.

## Doc diffs (applied with the code)

**SPEC.md > Turn sequence, step 1, Board view**, replace:

> **[BGA]** On a phone (BGA's mobile layout, 2026-11-30) nothing shown above the board (BGA's "ran out of time" panel, tall player panels) shrinks it: it moves down and the page scrolls. Held upright, the board is as wide as the game area, whatever the height; held sideways, it fits the window's height under BGA's top bar and the status bar's tallest usual state (with the red button), never wider than the game area. No panel above the board.

with:

> **[BGA]** On a phone (BGA's mobile layout, 2026-11-30), held upright, the board is as wide as the game area unless that would take it past the screen's bottom with the page at its top: then it shrinks so the whole board shows under everything above it (BGA's header, player panels, the status bar), but never below 80% of its full width; past that the page scrolls a little. What is above it is measured once the page has settled (its first seconds, and after a rotation or a new window size): anything shown above it later (BGA's "ran out of time" panel, the red "tables waiting" button wrapping the status bar) moves the board down instead of resizing it. Held sideways, it fits the window's height under BGA's top bar and the status bar's tallest usual state (with the red button), never wider than the game area. Scrolling, and Safari's toolbars showing or hiding, never resize it. No panel above the board.

**SPEC.md > Milestones**, under "After M1, mobile board size ignores panels above it", add:

> - After M1, reserves on older iPhones (2026-11-30): on browsers that don't resolve CSS container query units (Safari before iOS 16, or one that gets them wrong), the reserve stacks were missing and the disc counts sat above the board; the stacks, the scoreboard's numbers and the log rows' towers now have a fallback, the same sizes everywhere else. Client only. Checklist: `.claude/TESTING.md` > After M1: reserves on older iPhones.
> - After M1, board fits a short phone's height (2026-11-30): held upright on a phone, the board shrinks (to 80% of its width at most) so its whole height shows under what is above it when the page settles; later changes above it only move it (see Turn sequence, step 1). Client only. Checklist: `.claude/TESTING.md` > After M1: board fits a short phone's height.

**CLAUDE.md > Layout > Board**, replace the start of the mobile paragraph:

> **[BGA] Mobile** (2026-11-30, `body.mobile_version`): `computeMobileCellSize()` instead, never the column's top, so anything above the board (BGA's "ran out of time" panel, tall player panels) moves it down instead of shrinking it: portrait (`innerWidth <= innerHeight`) the container's width alone; landscape [...] capped by the width.

with:

> **[BGA] Mobile** (2026-11-30, `body.mobile_version`): `computeMobileCellSize()` instead. Portrait (`innerWidth <= innerHeight`): the container's width, limited by the height: a **room snapshot** (`takeRoomSnapshot()`: the column's top on the page, `Game.getScreenRect()` plus `scrollY`, so everything above it counts; `min(innerHeight, documentElement.clientHeight)`; the width it was taken at) gives `heightFit`, never under `MOBILE_HEIGHT_FIT_MIN_SHARE` (0.8) of the width fit nor `MIN_BOARD_CELL_SIZE`. The snapshot is only taken with the page at its top, within `BOARD_FIT_SETTLE_WINDOW` (3s) of setup or `BOARD_FIT_RESIZE_SETTLE_WINDOW` (1s) of a real resize (`BackgroundHandler.getLastRealResizeAt()`: a new width, a rotation, not an address bar); scrolled during a window, it waits for the page's top (`snapshotPending`). Outside the windows every fit reuses it, so anything appearing above the board later (BGA's "ran out of time" panel, the red tables button wrapping the status bar) moves the board without resizing it; a new snapshot within `FIT_ROOM_THRESHOLD` of the last keeps the last. Any guard failing (the zoom not finite or outside 0.2 to 3, more than 5% from `--bga-game-zoom` when that is set; the column's top or the room not finite or out of range; no snapshot at this width) gives the width fit alone. The zoom is `Game.getEffectiveZoom()` (computed `zoom` up the chain), never a rect ratio: WebKit's zoom bug (Conventions). Landscape: the window's stable height [...] capped by the width, with that zoom too.

**CLAUDE.md > Layout > Players on the board's top edge, Sizing**, after "(checked headless: desktop 97px spot, 25px stacks; mobile 115px spot, 30px stacks; ...)", add:

> Without container query units (C, 2026-11-30) the stacks take their spot term alone, the same size at every board size (the `50cqw` term only wins below about 5px a spot): see Conventions > Container query units.

**CLAUDE.md > Conventions**, after "Never put `transform` on an element you later `cloneNode`", add:

> - **Container query units need a fallback** (2026-11-30: the reserve stacks were missing on an iPhone, Safari before 16): a custom property holding `cqw` is accepted anywhere, but every property reading it becomes invalid at computed-value time (`auto` / `unset`) where the unit isn't resolved. Every `cqw` expression gets a fallback through the `without-container-units` mixin, which applies under `@supports not (width: 1cqw)` and under `html.nexo-no-container-units`, the class `Game.detectContainerUnits()` sets when a probe of our exact pattern (the unit in `calc()` in `min()`, in a custom property declared on the container, resolved on a descendant) measures wrong. Prefer a fallback that gives the same size (a spot-based term) over a fixed one. The four today: `--top-bar-stack-cell`, `--top-bar-stacks-bottom`, `--score-font`, `--log-tower-size`.
> - **WebKit's CSS zoom** (2026-11-30): every iOS browser runs CSS zoom's legacy model, so under BGA's mobile zoom (`zoom` on `#page-content`) `getBoundingClientRect()` comes back divided by the zoom (positions; sizes possibly too), and `offset*` are zoom-adjusted as well. Chrome 128+ and Firefox return screen px. Read a rect in screen px with `Game.getScreenRect()` (the engine's model tested once, position and size separately) and a zoom with `Game.getEffectiveZoom()` (computed `zoom` up to `<html>`), never a rect ratio. A `position: fixed` element in `<body>` divides its `left` / `top` by its own effective zoom (`ConfirmPopover`). Not yet applied to the flights, the tower bubble, `--board-zoom` and the background disc (WebKit bugs 77998, 185034). **Not yet confirmed on a real iPhone**: inferred from the WebKit bugs and the "Confirm anyway?" card's place in a player's screenshot, checked headless in Chromium only; update this once the popover fix (commit `964edc5`) has been tested on a phone (whether WebKit divides sizes too, whether BGA's zoom is on `#page-content` only).

**TESTING.md**, two new sections:

> ## After M1: reserves on older iPhones
>
> Deploy `modules/js/Game.js` and `nexo.css`. No server change.
>
> - [ ] On the reporter's iPhone (or any iOS 15): each player's 5 reserve stacks show beside their avatar, filled with their discs; the disc count sits under them, inside the board's top band; the scores are full size; log rows show their towers.
> - [ ] Discs fly from and back to the stacks as usual; the PASSED stamp sits over the stacks.
> - [ ] Any current browser, with the fallback forced from the console (`window[0].document.documentElement.classList.add('nexo-no-container-units')`): the top bar, the stacks, the counts, the scores and the log rows look exactly as before (remove the class: nothing changes).
> - [ ] Any current browser without forcing it: everything exactly as before.
>
> ## After M1: board fits a short phone's height
>
> Deploy `modules/js/Game.js` and `nexo.css`. No server change. Check on an iPhone (Safari) and in a phone emulator (Chrome DevTools device mode, BGA's mobile layout).
>
> - [ ] Short phone, portrait (iPhone 6/7/8 Plus, 414 x 736; or 414 x 622 in the emulator): at the page's top the whole board shows down to its bottom row, about 10px above the screen's bottom (Safari's toolbars showing), without scrolling.
> - [ ] Tall phone, portrait (390 x 844): the board is as wide as before.
> - [ ] Something very tall above the board when the page settles (in the emulator: `window[0].document.getElementById('page-title').style.paddingBottom = '400px'`, then rotate to landscape and back, which opens a settle window): the board is at most 20% smaller than its full width and the page scrolls. Without the rotation, the same padding only moves the board down.
> - [ ] Mid-game, BGA's red "tables waiting" button appearing and disappearing in the status bar, or the title wrapping: the board never changes size (it may move down and back).
> - [ ] Scrolling down and up, Safari's toolbars collapsing and showing: the board never changes size.
> - [ ] Rotating to landscape and back: it refits each time, the whole board showing in portrait.
> - [ ] "Confirm anyway?" still opens under the confirm button.
> - [ ] Desktop: the board sizes exactly as before.
