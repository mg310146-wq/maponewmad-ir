/* Mapo Newmad — interactive 3D tower (Three.js r160)
   WebGL model of B7–20F: retail/office podium, 3–4F co-living, 5–20F duplex residence.
   Exposes createScene(canvas, opts) -> { start, stop, focusFloor, resetView, setMood, project, projectFloor }
   opts: onFloor(type, floor), onHover(floor|null, clientX, clientY)  */
import * as THREE from 'three';
import { OrbitControls } from '../3d/vendor/controls/OrbitControls.js';
import { EffectComposer } from '../3d/vendor/postprocessing/EffectComposer.js';
import { RenderPass } from '../3d/vendor/postprocessing/RenderPass.js';
import { UnrealBloomPass } from '../3d/vendor/postprocessing/UnrealBloomPass.js';
import { OutputPass } from '../3d/vendor/postprocessing/OutputPass.js';
import { mergeGeometries } from '../3d/vendor/utils/BufferGeometryUtils.js';

/* ---------------------------------------------------------------- spec ---- */
const W = 30, D = 22;            // tower plan (m)
const PW = 47, PD = 36;          // podium plan (m)
const FLOOR_H = 4.7;
const TOP_FLOOR = 20;
const Y_F2 = 5.6, Y_F3 = 10.6;
const Y_TOP = Y_F3 + (TOP_FLOOR - 3) * FLOOR_H + FLOOR_H;

function floorBase(n) {
  if (n <= 1) return 0;
  if (n === 2) return Y_F2;
  return Y_F3 + (n - 3) * FLOOR_H;
}
function floorTop(n) {
  if (n <= 1) return Y_F2;
  if (n === 2) return Y_F3;
  return floorBase(n) + FLOOR_H;
}
function floorCenter(n) { return (floorBase(n) + floorTop(n)) / 2; }

/* ------------------------------------------------------------- moods ---- */
const MOODS = [
  { // day
    skyTop: 0x6d9ccb, skyHor: 0xe8eff4, skyBot: 0x8c969c,
    sun: 0xfffaf2, sunI: 3.0, sunPos: [-120, 190, 170],
    hemiSky: 0xe8f0f8, hemiGround: 0x77797a, hemiI: 1.35,
    fog: 0xbccbd6, fogD: 0.0007, env: 1.3, exposure: 1.03,
    win: 0.0, bloom: 0.0, city: 0.0, stars: 0.0,
    river: 0x406270, ground: 0x6c706e
  },
  { // dusk — default
    skyTop: 0x2a4a72, skyHor: 0xe8b98d, skyBot: 0x3a3b3a,
    sun: 0xffd2a8, sunI: 1.95, sunPos: [-175, 85, 150],
    hemiSky: 0xd8dfe8, hemiGround: 0x4a423a, hemiI: 1.15,
    fog: 0x5c5a56, fogD: 0.0011, env: 0.95, exposure: 0.93,
    win: 0.22, bloom: 0.16, city: 0.3, stars: 0.0,
    river: 0x24333b, ground: 0x35373a
  },
  { // night
    skyTop: 0x04060c, skyHor: 0x152340, skyBot: 0x0b0e14,
    sun: 0x7f96c4, sunI: 0.35, sunPos: [-150, 120, 170],
    hemiSky: 0x2c3f60, hemiGround: 0x0b0e13, hemiI: 0.62,
    fog: 0x0b1220, fogD: 0.0019, env: 0.38, exposure: 1.16,
    win: 1.45, bloom: 0.6, city: 1.0, stars: 0.9,
    river: 0x0a1016, ground: 0x121417
  }
];
const MOOD_KEYS = ['skyTop', 'skyHor', 'skyBot', 'sun', 'hemiSky', 'hemiGround', 'fog', 'river', 'ground'];
const MOOD_NUM = ['sunI', 'hemiI', 'fogD', 'env', 'exposure', 'win', 'bloom', 'city', 'stars'];

/* ------------------------------------------------------------- geometry ---- */
function box(w, h, d, x, y, z) {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(x, y, z);
  return g;
}
function push(acc, key, geo) { (acc[key] || (acc[key] = [])).push(geo); }

const SLAB = 0.82;      // white slab band height
const PIER = 0.82;      // white pier width
const RECESS = 1.25;    // balcony recess depth

/* one long face: deep balcony bays framed by white piers and slabs */
function longFace(acc, y0, y1, nBays, isCo, seed) {
  const h = y1 - y0;
  const bayW = (W - (nBays + 1) * PIER) / nBays;
  const winH = h - SLAB - 0.3;
  for (const s of [1, -1]) {
    const zf = s * (D / 2);
    for (let b = 0; b < nBays; b += 1) {
      const cx = -W / 2 + PIER + bayW / 2 + b * (bayW + PIER);
      // recess back: two window panes split by a bronze mullion
      const lit = ((b * 37 + seed * 19) % 100) < 38;
      const paneW = (bayW - 0.5) / 2;
      for (const side of [-1, 1]) {
        push(acc, lit && side === 1 ? 'glassLit' : 'glassDark',
          box(paneW - 0.06, winH, 0.12, cx + side * (paneW / 2 + 0.06), y0 + SLAB + winH / 2, zf - s * RECESS));
      }
      // bronze mullion between panes
      push(acc, 'bronze', box(0.1, winH, 0.22, cx, y0 + SLAB + winH / 2, zf - s * (RECESS - 0.06)));
      // curtain band at the head of each window
      push(acc, 'curtain', box(bayW - 0.4, 0.55, 0.1, cx, y0 + SLAB + winH - 0.32, zf - s * (RECESS - 0.02)));
      // bronze louvre screen inside the bay (co-living) or a slim bronze panel
      if (isCo) {
        for (let k = 0; k < 5; k += 1) {
          const lx = cx - bayW / 2 + 0.5 + k * ((bayW - 1.0) / 4);
          push(acc, 'bronze', box(0.16, winH - 0.2, 0.22, lx, y0 + SLAB + winH / 2, zf - s * (RECESS - 0.42)));
        }
      } else {
        push(acc, 'bronze', box(0.34, winH - 0.2, 0.3, cx - bayW / 2 + 0.5, y0 + SLAB + winH / 2, zf - s * (RECESS - 0.32)));
      }
      // bronze head and sill
      push(acc, 'bronze', box(bayW - 0.2, 0.2, 0.26, cx, y0 + SLAB + winH - 0.1, zf - s * (RECESS - 0.1)));
      push(acc, 'bronze', box(bayW - 0.2, 0.12, 0.24, cx, y0 + SLAB + 0.1, zf - s * (RECESS - 0.1)));
      // recess: soffit, floor, side reveals — all white
      push(acc, 'stone', box(bayW, 0.16, RECESS + 0.1, cx, y1 - SLAB - 0.28, zf - s * (RECESS / 2)));
      push(acc, 'stone', box(bayW, 0.16, RECESS + 0.1, cx, y0 + SLAB + 0.08, zf - s * (RECESS / 2)));
      push(acc, 'stone', box(0.16, winH, RECESS + 0.1, cx - bayW / 2 + 0.08, y0 + SLAB + winH / 2, zf - s * (RECESS / 2)));
      push(acc, 'stone', box(0.16, winH, RECESS + 0.1, cx + bayW / 2 - 0.08, y0 + SLAB + winH / 2, zf - s * (RECESS / 2)));
      // balcony guard: glass, or bronze louvre for co-living
      if (!isCo) push(acc, 'rail', box(bayW - 0.1, 1.05, 0.05, cx, y0 + SLAB + 0.6, zf - s * 0.06));
      else push(acc, 'bronze', box(bayW - 0.1, 0.95, 0.07, cx, y0 + SLAB + 0.55, zf - s * 0.06));
    }
    // piers (full height so they read as continuous vertical ribs)
    for (let p = 0; p <= nBays; p += 1) {
      const px = -W / 2 + p * (bayW + PIER) + PIER / 2;
      push(acc, 'stone', box(PIER, h, 0.85, px, y0 + h / 2, zf + s * 0.1));
    }
  }
}

/* short face: three bays, same language */
function shortFace(acc, y0, y1, nBays, seed) {
  const h = y1 - y0;
  const bayW = (D - (nBays + 1) * PIER) / nBays;
  const winH = h - SLAB - 0.3;
  for (const s of [1, -1]) {
    const xf = s * (W / 2);
    for (let b = 0; b < nBays; b += 1) {
      const cz = -D / 2 + PIER + bayW / 2 + b * (bayW + PIER);
      const lit = ((b * 23 + seed * 11) % 100) < 40;
      push(acc, lit ? 'glassLit' : 'glassDark',
        box(0.12, winH, bayW - 0.12, xf - s * RECESS, y0 + SLAB + winH / 2, cz));
      push(acc, 'stone', box(RECESS + 0.1, 0.16, bayW, xf - s * (RECESS / 2), y1 - SLAB - 0.28, cz));
      push(acc, 'stone', box(RECESS + 0.1, 0.16, bayW, xf - s * (RECESS / 2), y0 + SLAB + 0.08, cz));
      push(acc, 'stone', box(RECESS + 0.1, winH, 0.16, xf - s * (RECESS / 2), y0 + SLAB + winH / 2, cz - bayW / 2 + 0.08));
      push(acc, 'stone', box(RECESS + 0.1, winH, 0.16, xf - s * (RECESS / 2), y0 + SLAB + winH / 2, cz + bayW / 2 - 0.08));
      push(acc, 'rail', box(0.05, 1.05, bayW - 0.1, xf - s * 0.06, y0 + SLAB + 0.6, cz));
    }
    for (let p = 0; p <= nBays; p += 1) {
      const pz = -D / 2 + p * (bayW + PIER) + PIER / 2;
      push(acc, 'stone', box(0.85, h, PIER, xf + s * 0.1, y0 + h / 2, pz));
    }
  }
}

function buildFloor(n) {
  const y0 = floorBase(n), y1 = floorTop(n), h = y1 - y0;
  const isCo = n === 3 || n === 4;
  const acc = {};

  // core
  push(acc, 'core', box(W - 4.8, h - 0.6, D - 4.8, 0, y0 + h / 2, 0));
  // slab band
  push(acc, 'stone', box(W + 1.3, SLAB, D + 1.3, 0, y1 - SLAB / 2, 0));

  longFace(acc, y0, y1, isCo ? 7 : 6, isCo, n * 7 + 3);
  shortFace(acc, y0, y1, isCo ? 3 : 3, n * 5 + 1);

  const grp = new THREE.Group();
  grp.userData.floor = n;
  const mats = {
    stone: matStone, bronze: matBronze, glassDark: matGlassDark,
    glassLit: matGlassLit, rail: matRail, core: matCore, curtain: matCurtain
  };
  for (const key of Object.keys(acc)) {
    if (!acc[key] || !acc[key].length) continue;
    const m = new THREE.Mesh(mergeGeometries(acc[key], false), mats[key]);
    m.userData.floor = n;
    m.castShadow = key === 'stone' || key === 'bronze';
    m.receiveShadow = key === 'stone' || key === 'core';
    grp.add(m);
  }
  return grp;
}

/* podium: B2 office, B1 + 1F retail, 2F amenity terrace */
function buildPodium() {
  const acc = {};
  const FACE = PD / 2;
  const SIDE = PW / 2;

  // B2 — stone base with narrow lit slots
  push(acc, 'stone', box(PW, 5.2, PD, 0, -7.8, 0));
  for (let i = 0; i < 9; i += 1) {
    const x = -PW / 2 + 4.2 + i * ((PW - 8.4) / 8);
    for (const s of [1, -1]) push(acc, 'glassDark', box(3.4, 1.6, 0.12, x, -7.3, s * (FACE + 0.02)));
  }
  // B1 — sunken retail glazing (mostly hidden by the plaza edge)
  push(acc, 'glassDark', box(PW - 3.0, 4.4, PD - 3.0, 0, -2.7, 0));
  for (let i = 0; i < 15; i += 1) {
    const x = -PW / 2 + 2.6 + i * ((PW - 5.2) / 14);
    for (const s of [1, -1]) push(acc, 'bronze', box(0.22, 4.2, 0.3, x, -2.7, s * (FACE - 1.5)));
  }

  // ---- 1F storefront -----------------------------------------------------
  const shopTop = 4.9;
  push(acc, 'stone', box(PW, 1.0, PD, 0, 0.5, 0));                    // plinth
  const segs = 5;
  const segW = PW / segs;
  for (let i = 0; i < segs; i += 1) {
    const cx = -PW / 2 + segW * (i + 0.5);
    for (const s of [1, -1]) {
      // interior glow wall
      push(acc, 'interior', box(segW - 3.4, shopTop - 1.4, 0.18, cx, 0.9 + (shopTop - 1.4) / 2, s * (FACE - 1.5)));
      // storefront glass
      push(acc, 'glassDark', box(segW - 3.0, shopTop - 1.2, 0.1, cx, 1.0 + (shopTop - 1.2) / 2, s * (FACE - 0.35)));
      // stone piers between shops
      push(acc, 'stone', box(2.0, shopTop, 1.4, cx + segW / 2, shopTop / 2, s * (FACE - 0.5)));
      push(acc, 'stone', box(2.0, shopTop, 1.4, cx - segW / 2, shopTop / 2, s * (FACE - 0.5)));
      // bronze mullions
      for (let m = 1; m < 5; m += 1) {
        const mx = cx - (segW - 3.0) / 2 + m * ((segW - 3.0) / 5);
        push(acc, 'bronze', box(0.16, shopTop - 1.2, 0.24, mx, 1.0 + (shopTop - 1.2) / 2, s * (FACE - 0.28)));
      }
      // transom line
      push(acc, 'bronze', box(segW - 3.0, 0.16, 0.26, cx, 3.5, s * (FACE - 0.28)));
    }
    // side faces: same shops
    for (const s of [1, -1]) {
      if (i > 2) continue;
      const cz = -PD / 2 + (PD / 4) * (i + 0.5);
      push(acc, 'interior', box(0.18, shopTop - 1.4, PD / 4 - 3.4, s * (SIDE - 1.5), 0.9 + (shopTop - 1.4) / 2, cz));
      push(acc, 'glassDark', box(0.1, shopTop - 1.2, PD / 4 - 3.0, s * (SIDE - 0.35), 1.0 + (shopTop - 1.2) / 2, cz));
      push(acc, 'stone', box(1.4, shopTop, 2.0, s * (SIDE - 0.5), shopTop / 2, cz + PD / 8));
    }
  }
  // shopfront canopy
  push(acc, 'bronze', box(PW + 1.2, 0.32, PD + 1.2, 0, shopTop + 0.22, 0));
  push(acc, 'stone', box(PW + 1.6, 0.75, PD + 1.6, 0, 5.95, 0));

  // ---- 2F amenity, set back behind a terrace ----------------------------
  const IW = PW - 8.0, ID = PD - 8.0;
  push(acc, 'stone', box(IW + 4.0, 0.55, ID + 4.0, 0, 6.5, 0));       // terrace slab
  push(acc, 'stone', box(IW + 4.4, 1.0, 0.5, 0, 7.1, ID / 2 + 1.9));
  push(acc, 'stone', box(IW + 4.4, 1.0, 0.5, 0, 7.1, -ID / 2 - 1.9));
  push(acc, 'stone', box(0.5, 1.0, ID + 4.4, IW / 2 + 1.9, 7.1, 0));
  push(acc, 'stone', box(0.5, 1.0, ID + 4.4, -IW / 2 - 1.9, 7.1, 0));
  push(acc, 'glassDark', box(IW, 3.3, ID, 0, 8.75, 0));
  for (let i = 0; i < 20; i += 1) {
    const x = -IW / 2 + 1.0 + i * ((IW - 2.0) / 19);
    for (const s of [1, -1]) push(acc, 'bronze', box(0.16, 3.3, 0.28, x, 8.75, s * (ID / 2 + 0.12)));
  }
  for (const s of [1, -1]) {
    for (let i = 0; i < 7; i += 1) {
      const z = -ID / 2 + 1.4 + i * ((ID - 2.8) / 6);
      push(acc, 'bronze', box(0.28, 3.3, 0.16, s * (IW / 2 + 0.12), 8.75, z));
    }
  }
  push(acc, 'stone', box(IW + 1.0, 0.9, ID + 1.0, 0, 10.5, 0));
  for (const sx of [1, -1]) for (const sz of [1, -1]) {
    push(acc, 'planter', box(2.6, 0.9, 2.6, sx * (IW / 2 + 0.8), 7.2, sz * (ID / 2 + 0.8)));
    push(acc, 'leaf', box(2.2, 1.1, 2.2, sx * (IW / 2 + 0.8), 8.2, sz * (ID / 2 + 0.8)));
  }

  // ---- corner piers + entry portal -------------------------------------
  for (const sx of [1, -1]) for (const sz of [1, -1]) {
    push(acc, 'stone', box(2.8, 6.1, 2.8, sx * (SIDE - 1.4), 3.05, sz * (FACE - 1.4)));
  }
  // recessed entry: stone portal, warm lobby behind
  push(acc, 'interior', box(13.0, 4.4, 0.3, -7, 2.3, FACE - 2.2));
  push(acc, 'stone', box(1.2, 5.0, 2.6, -14.0, 2.5, FACE - 1.2));
  push(acc, 'stone', box(1.2, 5.0, 2.6, 0.0, 2.5, FACE - 1.2));
  push(acc, 'stone', box(15.2, 1.0, 2.6, -7, 5.0, FACE - 1.2));
  push(acc, 'bronze', box(14.2, 0.28, 0.4, -7, 4.35, FACE - 0.1));
  push(acc, 'bronze', box(0.28, 4.3, 0.4, -13.4, 2.2, FACE - 0.1));
  push(acc, 'bronze', box(0.28, 4.3, 0.4, -0.6, 2.2, FACE - 0.1));

  const g = new THREE.Group();
  const mats = { stone: matStone, bronze: matBronze, glassDark: matGlassDark, glassLit: matGlassLit, interior: matInterior, planter: matStone, leaf: matLeaf };
  for (const k of Object.keys(acc)) {
    if (!acc[k] || !acc[k].length) continue;
    const m = new THREE.Mesh(mergeGeometries(acc[k], false), mats[k]);
    m.castShadow = k !== 'glassLit' && k !== 'interior';
    m.receiveShadow = true;
    g.add(m);
  }
  return g;
}

/* roof: parapet, mech box, crown edge */
function buildCrown() {
  const acc = {};
  push(acc, 'stone', box(W + 1.5, 0.6, D + 1.5, 0, Y_TOP + 0.3, 0));
  push(acc, 'stone', box(W + 1.5, 1.7, 0.6, 0, Y_TOP + 1.2, D / 2 + 0.45));
  push(acc, 'stone', box(W + 1.5, 1.7, 0.6, 0, Y_TOP + 1.2, -D / 2 - 0.45));
  push(acc, 'stone', box(0.6, 1.7, D + 1.5, W / 2 + 0.45, Y_TOP + 1.2, 0));
  push(acc, 'stone', box(0.6, 1.7, D + 1.5, -W / 2 - 0.45, Y_TOP + 1.2, 0));
  push(acc, 'stone', box(16, 2.2, 10, 0, Y_TOP + 1.5, -1));
  push(acc, 'bronze', box(16.5, 0.3, 10.5, 0, Y_TOP + 2.7, -1));
  push(acc, 'roof', box(W + 1.2, 0.1, D + 1.2, 0, Y_TOP + 0.62, 0));
  const g = new THREE.Group();
  for (const k of Object.keys(acc)) {
    if (!acc[k] || !acc[k].length) continue;
    const m = new THREE.Mesh(mergeGeometries(acc[k], false), k === 'stone' ? matStone : k === 'roof' ? matRoof : matBronze);
    m.castShadow = true;
    g.add(m);
  }
  return g;
}

/* ------------------------------------------------------------- materials ---- */
const matStone = new THREE.MeshStandardMaterial({ color: 0xe8dfd0, roughness: 0.6, metalness: 0.05 });
const matBronze = new THREE.MeshStandardMaterial({ color: 0x93724f, roughness: 0.34, metalness: 0.78 });
const matGlassDark = new THREE.MeshStandardMaterial({
  color: 0x42596a, roughness: 0.24, metalness: 0.45,
  emissive: new THREE.Color(0x0a1016), emissiveIntensity: 0.55
});
const matGlassLit = new THREE.MeshStandardMaterial({
  color: 0x6d5b45, roughness: 0.2, metalness: 0.5,
  emissive: new THREE.Color(0xffbb7a), emissiveIntensity: 0.45
});
const matCore = new THREE.MeshStandardMaterial({ color: 0x3a3a37, roughness: 0.95, metalness: 0.04 });
const matRoof = new THREE.MeshStandardMaterial({ color: 0x54585c, roughness: 0.95, metalness: 0.05 });
const matLeaf = new THREE.MeshStandardMaterial({ color: 0x2e4030, roughness: 0.95, metalness: 0 });
const matCurtain = new THREE.MeshStandardMaterial({ color: 0x241f1a, roughness: 0.95, metalness: 0.02 });
const matInterior = new THREE.MeshStandardMaterial({
  color: 0x5b4a38, roughness: 0.9, metalness: 0,
  emissive: new THREE.Color(0xffc07a), emissiveIntensity: 0.25
});
const matRail = new THREE.MeshStandardMaterial({
  color: 0xc3d6de, roughness: 0.05, metalness: 0.4, transparent: true, opacity: 0.34, side: THREE.DoubleSide
});

/* ---------------------------------------------------------------- scene ---- */
export function createScene(canvas, opts = {}) {
  const isMobile = window.matchMedia('(max-width: 760px)').matches;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !isMobile, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile ? 1.6 : 1.9));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x525a63, 0.0017);

  const camera = new THREE.PerspectiveCamera(34, 1, 0.8, 4000);
  const HOME = { pos: new THREE.Vector3(132, 92, 186).multiplyScalar(isMobile ? 1.38 : 1), target: new THREE.Vector3(0, 46, 0) };
  camera.position.copy(HOME.pos);

  const controls = new OrbitControls(camera, canvas);
  controls.target.copy(HOME.target);
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.enablePan = false;
  controls.minDistance = 70;
  controls.maxDistance = 380;
  controls.minPolarAngle = 0.6;
  controls.maxPolarAngle = 1.52;
  controls.rotateSpeed = 0.7;
  controls.zoomSpeed = 0.8;
  controls.update();

  /* sky */
  const skyUniforms = {
    top: { value: new THREE.Color(MOODS[0].skyTop) },
    hor: { value: new THREE.Color(MOODS[0].skyHor) },
    bot: { value: new THREE.Color(MOODS[0].skyBot) },
    sunDir: { value: new THREE.Vector3(-0.7, 0.3, 0.6).normalize() },
    sunCol: { value: new THREE.Color(0xffd2a8) }
  };
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(2400, 40, 24),
    new THREE.ShaderMaterial({
      uniforms: skyUniforms, side: THREE.BackSide, depthWrite: false, fog: false,
      vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `uniform vec3 top; uniform vec3 hor; uniform vec3 bot; uniform vec3 sunDir; uniform vec3 sunCol; varying vec3 vP;
        void main(){ vec3 d = normalize(vP); float h = d.y;
          vec3 c = mix(hor, top, smoothstep(0.0, 0.5, h));
          c = mix(bot, c, smoothstep(-0.14, 0.02, h));
          float sd = max(dot(d, normalize(sunDir)), 0.0);
          c += sunCol * (pow(sd, 26.0) * 0.55 + pow(sd, 5.0) * 0.10) * smoothstep(-0.08, 0.16, h);
          gl_FragColor = vec4(c, 1.0); }`
    })
  );
  scene.add(sky);

  /* lights */
  const hemi = new THREE.HemisphereLight(0xd8dfe8, 0x4a423a, 1.15);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffd2a8, 2.4);
  sun.position.set(-175, 85, 150);
  sun.castShadow = true;
  sun.shadow.mapSize.set(isMobile ? 1024 : 2048, isMobile ? 1024 : 2048);
  const sc = sun.shadow.camera;
  sc.left = -95; sc.right = 95; sc.top = 140; sc.bottom = -50; sc.near = 1; sc.far = 520;
  sun.shadow.bias = -0.0008;
  sun.shadow.normalBias = 0.3;
  scene.add(sun);
  const fill = new THREE.DirectionalLight(0xa8bdd8, 0.75);
  fill.position.set(165, 70, -140);
  scene.add(fill);

  /* environment */
  const envCanvas = document.createElement('canvas');
  envCanvas.width = 32; envCanvas.height = 128;
  const ectx = envCanvas.getContext('2d');
  const grad = ectx.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0.0, '#43689a');
  grad.addColorStop(0.44, '#c3d2dd');
  grad.addColorStop(0.53, '#8a857c');
  grad.addColorStop(1.0, '#2b2823');
  ectx.fillStyle = grad; ectx.fillRect(0, 0, 32, 128);
  const envTex = new THREE.CanvasTexture(envCanvas);
  envTex.mapping = THREE.EquirectangularReflectionMapping;
  envTex.colorSpace = THREE.SRGBColorSpace;
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromEquirectangular(envTex).texture;

  /* stars */
  const starPos = [];
  for (let i = 0; i < 800; i += 1) {
    const r = 1600, u = Math.random() * Math.PI * 2, v = Math.random() * 0.6 + 0.08;
    starPos.push(Math.cos(u) * Math.cos(v) * r, Math.sin(v) * r, Math.sin(u) * Math.cos(v) * r);
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.Float32BufferAttribute(starPos, 3));
  const matStars = new THREE.PointsMaterial({ color: 0xdfe8ff, size: 4.5, transparent: true, opacity: 0, depthWrite: false });
  scene.add(new THREE.Points(starGeo, matStars));

  /* plaza with a sunken court around the podium */
  const plazaShape = new THREE.Shape();
  plazaShape.moveTo(-2600, -2600); plazaShape.lineTo(2600, -2600); plazaShape.lineTo(2600, 2600); plazaShape.lineTo(-2600, 2600);
  const hole = new THREE.Path();
  hole.moveTo(-PW / 2, -PD / 2); hole.lineTo(-PW / 2, PD / 2); hole.lineTo(PW / 2, PD / 2); hole.lineTo(PW / 2, -PD / 2);
  plazaShape.holes.push(hole);
  const matGround = new THREE.MeshStandardMaterial({ color: 0x35373a, roughness: 0.92, metalness: 0.06 });
  const plaza = new THREE.Mesh(new THREE.ShapeGeometry(plazaShape), matGround);
  plaza.rotation.x = -Math.PI / 2;
  plaza.receiveShadow = true;
  scene.add(plaza);

  /* site apron — a lighter paved court around the tower so the base is grounded */
  const apC = document.createElement('canvas');
  apC.width = apC.height = 256;
  const ac = apC.getContext('2d');
  const ag = ac.createRadialGradient(128, 128, 20, 128, 128, 128);
  ag.addColorStop(0, 'rgba(255,255,255,.55)');
  ag.addColorStop(0.55, 'rgba(255,255,255,.22)');
  ag.addColorStop(1, 'rgba(255,255,255,0)');
  ac.fillStyle = ag; ac.fillRect(0, 0, 256, 256);
  const apTex = new THREE.CanvasTexture(apC);
  apTex.colorSpace = THREE.SRGBColorSpace;
  const apron = new THREE.Mesh(new THREE.PlaneGeometry(320, 280),
    new THREE.MeshBasicMaterial({ map: apTex, transparent: true, opacity: 0.5, depthWrite: false, color: 0xb9b2a4 }));
  apron.rotation.x = -Math.PI / 2;
  apron.position.set(0, 0.03, 6);
  apron.renderOrder = -1;
  scene.add(apron);

  /* roads */
  const acc = {};
  push(acc, 'road', box(900, 0.2, 26, 0, 0.04, PD / 2 + 20));
  push(acc, 'road', box(26, 0.2, 460, PW / 2 + 22, 0.04, -140));
  for (let i = -16; i <= 16; i += 1) {
    push(acc, 'line', box(7, 0.06, 0.4, i * 26, 0.16, PD / 2 + 20));
    push(acc, 'line', box(0.4, 0.06, 7, PW / 2 + 22, 0.16, -140 + i * 26));
  }
  const matRoad = new THREE.MeshStandardMaterial({ color: 0x25272b, roughness: 0.8, metalness: 0.06 });
  scene.add(new THREE.Mesh(mergeGeometries(acc.road, false), matRoad));
  const matLine = new THREE.MeshBasicMaterial({ color: 0x8f8d84 });
  scene.add(new THREE.Mesh(mergeGeometries(acc.line, false), matLine));

  /* street lamps */
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xffd9a0 });
  const lamps = new THREE.InstancedMesh(new THREE.BoxGeometry(0.55, 0.55, 0.55), lampMat, 56);
  const m4 = new THREE.Matrix4();
  for (let i = 0; i < 56; i += 1) {
    m4.makeTranslation(-350 + i * 12.7, 6.4, PD / 2 + 33);
    lamps.setMatrixAt(i, m4);
  }
  lamps.instanceMatrix.needsUpdate = true;
  scene.add(lamps);

  /* river */
  const matRiver = new THREE.MeshStandardMaterial({ color: 0x24333b, roughness: 0.12, metalness: 0.92, envMapIntensity: 1.5 });
  const river = new THREE.Mesh(new THREE.PlaneGeometry(2200, 1000), matRiver);
  river.rotation.x = -Math.PI / 2;
  river.position.set(0, -3.6, -500);
  scene.add(river);
  const bank = new THREE.Mesh(new THREE.PlaneGeometry(2200, 70),
    new THREE.MeshStandardMaterial({ color: 0x2f3d37, roughness: 1 }));
  bank.rotation.x = -Math.PI / 2;
  bank.position.set(0, -0.5, -PD / 2 - 30);
  scene.add(bank);

  /* the plaza plane sits at y=0 and hides the river mesh below it, so the
     stretch of water the site view looks across is drawn just above it */
  const matWater = new THREE.MeshStandardMaterial({ color: 0x121c24, roughness: 0.74, metalness: 0.22, envMapIntensity: 0.45 });
  const water = new THREE.Mesh(new THREE.PlaneGeometry(2400, 360), matWater);
  water.rotation.x = -Math.PI / 2;
  water.position.set(0, 0.03, -270);
  scene.add(water);

  /* bridges */
  const brAcc = { deck: [], pier: [] };
  for (const b of [{ z: -330, y: 7 }, { z: -700, y: 9.5 }]) {
    push(brAcc, 'deck', box(1800, 3.4, 16, 0, b.y, b.z));
    for (let x = -900; x < 900; x += 48) push(brAcc, 'pier', box(6, 15, 13, x, b.y - 8.5, b.z));
  }
  scene.add(new THREE.Mesh(mergeGeometries(brAcc.deck, false),
    new THREE.MeshStandardMaterial({ color: 0x3c4147, roughness: 0.8, metalness: 0.1 })));
  scene.add(new THREE.Mesh(mergeGeometries(brAcc.pier, false),
    new THREE.MeshStandardMaterial({ color: 0x31363a, roughness: 0.9 })));

  /* city */
  const matCity = new THREE.MeshStandardMaterial({ color: 0x1e242b, roughness: 0.92, metalness: 0.05 });
  const CITY = isMobile ? 170 : 260;
  const city = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), matCity, CITY);
  const cityLights = [];
  let ci = 0, guard = 0;
  while (ci < CITY && guard < 30000) {
    guard += 1;
    const far = Math.random() < 0.5;
    let x, z;
    if (far) { x = (Math.random() - 0.5) * 1400; z = -820 + Math.random() * 380; }
    else { x = (Math.random() - 0.5) * 1500; z = PD / 2 + 210 + Math.random() * 620; }
    if (Math.abs(x) < PW / 2 + 34 && Math.abs(z) < PD / 2 + 46) continue;
    if (Math.abs(z - (PD / 2 + 20)) < 34) continue;
    const w = 18 + Math.random() * 36;
    const d = 18 + Math.random() * 36;
    const h = 9 + Math.pow(Math.random(), 2.8) * 34;
    m4.makeScale(w, h, d);
    m4.setPosition(x, h / 2 - 0.4, z);
    city.setMatrixAt(ci, m4);
    ci += 1;
    if (h > 24) for (let k = 0; k < 3; k += 1) {
      cityLights.push(x + (Math.random() - 0.5) * w, h - Math.random() * h * 0.75, z + (Math.random() - 0.5) * d);
    }
  }
  city.count = ci;
  city.instanceMatrix.needsUpdate = true;
  scene.add(city);

  const cityLightGeo = new THREE.BufferGeometry();
  cityLightGeo.setAttribute('position', new THREE.Float32BufferAttribute(cityLights, 3));
  const matCityLights = new THREE.PointsMaterial({
    color: 0xffcf94, size: 4.6, transparent: true, opacity: 0, depthWrite: false,
    blending: THREE.AdditiveBlending, sizeAttenuation: true
  });
  scene.add(new THREE.Points(cityLightGeo, matCityLights));

  /* the building */
  const tower = new THREE.Group();
  tower.add(buildPodium());
  const floors = {};
  for (let n = 3; n <= TOP_FLOOR; n += 1) {
    const g = buildFloor(n);
    floors[n] = g;
    tower.add(g);
  }
  tower.add(buildCrown());
  // corner ribs
  const finAcc = { stone: [] };
  for (const sx of [1, -1]) for (const sz of [1, -1]) {
    push(finAcc, 'stone', box(1.05, Y_TOP - Y_F3, 1.05, sx * (W / 2 + 0.2), Y_F3 + (Y_TOP - Y_F3) / 2, sz * (D / 2 + 0.2)));
  }
  const finMesh = new THREE.Mesh(mergeGeometries(finAcc.stone, false), matStone);
  finMesh.castShadow = true;
  tower.add(finMesh);
  scene.add(tower);

  /* picking proxies */
  const pickables = [];
  const pickMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
  const pickGroup = new THREE.Group();
  for (let n = 3; n <= TOP_FLOOR; n += 1) {
    const h = floorTop(n) - floorBase(n);
    const p = new THREE.Mesh(new THREE.BoxGeometry(W + 2.6, h, D + 2.6), pickMat);
    p.position.y = floorCenter(n);
    p.userData.floor = n;
    pickGroup.add(p);
    pickables.push(p);
  }
  const podPick = new THREE.Mesh(new THREE.BoxGeometry(PW + 3, 22, PD + 3), pickMat);
  podPick.position.y = -1;
  podPick.userData.floor = 1;
  pickGroup.add(podPick);
  pickables.push(podPick);
  scene.add(pickGroup);

  /* highlight shell */
  const hlMat = new THREE.MeshBasicMaterial({
    color: 0xf0d9b0, transparent: true, opacity: 0, side: THREE.FrontSide,
    blending: THREE.AdditiveBlending, depthWrite: false
  });
  const hl = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), hlMat);
  hl.visible = false;
  scene.add(hl);
  const hlEdgeMat = new THREE.LineBasicMaterial({
    color: 0xffdca8, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false
  });
  const hlEdges = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), hlEdgeMat);
  hlEdges.visible = false;
  scene.add(hlEdges);

  /* post */
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.16, 0.75, 0.72);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  /* faint survey grid, only in the site view — grounds the massing like a map */
  const gridTex = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d');
    g.clearRect(0, 0, 64, 64);
    g.strokeStyle = 'rgba(255,255,255,.55)';
    g.lineWidth = 1;
    g.strokeRect(0.5, 0.5, 63, 63);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(70, 46);
    return t;
  })();
  const mapGrid = new THREE.Mesh(
    new THREE.PlaneGeometry(3200, 2100),
    new THREE.MeshBasicMaterial({ map: gridTex, transparent: true, opacity: 0.13, depthWrite: false, color: 0xbfc4c9 })
  );
  mapGrid.rotation.x = -Math.PI / 2;
  mapGrid.position.set(0, 0.06, 990);
  mapGrid.visible = false;
  scene.add(mapGrid);

  /* site look (city view) */
  let siteLook = false;
  function applySiteLook() {
    scene.fog.density = siteLook ? 0.00012 : (cur.fogD || 0.0011);
    matCity.color.set(siteLook ? 0x8c9096 : 0x1e242b);
    matGround.color.copy(siteLook ? new THREE.Color(0x2b2e33) : cur.ground);
    matCityLights.opacity = siteLook ? Math.max(0.55, cur.city || 0) : (cur.city || 0);
    matRiver.color.copy(siteLook ? new THREE.Color(0x101b23) : cur.river);
    matRiver.envMapIntensity = siteLook ? 2.2 : 1.5;
    matRoad.color.set(siteLook ? 0x3b3e43 : 0x25272b);
    mapGrid.visible = siteLook;
  }

  /* mood */
  const cur = {};
  for (const k of MOOD_KEYS) cur[k] = new THREE.Color(MOODS[2][k]);
  for (const k of MOOD_NUM) cur[k] = MOODS[2][k];
  const cA = new THREE.Color(), cB = new THREE.Color();

  function applyMood(t) {
    const i = t <= 0.5 ? 0 : 1;
    const f = t <= 0.5 ? t / 0.5 : (t - 0.5) / 0.5;
    const A = MOODS[i], B = MOODS[i + 1];
    for (const k of MOOD_KEYS) { cA.set(A[k]); cB.set(B[k]); cur[k].copy(cA).lerp(cB, f); }
    for (const k of MOOD_NUM) cur[k] = A[k] + (B[k] - A[k]) * f;

    skyUniforms.top.value.copy(cur.skyTop);
    skyUniforms.hor.value.copy(cur.skyHor);
    skyUniforms.bot.value.copy(cur.skyBot);
    scene.fog.color.copy(cur.fog);
    scene.fog.density = cur.fogD;

    sun.color.copy(cur.sun);
    sun.intensity = cur.sunI;
    const a = A.sunPos, b = B.sunPos;
    sun.position.set(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f);
    skyUniforms.sunCol.value.copy(cur.sun);
    skyUniforms.sunDir.value.copy(sun.position).normalize();
    hemi.color.copy(cur.hemiSky);
    hemi.groundColor.copy(cur.hemiGround);
    hemi.intensity = cur.hemiI;

    renderer.toneMappingExposure = cur.exposure;
    const e = cur.env;
    matGlassDark.envMapIntensity = 1.15 * e;
    matGlassLit.envMapIntensity = 0.7 * e;
    matBronze.envMapIntensity = 1.0 * e;
    matStone.envMapIntensity = 0.55 * e;
    matRiver.envMapIntensity = 1.5 * e;

    matGlassLit.emissiveIntensity = 0.12 + cur.win * 1.5;
    matInterior.emissiveIntensity = 0.3 + cur.win * 0.9;
    matGround.color.copy(cur.ground);
    matRiver.color.copy(cur.river);
    matCityLights.opacity = cur.city;
    matStars.opacity = cur.stars;
    if (typeof applySiteLook === 'function') applySiteLook();
    bloom.strength = cur.bloom;
    bloom.enabled = cur.bloom > 0.02;
    document.documentElement.style.setProperty('--sky-glow', `rgba(255,190,120,${0.06 + cur.win * 0.12})`);
  }

  /* camera tween */
  let tween = null;
  function tweenTo(pos, target, dur = 1150, done = null) {
    tween = {
      p0: camera.position.clone(), p1: pos.clone(),
      t0: controls.target.clone(), t1: target.clone(),
      start: performance.now(), dur, done
    };
    controls.enabled = false;
  }
  const ease = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);

  function focusY(n) {
    if (n >= 3) return { y: floorCenter(n), h: floorTop(n) - floorBase(n), w: W, d: D };
    if (n === 2) return { y: 8.6, h: 4.4, w: PW - 7, d: PD - 7 };
    if (n === 1) return { y: 2.6, h: 5.6, w: PW, d: PD };
    if (n === 0) return { y: -2.7, h: 4.6, w: PW, d: PD };
    return { y: -7.8, h: 5.2, w: PW, d: PD };
  }
  function parseFloor(raw) {
    const s = String(raw).trim().toUpperCase();
    if (s === 'B1') return 0;
    if (s === 'B2') return -1;
    const n = parseInt(s, 10);
    return Number.isFinite(n) ? n : TOP_FLOOR;
  }

  let activeFloorGroup = null, activeK = 0;

  function focusFloor(raw, done) {
    const n = typeof raw === 'number' ? raw : parseFloor(raw);
    const fx = focusY(n);
    const r = Math.max(112, Math.min(controls.getDistance() * 0.82, 168));
    const az = Math.atan2(camera.position.x - controls.target.x, camera.position.z - controls.target.z);
    const polar = 1.2;
    const px = Math.sin(az) * Math.sin(polar) * r;
    const pz = Math.cos(az) * Math.sin(polar) * r;
    const py = fx.y + Math.cos(polar) * r + 4;
    tweenTo(new THREE.Vector3(px, py, pz), new THREE.Vector3(0, fx.y, 0), 1250, done);

    hl.geometry.dispose();
    hl.geometry.dispose();
    hl.geometry = new THREE.BoxGeometry(fx.w + 2.6, fx.h + 0.9, fx.d + 2.6);
    hl.position.set(0, fx.y, 0);
    hl.visible = true;
    hlEdges.geometry.dispose();
    hlEdges.geometry = new THREE.EdgesGeometry(new THREE.BoxGeometry(fx.w + 2.6, fx.h + 0.9, fx.d + 2.6));
    hlEdges.position.set(0, fx.y, 0);
    hlEdges.visible = true;
    hl.userData.t = 0;
    activeFloorGroup = n >= 3 && n <= TOP_FLOOR ? floors[n] : null;
    activeK = 0;
  }

  function resetView() {
    hl.visible = false;
    hlEdges.visible = false;
    activeFloorGroup = null;
    tweenTo(HOME.pos, HOME.target, 950);
  }

  /* ---- site / city context ------------------------------------------- */
  const CITY_VIEW = {
    pos: new THREE.Vector3(268, 236, -566).multiplyScalar(isMobile ? 0.98 : 1),
    target: new THREE.Vector3(4, 18, -70)
  };
  function cityView(done) {
    hl.visible = false; hlEdges.visible = false; activeFloorGroup = null;
    siteLook = true; applySiteLook();
    controls.maxDistance = 1600;
    controls.minDistance = 40;
    tweenTo(CITY_VIEW.pos, CITY_VIEW.target, 1600, done);
  }
  function towerView(done) {
    siteLook = false; applySiteLook();
    controls.maxDistance = 380;
    controls.minDistance = 70;
    tweenTo(HOME.pos, HOME.target, 1300, done);
  }
  /* real 3D anchors for the location labels */
  const SITE_POINTS = {
    station: [-31, 7, 30],
    road: [78, 4, 46],
    hanriver: [-150, 1, -215],
    bridge: [-40, 12, -330]
  };

  /* pointer */
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  let hovered = null;
  const emit = opts.onFloor || (() => {});
  const hover = opts.onHover || null;

  function pick(ev) {
    const r = canvas.getBoundingClientRect();
    ndc.x = ((ev.clientX - r.left) / r.width) * 2 - 1;
    ndc.y = -((ev.clientY - r.top) / r.height) * 2 + 1;
    ray.setFromCamera(ndc, camera);
    const hits = ray.intersectObjects(pickables, false);
    return hits.length ? hits[0].object.userData.floor : null;
  }

  canvas.addEventListener('pointermove', (ev) => {
    if (ev.pointerType === 'touch' || tween) return;
    const f = pick(ev);
    if (f !== hovered) { hovered = f; canvas.style.cursor = f ? 'pointer' : 'grab'; }
    if (hover) hover(f, ev.clientX, ev.clientY);
  });
  canvas.addEventListener('pointerleave', () => {
    hovered = null;
    if (hover) hover(null, 0, 0);
  });
  let downPt = null;
  canvas.addEventListener('pointerdown', (ev) => { downPt = { x: ev.clientX, y: ev.clientY }; });
  canvas.addEventListener('pointerup', (ev) => {
    if (!downPt) return;
    const moved = Math.hypot(ev.clientX - downPt.x, ev.clientY - downPt.y);
    downPt = null;
    if (moved > 7) return;
    const f = pick(ev);
    if (f) emit('pick', f);
  });

  /* resize */
  function resize() {
    const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1;
    renderer.setSize(w, h, false);
    composer.setSize(w, h);
    bloom.resolution.set(w * 0.5, h * 0.5);
    camera.aspect = w / h;
    camera.fov = w / h < 0.85 ? 44 : 34;
    camera.updateProjectionMatrix();
  }
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  resize();

  /* loop */
  let raf = 0, running = false, last = performance.now();
  function frame(now) {
    raf = requestAnimationFrame(frame);
    window.__frames = (window.__frames || 0) + 1;
    const dt = Math.min(48, now - last); last = now;

    if (tween) {
      const k = Math.min(1, (now - tween.start) / tween.dur);
      const e = ease(k);
      camera.position.lerpVectors(tween.p0, tween.p1, e);
      controls.target.lerpVectors(tween.t0, tween.t1, e);
      if (k >= 1) {
        const done = tween.done;
        tween = null; controls.enabled = true; controls.update();
        if (done) done();
      }
    }
    controls.update();

    if (hl.visible) {
      hl.userData.t = Math.min(1, (hl.userData.t || 0) + dt / 500);
      const pulse = 0.5 - 0.5 * Math.cos(now / 620);
      hlMat.opacity = (0.10 + 0.15 * pulse) * hl.userData.t;
      hlEdgeMat.opacity = (0.70 + 0.3 * pulse) * hl.userData.t;
    } else {
      hlMat.opacity *= 0.88;
      hlEdgeMat.opacity *= 0.86;
    }
    if (activeFloorGroup) {
      activeK = Math.min(1, activeK + dt / 420);
      const e = 1 - Math.pow(1 - activeK, 3);
      activeFloorGroup.scale.set(1 + 0.032 * e, 1, 1 + 0.032 * e);
    }
    for (const n of Object.keys(floors)) {
      const g = floors[n];
      if (g !== activeFloorGroup && (g.scale.x > 1.001 || g.scale.z > 1.001)) {
        const k = Math.max(1, g.scale.x - dt / 900);
        g.scale.set(k, 1, k);
        if (k <= 1.001) g.scale.set(1, 1, 1);
      }
    }

    if (bloom.enabled) composer.render(); else renderer.render(scene, camera);
  }

  function start() {
    if (running) return;
    running = true; last = performance.now();
    raf = requestAnimationFrame(frame);
  }
  function stop() {
    running = false; cancelAnimationFrame(raf);
  }

  applyMood(0.5);

  const tmpV = new THREE.Vector3();
  function project(x, y, z) {
    tmpV.set(x, y, z).project(camera);
    return { x: tmpV.x * 0.5 + 0.5, y: -tmpV.y * 0.5 + 0.5, z: tmpV.z };
  }
  /* screen position of a floor's street-facing corner (for a follow label) */
  function projectFloor(raw) {
    const n = typeof raw === 'number' ? raw : parseFloor(raw);
    const fx = focusY(n);
    return project(W / 2 - 1.5, fx.y, D / 2 - 1.5);
  }

  window.__scene = { camera, controls, scene, renderer, composer, bloom, sun };
  window.__setMood = applyMood;
  window.__api = { focusFloor, resetView, setMood: applyMood };
  return {
    start, stop, focusFloor, resetView, cityView, towerView, sitePoints: SITE_POINTS,
    setMood: applyMood, project, projectFloor,
    get camera() { return camera; },
    dispose() { stop(); ro.disconnect(); renderer.dispose(); }
  };
}

export { floorBase, floorTop, floorCenter };
