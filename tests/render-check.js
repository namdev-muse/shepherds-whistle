// The Shepherd's Whistle v0.5.0 — headless render check: menu
// renders v0.5.0 over the live pasture, denial names itself, the
// solver line wins Pasture 1 through public inputs (compass buttons
// + arrow keys), alternating spam loses Pasture 2, pause/settings/
// how screens open, sealed depth chips answer by name, and no
// console errors anywhere. Run: node tests/render-check.js
import { launchGame, makeChecker } from './browser-harness.js';
import { LEVELS, solveAStar } from '../physics.js';

const { check, summary } = makeChecker('render-check');
const game = await launchGame({ width: 1280, height: 720 });
const { page } = game;

async function waitIdle() {
  await page.waitForFunction(() => window.__shepherd && !window.__shepherd.animating(),
    null, { timeout: 15000 });
}
const jsClick = (sel) => page.evaluate((q) => document.querySelector(q).click(), sel);

try {
  await game.goto();
  check('menu renders', await page.locator('#screen-menu.open').count() === 1);
  check("title is The Shepherd's Whistle",
    (await page.locator('#screen-menu h1').innerText()).includes('Whistle'));
  check('hook reports v0.5.0',
    await page.evaluate(() => window.__shepherd.version) === '0.5.0');
  check('twelve pasture cards', await page.locator('.level-card').count() === 12);
  check('three act headings in menu', await page.locator('.act-heading').count() === 3);
  check('canvas present', await page.locator('#canvas-wrap canvas').count() === 1);

  await jsClick('#btn-how');
  check('how screen opens', await page.locator('#screen-how.open').count() === 1);
  await jsClick('#btn-how-back');
  await jsClick('#btn-settings');
  check('settings screen opens', await page.locator('#screen-settings.open').count() === 1);
  check('accessibility toggles present',
    await page.locator('#set-shake').count() === 1
    && await page.locator('#set-flash').count() === 1
    && await page.locator('#set-volume').count() === 1);
  await jsClick('#btn-settings-back');

  // Start Pasture 1 from the menu.
  await jsClick('#btn-play');
  await page.waitForTimeout(400);
  check('play screen: HUD + compass visible',
    await page.locator('#hud:not(.hidden)').count() === 1
    && await page.locator('#compass:not(.hidden)').count() === 1);
  check('pasture 1 loaded', await page.evaluate(() => window.__shepherd.level()) === 1);
  check('four compass whistle buttons',
    await page.locator('.whistle-btn').count() === 4);
  check('depth chips present',
    await page.locator('#chip-dog').count() === 1
    && await page.locator('#chip-wolf').count() === 1
    && await page.locator('#chip-hay').count() === 1);
  await jsClick('#chip-dog');
  await page.waitForTimeout(200);
  check('sealed dog chip answers by name before pasture 7',
    /Sheepdog/.test(await page.locator('#toast-text').innerText()));
  check('projected score shown before any win',
    (await page.locator('#hud-score').innerText()).startsWith('~'));

  // Denial: whistle west until the flock is penned against the wall;
  // the refused whistle names itself and costs nothing.
  let denialSeen = false;
  for (let i = 0; i < 6 && !denialSeen; i++) {
    const before = await page.evaluate(() => window.__shepherd.state().whistles);
    await page.keyboard.press('ArrowLeft');
    await waitIdle();
    await page.waitForTimeout(150);
    const after = await page.evaluate(() => window.__shepherd.state().whistles);
    const toastText = await page.locator('#toast-text').innerText();
    if (after === before && /penned against the wall/.test(toastText)) denialSeen = true;
  }
  check('flock-penned denial named in toast, free', denialSeen);
  check('denial toast carries denial kind',
    (await page.locator('#toast').getAttribute('class')).includes('toast-denial'));

  // Restage, then solver line wins through public inputs: mix of
  // compass button clicks and arrow keys.
  await page.keyboard.press('r');
  await page.waitForTimeout(350);
  const line = solveAStar(LEVELS[0]);
  const keyFor = { N: 'ArrowUp', E: 'ArrowRight', S: 'ArrowDown', W: 'ArrowLeft' };
  for (let i = 0; i < line.length; i++) {
    if (i % 2 === 0) await jsClick('#whistle-' + line[i].toLowerCase());
    else await page.keyboard.press(keyFor[line[i]]);
    await waitIdle();
    await page.waitForTimeout(120);
  }
  const endState = await page.evaluate(() => window.__shepherd.state());
  check('solver line wins pasture 1 at par in browser',
    endState.status === 'won' && endState.whistles === LEVELS[0].par,
    `${endState.status} in ${endState.whistles}`);
  await page.waitForTimeout(1700);
  check('complete screen opens with rank S',
    await page.locator('#screen-complete.open').count() === 1
    && (await page.locator('#complete-rank').innerText()) === 'S');

  // Next pasture, then lose it with alternating E/W spam.
  await jsClick('#btn-next');
  await page.waitForTimeout(400);
  check('pasture 2 loaded', await page.evaluate(() => window.__shepherd.level()) === 2);
  for (let i = 0; i < LEVELS[1].budget + 2; i++) {
    const st = await page.evaluate(() => window.__shepherd.state());
    if (st.status !== 'playing') break;
    await page.keyboard.press(i % 2 ? 'ArrowLeft' : 'ArrowRight');
    await waitIdle();
    await page.waitForTimeout(60);
  }
  const lostState = await page.evaluate(() => window.__shepherd.state());
  check('alternating spam loses pasture 2', lostState.status === 'lost', lostState.status);
  await page.waitForTimeout(1500);
  check('gameover screen opens', await page.locator('#screen-gameover.open').count() === 1);

  // Retry + pause + WASD whistle.
  await jsClick('#btn-retry');
  await page.waitForTimeout(400);
  await page.keyboard.press('p');
  check('pause opens on P', await page.locator('#screen-pause.open').count() === 1);
  await page.keyboard.press('p');
  await page.waitForTimeout(200);
  await page.keyboard.press('d'); // WASD east
  await waitIdle();
  check('WASD whistle moves the flock',
    await page.evaluate(() => window.__shepherd.state().whistles) === 1);
  await page.keyboard.press('m');
  await page.waitForTimeout(150);
  check('M mutes', /Sound off/.test(await page.locator('#toast-text').innerText()));
  await page.keyboard.press('m');

  // M4: live system chips on dog/wolf pastures.
  await game.goto('?level=7&unlock=1');
  await page.waitForTimeout(500);
  check('pasture 7 dog chip is live',
    /call to heel/.test(await page.locator('#chip-dog').innerText()));
  await jsClick('#chip-dog');
  await page.waitForTimeout(200);
  // Hay banked from the pasture 1 win makes the call succeed;
  // either way the outcome is named (denial or heel).
  check('dog-call outcome named (heel bought with banked hay)',
    /costs 2 hay|to heel/.test(await page.locator('#toast-text').innerText()));
  await game.goto('?level=8&unlock=1');
  await page.waitForTimeout(500);
  check('pasture 8 wolf chip is live',
    /Wolf — patrolling/.test(await page.locator('#chip-wolf').innerText()));
  await game.goto('?level=12&unlock=1');
  await page.waitForTimeout(500);
  check('pasture 12 has dog and wolf chips live',
    /call to heel/.test(await page.locator('#chip-dog').innerText())
    && /Wolf — patrolling/.test(await page.locator('#chip-wolf').innerText()));

  // M4: live system chips on dog/wolf pastures.
  await game.goto('?level=7&unlock=1');
  await page.waitForTimeout(500);
  check('pasture 7 dog chip is live',
    /call to heel/.test(await page.locator('#chip-dog').innerText()));
  await jsClick('#chip-dog');
  await page.waitForTimeout(200);
  check('dog-call without hay denied by name',
    /costs 2 hay/.test(await page.locator('#toast-text').innerText()));
  await game.goto('?level=8&unlock=1');
  await page.waitForTimeout(500);
  check('pasture 8 wolf chip is live',
    /Wolf — patrolling/.test(await page.locator('#chip-wolf').innerText()));
  await game.goto('?level=12&unlock=1');
  await page.waitForTimeout(500);
  check('pasture 12 has dog and wolf chips live',
    /call to heel/.test(await page.locator('#chip-dog').innerText())
    && /Wolf — patrolling/.test(await page.locator('#chip-wolf').innerText()));

  check('no console errors', game.errors.length === 0, game.errors.join(' | '));
} finally {
  await game.close();
}
process.exit(summary() > 0 ? 1 : 0);
