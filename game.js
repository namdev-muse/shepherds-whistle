// The Shepherd's Whistle v1.0.0 — 3D alpine flock puzzle (Three.js
// 0.160.0 pinned CDN import map, no build step). The sim lives in
// physics.js (pure, solver-certified); this file owns rendering,
// input, juice, audio and screens. One readable verb: whistle a
// direction and every unsettled sheep steps that way together.
import * as THREE from 'three';
import {
  VERSION, LEVELS, FLOCK, DIRS, createState, applyWhistle, spendHay,
  RESCUES, dogCell, wolfCell,
  rankFor, scoreFor, projectedScore, levelById,
} from './physics.js';

const $ = (id) => document.getElementById(id);
const SAVE_KEY = 'shepherds-whistle-save-v1';
const params = new URLSearchParams(location.search);
const unlockAll = params.get('unlock') === '1';

// ---------- save ----------
const save = loadSave();
function loadSave() {
  try {
    const raw = JSON.parse(localStorage.getItem(SAVE_KEY) || '{}');
    return {
      unlocked: raw.unlocked || 1,
      best: raw.best || {},
      hay: raw.hay || 0,
      muted: !!raw.muted,
      volume: raw.volume ?? 80,
      shake: raw.shake !== false,
      dust: raw.dust !== false,
      birds: raw.birds !== false,
    };
  } catch {
    return { unlocked: 1, best: {}, hay: 0, muted: false, volume: 80,
      shake: true, dust: true, birds: true };
  }
}
function persist() {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch { /* private mode */ }
}

// ---------- audio (Web Audio, all synthesized) ----------
let audioCtx = null;
function audio() {
  if (!audioCtx) {
    try { audioCtx = new (window.AudioContext || window.webkitAudioContext)(); }
    catch { return null; }
  }
  if (audioCtx.state === 'suspended') audioCtx.resume();
  return audioCtx;
}
function tone({ f0, f1, dur = 0.2, type = 'sine', gain = 0.16, delay = 0 }) {
  if (save.muted) return;
  const ctx = audio(); if (!ctx) return;
  const t = ctx.currentTime + delay;
  const osc = ctx.createOscillator(); const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(f0, t);
  if (f1) osc.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
  const peak = gain * (save.volume / 100);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g).connect(ctx.destination);
  osc.start(t); osc.stop(t + dur + 0.05);
}
const DIR_PITCH = { N: 2350, E: 2050, S: 1700, W: 1900 };
function sfxWhistle(dir) {
  // Shepherd's whistle: bright sine sweep with a flutter.
  tone({ f0: DIR_PITCH[dir] * 0.82, f1: DIR_PITCH[dir], dur: 0.22, gain: 0.13 });
  tone({ f0: DIR_PITCH[dir] * 1.64, f1: DIR_PITCH[dir] * 2, dur: 0.22, gain: 0.035 });
}
function sfxDenied() { tone({ f0: 620, f1: 420, dur: 0.2, type: 'triangle', gain: 0.12 }); }
function sfxBell(i = 0) { tone({ f0: 1560 + i * 220, dur: 0.35, type: 'triangle', gain: 0.09 }); }
function sfxBaa() {
  tone({ f0: 520, f1: 340, dur: 0.28, type: 'sawtooth', gain: 0.045 });
  tone({ f0: 1040, f1: 680, dur: 0.28, type: 'sawtooth', gain: 0.02 });
}
function sfxThud() { tone({ f0: 140, f1: 70, dur: 0.16, type: 'sine', gain: 0.16 }); }
function sfxWin() { [523, 659, 784, 1046].forEach((f, i) =>
  tone({ f0: f, dur: 0.42, type: 'triangle', gain: 0.13, delay: i * 0.13 })); }
function sfxLose() { [392, 330, 262].forEach((f, i) =>
  tone({ f0: f, dur: 0.5, type: 'triangle', gain: 0.11, delay: i * 0.2 })); }
function sfxBark() {
  tone({ f0: 880, f1: 520, dur: 0.11, type: 'square', gain: 0.05 });
  tone({ f0: 880, f1: 520, dur: 0.11, type: 'square', gain: 0.05, delay: 0.16 });
}
function sfxGrowl() {
  tone({ f0: 130, f1: 85, dur: 0.45, type: 'sawtooth', gain: 0.07 });
  tone({ f0: 196, f1: 128, dur: 0.45, type: 'sawtooth', gain: 0.035 });
}
function sfxHay() { [784, 988].forEach((f, i) =>
  tone({ f0: f, dur: 0.3, type: 'triangle', gain: 0.1, delay: i * 0.11 })); }
function sfxBird() {
  if (!save.birds || save.muted || screen !== 'menu' && screen !== 'play') return;
  const base = 2600 + Math.random() * 900;
  tone({ f0: base, f1: base * 1.3, dur: 0.12, gain: 0.028 });
  tone({ f0: base * 1.2, f1: base * 0.9, dur: 0.14, gain: 0.024, delay: 0.16 });
}
setInterval(() => { if (Math.random() < 0.55) sfxBird(); }, 4200);

// ---------- renderer / scene ----------
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
renderer.outputColorSpace = THREE.SRGBColorSpace;
$('canvas-wrap').appendChild(renderer.domElement);
renderer.domElement.addEventListener('webglcontextlost', (e) => {
  e.preventDefault();
  toast('The pasture misted over (graphics context lost) — reload to whistle again.', 'denial');
});

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xb9d2e0, 42, 110);
// Gradient sky dome: the day itself is the act structure — Dawn
// gold, High Pasture bright, Dusk amber-violet. Grades lerp when a
// pasture of a new act starts, so the round visibly runs dawn→dusk.
const skyUniforms = {
  top: { value: new THREE.Color(0x7fb2d9) },
  horizon: { value: new THREE.Color(0xf6d9a8) },
  ground: { value: new THREE.Color(0x8aa86a) },
};
const skyDome = new THREE.Mesh(
  new THREE.SphereGeometry(105, 24, 14),
  new THREE.ShaderMaterial({
    uniforms: skyUniforms, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform vec3 top; uniform vec3 horizon; uniform vec3 ground; varying vec3 vP;
      void main(){ float h = normalize(vP).y;
        vec3 c = h > 0.0 ? mix(horizon, top, pow(min(h*1.6,1.0), 0.75))
                         : mix(horizon, ground, min(-h*3.0,1.0));
        gl_FragColor = vec4(c, 1.0); }`,
  }));
scene.add(skyDome);
const ACT_GRADES = {
  'Dawn Pastures': { top: 0x7fb2d9, horizon: 0xf6d9a8, ground: 0x8aa86a, fog: 0xc4d6dd,
    sun: 0xffe3b3, sunI: 2.5, sunPos: [-16, 15, 7], hemiSky: 0xcfe4f2, hemiGround: 0x6d7f4e, hemiI: 0.95,
    fill: 0xbcd6ea, fillI: 0.5, exposure: 1.12, disc: 0xffe9b0, discPos: [-38, 13, -52], motes: 0xfff2c8, moteI: 0.38 },
  'High Pasture': { top: 0x5f9fd6, horizon: 0xd8ecf2, ground: 0x84a562, fog: 0xc9dde6,
    sun: 0xfff3d9, sunI: 2.85, sunPos: [-9, 24, 6], hemiSky: 0xd8ecf7, hemiGround: 0x75904f, hemiI: 1.05,
    fill: 0xc4ddef, fillI: 0.55, exposure: 1.08, disc: 0xfff6d8, discPos: [-24, 30, -52], motes: 0xffffff, moteI: 0.35 },
  'Dusk Pastures': { top: 0x4a5a8f, horizon: 0xf2a65e, ground: 0x5d6b4a, fog: 0xb08a7a,
    sun: 0xffab5e, sunI: 2.15, sunPos: [-20, 8, 5], hemiSky: 0x9aa8cc, hemiGround: 0x55603f, hemiI: 0.8,
    fill: 0x8fa3cc, fillI: 0.42, exposure: 1.16, disc: 0xffb36b, discPos: [-42, 6.5, -52], motes: 0xffd98a, moteI: 0.95 },
};
let gradeTarget = null; // act name the grade is easing toward
function gradeColors(g) {
  return { top: new THREE.Color(g.top), horizon: new THREE.Color(g.horizon),
    ground: new THREE.Color(g.ground), fog: new THREE.Color(g.fog),
    sun: new THREE.Color(g.sun), hemiSky: new THREE.Color(g.hemiSky),
    hemiGround: new THREE.Color(g.hemiGround), fill: new THREE.Color(g.fill),
    disc: new THREE.Color(g.disc), motes: new THREE.Color(g.motes) };
}
let gradeFrom = null, gradeTo = null, gradeT = 1;
function setActGrade(act) {
  if (gradeTarget === act) return;
  const firstGrade = gradeTarget === null;
  gradeTarget = act;
  gradeFrom = { top: skyUniforms.top.value.clone(), horizon: skyUniforms.horizon.value.clone(),
    ground: skyUniforms.ground.value.clone(), fog: scene.fog.color.clone(),
    sun: sun.color.clone(), sunI: sun.intensity, sunPos: sun.position.clone(),
    hemiSky: hemi.color.clone(), hemiGround: hemi.groundColor.clone(), hemiI: hemi.intensity,
    fill: fill.color.clone(), fillI: fill.intensity, exposure: renderer.toneMappingExposure,
    disc: sunDisc ? sunDisc.material.color.clone() : new THREE.Color(0xffe9b0),
    discPos: sunDisc ? sunDisc.position.clone() : new THREE.Vector3(-38, 13, -52),
    motes: moteMat ? moteMat.color.clone() : new THREE.Color(0xfff2c8),
    moteI: moteMat ? moteMat.opacity : 0.5 };
  const g = ACT_GRADES[act] || ACT_GRADES['Dawn Pastures'];
  gradeTo = { ...gradeColors(g), sunI: g.sunI, sunPos: new THREE.Vector3(...g.sunPos),
    hemiI: g.hemiI, fillI: g.fillI, exposure: g.exposure,
    discPos: new THREE.Vector3(...g.discPos), moteI: g.moteI };
  gradeT = firstGrade ? 1 : 0;
  if (firstGrade) { const keep = gradeT; gradeT = 0.999; stepGrade(10); gradeT = keep; }
}
function stepGrade(dt) {
  if (gradeT >= 1 || !gradeFrom) return;
  gradeT = Math.min(1, gradeT + dt / 1.6);
  const t = gradeT * gradeT * (3 - 2 * gradeT);
  skyUniforms.top.value.lerpColors(gradeFrom.top, gradeTo.top, t);
  skyUniforms.horizon.value.lerpColors(gradeFrom.horizon, gradeTo.horizon, t);
  skyUniforms.ground.value.lerpColors(gradeFrom.ground, gradeTo.ground, t);
  scene.fog.color.lerpColors(gradeFrom.fog, gradeTo.fog, t);
  sun.color.lerpColors(gradeFrom.sun, gradeTo.sun, t);
  sun.intensity = gradeFrom.sunI + (gradeTo.sunI - gradeFrom.sunI) * t;
  sun.position.lerpVectors(gradeFrom.sunPos, gradeTo.sunPos, t);
  hemi.color.lerpColors(gradeFrom.hemiSky, gradeTo.hemiSky, t);
  hemi.groundColor.lerpColors(gradeFrom.hemiGround, gradeTo.hemiGround, t);
  hemi.intensity = gradeFrom.hemiI + (gradeTo.hemiI - gradeFrom.hemiI) * t;
  fill.color.lerpColors(gradeFrom.fill, gradeTo.fill, t);
  fill.intensity = gradeFrom.fillI + (gradeTo.fillI - gradeFrom.fillI) * t;
  renderer.toneMappingExposure = gradeFrom.exposure + (gradeTo.exposure - gradeFrom.exposure) * t;
  if (sunDisc) {
    sunDisc.material.color.lerpColors(gradeFrom.disc, gradeTo.disc, t);
    sunDisc.position.lerpVectors(gradeFrom.discPos, gradeTo.discPos, t);
    sunDisc.lookAt(0, 4, 0);
    if (sunHalo) { sunHalo.position.copy(sunDisc.position); sunHalo.material.color.copy(sunDisc.material.color); }
  }
  if (moteMat) {
    moteMat.color.lerpColors(gradeFrom.motes, gradeTo.motes, t);
    moteMat.opacity = gradeFrom.moteI + (gradeTo.moteI - gradeFrom.moteI) * t;
  }
}
let sunDisc = null, sunHalo = null, moteMat = null, motes = null;
const birds = [];
const camera = new THREE.PerspectiveCamera(42, innerWidth / innerHeight, 0.1, 220);

const hemi = new THREE.HemisphereLight(0xcfe4f2, 0x6d7f4e, 0.95);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffe3b3, 2.5);
sun.position.set(-14, 20, 8);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -16; sun.shadow.camera.right = 16;
sun.shadow.camera.top = 16; sun.shadow.camera.bottom = -16;
sun.shadow.camera.far = 60;
sun.shadow.bias = -0.0004;
scene.add(sun);
const fill = new THREE.DirectionalLight(0xbcd6ea, 0.5);
fill.position.set(12, 9, -10);
scene.add(fill);

// Deterministic visual scatter (not sim): seeded LCG.
function visualRng(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
}

const MAT = {
  wool: new THREE.MeshStandardMaterial({ color: 0xf3ead6, roughness: 0.95, flatShading: true }),
  woolShade: new THREE.MeshStandardMaterial({ color: 0xe2d4b8, roughness: 0.95, flatShading: true }),
  face: new THREE.MeshStandardMaterial({ color: 0x4a3826, roughness: 0.85 }),
  stone: new THREE.MeshStandardMaterial({ color: 0x9a8f7d, roughness: 0.95, flatShading: true }),
  stoneDark: new THREE.MeshStandardMaterial({ color: 0x7d7260, roughness: 0.95, flatShading: true }),
  wood: new THREE.MeshStandardMaterial({ color: 0x7a5636, roughness: 0.9 }),
  woodDark: new THREE.MeshStandardMaterial({ color: 0x5b3f26, roughness: 0.9 }),
  terra: new THREE.MeshStandardMaterial({ color: 0xc4552d, roughness: 0.8 }),
  pine: new THREE.MeshStandardMaterial({ color: 0x3f6142, roughness: 0.95, flatShading: true }),
  pineLight: new THREE.MeshStandardMaterial({ color: 0x527a4c, roughness: 0.95, flatShading: true }),
  trunk: new THREE.MeshStandardMaterial({ color: 0x5b4630, roughness: 0.95 }),
  rock: new THREE.MeshStandardMaterial({ color: 0x7e8fa0, roughness: 1, flatShading: true }),
  snow: new THREE.MeshStandardMaterial({ color: 0xf4f8fa, roughness: 0.65, flatShading: true }),
  water: new THREE.MeshStandardMaterial({ color: 0x5f9db8, roughness: 0.25, metalness: 0.1 }),
  cloud: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, transparent: true, opacity: 0.92 }),
};
const scarfMats = {};
for (const [k, v] of Object.entries(FLOCK)) {
  scarfMats[k] = new THREE.MeshStandardMaterial({ color: v.hex, roughness: 0.75 });
}

function grassTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#7d9b5e'; g.fillRect(0, 0, 256, 256);
  const rnd = visualRng(12345);
  // Soft meadow blotches first (no static speckle), then sparse blades.
  for (let i = 0; i < 90; i++) {
    const shades = ['rgba(111,143,82,0.35)', 'rgba(138,168,106,0.35)', 'rgba(116,149,90,0.3)', 'rgba(147,178,116,0.28)'];
    g.fillStyle = shades[Math.floor(rnd() * shades.length)];
    g.beginPath(); g.ellipse(rnd() * 256, rnd() * 256, 18 + rnd() * 42, 10 + rnd() * 24, rnd() * 3, 0, 7); g.fill();
  }
  for (let i = 0; i < 1500; i++) {
    const shades = ['#6f8f52', '#8aa86a', '#74955a', '#93b274'];
    g.fillStyle = shades[Math.floor(rnd() * shades.length)];
    g.fillRect(rnd() * 256, rnd() * 256, 1.6, 3 + rnd() * 4);
  }
  for (let i = 0; i < 26; i++) {
    g.fillStyle = ['#e8d98a', '#f2ead0', '#d9a0b6'][Math.floor(rnd() * 3)];
    g.beginPath(); g.arc(rnd() * 256, rnd() * 256, 1.8, 0, 7); g.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(14, 14);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Board tile face: mown grass with a worn-earth edge, so the grid
// reads as pasture plots rather than flat checker squares.
function tileTexture(base, fleck, seed) {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  const rnd = visualRng(seed);
  g.fillStyle = base; g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 26; i++) {
    g.fillStyle = fleck;
    g.globalAlpha = 0.16 + rnd() * 0.2;
    g.beginPath(); g.ellipse(rnd() * 128, rnd() * 128, 10 + rnd() * 26, 6 + rnd() * 14, rnd() * 3, 0, 7); g.fill();
  }
  g.globalAlpha = 1;
  for (let i = 0; i < 260; i++) {
    g.fillStyle = rnd() > 0.5 ? fleck : base;
    g.fillRect(rnd() * 128, rnd() * 128, 1.4, 2.5 + rnd() * 3);
  }
  g.strokeStyle = 'rgba(91,70,44,0.4)'; g.lineWidth = 5;
  g.strokeRect(2, 2, 124, 124);
  g.strokeStyle = 'rgba(247,236,212,0.14)'; g.lineWidth = 2;
  g.strokeRect(6, 6, 116, 116);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// ---------- world building ----------
let world = null;      // group for current pasture
let sheepViews = [];   // {group, head, ring, colour, x, z, yaw, targetYaw}
let dogView = null;    // sheepdog view + pressure-cross tiles
let wolfView = null;   // wolf view
let patrolMarks = [];  // {mesh, kind} paw/scent markers on patrol paths
let clouds = [];
let level = LEVELS[0];
let state = null;
let screen = 'menu';
let animating = false;
let shakeTrauma = 0;
let boardCenter = new THREE.Vector3(3, 0, 2);
let camDist = 13;

function cellPos(levelDef, x, y) {
  return new THREE.Vector3(x - (levelDef.w - 1) / 2, 0, y - (levelDef.h - 1) / 2);
}

function buildBackdrop() {
  const g = new THREE.Group();
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(70, 48),
    new THREE.MeshStandardMaterial({ map: grassTexture(), roughness: 1 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.06;
  ground.receiveShadow = true;
  g.add(ground);

  // Snow-capped peaks ring (north heavier, all around for menu sway).
  const rnd = visualRng(777);
  for (let i = 0; i < 14; i++) {
    const ang = (i / 14) * Math.PI * 2 + rnd() * 0.3;
    const dist = 46 + rnd() * 14;
    const hgt = 10 + rnd() * 8;
    const peak = new THREE.Group();
    const cone = new THREE.Mesh(new THREE.ConeGeometry(7 + rnd() * 5, hgt, 6), MAT.rock);
    cone.position.y = hgt / 2 - 0.5;
    const cap = new THREE.Mesh(new THREE.ConeGeometry(3.4, hgt * 0.36, 6), MAT.snow);
    cap.position.y = hgt - hgt * 0.18 - 0.5;
    peak.add(cone, cap);
    peak.position.set(Math.cos(ang) * dist, 0, Math.sin(ang) * dist - 8);
    peak.rotation.y = rnd() * Math.PI;
    g.add(peak);
  }
  // Pine forest scatter outside the pasture.
  for (let i = 0; i < 90; i++) {
    const ang = rnd() * Math.PI * 2;
    const dist = 13 + rnd() * 26;
    const x = Math.cos(ang) * dist, z = Math.sin(ang) * dist * 0.8 - 3;
    if (Math.abs(x) < 10 && z > -9 && z < 9) continue;
    if (z > 7) continue; // keep the camera's foreground clear
    g.add(makePine(0.8 + rnd() * 0.9, x, z, rnd));
  }
  // Clouds.
  clouds = [];
  for (let i = 0; i < 7; i++) {
    const cloud = new THREE.Group();
    const puffs = 3 + Math.floor(rnd() * 3);
    for (let p = 0; p < puffs; p++) {
      const s = new THREE.Mesh(new THREE.SphereGeometry(1.4 + rnd() * 1.5, 10, 8), MAT.cloud);
      s.position.set(p * 1.7 - puffs * 0.8, rnd() * 0.5, rnd() * 0.8);
      s.scale.y = 0.45;
      cloud.add(s);
    }
    cloud.position.set(-34 + rnd() * 68, 15 + rnd() * 7, -26 + rnd() * 22);
    clouds.push(cloud);
    g.add(cloud);
  }
  // Sun disc + soft halo (position/colour follow the act grade).
  sunDisc = new THREE.Mesh(new THREE.CircleGeometry(3.2, 32),
    new THREE.MeshBasicMaterial({ color: 0xffe9b0, fog: false }));
  sunDisc.position.set(-38, 13, -52);
  sunDisc.lookAt(0, 4, 0);
  g.add(sunDisc);
  const haloC = document.createElement('canvas'); haloC.width = haloC.height = 128;
  const hg = haloC.getContext('2d');
  const grad = hg.createRadialGradient(64, 64, 4, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,240,200,0.85)');
  grad.addColorStop(0.4, 'rgba(255,225,160,0.32)');
  grad.addColorStop(1, 'rgba(255,225,160,0)');
  hg.fillStyle = grad; hg.fillRect(0, 0, 128, 128);
  sunHalo = new THREE.Sprite(new THREE.SpriteMaterial({
    map: new THREE.CanvasTexture(haloC), transparent: true, depthWrite: false, fog: false }));
  sunHalo.scale.setScalar(20);
  sunHalo.position.copy(sunDisc.position);
  g.add(sunHalo);
  // Alpine swifts: two swept wings, circling the pasture.
  for (let i = 0; i < 5; i++) {
    const bird = new THREE.Group();
    const wingMat = new THREE.MeshBasicMaterial({ color: 0x3a3428, side: THREE.DoubleSide });
    const wingGeo = new THREE.BufferGeometry();
    wingGeo.setAttribute('position', new THREE.Float32BufferAttribute(
      [0, 0, 0, 0.85, 0.06, -0.28, 0.3, 0, 0.16], 3));
    wingGeo.computeVertexNormals();
    const wl = new THREE.Mesh(wingGeo, wingMat);
    const wr = new THREE.Mesh(wingGeo, wingMat); wr.scale.x = -1;
    bird.add(wl, wr);
    bird.userData = { wl, wr, r: 17 + i * 3.4, h: 11 + i * 1.6, ph: i * 1.37, sp: 0.05 + i * 0.006 };
    birds.push(bird); g.add(bird);
  }
  // Drifting pollen by day, fireflies at dusk (grade sets colour).
  const moteCount = 130;
  const motePos = new Float32Array(moteCount * 3);
  const mrnd = visualRng(4242);
  for (let i = 0; i < moteCount; i++) {
    motePos[i * 3] = (mrnd() - 0.5) * 30;
    motePos[i * 3 + 1] = 0.4 + mrnd() * 3.4;
    motePos[i * 3 + 2] = (mrnd() - 0.5) * 24;
  }
  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
  moteMat = new THREE.PointsMaterial({ color: 0xfff2c8, size: 0.07, transparent: true,
    opacity: 0.38, depthWrite: false });
  motes = new THREE.Points(moteGeo, moteMat);
  g.add(motes);
  return g;
}

function makePine(scale, x, z, rnd) {
  const tree = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.19, 0.9, 7), MAT.trunk);
  trunk.position.y = 0.45;
  tree.add(trunk);
  const tiers = [[1.05, 1.5, 1.35], [0.8, 1.25, 2.15], [0.52, 1.0, 2.9]];
  tiers.forEach(([r, h, y], i) => {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(r, h, 8),
      i % 2 ? MAT.pineLight : MAT.pine);
    cone.position.y = y;
    cone.castShadow = true;
    tree.add(cone);
  });
  tree.position.set(x, 0, z);
  tree.scale.setScalar(scale);
  tree.rotation.y = rnd() * Math.PI * 2;
  return tree;
}

// Soft contact shadow so flock members sit in the pasture even
// where the sun shadow falls away from camera.
const blobTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 2, 32, 32, 32);
  grad.addColorStop(0, 'rgba(38,32,16,0.42)');
  grad.addColorStop(0.7, 'rgba(38,32,16,0.18)');
  grad.addColorStop(1, 'rgba(38,32,16,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
})();
function blobShadow(r) {
  const m = new THREE.Mesh(new THREE.CircleGeometry(r, 20),
    new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false }));
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.012;
  return m;
}

function makeSheep(colour) {
  const sheepG = new THREE.Group();
  const body = new THREE.Group();
  const main = new THREE.Mesh(new THREE.IcosahedronGeometry(0.34, 1), MAT.wool);
  main.scale.set(1.15, 0.92, 0.95);
  main.position.y = 0.46;
  main.castShadow = true;
  body.add(main);
  const rnd = visualRng(colour.length * 977 + colour.charCodeAt(0));
  for (let i = 0; i < 11; i++) {
    const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(0.15 + rnd() * 0.08, 0),
      i % 2 ? MAT.woolShade : MAT.wool);
    const a = rnd() * Math.PI * 2;
    puff.position.set(Math.cos(a) * 0.3, 0.52 + rnd() * 0.2, Math.sin(a) * 0.24);
    puff.castShadow = true;
    body.add(puff);
  }
  // Head group (graze / shake animation pivot).
  const head = new THREE.Group();
  head.position.set(0.42, 0.52, 0);
  const skull = new THREE.Mesh(new THREE.IcosahedronGeometry(0.17, 1), MAT.face);
  skull.scale.set(1.25, 0.95, 0.85);
  skull.castShadow = true;
  head.add(skull);
  const topknot = new THREE.Mesh(new THREE.IcosahedronGeometry(0.13, 0), MAT.wool);
  topknot.position.set(-0.04, 0.14, 0);
  head.add(topknot);
  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.2, 6), MAT.face);
    ear.position.set(-0.05, 0.05, side * 0.19);
    ear.rotation.x = side * 1.9;
    head.add(ear);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0xffffff }));
    eye.position.set(0.15, 0.05, side * 0.1);
    head.add(eye);
  }
  // Scarf in the sheep's colour + ear tag.
  const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.095, 8, 18), scarfMats[colour]);
  scarf.position.set(0.3, 0.5, 0);
  scarf.rotation.y = Math.PI / 2;
  scarf.castShadow = true;
  body.add(scarf);
  const scarfTail = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.24, 0.13), scarfMats[colour]);
  scarfTail.position.set(0.3, 0.32, 0.17);
  scarfTail.rotation.z = 0.25;
  body.add(scarfTail);
  const blanket = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.09, 0.46), scarfMats[colour]);
  blanket.position.set(-0.03, 0.74, 0);
  blanket.rotation.z = -0.06;
  blanket.castShadow = true;
  body.add(blanket);
  const knot = new THREE.Mesh(new THREE.IcosahedronGeometry(0.085, 0), scarfMats[colour]);
  knot.position.set(0.3, 0.44, 0.2);
  body.add(knot);
  const tag = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.09, 0.07), scarfMats[colour]);
  tag.position.set(0.36, 0.42, 0.2);
  body.add(tag);
  // Legs + tail.
  for (const [lx, lz] of [[0.24, 0.16], [0.24, -0.16], [-0.24, 0.16], [-0.24, -0.16]]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.04, 0.34, 6), MAT.face);
    leg.position.set(lx, 0.17, lz);
    body.add(leg);
  }
  const tail = new THREE.Mesh(new THREE.IcosahedronGeometry(0.12, 0), MAT.woolShade);
  tail.position.set(-0.42, 0.55, 0);
  body.add(tail);
  sheepG.add(body, head);
  sheepG.add(blobShadow(0.52));
  // Settled ring (hidden until penned).
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.54, 28),
    new THREE.MeshBasicMaterial({ color: FLOCK[colour].hex, transparent: true, opacity: 0.9, side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.03;
  ring.visible = false;
  sheepG.add(ring);
  return { group: sheepG, body, head, ring, colour, yaw: 0, targetYaw: 0, hop: 0 };
}

function makeWall(rnd) {
  const g = new THREE.Group();
  const rows = [[-0.26, 0.16, 0], [0.05, 0.16, 0.08], [0.32, 0.16, -0.05],
    [-0.12, 0.44, 0.04], [0.2, 0.44, -0.04], [0.03, 0.7, 0]];
  rows.forEach(([x, y, z], i) => {
    const stone = new THREE.Mesh(new THREE.IcosahedronGeometry(0.24 + rnd() * 0.07, 0),
      i % 2 ? MAT.stoneDark : MAT.stone);
    stone.position.set(x, y, z);
    stone.scale.set(1.15, 0.8, 0.95);
    stone.rotation.set(rnd() * 0.6, rnd() * 3, rnd() * 0.4);
    stone.castShadow = true; stone.receiveShadow = true;
    g.add(stone);
  });
  return g;
}

function makeFence() {
  const g = new THREE.Group();
  for (const x of [-0.38, 0.38]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.72, 0.11), MAT.woodDark);
    post.position.set(x, 0.36, 0);
    post.castShadow = true;
    g.add(post);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.14, 4), MAT.wood);
    cap.position.set(x, 0.79, 0);
    cap.rotation.y = Math.PI / 4;
    g.add(cap);
  }
  for (const y of [0.28, 0.56]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.09, 0.06), MAT.wood);
    rail.position.y = y;
    rail.castShadow = true;
    g.add(rail);
  }
  return g;
}

function makeTrough() {
  const g = new THREE.Group();
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.34, 0.52), MAT.woodDark);
  box.position.y = 0.2;
  box.castShadow = true; box.receiveShadow = true;
  g.add(box);
  const rim = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.08, 0.6), MAT.wood);
  rim.position.y = 0.38;
  g.add(rim);
  const water = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.03, 0.44), MAT.water);
  water.position.y = 0.435;
  g.add(water);
  for (const [x, z] of [[-0.36, 0.18], [0.36, 0.18], [-0.36, -0.18], [0.36, -0.18]]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.16, 0.09), MAT.woodDark);
    leg.position.set(x, 0.06, z);
    g.add(leg);
  }
  return g;
}

function makePen(colour) {
  const g = new THREE.Group();
  // Terracotta gate: two posts, lintel, coloured banner + ring.
  for (const z of [-0.42, 0.42]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.05, 0.12), MAT.terra);
    post.position.set(0.34, 0.52, z);
    post.castShadow = true;
    g.add(post);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), scarfMats[colour]);
    ball.position.set(0.34, 1.12, z);
    g.add(ball);
  }
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.13, 0.98), MAT.terra);
  lintel.position.set(0.34, 1.0, 0);
  lintel.castShadow = true;
  g.add(lintel);
  const banner = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.34, 0.52), scarfMats[colour]);
  banner.position.set(0.34, 0.76, 0);
  g.add(banner);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.36, 0.47, 28),
    new THREE.MeshBasicMaterial({ color: FLOCK[colour].hex, transparent: true, opacity: 0.85, side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.025;
  g.add(ring);
  // Straw bed.
  const straw = new THREE.Mesh(new THREE.CircleGeometry(0.36, 20),
    new THREE.MeshStandardMaterial({ color: 0xe3c878, roughness: 1 }));
  straw.rotation.x = -Math.PI / 2;
  straw.position.y = 0.015;
  straw.receiveShadow = true;
  g.add(straw);
  return g;
}

// Sheepdog: chestnut-and-cream border collie, red neckerchief.
function makeDog() {
  const g = new THREE.Group();
  const body = new THREE.Group();
  const coat = new THREE.MeshStandardMaterial({ color: 0x8a6238, roughness: 0.9, flatShading: true });
  const cream = new THREE.MeshStandardMaterial({ color: 0xf0e2c4, roughness: 0.95, flatShading: true });
  const dark = new THREE.MeshStandardMaterial({ color: 0x3a2a1a, roughness: 0.9 });
  const torso = new THREE.Mesh(new THREE.IcosahedronGeometry(0.3, 1), coat);
  torso.scale.set(1.35, 0.85, 0.8); torso.position.y = 0.44; torso.castShadow = true;
  body.add(torso);
  const chest = new THREE.Mesh(new THREE.IcosahedronGeometry(0.2, 1), cream);
  chest.position.set(0.3, 0.38, 0); chest.scale.set(0.9, 1, 0.85);
  body.add(chest);
  const head = new THREE.Group(); head.position.set(0.48, 0.62, 0);
  const skull = new THREE.Mesh(new THREE.IcosahedronGeometry(0.17, 1), coat);
  skull.scale.set(1.15, 0.95, 0.85); skull.castShadow = true; head.add(skull);
  const muzzle = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.26, 7), cream);
  muzzle.rotation.z = -Math.PI / 2; muzzle.position.set(0.22, -0.04, 0); head.add(muzzle);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8), dark);
  nose.position.set(0.35, -0.02, 0); head.add(nose);
  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.24, 6), dark);
    ear.position.set(-0.06, 0.2, side * 0.11); ear.rotation.x = side * 0.35; head.add(ear);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0x1a120a }));
    eye.position.set(0.13, 0.05, side * 0.1); head.add(eye);
  }
  body.add(head);
  const kerchief = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.07, 8, 16), MAT.terra);
  kerchief.position.set(0.36, 0.5, 0); kerchief.rotation.y = Math.PI / 2; body.add(kerchief);
  for (const [lx, lz] of [[0.26, 0.14], [0.26, -0.14], [-0.28, 0.14], [-0.28, -0.14]]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.04, 0.36, 6), cream);
    leg.position.set(lx, 0.18, lz); body.add(leg);
  }
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.42, 7), coat);
  tail.position.set(-0.48, 0.55, 0); tail.rotation.z = 2.2; body.add(tail);
  g.add(body);
  g.add(blobShadow(0.55));
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.4, 0.52, 28),
    new THREE.MeshBasicMaterial({ color: 0x8a6238, transparent: true, opacity: 0.95, side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.03; g.add(ring);
  return { group: g, body, head, tail, ring, yaw: 0, targetYaw: 0 };
}

// Wolf: slate-grey, lean, amber eyes — reads as danger at a glance.
function makeWolf() {
  const g = new THREE.Group();
  const body = new THREE.Group();
  const coat = new THREE.MeshStandardMaterial({ color: 0x5b6670, roughness: 0.95, flatShading: true });
  const coatDark = new THREE.MeshStandardMaterial({ color: 0x424c55, roughness: 0.95, flatShading: true });
  const torso = new THREE.Mesh(new THREE.IcosahedronGeometry(0.32, 1), coat);
  torso.scale.set(1.45, 0.9, 0.78); torso.position.y = 0.5; torso.castShadow = true;
  body.add(torso);
  const ruff = new THREE.Mesh(new THREE.IcosahedronGeometry(0.24, 0), coatDark);
  ruff.position.set(0.34, 0.58, 0); ruff.scale.set(0.9, 1.05, 0.95); body.add(ruff);
  const head = new THREE.Group(); head.position.set(0.56, 0.66, 0);
  const skull = new THREE.Mesh(new THREE.IcosahedronGeometry(0.18, 1), coat);
  skull.scale.set(1.2, 0.9, 0.8); skull.castShadow = true; head.add(skull);
  const muzzle = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.34, 7), coatDark);
  muzzle.rotation.z = -Math.PI / 2; muzzle.position.set(0.26, -0.06, 0); head.add(muzzle);
  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.26, 6), coatDark);
    ear.position.set(-0.07, 0.22, side * 0.11); head.add(ear);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0xe8a33d }));
    eye.position.set(0.14, 0.05, side * 0.1); head.add(eye);
  }
  body.add(head);
  for (const [lx, lz] of [[0.3, 0.15], [0.3, -0.15], [-0.32, 0.15], [-0.32, -0.15]]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.042, 0.44, 6), coatDark);
    leg.position.set(lx, 0.22, lz); body.add(leg);
  }
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.5, 7), coatDark);
  tail.position.set(-0.55, 0.42, 0); tail.rotation.z = 2.5; body.add(tail);
  g.add(body);
  g.add(blobShadow(0.6));
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.56, 28),
    new THREE.MeshBasicMaterial({ color: 0xb03a2a, transparent: true, opacity: 0.95, side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.03; g.add(ring);
  return { group: g, body, head, tail, ring, yaw: 0, targetYaw: 0 };
}

const backdrop = buildBackdrop();
scene.add(backdrop);

function buildPasture(levelDef) {
  if (world) { scene.remove(world); }
  world = new THREE.Group();
  sheepViews = [];
  const rnd = visualRng(levelDef.id * 31337);
  // Board tiles: two sage greens, subtle checker.
  const tileA = new THREE.MeshStandardMaterial({ map: tileTexture('#87a864', '#74955a', 101), roughness: 1 });
  const tileB = new THREE.MeshStandardMaterial({ map: tileTexture('#7a9a5c', '#67854e', 202), roughness: 1 });
  const tileGeo = new THREE.BoxGeometry(0.97, 0.09, 0.97);
  for (let x = 0; x < levelDef.w; x++) {
    for (let y = 0; y < levelDef.h; y++) {
      const tile = new THREE.Mesh(tileGeo, (x + y) % 2 ? tileA : tileB);
      const p = cellPos(levelDef, x, y);
      tile.position.set(p.x, -0.045, p.z);
      tile.receiveShadow = true;
      world.add(tile);
    }
  }
  // Perimeter fence (visual boundary, gaps at corners).
  const hw = levelDef.w / 2, hh = levelDef.h / 2;
  for (let x = -hw + 0.5; x < hw; x += 1) {
    for (const z of [-hh - 0.12, hh + 0.12]) {
      const f = makeFence(); f.position.set(x, 0, z); world.add(f);
    }
  }
  for (let z = -hh + 0.5; z < hh; z += 1) {
    for (const x of [-hw - 0.12, hw + 0.12]) {
      const f = makeFence(); f.position.set(x, 0, z); f.rotation.y = Math.PI / 2; world.add(f);
    }
  }
  for (const c of levelDef.walls) {
    const w = makeWall(rnd); const p = cellPos(levelDef, c.x, c.y);
    w.position.copy(p); world.add(w);
  }
  for (const c of levelDef.fences) {
    const f = makeFence(); const p = cellPos(levelDef, c.x, c.y);
    f.position.copy(p); f.rotation.y = Math.PI / 2; world.add(f);
  }
  for (const c of levelDef.troughs) {
    const t = makeTrough(); const p = cellPos(levelDef, c.x, c.y);
    t.position.copy(p); world.add(t);
  }
  for (const p of levelDef.pens) {
    const penG = makePen(p.colour); const pos = cellPos(levelDef, p.x, p.y);
    penG.position.copy(pos); world.add(penG);
  }
  // Grass tufts + flowers around the board edge.
  const tuftGeo = new THREE.ConeGeometry(0.07, 0.22, 5);
  for (let i = 0; i < 70; i++) {
    const ang = rnd() * Math.PI * 2;
    const dist = Math.max(hw, hh) + 0.7 + rnd() * 5;
    const tuft = new THREE.Mesh(tuftGeo, rnd() > 0.5 ? MAT.pineLight : MAT.pine);
    tuft.position.set(Math.cos(ang) * dist, 0.13, Math.sin(ang) * dist * 0.85);
    tuft.rotation.z = (rnd() - 0.5) * 0.4;
    world.add(tuft);
  }
  // Sheep.
  for (const s of levelDef.sheep) {
    const view = makeSheep(s.colour);
    const p = cellPos(levelDef, s.x, s.y);
    view.group.position.copy(p);
    view.yaw = view.targetYaw = Math.PI / 2; // face east (head +x at yaw 0? group faces +x)
    view.group.rotation.y = 0;
    world.add(view.group);
    sheepViews.push(view);
  }
  // Depth systems bound from the High Pasture on (M4): sheepdog and
  // wolf patrols, with paw-print / scent markers along their paths
  // and the dog's pressure cross shown as worn-earth tiles.
  dogView = null; wolfView = null; patrolMarks = [];
  const systems = levelDef.systems || {};
  const markPath = (path, colour) => {
    for (const c of path) {
      const p = cellPos(levelDef, c.x, c.y);
      // Paw/scent print: filled pad + ring, bold enough to read at
      // play distance (M4 note: the old dots were easy to miss).
      const mark = new THREE.Group();
      const pad = new THREE.Mesh(new THREE.CircleGeometry(0.17, 16),
        new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity: 0.8 }));
      pad.rotation.x = -Math.PI / 2;
      const ringM = new THREE.Mesh(new THREE.RingGeometry(0.24, 0.31, 20),
        new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity: 0.75, side: THREE.DoubleSide }));
      ringM.rotation.x = -Math.PI / 2;
      for (const toeA of [-0.6, 0, 0.6]) {
        const toe = new THREE.Mesh(new THREE.CircleGeometry(0.055, 10), pad.material);
        toe.rotation.x = -Math.PI / 2;
        toe.position.set(Math.sin(toeA) * 0.24, 0, -Math.cos(toeA) * 0.24);
        mark.add(toe);
      }
      mark.add(pad, ringM);
      mark.position.set(p.x, 0.02, p.z);
      world.add(mark); patrolMarks.push(mark);
    }
  };
  if (systems.dog) {
    markPath(systems.dog.path, 0x8a6238);
    dogView = makeDog();
    dogView.cross = [];
    for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const tile = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.02, 0.92),
        new THREE.MeshBasicMaterial({ color: 0xd9a441, transparent: true, opacity: 0.22 }));
      tile.position.y = 0.015;
      tile.userData = { dx, dy };
      world.add(tile); dogView.cross.push(tile);
    }
    world.add(dogView.group);
  }
  if (systems.wolf) {
    markPath(systems.wolf.path, 0xb03a2a);
    wolfView = makeWolf();
    world.add(wolfView.group);
  }
  scene.add(world);
  setActGrade(levelDef.act);
  boardCenter.set(0, 0, 0);
  camDist = Math.max(levelDef.w, levelDef.h) * 1.30 + 2.4;
  frameCamera(0);
}

function frameCamera(t) {
  const aspect = innerWidth / innerHeight;
  const dist = camDist * (aspect < 1 ? 1.55 : aspect < 1.5 ? 1.22 : 1);
  const sway = screen === 'menu' ? Math.sin(t * 0.00016) * 1.6 : 0;
  const menuShift = screen === 'menu' ? -2.7 : 0;
  const shake = save.shake ? shakeTrauma * shakeTrauma : 0;
  const sx = shake * (Math.random() - 0.5) * 0.5;
  const sy = shake * (Math.random() - 0.5) * 0.35;
  camera.position.set(
    boardCenter.x + menuShift + sway + sx,
    dist * 0.5 + sy,
    boardCenter.z + dist * 0.88);
  camera.lookAt(boardCenter.x + menuShift, 0, boardCenter.z - dist * 0.09);
  camera.fov = aspect < 1 ? 52 : 42;
  camera.updateProjectionMatrix();
}

// ---------- particles (dust / straw) ----------
const particles = [];
const particleGeo = new THREE.IcosahedronGeometry(0.05, 0);
function burst(pos, colour, count = 14, spread = 1.6) {
  if (!save.dust) return;
  const mat = new THREE.MeshBasicMaterial({ color: colour, transparent: true });
  for (let i = 0; i < count; i++) {
    const m = new THREE.Mesh(particleGeo, mat.clone());
    m.position.copy(pos);
    m.userData = {
      vx: (Math.random() - 0.5) * spread,
      vy: 1.2 + Math.random() * 1.6,
      vz: (Math.random() - 0.5) * spread,
      life: 0.65 + Math.random() * 0.4, age: 0,
    };
    scene.add(m);
    particles.push(m);
  }
}
function updateParticles(dt) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const m = particles[i]; const u = m.userData;
    u.age += dt;
    if (u.age >= u.life) {
      scene.remove(m); m.material.dispose();
      particles.splice(i, 1);
      continue;
    }
    u.vy -= 4.2 * dt;
    m.position.x += u.vx * dt; m.position.y += u.vy * dt; m.position.z += u.vz * dt;
    if (m.position.y < 0.05) m.position.y = 0.05;
    m.material.opacity = 1 - u.age / u.life;
    const s = 1 + u.age * 1.6;
    m.scale.setScalar(s);
  }
}

// ---------- DOM helpers ----------
let toastTimer = null;
function toast(message, kind = '') {
  const el = $('toast');
  $('toast-text').textContent = message;
  el.className = 'toast show' + (kind ? ' toast-' + kind : '');
  $('sr-status').textContent = message;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.className = 'toast'; }, 5600);
}
function introBanner(text) {
  const el = $('intro');
  $('intro-text').textContent = text;
  el.classList.add('show');
  setTimeout(() => el.classList.remove('show'), 1900);
}
function popAt(worldPos, text) {
  const v = worldPos.clone().project(camera);
  const x = (v.x * 0.5 + 0.5) * innerWidth;
  const y = (-v.y * 0.5 + 0.5) * innerHeight;
  const el = document.createElement('div');
  el.className = 'pop';
  el.textContent = text;
  el.style.left = x + 'px'; el.style.top = y + 'px';
  $('pops').appendChild(el);
  setTimeout(() => el.remove(), 1200);
}

// ---------- screens ----------
const OVERLAYS = ['menu', 'how', 'settings', 'pause', 'complete', 'gameover'];
function showScreen(name) {
  screen = name;
  for (const o of OVERLAYS) {
    $('screen-' + o).classList.toggle('open', o === name);
  }
  const inPlay = name === 'play' || name === 'pause';
  $('hud').classList.toggle('hidden', !inPlay);
  $('pasturecard').classList.toggle('hidden', !inPlay);
  $('compass').classList.toggle('hidden', name !== 'play');
  $('controls-line').classList.toggle('hidden', name !== 'play');
  const focusMap = { menu: 'btn-play', how: 'btn-how-back', settings: 'btn-settings-back',
    pause: 'btn-resume', complete: 'btn-next', gameover: 'btn-retry' };
  if (focusMap[name]) setTimeout(() => $(focusMap[name]).focus(), 60);
}

// ---------- HUD / cards ----------
function refreshHud() {
  if (!state) return;
  const left = Math.max(0, state.budget - state.whistles);
  $('hud-level').textContent = `Pasture ${level.id} — ${level.name}`;
  $('hud-left').textContent = left;
  $('hud-dusk').classList.toggle('dusk-near', left <= 2 && state.status === 'playing');
  $('hud-whistles').textContent = `Whistle ${state.whistles} / ${state.budget} · par ${level.par}`;
  const penned = state.sheep.filter((s) => s.settled).length;
  $('hud-penned').textContent = `Penned ${penned}/${state.sheep.length}`;
  $('hud-score').textContent = state.status === 'won'
    ? `${scoreFor(level, state)} pts` : `~${projectedScore(level, state)} pts`;
  $('hud-bar').style.width = `${Math.min(100, state.whistles / state.budget * 100)}%`;
  $('hud-par-marker').style.left = `${level.par / state.budget * 100}%`;
  // Pasture card rows.
  $('card-rows').innerHTML = state.sheep.map((s) => {
    const f = FLOCK[s.colour];
    return `<div class="card-row${s.settled ? ' settled' : ''}">
      <span class="scarf-dot" style="background:${f.css}"></span>
      <span>${f.name}</span><span class="card-arrow">→</span>
      <span>${f.colourName} gate</span>
      <span class="card-state">${s.settled ? '✓ penned' : ''}</span></div>`;
  }).join('');
  $('hint').textContent = level.hint;
  refreshChips();
  syncPatrolViews();
}

// The signpost chips are live from M4: dog-call and extra-whistle
// rescues bought with banked hay, wolf chip reports the patrol.
// Before their pastures they stay sealed "?" chips that explain.
function refreshChips() {
  const systems = level.systems || {};
  const dogChip = $('chip-dog'), wolfChip = $('chip-wolf'), hayChip = $('chip-hay');
  if (systems.dog) {
    dogChip.textContent = state.dogHeeled
      ? 'Sheepdog — at heel for your next whistle'
      : `Sheepdog — call to heel · ${RESCUES['dog-call'].cost} hay (barn ${state.hay})`;
    dogChip.classList.toggle('chip-live', !state.dogHeeled && state.hay >= RESCUES['dog-call'].cost);
    dogChip.classList.remove('chip-sealed');
  } else {
    dogChip.textContent = '? Sheepdog';
    dogChip.classList.add('chip-sealed'); dogChip.classList.remove('chip-live');
  }
  if (systems.wolf) {
    wolfChip.textContent = 'Wolf — patrolling; the ringed cell startles sheep back';
    wolfChip.classList.add('chip-wolf-live'); wolfChip.classList.remove('chip-sealed');
  } else {
    wolfChip.textContent = '? Wolf';
    wolfChip.classList.add('chip-sealed'); wolfChip.classList.remove('chip-wolf-live');
  }
  hayChip.textContent = `Hay ${state.hay} — one more whistle · ${RESCUES['extra-whistle'].cost} hay`;
  hayChip.classList.toggle('chip-live', state.hay >= RESCUES['extra-whistle'].cost);
  hayChip.classList.remove('chip-sealed');
}

function buyRescue(kind) {
  if (screen !== 'play' || animating || !state) return null;
  audio();
  const result = spendHay(level, state, kind);
  if (!result.ok) {
    sfxDenied();
    toast(result.message, 'denial');
    return result;
  }
  // Hay is spent for real: persist now, restage does not refund it.
  save.hay = state.hay;
  persist();
  if (kind === 'dog-call') sfxBark(); else sfxHay();
  toast(result.events[0].message, 'good');
  refreshHud();
  return result;
}

function refreshMenu() {
  const done = LEVELS.filter((l) => save.best[l.id]).length;
  $('menu-progress').textContent = done === 0
    ? 'Flock book — no sheep penned yet. The pasture is yours.'
    : `Flock book — ${done} of ${LEVELS.length} pastures penned. Hay in the barn: ${save.hay}.`;
  const totalScore = LEVELS.reduce((sum, l) => sum + (save.best[l.id]?.score || 0), 0);
  $('menu-stats').textContent = done === 0
    ? "This morning's flock — the pasture waits on your first whistle."
    : `This morning's flock — ${totalScore} pts banked across the round.`;
  $('level-cards').innerHTML = '';
  let lastAct = null;
  for (const l of LEVELS) {
    if (l.act !== lastAct) {
      lastAct = l.act;
      const head = document.createElement('p');
      head.className = 'act-heading';
      const actDone = LEVELS.filter((x) => x.act === l.act && save.best[x.id]).length;
      head.innerHTML = `<span>${l.act}</span><span class="act-count">${actDone}/4 penned</span>`;
      $('level-cards').appendChild(head);
    }
    const locked = !unlockAll && l.id > save.unlocked;
    const best = save.best[l.id];
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'level-card';
    btn.disabled = locked;
    btn.innerHTML = `${best ? `<span class="lc-rank">${best.rank}</span>` : ''}
      <span class="lc-name">Pasture ${l.id} — ${l.name}</span>
      <span class="lc-meta">${locked
        ? 'Locked — pen the previous pasture to open this gate'
        : `${l.sheep.length} sheep · par ${l.par} · budget ${l.budget}${l.systems && l.systems.dog ? ' · sheepdog' : ''}${l.systems && l.systems.wolf ? ' · wolf' : ''}${best ? ` · best ${best.score} pts in ${best.whistles}` : ''}`}</span>`;
    btn.addEventListener('click', () => { audio(); startLevel(l.id); });
    $('level-cards').appendChild(btn);
  }
  $('btn-mute').textContent = `Sound: ${save.muted ? 'off' : 'on'}`;
  $('btn-mute-hud').textContent = save.muted ? '✕' : '♪';
}

// ---------- game flow ----------
let hayApplied = false;
function startLevel(id) {
  level = levelById(id) || LEVELS[0];
  state = createState(level, { hay: save.hay });
  hayApplied = false;
  animating = false;
  buildPasture(level);
  refreshHud();
  showScreen('play');
  introBanner(`Pasture ${level.id} — ${level.name}`);
}

// Place dog/wolf views on their current patrol cells; the dog's
// pressure cross follows her (dimmed while she is heeled).
function syncPatrolViews() {
  if (!state) return;
  const dog = dogCell(level, state);
  if (dogView && dog) {
    const p = cellPos(level, dog.x, dog.y);
    dogView.group.position.set(p.x, 0, p.z);
    for (const tile of dogView.cross) {
      const cx = dog.x + tile.userData.dx, cy = dog.y + tile.userData.dy;
      const inBoard = cx >= 0 && cy >= 0 && cx < level.w && cy < level.h;
      tile.visible = inBoard;
      if (inBoard) {
        const tp = cellPos(level, cx, cy);
        tile.position.set(tp.x, 0.015, tp.z);
      }
      tile.material.opacity = state.dogHeeled ? 0.05 : 0.22;
    }
    dogView.ring.material.opacity = state.dogHeeled ? 0.35 : 0.95;
    dogView.body.position.y = state.dogHeeled ? -0.14 : 0; // sitting at heel
    dogView.body.rotation.z = state.dogHeeled ? 0.35 : 0;
  }
  const wolf = wolfCell(level, state);
  if (wolfView && wolf) {
    const p = cellPos(level, wolf.x, wolf.y);
    wolfView.group.position.set(p.x, 0, p.z);
  }
}

function syncSheepViews(instant = false) {
  state.sheep.forEach((s, i) => {
    const view = sheepViews[i];
    const p = cellPos(level, s.x, s.y);
    if (instant) view.group.position.copy(p);
    view.ring.visible = s.settled;
  });
}

const DIR_YAW = { E: 0, N: Math.PI / 2, W: Math.PI, S: -Math.PI / 2 };
function whistle(dir) {
  if (screen !== 'play' || animating || !state) return null;
  audio();
  const before = state.sheep.map((s) => ({ x: s.x, y: s.y, settled: s.settled }));
  const dogBefore = dogCell(level, state);
  const wolfBefore = wolfCell(level, state);
  const result = applyWhistle(level, state, dir);
  const btn = $('whistle-' + dir.toLowerCase());
  if (btn) { btn.classList.add('pressed'); setTimeout(() => btn.classList.remove('pressed'), 180); }
  if (!result.ok) {
    // Free named denial: compass shake, sheep head-shakes, toast.
    sfxDenied();
    const compass = $('compass');
    compass.classList.remove('denied'); void compass.offsetWidth;
    compass.classList.add('denied');
    toast(result.message, 'denial');
    sheepViews.forEach((v, i) => { if (!state.sheep[i].settled) v.headShake = 0.45; });
    return result;
  }
  sfxWhistle(dir);
  animating = true;
  const events = result.events;
  const settleEvents = events.filter((e) => e.type === 'settle');
  const heldEvents = events.filter((e) =>
    ['blocked', 'bump', 'wrong-pen', 'dog-block', 'dog-pressure', 'wolf-scare'].includes(e.type));
  // Animate each sheep from its before-cell to its after-cell.
  const anims = state.sheep.map((s, i) => {
    const from = cellPos(level, before[i].x, before[i].y);
    const to = cellPos(level, s.x, s.y);
    const view = sheepViews[i];
    if (!before[i].settled) view.targetYaw = DIR_YAW[dir];
    const held = heldEvents.some((e) => e.colour === s.colour);
    return { view, from, to, held, settledNow: settleEvents.some((e) => e.colour === s.colour) };
  });
  const dogAfter = dogCell(level, state);
  const wolfAfter = wolfCell(level, state);
  const glide = (view, fromCell, toCell) => {
    if (!view || !fromCell || !toCell) return null;
    const from = cellPos(level, fromCell.x, fromCell.y);
    const to = cellPos(level, toCell.x, toCell.y);
    if (to.x > from.x) view.targetYaw = 0;
    else if (to.x < from.x) view.targetYaw = Math.PI;
    else if (to.z > from.z) view.targetYaw = -Math.PI / 2;
    else if (to.z < from.z) view.targetYaw = Math.PI / 2;
    return { view, from, to };
  };
  const patrolAnims = [glide(dogView, dogBefore, dogAfter),
    glide(wolfView, wolfBefore, wolfAfter)].filter(Boolean);
  const dur = 430;
  const t0 = performance.now();
  let dustDone = false;
  function step(now) {
    const k = Math.min(1, (now - t0) / dur);
    const ease = 1 - Math.pow(1 - k, 3);
    for (const a of anims) {
      a.view.group.position.lerpVectors(a.from, a.to, ease);
      const movedDist = a.from.distanceTo(a.to);
      a.view.group.position.y = movedDist > 0.01
        ? Math.sin(k * Math.PI) * 0.22 : 0;
      if (a.held && movedDist < 0.01) {
        // Nudge toward the whistle direction and back.
        const d = DIRS[dir];
        const nudge = Math.sin(k * Math.PI) * 0.14;
        a.view.group.position.x += d.dx * nudge;
        a.view.group.position.z += d.dy * nudge;
      }
    }
    for (const a of patrolAnims) {
      a.view.group.position.lerpVectors(a.from, a.to, ease);
      a.view.group.position.y = a.from.distanceTo(a.to) > 0.01
        ? Math.sin(k * Math.PI) * 0.1 : 0;
    }
    if (k > 0.55 && !dustDone) {
      dustDone = true;
      for (const a of anims) {
        if (a.from.distanceTo(a.to) > 0.01) {
          burst(a.to.clone().setY(0.12), 0xd8c49a, 7, 1.1);
        }
      }
    }
    if (k < 1) { requestAnimationFrame(step); return; }
    animating = false;
    syncSheepViews(true);
    refreshHud();
    // Feedback: settle flourish first, else first held refusal.
    if (settleEvents.length) {
      settleEvents.forEach((e, i) => {
        const idx = state.sheep.findIndex((s) => s.colour === e.colour);
        const p = cellPos(level, e.to.x, e.to.y);
        burst(p.clone().setY(0.5), 0xe3c878, 20, 2.0);
        burst(p.clone().setY(0.5), FLOCK[e.colour].hex, 10, 1.5);
        popAt(p.clone().setY(1.1), `${FLOCK[e.colour].name} penned ✓`);
        sfxBell(i); sfxBaa();
        if (sheepViews[idx]) sheepViews[idx].hop = 0.5;
      });
      shakeTrauma = Math.min(1, shakeTrauma + 0.22);
      toast(settleEvents[0].message, 'good');
    } else if (heldEvents.length) {
      const scare = heldEvents.find((e) => e.type === 'wolf-scare');
      const dogHeld = heldEvents.find((e) =>
        e.type === 'dog-block' || e.type === 'dog-pressure');
      if (scare) {
        sfxGrowl(); sfxBaa();
        const p = cellPos(level, scare.to.x, scare.to.y);
        burst(p.clone().setY(0.5), 0x5b6670, 16, 1.8);
        popAt(p.clone().setY(1.1), 'The wolf!');
        shakeTrauma = Math.min(1, shakeTrauma + 0.3);
        toast(scare.message, 'denial');
      } else if (dogHeld) {
        sfxBark();
        toast(dogHeld.message, '');
      } else {
        sfxThud();
        toast(heldEvents[0].message, '');
      }
    }
    if (state.status === 'won') setTimeout(onWin, 950);
    else if (state.status === 'lost') setTimeout(onLose, 950);
  }
  requestAnimationFrame(step);
  refreshHud();
  return result;
}

function onWin() {
  if (screen !== 'play') return;
  sfxWin();
  const score = scoreFor(level, state);
  const rank = rankFor(level, state.whistles);
  const spare = Math.max(0, state.budget - state.whistles);
  if (!hayApplied) {
    save.hay = state.hay; // createState seeded with save.hay; win banked spare
    hayApplied = true;
  }
  const prev = save.best[level.id];
  if (!prev || score > prev.score) {
    save.best[level.id] = { score, rank, whistles: state.whistles };
  }
  save.unlocked = Math.max(save.unlocked, Math.min(LEVELS.length, level.id + 1));
  persist();
  $('complete-title').textContent = `${level.name} — flock home`;
  $('complete-rank').textContent = rank;
  const next = levelById(level.id + 1);
  $('complete-text').textContent =
    `Every sheep penned in ${state.whistles} whistles (par ${level.par}) for ${score} pts. `
    + `${spare} spare whistle${spare === 1 ? '' : 's'} banked as hay — the barn holds ${save.hay}.`
    + (next && next.act !== level.act
      ? ` The ${level.act} are done — ${next.act} lie ahead.`
      : next ? ''
      : ' That was Home Before Dark, the last pasture of the round — the whole flock is home. Whistle it again for a cleaner line.');
  $('btn-next').textContent = next ? `Next pasture — ${next.name}` : 'Back to the pasture gate';
  showScreen('complete');
}

function onLose() {
  if (screen !== 'play') return;
  sfxLose();
  const out = state.sheep.filter((s) => !s.settled)
    .map((s) => FLOCK[s.colour].name).join(', ');
  $('gameover-text').textContent =
    `Dusk fell with ${out} still out on ${level.name}. `
    + 'Restage and whistle again — walls and troughs hold one sheep while the rest walk on.';
  showScreen('gameover');
}

function goMenu() {
  level = LEVELS[0];
  state = createState(level, { hay: save.hay });
  buildPasture(level);
  refreshMenu();
  showScreen('menu');
}

// ---------- input ----------
for (const dir of ['N', 'E', 'S', 'W']) {
  $('whistle-' + dir.toLowerCase()).addEventListener('click', () => whistle(dir));
}
const KEY_DIRS = {
  ArrowUp: 'N', KeyW: 'N', ArrowRight: 'E', KeyD: 'E',
  ArrowDown: 'S', KeyS: 'S', ArrowLeft: 'W', KeyA: 'W',
};
addEventListener('keydown', (e) => {
  if (e.repeat) return;
  if (e.code === 'KeyM') { toggleMute(); return; }
  if (screen === 'play') {
    if (KEY_DIRS[e.code]) { e.preventDefault(); whistle(KEY_DIRS[e.code]); }
    else if (e.code === 'KeyR') startLevel(level.id);
    else if (e.code === 'KeyP' || e.code === 'Escape') showScreen('pause');
  } else if (screen === 'pause') {
    if (e.code === 'KeyP' || e.code === 'Escape') showScreen('play');
    else if (e.code === 'KeyR') startLevel(level.id);
  } else if (screen === 'menu' && e.code === 'Enter') {
    audio(); startLevel(Math.min(save.unlocked, LEVELS.length));
  } else if ((screen === 'how' || screen === 'settings') && e.code === 'Escape') {
    showScreen('menu');
  }
});

function toggleMute() {
  save.muted = !save.muted;
  persist();
  refreshMenu();
  toast(save.muted ? 'Sound off — the pasture is quiet.' : 'Sound on — whistles and bells return.');
}
$('btn-mute').addEventListener('click', toggleMute);
$('btn-mute-hud').addEventListener('click', toggleMute);
$('btn-play').addEventListener('click', () => {
  audio();
  startLevel(Math.min(Math.max(1, save.unlocked), LEVELS.length));
});
$('btn-how').addEventListener('click', () => showScreen('how'));
$('btn-how-back').addEventListener('click', () => showScreen('menu'));
$('btn-settings').addEventListener('click', () => showScreen('settings'));
$('btn-settings-back').addEventListener('click', () => showScreen('menu'));
$('btn-pause').addEventListener('click', () => { if (screen === 'play') showScreen('pause'); });
$('btn-resume').addEventListener('click', () => showScreen('play'));
$('btn-restage-pause').addEventListener('click', () => startLevel(level.id));
$('btn-quit-pause').addEventListener('click', goMenu);
$('btn-next').addEventListener('click', () => {
  const next = levelById(level.id + 1);
  if (next) startLevel(next.id); else goMenu();
});
$('btn-replay').addEventListener('click', () => startLevel(level.id));
$('btn-menu-complete').addEventListener('click', goMenu);
$('btn-retry').addEventListener('click', () => startLevel(level.id));
$('btn-menu-gameover').addEventListener('click', goMenu);

// Signpost chips: live rescues where the systems are bound, named
// explanations before that — never dead buttons.
$('chip-dog').addEventListener('click', () => {
  if (level.systems && level.systems.dog) buyRescue('dog-call');
  else toast('? Sheepdog — she joins from The Long Traverse (Pasture 7): she patrols the field and sheep will not step beside her. Call her to heel for 2 hay.', '');
});
$('chip-wolf').addEventListener('click', () => {
  if (level.systems && level.systems.wolf) {
    const w = wolfCell(level, state);
    toast(`The wolf stands on the red-ringed cell and steps along its scent marks each whistle. A sheep stepping onto it bolts back — time your crossing, shepherd.`, '');
  } else {
    toast('? Wolf — it prowls from The High Fold (Pasture 8): a patrol on the treeline, one step each whistle, startling sheep back.', '');
  }
});
$('chip-hay').addEventListener('click', () => buyRescue('extra-whistle'));

// Settings wiring.
$('set-volume').value = save.volume;
$('set-shake').checked = save.shake;
$('set-flash').checked = save.dust;
$('set-music').checked = save.birds;
$('set-volume').addEventListener('input', (e) => { save.volume = +e.target.value; persist(); });
$('set-shake').addEventListener('change', (e) => { save.shake = e.target.checked; persist(); });
$('set-flash').addEventListener('change', (e) => { save.dust = e.target.checked; persist(); });
$('set-music').addEventListener('change', (e) => { save.birds = e.target.checked; persist(); });

addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
});

// ---------- main loop ----------
let lastT = performance.now();
function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, (now - lastT) / 1000);
  lastT = now;
  shakeTrauma = Math.max(0, shakeTrauma - dt * 2.2);
  stepGrade(dt);
  frameCamera(now);
  // Patrol prints breathe so the paths read as live territory.
  const markPulse = 1 + Math.sin(now * 0.004) * 0.07;
  for (const m of patrolMarks) m.scale.setScalar(markPulse);
  // Swifts circle and flap; motes drift on the pasture air.
  for (const b of birds) {
    const u = b.userData;
    const a = now * 0.001 * u.sp * Math.PI * 2 + u.ph;
    b.position.set(Math.cos(a) * u.r, u.h + Math.sin(now * 0.0011 + u.ph) * 0.8, Math.sin(a) * u.r * 0.72 - 6);
    b.rotation.y = -a;
    const flap = Math.sin(now * 0.02 + u.ph * 3) * 0.65;
    u.wl.rotation.z = flap; u.wr.rotation.z = -flap;
  }
  if (motes) {
    motes.rotation.y = now * 0.000012;
    motes.position.y = Math.sin(now * 0.0007) * 0.16;
  }
  // Clouds drift east, wrap around.
  for (const c of clouds) {
    c.position.x += dt * 0.55;
    if (c.position.x > 42) c.position.x = -42;
  }
  // Sheep idle: breathing bob, graze dips, head-shakes, settle hops.
  sheepViews.forEach((v, i) => {
    const settled = state && state.sheep[i] && state.sheep[i].settled;
    v.body.position.y = Math.sin(now * 0.0022 + i * 1.7) * 0.018;
    if (v.headShake > 0) {
      v.headShake -= dt;
      v.head.rotation.y = Math.sin(now * 0.045) * 0.45;
    } else {
      v.head.rotation.y *= 0.8;
      const graze = settled ? 0.55 : Math.max(0, Math.sin(now * 0.0006 + i * 2.3)) * 0.5;
      v.head.rotation.z = -graze * 0.55;
    }
    if (v.hop > 0) {
      v.hop -= dt;
      v.group.position.y = Math.abs(Math.sin((0.5 - v.hop) * Math.PI * 2)) * 0.16;
      if (v.hop <= 0 && !animating) v.group.position.y = 0;
    }
    // Smooth yaw toward facing.
    let diff = v.targetYaw - v.group.rotation.y;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    v.group.rotation.y += diff * Math.min(1, dt * 9);
  });
  // Dog tail wags, wolf prowls low; both ease toward patrol facing.
  for (const [view, wag] of [[dogView, 0.012], [wolfView, 0.004]]) {
    if (!view) continue;
    view.tail.rotation.y = Math.sin(now * wag) * 0.5;
    view.head.rotation.z = Math.sin(now * 0.0016) * 0.08;
    let diff = view.targetYaw - view.group.rotation.y;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    view.group.rotation.y += diff * Math.min(1, dt * 7);
  }
  if (wolfView) wolfView.ring.material.opacity = 0.7 + Math.sin(now * 0.005) * 0.3;
  updateParticles(dt);
  renderer.render(scene, camera);
}

// ---------- boot ----------
const startParam = parseInt(params.get('level') || '', 10);
if (Number.isFinite(startParam) && levelById(startParam)) {
  startLevel(startParam);
} else {
  goMenu();
}
requestAnimationFrame(loop);

// Public hooks for the headless test harness (same pattern as the
// rest of the studio's games; not player-facing UI).
window.__shepherd = {
  version: VERSION,
  screen: () => screen,
  state: () => state && JSON.parse(JSON.stringify(state)),
  level: () => level && level.id,
  startLevel: (id) => startLevel(id),
  whistle: (dir) => whistle(dir),
  buyRescue: (kind) => buyRescue(kind),
  animating: () => animating,
};
