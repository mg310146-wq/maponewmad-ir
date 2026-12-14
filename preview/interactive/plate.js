/* Mapo Newmad — isometric 3D cutaway of one unit type.
   The canonical brochure drawing is the plate's top face; its black walls are
   extruded into a cutaway model so the plan itself becomes the model. */
import * as THREE from 'three';
import { OrbitControls } from '../3d/vendor/controls/OrbitControls.js';
import { mergeGeometries } from '../3d/vendor/utils/BufferGeometryUtils.js';

const WALL_H = 0.66;        // cutaway wall height (world units)
const SLAB_H = 0.42;        // plate thickness
const GAP = 0.46;           // air between 1F walls and the loft plate
const SPAN = 10.0;          // longest side of the plate, world units

export function createPlate(canvas, opts = {}) {
  const pinLayer = opts.pinLayer;
  const onPin = opts.onPin || (() => {});
  const base = opts.base || './assets/iso/';

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.4, 220);

  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.07;
  controls.enablePan = false;
  controls.minPolarAngle = 0.28;
  controls.maxPolarAngle = 1.18;
  controls.rotateSpeed = 0.62;
  controls.zoomSpeed = 0.7;
  controls.autoRotate = true;
  controls.autoRotateSpeed = 0.42;

  /* light */
  scene.add(new THREE.HemisphereLight(0xcfd9ea, 0x14151a, 0.62));
  const key = new THREE.DirectionalLight(0xfff0d8, 2.15);
  key.position.set(8.5, 11.5, 5.2);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  const sc = key.shadow.camera;
  sc.left = -13; sc.right = 13; sc.top = 13; sc.bottom = -13; sc.near = 1; sc.far = 45;
  key.shadow.bias = -0.0005;
  key.shadow.normalBias = 0.015;
  key.shadow.radius = 2.6;
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x8fa8cc, 0.5);
  rim.position.set(-9, 6.5, -7.5);
  scene.add(rim);
  const bounce = new THREE.DirectionalLight(0xffe7c4, 0.22);
  bounce.position.set(-4, 2, 9);
  scene.add(bounce);

  /* shadow catcher */
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(70, 70), new THREE.ShadowMaterial({ opacity: 0.4 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -SLAB_H - 0.001;
  floor.receiveShadow = true;
  scene.add(floor);

  const model = new THREE.Group();
  scene.add(model);

  const texLoader = new THREE.TextureLoader();
  const texCache = new Map();
  function texFor(file) {
    if (!texCache.has(file)) {
      const t = texLoader.load(base + file);
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
      texCache.set(file, t);
    }
    return texCache.get(file);
  }

  const matPaperSide = new THREE.MeshStandardMaterial({ color: 0xeae3d6, roughness: 0.88, metalness: 0 });
  const matPaperUnder = new THREE.MeshStandardMaterial({ color: 0xd8d0c1, roughness: 0.95, metalness: 0 });
  const matWall = new THREE.MeshStandardMaterial({ color: 0xfbf6ec, roughness: 0.66, metalness: 0.02 });
  const matWallLoft = new THREE.MeshStandardMaterial({ color: 0xfbf6ec, roughness: 0.66, metalness: 0.02, transparent: true, opacity: 0.72, depthWrite: false });

  /* ------------------------------------------------------------- geometry */
  function buildLevel(entry, cell, isLoft) {
    const { w: gw, h: gh, rows } = entry.grid;
    const w = gw * cell, d = gh * cell;
    const grp = new THREE.Group();
    grp.userData.size = { w, d };

    const top = new THREE.MeshStandardMaterial({
      map: texFor(entry.img), color: 0xf8f1e3, roughness: 0.95, metalness: 0,
      transparent: isLoft, opacity: isLoft ? 0.55 : 1, depthWrite: !isLoft
    });
    const sideMat = isLoft
      ? new THREE.MeshStandardMaterial({ color: 0xefe7d8, roughness: 0.9, transparent: true, opacity: 0.5, depthWrite: false })
      : matPaperSide;
    const slab = new THREE.Mesh(
      new THREE.BoxGeometry(w, SLAB_H, d),
      [sideMat, sideMat, top, sideMat, sideMat, sideMat]
    );
    slab.position.y = -SLAB_H / 2;
    slab.receiveShadow = true;
    slab.castShadow = true;
    grp.add(slab);

    if (rows && rows.length) {
      const parts = [];
      const pad = cell * 0.03;
      for (const [r, c, len] of rows) {
        const bw = len * cell + pad;
        const bd = cell + pad * 2;
        const g = new THREE.BoxGeometry(bw, WALL_H + (r % 2) * 0.0012, bd);
        g.translate((c + len / 2) * cell - w / 2, WALL_H / 2, (r + 0.5) * cell - d / 2);
        parts.push(g);
      }
      const walls = new THREE.Mesh(mergeGeometries(parts, false), isLoft ? matWallLoft : matWall);
      walls.castShadow = true;
      walls.receiveShadow = true;
      walls.userData.walls = true;
      grp.add(walls);
    }
    return grp;
  }

  function disposeGroup(g) {
    g.traverse((o) => {
      if (o.isMesh) {
        o.geometry.dispose();
        if (Array.isArray(o.material)) o.material.forEach((m) => m.dispose());
        else if (o.material && o.material !== matWall && o.material !== matPaperSide && o.material !== matPaperUnder) o.material.dispose();
      }
    });
  }

  /* ----------------------------------------------------------------- pins */
  let pins = [];
  const pinEls = new Map();
  function setPins(list) {
    pins = list || [];
    for (const [id, el] of pinEls) { if (!pins.find((p) => p.id === id)) { el.remove(); pinEls.delete(id); } }
    for (const p of pins) {
      let el = pinEls.get(p.id);
      if (!el) {
        el = document.createElement('button');
        el.className = 'pin';
        el.type = 'button';
        el.innerHTML = `<i></i><span>${p.label}</span>`;
        el.setAttribute('aria-label', `${p.label} 내부 보기`);
        el.addEventListener('click', () => onPin(p.id));
        pinLayer.appendChild(el);
        pinEls.set(p.id, el);
      }
      el.dataset.level = p.level;
    }
  }

  /* ---------------------------------------------------------------- state */
  let cell = 0.1, f1 = null, loft = null, loftY = 0, type = null, level = 'f1';
  let pinsWorld = [];

  function rebuildGeometry() {
    const entry = opts.plans && opts.plans[type];
    if (!entry) return;
    const g1 = entry.f1.grid, gl = entry.loft ? entry.loft.grid : g1;
    const maxSide = Math.max(g1.w, g1.h, gl.w, gl.h);
    cell = SPAN / maxSide;

    if (f1) { model.remove(f1); disposeGroup(f1); }
    if (loft) { model.remove(loft); disposeGroup(loft); }

    f1 = buildLevel(entry.f1, cell, false);
    model.add(f1);
    if (entry.loft) {
      loft = buildLevel(entry.loft, cell, true);
      loftY = WALL_H + GAP;
      loft.position.y = loftY;
      model.add(loft);
    } else {
      loft = null; loftY = 0;
    }
    applyLevel();
    computePinWorlds(entry);
    fitCamera(true);
    if (flat) applyFlat();
    renderer.render(scene, camera);
  }

  function computePinWorlds(entry) {
    const g1 = entry.f1.grid;
    const gl = entry.loft ? entry.loft.grid : g1;
    pinsWorld = pins.map((p) => {
      const isLoft = p.level === 'loft' && loft;
      const g = isLoft ? gl : g1;
      const w = g.w * cell, d = g.h * cell;
      return {
        id: p.id, level: p.level,
        v: new THREE.Vector3((p.nx - 0.5) * w, (isLoft ? loftY : 0) + WALL_H + 0.16, (p.ny - 0.5) * d),
        lo: !!isLoft
      };
    });
  }

  function applyLevel() {
    if (f1) f1.visible = true;
    if (loft) loft.visible = level === 'both';
    const targetY = level === 'both' ? loftY * 0.5 + 0.1 : 0.15;
    controls.target.set(0, targetY, 0);
    controls.update();
  }

  /* --------------------------------------------------------------- camera */
  let flat = false;
  function applyFlat() {
    for (const grp of [f1, loft]) {
      if (!grp) continue;
      grp.traverse((o) => {
        if (o.isMesh && o.userData.walls) {
          o.visible = !flat;
          o.castShadow = !flat;
        }
      });
    }
    if (flat) {
      controls.autoRotate = false;
      controls.enabled = false;
      camera.up.set(0, 0, -1);
      camera.position.set(0, 25, 0);
      controls.target.set(0, 0, 0);
      camera.lookAt(0, 0, 0);
      camera.updateMatrixWorld();
    } else {
      controls.enabled = true;
      controls.autoRotate = true;
      camera.up.set(0, 1, 0);
      fitCamera(false);
    }
    renderer.render(scene, camera);
  }
  function setFlat(v) { flat = !!v; applyFlat(); }

  let fitted = { dist: 22, y: 10 };
  function fitCamera(entrance) {
    const size = SPAN * (level === 'both' ? 1.12 : 1.0);
    const dist = (size * 0.92) / Math.tan((camera.fov * Math.PI) / 360) * 0.80;
    const polar = 0.78;   // ~45° from vertical
    const az = 0.72;
    const ty = level === 'both' ? loftY * 0.5 + 0.2 : 0.3;
    const p = new THREE.Vector3(
      Math.sin(az) * Math.sin(polar) * dist,
      Math.cos(polar) * dist + ty,
      Math.cos(az) * Math.sin(polar) * dist
    );
    fitted = { pos: p, target: new THREE.Vector3(0, ty, 0) };
    if (entrance) {
      camera.position.copy(p).multiplyScalar(1.16);
      camera.position.y += dist * 0.16;
      controls.target.copy(fitted.target);
      controls.update();
    } else {
      camera.position.copy(p);
      controls.target.copy(fitted.target);
      controls.update();
    }
  }

  /* ---------------------------------------------------------------- loop */
  let raf = 0, running = false;
  const tmp = new THREE.Vector3();
  let entranceT = 0, entranceFrom = null;

  function projectPin(v) {
    tmp.copy(v).project(camera);
    return { x: (tmp.x * 0.5 + 0.5) * canvas.clientWidth, y: (-tmp.y * 0.5 + 0.5) * canvas.clientHeight, z: tmp.z };
  }

  function frame(now) {
    raf = requestAnimationFrame(frame);
    if (!running) return;
    if (entranceFrom) {
      entranceT = Math.min(1, entranceT + 0.016 / 0.95);
      const e = 1 - Math.pow(1 - entranceT, 3);
      camera.position.lerpVectors(entranceFrom.pos, fitted.pos, e);
      controls.target.lerpVectors(entranceFrom.target, fitted.target, e);
      if (entranceT >= 1) entranceFrom = null;
    }
    if (!flat) controls.update();
    for (const pw of pinsWorld) {
      const el = pinEls.get(pw.id);
      if (!el) continue;
      const hidden = pw.lo && level !== 'both';
      const s = projectPin(pw.v);
      if (!hidden && s.z < 1 && s.x > -80 && s.x < canvas.clientWidth + 80) {
        el.style.display = '';
        el.style.left = `${s.x}px`;
        el.style.top = `${s.y}px`;
      } else {
        el.style.display = 'none';
      }
    }
    renderer.render(scene, camera);
  }

  function resize() {
    const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.fov = w / h < 0.9 ? 38 : 30;
    camera.updateProjectionMatrix();
    fitCamera(false);
  }
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  resize();

  controls.addEventListener('start', () => { controls.autoRotate = false; entranceFrom = null; });

  /* ----------------------------------------------------------------- api */
  window.__plate = {
    topView() {
      controls.autoRotate = false;
      camera.position.set(0.001, 26, 0.001);
      controls.target.set(0, 0, 0);
      controls.update();
      renderer.render(scene, camera);
    },
    get info() {
      return {
        running, type, level, cell,
        children: model.children.length,
        f1: !!f1, loft: !!loft,
        cam: camera.position.toArray().map((n) => +n.toFixed(2)),
        target: controls.target.toArray().map((n) => +n.toFixed(2)),
        obj: pinsWorld.length,
        info: renderer.info.render,
        size: [renderer.domElement.width, renderer.domElement.height]
      };
    }
  };
  return {
    setModel(t, pinList) {
      type = t;
      pins = pinList || pins;
      rebuildGeometry();
      setPins(pins);
      computePinWorlds(opts.plans[type]);
    },
    setLevel(lv) { level = lv; applyLevel(); if (flat) applyFlat(); else fitCamera(false); renderer.render(scene, camera); },
    setFlat,
    pinsFromPins(list) { pins = list; computePinWorlds(opts.plans[type]); },
    start() {
      if (running) return;
      running = true;
      entranceT = 0;
      entranceFrom = { pos: camera.position.clone(), target: controls.target.clone() };
      controls.autoRotate = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      raf = requestAnimationFrame(frame);
    },
    stop() { running = false; cancelAnimationFrame(raf); },
    resize,
    dispose() { this.stop(); ro.disconnect(); renderer.dispose(); }
  };
}
