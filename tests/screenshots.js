// The Shepherd's Whistle v0.4.0 — screenshot capture for eye
// inspection + README: menu and gameplay at 1280x720, 2560x1080
// and 1080x2340 portrait, plus each pasture, denial, complete and
// gameover states, and a motion sequence (hop mid-flight, settle).
// Run: node tests/screenshots.js
import path from 'node:path';
import { launchGame, GAME_DIR } from './browser-harness.js';
import { LEVELS, solveAStar } from '../physics.js';

const OUT = path.join(GAME_DIR, 'docs', 'screenshots');
let taken = 0;
async function shot(game, name) {
  if (await game.shot(path.join(OUT, name))) { taken++; console.log('  shot', name); }
}
const keyFor = { N: 'ArrowUp', E: 'ArrowRight', S: 'ArrowDown', W: 'ArrowLeft' };

for (const [w, h, label] of [[1280, 720, '1280x720'], [2560, 1080, '2560x1080'],
  [1080, 2340, '1080x2340']]) {
  const game = await launchGame({ width: w, height: h });
  try {
    await game.goto('?unlock=1');
    await game.page.waitForTimeout(600);
    await shot(game, `menu-${label}.png`);
    await game.page.evaluate(() => document.getElementById('btn-play').click());
    await game.page.waitForTimeout(700);
    // One whistle east so the flock is mid-pasture, not at rest.
    await game.page.keyboard.press('ArrowRight');
    await game.page.waitForFunction(() => !window.__shepherd.animating(), null, { timeout: 15000 });
    await game.page.waitForTimeout(400);
    await shot(game, `gameplay-${label}.png`);
  } finally {
    await game.close();
  }
}

{
  const game = await launchGame({ width: 1280, height: 720 });
  const { page } = game;
  try {
    // Each pasture at rest.
    for (const lv of LEVELS) {
      await game.goto(`?level=${lv.id}&unlock=1`);
      await page.waitForTimeout(800);
      await shot(game, `pasture${lv.id}-1280x720.png`);
    }
    // Denial toast: whistle west until penned.
    await game.goto('?level=1&unlock=1');
    await page.waitForTimeout(500);
    for (let i = 0; i < 6; i++) {
      const before = await page.evaluate(() => window.__shepherd.state().whistles);
      await page.keyboard.press('ArrowLeft');
      await page.waitForFunction(() => !window.__shepherd.animating(), null, { timeout: 15000 });
      await page.waitForTimeout(200);
      const after = await page.evaluate(() => window.__shepherd.state().whistles);
      if (after === before) break;
    }
    await shot(game, 'denial-1280x720.png');
    // Motion sequence: hop mid-flight, then settle flourish.
    await page.keyboard.press('r');
    await page.waitForTimeout(400);
    const line = solveAStar(LEVELS[0]);
    await page.keyboard.press(keyFor[line[0]]);
    await page.waitForTimeout(180); // mid-hop
    await shot(game, 'motion-a-hop-1280x720.png');
    await page.waitForFunction(() => !window.__shepherd.animating(), null, { timeout: 15000 });
    for (const d of line.slice(1, -1)) {
      await page.keyboard.press(keyFor[d]);
      await page.waitForFunction(() => !window.__shepherd.animating(), null, { timeout: 15000 });
      await page.waitForTimeout(90);
    }
    await page.keyboard.press(keyFor[line[line.length - 1]]);
    await page.waitForTimeout(650); // settle flourish
    await shot(game, 'motion-b-settle-1280x720.png');
    await page.waitForTimeout(1600);
    await shot(game, 'complete-1280x720.png');
    // Gameover: alternating spam on pasture 2.
    await game.goto('?level=2&unlock=1');
    await page.waitForTimeout(500);
    for (let i = 0; i < LEVELS[1].budget + 2; i++) {
      const st = await page.evaluate(() => window.__shepherd.state());
      if (st.status !== 'playing') break;
      await page.keyboard.press(i % 2 ? 'ArrowLeft' : 'ArrowRight');
      await page.waitForFunction(() => !window.__shepherd.animating(), null, { timeout: 15000 });
      await page.waitForTimeout(50);
    }
    await page.waitForTimeout(1600);
    await shot(game, 'gameover-1280x720.png');
    if (game.errors.length) console.error('console errors:', game.errors.join(' | '));
  } finally {
    await game.close();
  }
}
console.log(`screenshots: ${taken} taken`);
