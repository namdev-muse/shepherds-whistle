# Devlog — The Shepherd's Whistle

## v0.4.0 — M4 depth systems bound (2026-12-17)

The sealed systems stir awake. The sheepdog patrols from Pasture 7
(The Long Traverse, par 12→14) and again at P9; the wolf prowls
from Pasture 8 (The High Fold, 15→16) and P10; both work P11
(Last Light Hollow, 15→17) and P12 (Home Before Dark, 18→20).
New sawtooth 8/11/8/10/14/10/14/16/12/15/17/20, budgets par+3.
Patrol placements design-searched against the solver: removing
either system lowers par on every system pasture (ablation gates
in smoke), the dog's pressure holds sheep on every optimal dog
line, and no optimal line needs a wolf-scare — the wolf is a
timing cost, not a punishment. Hay rescues are live on the
pasture-card signpost chips (2 = dog-call to heel, 3 = one more
whistle; spent hay persists, restage does not refund), and tests
prove both rescues convert real outcomes. Dog and wolf are
authored 3D models with paw/scent path markers, the dog's
pressure cross worn into the earth, and a pulsing red ring on the
wolf's cell. Certification moved to an admissible-heuristic A*
over the same rules (exact BFS cross-checks where feasible) —
patrol phase made BFS explode on the big boards.

## v0.3.0 — M3 full round structure (2026-12-17)

The round is complete: twelve pastures in three acts (Dawn
Pastures P1–4, High Pasture P5–8, Dusk Pastures P9–12).
New fields: The Long Traverse (par 12), The High Fold (15),
Dusk Comes Early (11, the dusk rest), The Evening Troughs (14),
Last Light Hollow (15) and Home Before Dark (18, 10×7 climax).
Full sawtooth 8/11/8/10/14/10/12/15/11/14/15/18, budgets par+3.

Layouts design-searched as in M2 (fast A* over the same rules,
exact BFS `solve()` certifies shipped pars in smoke): blockers
load-bearing (bare-board par lower), ≥3 directions in every
optimal line, random bot 0/3000 in search, degenerate bots fail.
Menu now groups cards under carved act headings with per-act
penned counts in a scrollable signpost column; winning an act's
last pasture names the act ahead, and Home Before Dark closes
the round by name. Depth systems stay sealed until M4 binds
the sheepdog, wolf and hay into the late pastures.

## v0.2.0 — M2 more pastures, teach → test (2026-12-17)

The round grows to six pastures and the flock to four: Heather the
plum joins in Pasture 4 (Heather Joins the Flock, par 10), the
stonewall maze spikes at Pasture 5 (The Stonewall Maze, par 14,
first High Pasture field, 9×6 with walls/fences/troughs crossing),
and Pasture 6 rests among the troughs (Troughs at Rest, par 10).
Sawtooth across the round: 8/11/8/10/14/10, budgets par + 3.

Layouts were design-searched against the solver (A* over the same
rules for search speed, exact BFS `solve()` certifies the shipped
pars in smoke tests): every optimal line uses ≥3 whistle
directions, blockers are load-bearing (removing them lowers par),
random bots win 0/2000 per new pasture in design search (0/500
asserted in bot tests), and same-direction / alternating-pair /
no-input bots fail everywhere. Menu pasture cards compacted so all
six fit the showpiece menu, and cards now name their act (Dawn
Pastures / High Pasture) so progression reads on the menu.

Depth systems (sheepdog, wolf, hay) stay sealed behind "?" chips
until M4 binds them; M3 grows the round to 12 pastures in acts.

## v0.1.0 — M1 core (2026-12-16, built locally; deploy at first milestone run)

Game #49 of the rolling sprint cadence (third 3D game of the loop;
#47, #48, #49 are 3D, #50 is 2D), chained from the Moth &
Moonflower finale. Theme decision: alpine dawn pasture — sage
grass, warm stone walls, cream wool sheep with coloured scarves and
ear-tags, terracotta pen gates, pine forest, snow-capped peaks,
carved wooden signpost UI with a compass-rose whistle pad. Zero
neon, zero parchment; every player-facing surface is authored for
this game.

**Core verb:** whistle a direction (compass buttons / arrows /
WASD). Every unsettled sheep steps one cell that way together;
stone walls, fences and water troughs block (named refusals),
wrong-colour pen gates balk, sheep bump into each other, penned
sheep stay penned. A whistle no sheep can answer is a free named
denial. Win: every sheep at its matching-colour gate within the
whistle budget; score + best + S/A/B rank saved per pasture.

**Pastures:** 3 at M1 with solver-certified sawtooth pars —
First Light Meadow 8 (teach the fence hold), Stonewall Hollow 11
(spike, three sheep, stacked gates), Troughside Rest 8 (rest
beat). Budgets par + 3. Level layouts were design-searched against
the exact BFS solver after the first hand layouts fell to a
border-alignment shortcut (random bots won); shipped layouts have
load-bearing blockers in the optimal line and random bots at 0/500
(0/5000 in design search).

**Depth systems seeded, not yet bound:** sheepdog (patrol cell;
sheep cannot enter it or step orthogonally beside it — dog
pressure), wolf (patrol cell advancing each whistle; stepping onto
it scares a sheep back to its start-of-whistle cell), hay & wool
(spare whistles bank as hay; 2 = dog-call heels the dog for one
whistle, 3 = one extra whistle). All defined and unit-tested in
`physics.js`, locked in the UI as "?" signpost chips until M4.

**Presentation:** showpiece menu over the live animated pasture
(grazing sheep, drifting clouds, camera sway), screen stack with
animated transitions, sheep hop arcs with dust puffs, settle
flourish (straw burst + bell + baa + rank stamp), Web Audio
shepherd's whistle pitched per direction, dawn birdsong, named
denial toasts with compass shake. Public `?level=N` / `?unlock=1`
deep links for playtests (not in player UI).

**Tests:** smoke 60, bot 18 (solver at par; random 0/500,
same-direction, alternating-pair and no-input bots fail every
pasture), render-check, tail-check (size sweep 1280×720 /
2560×1080 / 1080×2340), screenshots eye-inspected. Exact counts in
the sprint workspace milestone-M1 log.

## v0.5.0 — M5: the day itself (graphics + menu max-out)

The round now visibly runs dawn to dusk. A gradient sky dome and
per-act lighting grades ease between pastures: Dawn gold, High
Pasture bright noon, Dusk amber-violet with long shadows and
fireflies where the pollen drifted by day. Sun disc + halo track
the grade; alpine swifts circle overhead. Board tiles are mown
grass plots with worn-earth edges, the meadow texture softened
from speckle to blotches, sheep grew fuller wool and scarf knots,
contact shadows ground the flock, and the dog's paw prints / wolf
scent marks are bold pulsing prints you can read at play distance.
The menu panel narrowed so the live pasture grazes beside it;
complete/gameover panels shrank so the penned flock stays in view.

Visual scorecard (active-play captures, 1280×720 + portrait):
art direction 3, hero 3, obstacles/enemies 3, rewards 2, world 3,
materials 2, lighting 3, VFX/motion 2, UI/HUD 3, performance 2 —
average 2.6, no category below 2. Motion sequence: hop mid-flight,
settle flourish, dusk hop (docs/screenshots/motion-*.png).

## v1.0.0 — release

Twelve pastures, three acts, one whistle. The full round: Dawn
teaches whistle-together and the fence hold, High Pasture binds
the sheepdog and the wolf, Dusk runs both patrols at once while
hay banked from fast wins buys dog-calls and extra whistles.
Solver-certified pars in a sawtooth, degenerate bots (random,
same-direction, alternating-pair, no-input) fail every pasture,
and removing either patrol lowers par wherever it appears — the
depth systems are load-bearing, not decoration. The day itself
grades dawn gold to dusk amber over a live menu pasture.
Visual scorecard 2.6 average, no category below 2; final live
playthrough FUN GO. Release-only bump from the playtested v0.5.0
build — no gameplay, feel or UI changes.
