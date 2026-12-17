// The Shepherd's Whistle v1.0.0 — bot gates. The solver line must
// win every pasture at par; random (0/500 seeded per pasture),
// same-direction-repeat, alternating-pair spam and no-input bots
// must fail every pasture. One-strategy play never pens the flock.
// Run: node tests/bot.js
import { LEVELS, DIR_KEYS, createState, applyWhistle, solveAStar } from '../physics.js';

let passed = 0; let failed = 0;
function check(name, cond, extra) {
  if (cond) { passed++; console.log('  PASS ' + name); }
  else { failed++; console.error('  FAIL ' + name + (extra !== undefined ? ' — ' + extra : '')); }
}
function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
}

for (const lv of LEVELS) {
  {
    const st = createState(lv);
    const line = solveAStar(lv);
    check(`pasture ${lv.id}: solver finds a line`, Array.isArray(line));
    let legal = true;
    for (const d of line) if (!applyWhistle(lv, st, d).ok) legal = false;
    check(`pasture ${lv.id}: solver wins at par ${lv.par}`,
      legal && st.status === 'won' && st.whistles === lv.par,
      `${st.status} in ${st.whistles}`);
    console.log(`  pasture ${lv.id} solver: ${st.whistles} whistles, line ${line.join(' → ')}`);
  }
  {
    let wins = 0;
    const rand = rng(20261216 + lv.id);
    for (let t = 0; t < 500; t++) {
      const st = createState(lv);
      let guard = 0;
      while (st.status === 'playing' && guard++ < 300) {
        applyWhistle(lv, st, DIR_KEYS[Math.floor(rand() * 4)]);
      }
      if (st.status === 'won') wins++;
    }
    check(`pasture ${lv.id}: random bot 0/500`, wins === 0, wins);
  }
  {
    let wins = 0;
    for (const d of DIR_KEYS) {
      const st = createState(lv);
      let guard = 0;
      while (st.status === 'playing' && guard++ < 300) applyWhistle(lv, st, d);
      if (st.status === 'won') wins++;
    }
    check(`pasture ${lv.id}: same-direction-repeat bots all fail`, wins === 0, wins);
  }
  {
    let wins = 0;
    for (const a of DIR_KEYS) {
      for (const b of DIR_KEYS) {
        if (a === b) continue;
        const st = createState(lv);
        let guard = 0;
        while (st.status === 'playing' && guard++ < 300) {
          applyWhistle(lv, st, guard % 2 ? a : b);
        }
        if (st.status === 'won') wins++;
      }
    }
    check(`pasture ${lv.id}: alternating-pair spam bots all fail`, wins === 0, wins);
  }
  {
    const st = createState(lv);
    check(`pasture ${lv.id}: no-input never wins`,
      st.status === 'playing' && st.sheep.every((s) => !s.settled)
      && st.whistles === 0);
  }
}

console.log(`bot: ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
