# The Shepherd's Whistle

A 3D alpine pasture flock puzzle. Dawn breaks over the high pasture
and the flock is scattered among the stone walls. Whistle north,
east, south or west — **every sheep steps that way together**.
Stone walls, fences and water troughs hold one sheep back while the
rest walk on; use them to line the flock up, and pen each sheep at
the gate of its own scarf colour before dusk.

**Play:** https://namdev-muse.github.io/shepherds-whistle/ *(v0.5.0,
live on GitHub Pages)*

![Menu over the dawn pasture](docs/screenshots/menu-1280x720.png)
![Whistling the flock across First Light Meadow](docs/screenshots/gameplay-1280x720.png)

## How to play

- **Whistle a direction** with the compass buttons, the arrow keys,
  or WASD. Every unsettled sheep steps one cell that way at the
  same time, and it costs one whistle.
- **Walls, fences and troughs block.** A sheep that cannot step
  stays, and the refusal is named. Held sheep are how you separate
  the flock — the whole puzzle is lining everyone up at once.
- Each sheep pens only at the **gate of its own scarf colour**
  (Bramble the rust-red, Mist the slate-blue, Clover the mustard,
  and Heather the plum from the fourth pasture).
  Whistle a sheep at a wrong-colour gate and it balks and stays,
  whistle spent. Penned sheep stay penned; sheep also bump into
  each other and stay.
- A whistle **no sheep can answer** is refused by name ("the flock
  is penned against the wall") and **costs nothing**.
- Pen every sheep within the whistle budget. Match par for rank
  **S**, par+1 for **A**, anything inside budget for **B**. Score,
  best and rank per pasture are saved. **R** restage, **P** pause,
  **M** mute.

## Pastures (v0.5.0)

Twelve pastures in three acts — Dawn Pastures, High Pasture and
Dusk Pastures — solver-certified pars in a sawtooth
(8/11/8/10 · 14/10/14/16 · 12/15/17/20), budgets at par + 3.
Heather the plum joins at Pasture 4; the round ends at Home
Before Dark, the widest field, par 20. The menu groups pasture
cards by act with rank stamps and per-act penned counts, and
winning the last pasture of an act names the act ahead.

## The depth systems (bound at v0.4.0)

- **Sheepdog** (from Pasture 7) — patrols her paw-marked path,
  one step each whistle. Sheep cannot enter her cell or step
  beside her; the worn-earth cross is hers. Her presence holds a
  sheep back while the rest walk on — or pins it in harm's way.
- **Wolf** (from Pasture 8) — prowls its scent-marked path, one
  step each whistle. A sheep stepping onto the red-ringed cell
  bolts back to where it began the whistle. The wolf you see is
  where it stands for your next whistle, so time your crossings.
- **Hay & wool** — spare whistles on a win bank as hay in the
  barn. Spend 2 to call the dog to heel for one whistle, or 3 for
  one more whistle before dusk, from the signpost chips on the
  pasture card. Hay spent is spent; restaging does not refund it.
  Rescues are bought with earlier speed — no pasture needs them.

Every patrol placement is design-searched and ablation-gated in
tests: removing the dog or the wolf lowers that pasture's par, so
each system is load-bearing, and no optimal line ever needs a
wolf-scare.

## Tech

- Three.js 0.160.0 via pinned jsdelivr import map, no build step,
  static files on GitHub Pages. Desktop-first (1920×1080 mouse +
  keyboard), portrait-safe.
- `physics.js` is a pure deterministic sim (no DOM, no canvas, no
  `Math.random`). An exact BFS solver searches whistle sequences by
  applying the game's own `applyWhistle`, certifying every par.
- Bot gates: random (0/500 seeded per pasture), same-direction
  repeat, alternating-pair spam and no-input bots must fail every
  pasture — one-strategy play never pens the flock.

## Tests

```sh
npm run smoke        # sim rules, denials, depth systems, certified pars
npm run bot          # solver wins at par; degenerate bots all fail
npm run render-check # headless browser: menu, denial, win, lose, pause
npm run tail-check   # deep links + size sweep overflow checks
npm run screenshots  # capture docs/screenshots for eye inspection
```

## License

MIT — see [LICENSE](LICENSE).
