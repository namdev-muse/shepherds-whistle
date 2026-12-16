// The Shepherd's Whistle v0.3.0 — smoke tests for the pure sim:
// level data integrity, solver-certified pars, named free denials,
// blocking/bump/wrong-pen rules, win/lose/score/rank, and the M1
// depth systems (sheepdog pressure, wolf patrol, hay rescues)
// defined in physics.js but locked in the UI until M4.
// Run: node tests/smoke.js
import {
  VERSION, LEVELS, FLOCK, createState, applyWhistle, spendHay,
  solve, rankFor, scoreFor, patrolCell, dogCell, wolfCell,
} from '../physics.js';

let passed = 0; let failed = 0;
function check(name, cond, extra) {
  if (cond) { passed++; console.log('  PASS ' + name); }
  else { failed++; console.error('  FAIL ' + name + (extra !== undefined ? ' — ' + extra : '')); }
}

check('version is 0.3.0', VERSION === '0.3.0', VERSION);
check('twelve pastures at M3', LEVELS.length === 12, LEVELS.length);
check('acts Dawn/High/Dusk, four pastures each',
  JSON.stringify(LEVELS.map((l) => l.act)) === JSON.stringify([
    ...Array(4).fill('Dawn Pastures'), ...Array(4).fill('High Pasture'),
    ...Array(4).fill('Dusk Pastures')]));
check('Heather the plum joins from pasture 4',
  LEVELS.slice(0, 3).every((l) => l.sheep.length === (l.id === 1 ? 2 : 3))
  && LEVELS.slice(3).every((l) => l.sheep.length === 4
    && l.sheep.some((s) => s.colour === 'plum')));

// --- level data integrity + certified pars (sawtooth, see physics.js) ---
const pars = [];
for (const lv of LEVELS) {
  const cells = new Set();
  let overlap = false;
  const claim = (x, y) => { const k = x + ',' + y; if (cells.has(k)) overlap = true; cells.add(k); };
  lv.sheep.forEach((s) => claim(s.x, s.y));
  lv.pens.forEach((p) => claim(p.x, p.y));
  [...lv.walls, ...lv.fences, ...lv.troughs].forEach((c) => claim(c.x, c.y));
  check(`pasture ${lv.id}: no overlapping cells`, !overlap);
  const inBounds = [...lv.sheep, ...lv.pens, ...lv.walls, ...lv.fences, ...lv.troughs]
    .every((c) => c.x >= 0 && c.y >= 0 && c.x < lv.w && c.y < lv.h);
  check(`pasture ${lv.id}: all cells in bounds`, inBounds);
  check(`pasture ${lv.id}: every sheep has a matching pen`,
    lv.sheep.every((s) => lv.pens.some((p) => p.colour === s.colour))
    && lv.pens.length === lv.sheep.length);
  check(`pasture ${lv.id}: budget is par + 3`, lv.budget === lv.par + 3,
    `${lv.budget} vs par ${lv.par}`);
  const line = solve(lv);
  pars.push(line ? line.length : null);
  check(`pasture ${lv.id}: solver certifies par ${lv.par}`,
    line && line.length === lv.par, line && line.join(''));
  const st = createState(lv);
  for (const d of line) applyWhistle(lv, st, d);
  check(`pasture ${lv.id}: solver line wins in exactly par whistles`,
    st.status === 'won' && st.whistles === lv.par, `${st.status} in ${st.whistles}`);
  check(`pasture ${lv.id}: win banks spare whistles as hay`,
    st.hay === lv.budget - lv.par, st.hay);
  check(`pasture ${lv.id}: par win scores and ranks S`,
    rankFor(lv, lv.par) === 'S' && scoreFor(lv, st) > 0, scoreFor(lv, st));
}
check('sawtooth pars 8/11/8/10/14/10/12/15/11/14/15/18',
  JSON.stringify(pars) === JSON.stringify(
    [8, 11, 8, 10, 14, 10, 12, 15, 11, 14, 15, 18]), pars.join('/'));
check('rank A at par+1, B at budget',
  rankFor(LEVELS[0], LEVELS[0].par + 1) === 'A'
  && rankFor(LEVELS[0], LEVELS[0].budget) === 'B');

// --- named free denials ---
{
  const lv = LEVELS[0];
  const st = createState(lv);
  const bad = applyWhistle(lv, st, 'NE');
  check('unknown direction denied by name, free',
    !bad.ok && bad.reason === 'unknown-direction' && st.whistles === 0
    && /No such whistle/.test(bad.message));
  // Whistle west until penned against the edge, then keep whistling:
  // the no-sheep-can-move whistle is a free named denial.
  let guard = 0;
  let denial = null;
  while (guard++ < 20 && !denial) {
    const r = applyWhistle(lv, st, 'W');
    if (!r.ok) denial = r;
  }
  check('flock-penned whistle denied by name',
    denial && denial.reason === 'flock-penned'
    && /penned against the wall/.test(denial.message), denial && denial.reason);
  const spent = st.whistles;
  const again = applyWhistle(lv, st, 'W');
  check('flock-penned denial costs nothing',
    !again.ok && st.whistles === spent && st.status === 'playing');
}
{
  // Round-closed denial after a win and after a loss.
  const lv = LEVELS[0];
  const won = createState(lv);
  for (const d of solve(lv)) applyWhistle(lv, won, d);
  const r1 = applyWhistle(lv, won, 'E');
  check('whistle after win denied (round closed)',
    !r1.ok && r1.reason === 'round-closed' && /penned for the morning/.test(r1.message));
  const lost = createState(lv);
  let guard = 0;
  while (lost.status === 'playing' && guard++ < 100) {
    applyWhistle(lv, lost, guard % 2 ? 'E' : 'W');
  }
  check('alternating E/W loses at budget', lost.status === 'lost'
    && lost.whistles === lv.budget, `${lost.status} in ${lost.whistles}`);
  const r2 = applyWhistle(lv, lost, 'E');
  check('whistle after loss denied (round closed)',
    !r2.ok && r2.reason === 'round-closed' && /Dusk has closed/.test(r2.message));
}

// --- blocking rules, each named ---
{
  // Custom pasture exercising wall/fence/trough/edge/wrong-pen/bump.
  const lv = {
    id: 90, name: 'test', w: 5, h: 5, par: 9, budget: 99,
    sheep: [
      { colour: 'rust', x: 1, y: 1 },
      { colour: 'slate', x: 1, y: 2 },
      { colour: 'mustard', x: 1, y: 3 },
      { colour: 'plum', x: 0, y: 4 },
    ],
    pens: [
      { colour: 'rust', x: 4, y: 1 }, { colour: 'slate', x: 2, y: 2 },
      { colour: 'mustard', x: 4, y: 3 }, { colour: 'plum', x: 4, y: 4 },
    ],
    walls: [{ x: 2, y: 1 }], fences: [{ x: 2, y: 3 }], troughs: [{ x: 1, y: 4 }],
  };
  // Wait: trough at (1,4) is plum's east neighbour; slate pen (2,2)
  // is rust's south-east... whistle E: rust hits wall, slate enters
  // own pen (settles), mustard hits fence, plum hits trough.
  const st = createState(lv);
  const r = applyWhistle(lv, st, 'E');
  const byType = (t) => r.events.filter((e) => e.type === t);
  check('wall blocks and is named', byType('blocked').some((e) =>
    e.colour === 'rust' && e.blocker === 'wall' && /stone wall/.test(e.message)));
  check('fence blocks and is named', byType('blocked').some((e) =>
    e.colour === 'mustard' && e.blocker === 'fence' && /fence/.test(e.message)));
  check('trough blocks and is named', byType('blocked').some((e) =>
    e.colour === 'plum' && e.blocker === 'trough' && /water trough/.test(e.message)));
  check('own pen settles', byType('settle').some((e) => e.colour === 'slate')
    && st.sheep.find((s) => s.colour === 'slate').settled);
  check('paid whistle counts once', r.ok && st.whistles === 1);
  // Settled sheep stays penned on later whistles.
  applyWhistle(lv, st, 'S');
  const slate = st.sheep.find((s) => s.colour === 'slate');
  check('settled sheep stays in pen', slate.x === 2 && slate.y === 2 && slate.settled);
}
{
  // Wrong pen + bump + edge.
  const lv = {
    id: 91, name: 'test2', w: 4, h: 3, par: 9, budget: 99,
    sheep: [{ colour: 'rust', x: 1, y: 0 }, { colour: 'slate', x: 1, y: 1 }],
    pens: [{ colour: 'rust', x: 3, y: 1 }, { colour: 'slate', x: 2, y: 0 }],
    walls: [], fences: [], troughs: [],
  };
  const st = createState(lv);
  const r = applyWhistle(lv, st, 'E'); // rust -> slate pen (wrong), slate steps east
  check('wrong-colour pen balks, named, whistle spent',
    r.ok && r.events.some((e) => e.type === 'wrong-pen' && e.colour === 'rust'
      && /not her gate/.test(e.message))
    && st.sheep[0].x === 1 && st.whistles === 1);
  const r2 = applyWhistle(lv, st, 'N'); // rust to edge (blocked), slate north into rust? slate at (2,1)->(2,0) own pen
  check('edge blocks and is named', r2.events.some((e) =>
    e.type === 'blocked' && e.blocker === 'edge' && /pasture edge/.test(e.message)));
  const lv2 = {
    id: 92, name: 'test3', w: 4, h: 2, par: 9, budget: 99,
    sheep: [{ colour: 'rust', x: 2, y: 0 }, { colour: 'slate', x: 1, y: 0 }],
    pens: [{ colour: 'rust', x: 3, y: 1 }, { colour: 'slate', x: 0, y: 1 }],
    walls: [{ x: 3, y: 0 }], fences: [], troughs: [],
  };
  const st2 = createState(lv2);
  const r3 = applyWhistle(lv2, st2, 'E'); // rust held by wall, slate bumps into rust
  check('sheep bump into each other, named',
    r3.events.some((e) => e.type === 'bump' && e.colour === 'slate'
      && /bumps into Bramble/.test(e.message))
    && st2.sheep[1].x === 1);
}

// --- depth systems seeded at M1 (dog / wolf / hay) ---
{
  const lv = {
    id: 93, name: 'dog-test', w: 6, h: 4, par: 9, budget: 99,
    sheep: [{ colour: 'rust', x: 0, y: 1 }, { colour: 'slate', x: 0, y: 3 }],
    pens: [{ colour: 'rust', x: 5, y: 1 }, { colour: 'slate', x: 5, y: 3 }],
    walls: [], fences: [], troughs: [],
    systems: { dog: { path: [{ x: 3, y: 1 }, { x: 3, y: 2 }] } },
  };
  const st = createState(lv);
  check('dog starts on patrol head', dogCell(lv, st).x === 3 && dogCell(lv, st).y === 1);
  applyWhistle(lv, st, 'E'); // sheep to (1,1)/(1,3); dog advances
  check('dog patrol advances after a paid whistle',
    dogCell(lv, st).x === 3 && dogCell(lv, st).y === 2);
  const r = applyWhistle(lv, st, 'E'); // rust target (2,1) is diagonal to dog (3,2): allowed; slate (2,3) diagonal: allowed
  check('diagonal to dog is allowed', r.ok && st.sheep[0].x === 2 && st.sheep[1].x === 2);
  // Dog now back at (3,1). Rust target (3,1) is the dog cell.
  const r2 = applyWhistle(lv, st, 'E');
  check('dog cell blocks, named', r2.events.some((e) =>
    e.type === 'dog-block' && e.colour === 'rust' && /sheepdog is standing/.test(e.message))
    && st.sheep[0].x === 2);
  // Dog pressure: sheep stepping beside the dog refuses.
  const lvP = {
    id: 94, name: 'pressure', w: 6, h: 4, par: 9, budget: 99,
    sheep: [{ colour: 'rust', x: 1, y: 2 }, { colour: 'slate', x: 0, y: 3 }],
    pens: [{ colour: 'rust', x: 5, y: 1 }, { colour: 'slate', x: 5, y: 3 }],
    walls: [], fences: [], troughs: [],
    systems: { dog: { path: [{ x: 3, y: 2 }] } },
  };
  const stP = createState(lvP);
  const rp = applyWhistle(lvP, stP, 'E'); // rust target (2,2) adjacent to dog (3,2)
  check('dog pressure holds sheep, named', rp.events.some((e) =>
    e.type === 'dog-pressure' && e.colour === 'rust' && /shies from the sheepdog/.test(e.message))
    && stP.sheep[0].x === 1);
  // Hay: dog-call heels the dog for one whistle.
  const stH = createState(lvP, { hay: 2 });
  const spend = spendHay(lvP, stH, 'dog-call');
  check('dog-call spends 2 hay', spend.ok && stH.hay === 0 && stH.dogHeeled);
  const rh = applyWhistle(lvP, stH, 'E');
  check('heeled dog does not hold the flock',
    rh.ok && stH.sheep[0].x === 2 && !stH.dogHeeled);
  check('dog-call without hay denied by name',
    (() => { const s = createState(lvP, { hay: 1 }); const rr = spendHay(lvP, s, 'dog-call');
      return !rr.ok && rr.reason === 'not-enough-hay'; })());
  check('dog-call with no dog denied by name',
    (() => { const s = createState(LEVELS[0], { hay: 5 }); const rr = spendHay(LEVELS[0], s, 'dog-call');
      return !rr.ok && rr.reason === 'no-dog'; })());
  const stE = createState(LEVELS[0], { hay: 3 });
  const re = spendHay(LEVELS[0], stE, 'extra-whistle');
  check('extra whistle spends 3 hay, budget +1',
    re.ok && stE.hay === 0 && stE.budget === LEVELS[0].budget + 1);
  check('unknown rescue denied by name',
    spendHay(LEVELS[0], createState(LEVELS[0], { hay: 9 }), 'bribe').reason === 'unknown-rescue');
}
{
  // Wolf patrol: stepping onto the wolf scares sheep back.
  const lv = {
    id: 95, name: 'wolf-test', w: 6, h: 4, par: 9, budget: 99,
    sheep: [{ colour: 'rust', x: 1, y: 1 }, { colour: 'slate', x: 0, y: 3 }],
    pens: [{ colour: 'rust', x: 5, y: 1 }, { colour: 'slate', x: 5, y: 3 }],
    walls: [], fences: [], troughs: [],
    systems: { wolf: { path: [{ x: 2, y: 1 }, { x: 2, y: 2 }, { x: 2, y: 3 }] } },
  };
  const st = createState(lv);
  check('wolf starts on patrol head', wolfCell(lv, st).x === 2 && wolfCell(lv, st).y === 1);
  const r = applyWhistle(lv, st, 'E'); // rust steps onto wolf (2,1)
  check('wolf scares sheep back to start of whistle, named',
    r.events.some((e) => e.type === 'wolf-scare' && e.colour === 'rust'
      && /The wolf!/.test(e.message))
    && st.sheep[0].x === 1 && st.sheep[0].y === 1);
  check('wolf patrol advances after a paid whistle',
    wolfCell(lv, st).x === 2 && wolfCell(lv, st).y === 2);
  // Ping-pong patrol geometry.
  const path = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 }];
  check('patrol ping-pongs', [0, 1, 2, 3, 4].map((p) => patrolCell(path, p).x)
    .join('') === '01210');
  // Solver handles patrol phase (dog+wolf level still solvable).
  const line = solve(lv);
  check('solver certifies a wolf pasture', Array.isArray(line) && line.length > 0,
    line && line.join(''));
}

// Flock identity sanity.
check('flock has names and colours for every sheep colour',
  LEVELS.every((lv) => lv.sheep.every((s) => FLOCK[s.colour] && FLOCK[s.colour].name)));

console.log(`smoke: ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
