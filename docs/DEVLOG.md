# Devlog — The Shepherd's Whistle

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
