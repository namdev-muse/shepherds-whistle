// The Shepherd's Whistle v0.5.0 — pure deterministic simulation.
// No DOM, no canvas, no Math.random in the sim. The exact BFS
// solver searches over sheep positions (plus dog/wolf patrol phase)
// by applying applyWhistle itself, so every par is certified by the
// same rules the player plays.
//
// One readable verb: whistle a direction (N/E/S/W). Every unsettled
// sheep steps one cell that way if it can; settled sheep stay penned.
// Stone walls, fences and water troughs block (the sheep stays, and
// the refusal is named). A sheep will not enter a wrong-colour pen
// gate (named, stays). Sheep block each other: movement resolves in
// flock order, so a sheep whose target cell is still occupied bumps
// and stays. A whistle where no sheep can move at all is a free
// named denial ("the flock is penned against the wall") and costs
// nothing. Win: every sheep settled on its matching-colour pen gate
// within the whistle budget (par + 3).
//
// Depth systems, defined + unit-tested at M1, bound into pastures
// at M4 (sheepdog from P7, wolf from P8, both in P11-P12; every
// placement design-searched so removing the system lowers par —
// ablation gates in smoke tests):
//  (a) Sheepdog — the dog stands on a patrol cell (ping-pong along
//      its path, advancing one cell after each paid whistle). Sheep
//      cannot enter the dog's cell, and will not step onto a cell
//      orthogonally adjacent to the dog (dog pressure): the dog
//      holds a cross-shaped patch of pasture. Named refusals.
//  (b) Wolf — a patrol cell (ping-pong, advancing after each paid
//      whistle). The wolf cell you see is where it stands for your
//      next whistle; a sheep that steps onto it is scared back to
//      the cell it began the whistle on (named). Settled sheep are
//      safe in their pens.
//  (c) Hay & wool — spare whistles on a win bank as hay in the purse.
//      Hay buys a dog-call (2: the dog heels — no block, no
//      pressure, no patrol advance for the next whistle) or an
//      extra whistle (3: budget + 1). Rescues are bought with
//      earlier speed; no pasture needs them.
// Systems interact: dog pressure can hold a sheep clear of the wolf
// or pin it in the wolf's path, waiting out either patrol costs the
// whistles hay prices, and a dog-call opens a held crossing.

export const VERSION = '0.5.0';

export const DIRS = {
  N: { dx: 0, dy: -1, name: 'north' },
  E: { dx: 1, dy: 0, name: 'east' },
  S: { dx: 0, dy: 1, name: 'south' },
  W: { dx: -1, dy: 0, name: 'west' },
};
export const DIR_KEYS = ['N', 'E', 'S', 'W'];

// The flock: one sheep per colour, consistent across pastures.
// Colours are ear-tag / scarf colours (cream wool for everyone).
export const FLOCK = {
  rust:    { name: 'Bramble', colourName: 'rust-red',   hex: 0xc4552d, css: '#c4552d' },
  slate:   { name: 'Mist',    colourName: 'slate-blue', hex: 0x3e6b8a, css: '#3e6b8a' },
  mustard: { name: 'Clover',  colourName: 'mustard',    hex: 0xd9a441, css: '#d9a441' },
  plum:    { name: 'Heather', colourName: 'plum',       hex: 0x7a4a6b, css: '#7a4a6b' },
};

const sheep = (colour, x, y) => ({ colour, x, y });
const pen = (colour, x, y) => ({ colour, x, y });
const cell = (x, y) => ({ x, y });

// Pastures. Pars are solver-certified in tests (smoke + bot); the
// numbers below are the certified values, budget = par + 3.
// Sawtooth: 8 (teach) -> 11 (spike) -> 8 (rest) -> 10 (Heather
// the plum joins, four sheep) -> 14 (stonewall maze spike) -> 10
// (trough rest) -> 14 (long traverse, sheepdog joins) -> 16 (high
// fold, wolf joins) -> 12 (dusk rest, dog) -> 15 (evening
// troughs, wolf) -> 17 (last light, dog + wolf) -> 20 (home
// before dark, dog + wolf climax). Acts: Dawn P1-4, High Pasture
// P5-8, Dusk P9-12. Layouts design-searched against the solver:
// blockers load-bearing in the optimal line, >=3 whistle
// directions, random bot 0/2000+, degenerate bots fail. M4 patrol
// placements searched the same way: removing the dog or wolf
// lowers par on every system pasture (ablation), the optimal line
// never needs a wolf-scare, and the dog's pressure holds sheep on
// the optimal line. Lines: P4 NEESEEEENE, P5 EENESENEEEESSE,
// P6 NEENEEEESE, P7 EESEENEEEENNEE, P8 EENNESSEESSEENEE,
// P9 ENEENNENEESE, P10 EEEENESEEENENNE, P11 SEENNSSEEENNEEESS,
// P12 SENNENENENSEEEEESSSE.
export const LEVELS = [
  {
    id: 1, name: 'First Light Meadow', act: 'Dawn Pastures',
    w: 7, h: 5, par: 8, budget: 11,
    sheep: [sheep('rust', 2, 1), sheep('slate', 0, 4)],
    pens: [pen('rust', 6, 1), pen('slate', 6, 4)],
    walls: [cell(3, 0), cell(3, 2)],
    fences: [cell(1, 4)],
    troughs: [],
    hint: 'Whistle a direction and every sheep steps together. The fence holds Mist while Bramble walks on \u2014 use walls and fences to line the flock up.',
  },
  {
    id: 2, name: 'Stonewall Hollow', act: 'Dawn Pastures',
    w: 8, h: 6, par: 11, budget: 14,
    sheep: [sheep('rust', 1, 4), sheep('slate', 0, 5), sheep('mustard', 0, 1)],
    pens: [pen('rust', 6, 3), pen('slate', 6, 2), pen('mustard', 6, 1)],
    walls: [cell(3, 4), cell(4, 4), cell(2, 0)],
    fences: [cell(2, 5)],
    troughs: [],
    hint: 'Three sheep, one stack of gates. Stone walls hold a sheep back while the rest walk on \u2014 separate the flock before you turn them home.',
  },
  {
    id: 3, name: 'Troughside Rest', act: 'Dawn Pastures',
    w: 7, h: 6, par: 8, budget: 11,
    sheep: [sheep('rust', 1, 4), sheep('slate', 0, 5), sheep('mustard', 0, 1)],
    pens: [pen('rust', 5, 4), pen('slate', 5, 5), pen('mustard', 5, 1)],
    walls: [cell(1, 2)],
    fences: [cell(1, 0)],
    troughs: [cell(3, 4)],
    hint: 'A breather by the trough. Sheep will not step into the water \u2014 let the trough hold Bramble while Mist and Clover walk past.',
  },
  {
    id: 4, name: 'Heather Joins the Flock', act: 'Dawn Pastures',
    w: 8, h: 6, par: 10, budget: 13,
    sheep: [sheep('rust', 2, 4), sheep('slate', 0, 3), sheep('mustard', 1, 5), sheep('plum', 0, 1)],
    pens: [pen('rust', 7, 3), pen('slate', 7, 2), pen('mustard', 7, 5), pen('plum', 7, 0)],
    walls: [cell(3, 2)],
    fences: [cell(2, 1), cell(4, 4)],
    troughs: [cell(5, 4)],
    hint: 'Heather the plum joins the flock — four sheep, one whistle. The fence can hold her back while the others climb; line all four up before the final east run.',
  },
  {
    id: 5, name: 'The Stonewall Maze', act: 'High Pasture',
    w: 9, h: 6, par: 14, budget: 17,
    sheep: [sheep('rust', 1, 5), sheep('slate', 0, 0), sheep('mustard', 0, 4), sheep('plum', 3, 2)],
    pens: [pen('rust', 8, 4), pen('slate', 8, 3), pen('mustard', 8, 5), pen('plum', 8, 0)],
    walls: [cell(6, 5), cell(5, 0), cell(6, 2)],
    fences: [cell(2, 3), cell(4, 5)],
    troughs: [cell(4, 0)],
    hint: 'Up into the high pasture, where the old stone walls cross the field. No single run pens everyone — hold sheep against walls and troughs, then turn the flock home in pieces.',
  },
  {
    id: 6, name: 'Troughs at Rest', act: 'High Pasture',
    w: 8, h: 6, par: 10, budget: 13,
    sheep: [sheep('rust', 1, 4), sheep('slate', 1, 0), sheep('mustard', 2, 3), sheep('plum', 0, 1)],
    pens: [pen('rust', 7, 3), pen('slate', 7, 0), pen('mustard', 7, 2), pen('plum', 7, 1)],
    walls: [cell(5, 2)],
    fences: [cell(5, 5), cell(3, 4)],
    troughs: [cell(4, 5), cell(3, 2)],
    hint: 'A quieter field of troughs. Let the water hold Clover and Bramble in turn while Heather and Mist slip past — rest, but keep the flock in order.',
  },
  {
    id: 7, name: 'The Long Traverse', act: 'High Pasture',
    w: 9, h: 6, par: 14, budget: 17,
    systems: { dog: { path: [cell(4, 3), cell(5, 3), cell(6, 3), cell(7, 3)] } },
    sheep: [sheep('rust', 0, 3), sheep('slate', 2, 1), sheep('mustard', 1, 4), sheep('plum', 2, 2)],
    pens: [pen('rust', 8, 3), pen('slate', 8, 0), pen('mustard', 8, 4), pen('plum', 8, 1)],
    walls: [cell(4, 5), cell(1, 2)],
    fences: [cell(5, 1), cell(3, 3)],
    troughs: [cell(2, 5), cell(6, 2)],
    hint: 'The sheepdog joins the round: she patrols her paw-marked path and sheep will not step beside her — her worn-earth cross holds a sheep while the rest walk on. Call her to heel for 2 hay if she pins the wrong sheep.',
  },
  {
    id: 8, name: 'The High Fold', act: 'High Pasture',
    w: 9, h: 7, par: 16, budget: 19,
    systems: { wolf: { path: [cell(4, 2), cell(5, 2), cell(6, 2), cell(7, 2)] } },
    sheep: [sheep('rust', 0, 4), sheep('slate', 1, 5), sheep('mustard', 2, 1), sheep('plum', 0, 0)],
    pens: [pen('rust', 8, 3), pen('slate', 8, 4), pen('mustard', 8, 5), pen('plum', 8, 1)],
    walls: [cell(1, 1), cell(3, 6)],
    fences: [cell(4, 1), cell(3, 1)],
    troughs: [cell(3, 4), cell(3, 5), cell(6, 4)],
    hint: 'A wolf prowls the fold, one step along its scent marks each whistle. A sheep stepping onto the red-ringed cell bolts back — the wolf you see is where it stands for your next whistle, so time the crossing.',
  },
  {
    id: 9, name: 'Dusk Comes Early', act: 'Dusk Pastures',
    w: 8, h: 6, par: 12, budget: 15,
    systems: { dog: { path: [cell(5, 3), cell(6, 3), cell(7, 3)] } },
    sheep: [sheep('rust', 2, 2), sheep('slate', 1, 3), sheep('mustard', 0, 0), sheep('plum', 2, 4)],
    pens: [pen('rust', 7, 0), pen('slate', 7, 2), pen('mustard', 7, 1), pen('plum', 7, 4)],
    walls: [cell(3, 5)],
    fences: [cell(3, 3), cell(3, 1)],
    troughs: [cell(5, 2)],
    hint: 'The light is going, and the dog guards the gates. Let her cross hold one sheep while the fences hold another — rest, but keep the flock in order.',
  },
  {
    id: 10, name: 'The Evening Troughs', act: 'Dusk Pastures',
    w: 9, h: 7, par: 15, budget: 18,
    systems: { wolf: { path: [cell(4, 2), cell(5, 2), cell(6, 2), cell(7, 2)] } },
    sheep: [sheep('rust', 1, 6), sheep('slate', 0, 6), sheep('mustard', 2, 3), sheep('plum', 1, 2)],
    pens: [pen('rust', 8, 6), pen('slate', 8, 3), pen('mustard', 8, 0), pen('plum', 8, 1)],
    walls: [cell(6, 1)],
    fences: [cell(7, 3)],
    troughs: [cell(3, 3), cell(5, 0), cell(2, 5), cell(4, 5), cell(5, 3)],
    hint: 'Five troughs glint in the evening and the wolf crosses above them. Let the water separate Bramble and Mist, and cross the scent marks when the ring is elsewhere.',
  },
  {
    id: 11, name: 'Last Light Hollow', act: 'Dusk Pastures',
    w: 9, h: 7, par: 17, budget: 20,
    systems: {
      dog: { path: [cell(1, 3), cell(2, 3)] },
      wolf: { path: [cell(5, 4), cell(6, 4), cell(7, 4)] },
    },
    sheep: [sheep('rust', 0, 3), sheep('slate', 2, 4), sheep('mustard', 0, 2), sheep('plum', 2, 0)],
    pens: [pen('rust', 8, 6), pen('slate', 8, 3), pen('mustard', 8, 2), pen('plum', 8, 1)],
    walls: [cell(5, 3), cell(1, 1), cell(7, 6), cell(7, 5)],
    fences: [cell(5, 1), cell(2, 1), cell(5, 0)],
    troughs: [cell(3, 3)],
    hint: 'Dog and wolf both work the hollow: her cross holds sheep low while the wolf crosses the gate row. Send the flock south first, then bring them home in pieces — hay buys a heel or a whistle.',
  },
  {
    id: 12, name: 'Home Before Dark', act: 'Dusk Pastures',
    w: 10, h: 7, par: 20, budget: 23,
    systems: {
      dog: { path: [cell(4, 4), cell(5, 4)] },
      wolf: { path: [cell(1, 2), cell(2, 2)] },
    },
    sheep: [sheep('rust', 1, 0), sheep('slate', 1, 4), sheep('mustard', 2, 5), sheep('plum', 1, 3)],
    pens: [pen('rust', 9, 3), pen('slate', 9, 4), pen('mustard', 9, 6), pen('plum', 9, 0)],
    walls: [cell(4, 1)],
    fences: [cell(5, 5), cell(2, 4), cell(3, 6), cell(2, 3)],
    troughs: [cell(4, 6), cell(2, 0)],
    hint: 'The last pasture of the round, and the widest — dog, wolf, fences and troughs all at once. Pen the whole flock before dark, shepherd.',
  },
];

export function levelById(id) {
  return LEVELS.find((l) => l.id === id) || null;
}

function key(x, y) { return x + ',' + y; }

function blockerMap(level) {
  if (level._blockers) return level._blockers;
  const m = new Map();
  for (const c of level.walls || []) m.set(key(c.x, c.y), 'wall');
  for (const c of level.fences || []) m.set(key(c.x, c.y), 'fence');
  for (const c of level.troughs || []) m.set(key(c.x, c.y), 'trough');
  // Cache only on the shipped level objects; cloned test levels get
  // their own map because the cache lives on the object itself.
  try { level._blockers = m; } catch { /* frozen level: recompute */ }
  return m;
}

function penMap(level) {
  if (level._pens) return level._pens;
  const m = new Map();
  for (const p of level.pens) m.set(key(p.x, p.y), p.colour);
  try { level._pens = m; } catch { /* frozen */ }
  return m;
}

// Patrol phase: index into a ping-pong walk over `path`.
// phase 0..2*(n-1)-1; cell = path[phase < n ? phase : 2*(n-1)-phase].
export function patrolCell(path, phase) {
  if (!path || path.length === 0) return null;
  if (path.length === 1) return path[0];
  const period = 2 * (path.length - 1);
  const p = ((phase % period) + period) % period;
  return path[p < path.length ? p : period - p];
}
export function patrolPeriod(path) {
  if (!path || path.length <= 1) return 1;
  return 2 * (path.length - 1);
}

export function createState(level, opts = {}) {
  return {
    levelId: level.id,
    sheep: level.sheep.map((s) => ({
      colour: s.colour, x: s.x, y: s.y,
      settled: penMap(level).get(key(s.x, s.y)) === s.colour,
    })),
    whistles: 0,
    budget: level.budget,
    status: 'playing', // 'playing' | 'won' | 'lost'
    hay: opts.hay || 0,
    dogPhase: 0,
    wolfPhase: 0,
    dogHeeled: false, // dog-call spent: dog inactive next whistle
    lastDir: null,
  };
}

export function cloneState(st) {
  return {
    ...st,
    sheep: st.sheep.map((s) => ({ ...s })),
  };
}

export function dogCell(level, st) {
  if (!level.systems || !level.systems.dog) return null;
  return patrolCell(level.systems.dog.path, st.dogPhase);
}
export function wolfCell(level, st) {
  if (!level.systems || !level.systems.wolf) return null;
  return patrolCell(level.systems.wolf.path, st.wolfPhase);
}

const BLOCKER_NAMES = {
  wall: 'the stone wall',
  fence: 'the fence',
  trough: 'the water trough',
  edge: 'the pasture edge',
};

// applyWhistle(level, state, dir) — mutates state on a paid whistle.
// Returns { ok, reason?, message?, events: [...] }.
// Denials (ok:false) cost nothing and change nothing:
//   'unknown-direction' | 'round-closed' | 'flock-penned'
// Events: {type:'step'|'blocked'|'bump'|'wrong-pen'|'dog-block'|
//   'dog-pressure'|'wolf-scare'|'settle', colour, from, to, ...}
export function applyWhistle(level, st, dir) {
  const d = DIRS[dir];
  if (!d) {
    return { ok: false, reason: 'unknown-direction', events: [],
      message: `No such whistle — the flock knows north, east, south and west.` };
  }
  if (st.status !== 'playing') {
    return { ok: false, reason: 'round-closed', events: [],
      message: st.status === 'won'
        ? 'The flock is penned for the morning — restage (R) to whistle again.'
        : 'Dusk has closed the pasture — restage (R) and whistle the flock home.' };
  }

  const blockers = blockerMap(level);
  const pens = penMap(level);
  const dog = st.dogHeeled ? null : dogCell(level, st);
  const wolf = wolfCell(level, st);

  // Resolve movement in flock order against live occupancy.
  const work = cloneState(st);
  const events = [];
  let moved = 0;
  for (const s of work.sheep) {
    if (s.settled) continue;
    const from = { x: s.x, y: s.y };
    const tx = s.x + d.dx; const ty = s.y + d.dy;
    const name = FLOCK[s.colour].name;
    const stay = (type, extra = {}) => events.push({
      type, colour: s.colour, from, to: { x: s.x, y: s.y }, ...extra,
    });
    if (tx < 0 || ty < 0 || tx >= level.w || ty >= level.h) {
      stay('blocked', { blocker: 'edge',
        message: `${name} is against ${BLOCKER_NAMES.edge} and stays.` });
      continue;
    }
    const blocker = blockers.get(key(tx, ty));
    if (blocker) {
      stay('blocked', { blocker,
        message: `${name} is held by ${BLOCKER_NAMES[blocker]} and stays.` });
      continue;
    }
    const penColour = pens.get(key(tx, ty));
    if (penColour && penColour !== s.colour) {
      stay('wrong-pen', { penColour,
        message: `${name} balks at the ${FLOCK[penColour].colourName} pen — not her gate.` });
      continue;
    }
    if (dog && tx === dog.x && ty === dog.y) {
      stay('dog-block', { message: `The sheepdog is standing there — ${name} will not push past.` });
      continue;
    }
    if (dog && Math.abs(tx - dog.x) + Math.abs(ty - dog.y) === 1) {
      stay('dog-pressure', { message: `${name} shies from the sheepdog and holds her ground.` });
      continue;
    }
    const occupant = work.sheep.find((o) => o !== s && o.x === tx && o.y === ty);
    if (occupant) {
      stay('bump', { other: occupant.colour,
        message: `${name} bumps into ${FLOCK[occupant.colour].name} and stays.` });
      continue;
    }
    // The step itself.
    s.x = tx; s.y = ty;
    moved++;
    if (wolf && tx === wolf.x && ty === wolf.y) {
      s.x = from.x; s.y = from.y;
      events.push({ type: 'wolf-scare', colour: s.colour, from,
        to: { x: s.x, y: s.y }, wolf: { x: wolf.x, y: wolf.y },
        message: `The wolf! ${name} bolts back to where she started.` });
      continue;
    }
    events.push({ type: 'step', colour: s.colour, from, to: { x: tx, y: ty } });
    if (penColour === s.colour) {
      s.settled = true;
      events.push({ type: 'settle', colour: s.colour, from, to: { x: tx, y: ty },
        message: `${name} settles in the ${FLOCK[s.colour].colourName} pen.` });
    }
  }

  if (moved === 0) {
    // Free named denial: the whistle never happened.
    return { ok: false, reason: 'flock-penned', events,
      message: `The flock is penned against the wall to the ${d.name} — no sheep can step that way. That whistle costs nothing.` };
  }

  // Commit.
  st.sheep = work.sheep;
  st.whistles += 1;
  st.lastDir = dir;
  if (level.systems && level.systems.dog && !st.dogHeeled) st.dogPhase += 1;
  if (level.systems && level.systems.wolf) st.wolfPhase += 1;
  st.dogHeeled = false;

  if (st.sheep.every((s) => s.settled)) {
    st.status = 'won';
    const spare = Math.max(0, st.budget - st.whistles);
    st.hay += spare;
    events.push({ type: 'won', spare,
      message: `Every sheep penned with ${spare} whistle${spare === 1 ? '' : 's'} to spare — ${spare} hay banked.` });
  } else if (st.whistles >= st.budget) {
    st.status = 'lost';
    events.push({ type: 'lost',
      message: 'Dusk falls with sheep still out on the pasture.' });
  }
  return { ok: true, events };
}

export const RESCUES = {
  'dog-call': { cost: 2, label: 'Call the dog to heel' },
  'extra-whistle': { cost: 3, label: 'One more whistle' },
};

// spendHay(level, state, kind) — hay rescues (M4 binds in UI).
export function spendHay(level, st, kind) {
  const rescue = RESCUES[kind];
  if (!rescue) return { ok: false, reason: 'unknown-rescue', events: [],
    message: 'No such rescue in the hay barn.' };
  if (st.status !== 'playing') return { ok: false, reason: 'round-closed', events: [],
    message: 'The round is closed — hay cannot help now.' };
  if (st.hay < rescue.cost) return { ok: false, reason: 'not-enough-hay', events: [],
    message: `${rescue.label} costs ${rescue.cost} hay — you have ${st.hay}.` };
  if (kind === 'dog-call') {
    if (!level.systems || !level.systems.dog) return { ok: false, reason: 'no-dog', events: [],
      message: 'There is no sheepdog in this pasture to call.' };
    if (st.dogHeeled) return { ok: false, reason: 'already-heeled', events: [],
      message: 'The dog is already at heel for your next whistle.' };
    st.hay -= rescue.cost;
    st.dogHeeled = true;
    return { ok: true, events: [{ type: 'dog-call',
      message: 'You whistle the dog to heel — she will not hold the flock on your next whistle.' }] };
  }
  // extra-whistle
  st.hay -= rescue.cost;
  st.budget += 1;
  return { ok: true, events: [{ type: 'extra-whistle',
    message: 'A bale of hay buys one more whistle before dusk.' }] };
}

export function rankFor(level, whistles) {
  if (whistles <= level.par) return 'S';
  if (whistles <= level.par + 1) return 'A';
  return 'B';
}

export function scoreFor(level, st) {
  if (st.status !== 'won') return 0;
  const spare = Math.max(0, st.budget - st.whistles);
  const parBonus = st.whistles <= level.par ? 250 : 0;
  return 500 + st.sheep.length * 100 + spare * 75 + parBonus;
}

// Projected score if the flock penned right now (HUD "~" readout).
export function projectedScore(level, st) {
  const spare = Math.max(0, st.budget - st.whistles);
  return 500 + st.sheep.length * 100 + spare * 75
    + (st.whistles <= level.par ? 250 : 0);
}

// Exact BFS solver: searches whistle sequences by applying
// applyWhistle itself. State key = sheep cells + settled flags +
// patrol phases + dogHeeled. Returns the shortest direction list,
// or null if unsolvable within maxDepth.
export function solve(level, maxDepth = 40) {
  const start = createState(level);
  if (start.sheep.every((s) => s.settled)) return [];
  const dogP = level.systems && level.systems.dog
    ? patrolPeriod(level.systems.dog.path) : 1;
  const wolfP = level.systems && level.systems.wolf
    ? patrolPeriod(level.systems.wolf.path) : 1;
  const keyOf = (st) => st.sheep.map((s) => `${s.x},${s.y}${s.settled ? '!' : ''}`).join('|')
    + `#${st.dogPhase % dogP},${st.wolfPhase % wolfP},${st.dogHeeled ? 1 : 0}`;
  // Solver ignores the whistle budget (par certification), so give
  // the search states a bottomless budget.
  start.budget = Number.MAX_SAFE_INTEGER;
  const seen = new Set([keyOf(start)]);
  let frontier = [{ st: start, line: [] }];
  for (let depth = 1; depth <= maxDepth; depth++) {
    const next = [];
    for (const { st, line } of frontier) {
      for (const dir of DIR_KEYS) {
        const cand = cloneState(st);
        cand.budget = Number.MAX_SAFE_INTEGER;
        const r = applyWhistle(level, cand, dir);
        if (!r.ok) continue; // free denial = self-loop, never useful
        const candLine = [...line, dir];
        if (cand.sheep.every((s) => s.settled)) return candLine;
        const k = keyOf(cand);
        if (!seen.has(k)) {
          seen.add(k);
          next.push({ st: cand, line: candLine });
        }
      }
    }
    frontier = next;
    if (frontier.length === 0) return null;
  }
  return null;
}

// A* solver (M4): same rules via applyWhistle, admissible heuristic
// = sum over directions of the largest net displacement any unsettled
// sheep still needs that way (one whistle moves every sheep at most
// one cell, so #E-whistles >= max dx, etc.). Certifies pars on
// patrol pastures where BFS state (sheep x dog phase x wolf phase)
// explodes; cross-checked against exact BFS in smoke tests.
export function solveAStar(level, maxDepth = 60, maxNodes = 400000) {
  const pens = penMap(level);
  const penOf = {};
  for (const p of level.pens) penOf[p.colour] = p;
  const heuristic = (st) => {
    let e = 0, w = 0, s = 0, n = 0;
    for (const sh of st.sheep) {
      if (sh.settled) continue;
      const dx = penOf[sh.colour].x - sh.x;
      const dy = penOf[sh.colour].y - sh.y;
      if (dx > e) e = dx; if (-dx > w) w = -dx;
      if (dy > s) s = dy; if (-dy > n) n = -dy;
    }
    return e + w + s + n;
  };
  const dogP = level.systems && level.systems.dog
    ? patrolPeriod(level.systems.dog.path) : 1;
  const wolfP = level.systems && level.systems.wolf
    ? patrolPeriod(level.systems.wolf.path) : 1;
  const keyOf = (st) => st.sheep.map((sh) => `${sh.x},${sh.y}${sh.settled ? '!' : ''}`).join('|')
    + `#${st.dogPhase % dogP},${st.wolfPhase % wolfP},${st.dogHeeled ? 1 : 0}`;
  const start = createState(level);
  start.budget = Number.MAX_SAFE_INTEGER;
  if (start.sheep.every((sh) => sh.settled)) return [];
  const heap = [{ st: start, line: [], g: 0, f: heuristic(start) }];
  const bestG = new Map([[keyOf(start), 0]]);
  const push = (node) => {
    heap.push(node);
    let i = heap.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (heap[parent].f <= heap[i].f) break;
      [heap[parent], heap[i]] = [heap[i], heap[parent]];
      i = parent;
    }
  };
  const pop = () => {
    const top = heap[0];
    const last = heap.pop();
    if (heap.length) {
      heap[0] = last;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1, r = l + 1;
        let m = i;
        if (l < heap.length && heap[l].f < heap[m].f) m = l;
        if (r < heap.length && heap[r].f < heap[m].f) m = r;
        if (m === i) break;
        [heap[m], heap[i]] = [heap[i], heap[m]];
        i = m;
      }
    }
    return top;
  };
  let nodes = 0;
  while (heap.length) {
    if (++nodes > maxNodes) return null; // search cap: treat as unsolved
    const node = pop();
    if (node.g > (bestG.get(keyOf(node.st)) ?? Infinity)) continue;
    if (node.g >= maxDepth) continue;
    for (const dir of DIR_KEYS) {
      const cand = cloneState(node.st);
      cand.budget = Number.MAX_SAFE_INTEGER;
      const r = applyWhistle(level, cand, dir);
      if (!r.ok) continue;
      const line = [...node.line, dir];
      if (cand.sheep.every((sh) => sh.settled)) return line;
      const g = node.g + 1;
      const k = keyOf(cand);
      if (g < (bestG.get(k) ?? Infinity)) {
        bestG.set(k, g);
        push({ st: cand, line, g, f: g + heuristic(cand) });
      }
    }
  }
  return null;
}
