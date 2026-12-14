/* Mapo Newmad — interactive showcase controller
   01 exterior tower → 02 3D cutaway section → 03 interior + unit register */
import { createScene } from './exterior.js?v=47';
import { createPlate } from './plate.js?v=47';

const N = window.NM;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

/* ------------------------------------------------------------------ facts */
const SEG_KO = { Residential: '복층 주거', 'Co-living': '코리빙', Retail: '상가', Office: '업무' };
const SEG_EN = { Residential: 'RESIDENCE', 'Co-living': 'CO-LIVING', Retail: 'RETAIL', Office: 'OFFICE' };
const FLOOR_LABEL = (f) => (/^B/.test(String(f)) ? String(f) : `${f}F`);
const eokShort = (v) => `${(v / 1e8).toLocaleString('ko-KR', { maximumFractionDigits: 1 })}억`;
const won = (v) => {
  const e = Math.floor(v / 1e8);
  const man = Math.round((v - e * 1e8) / 1e4);
  if (!e) return `${man.toLocaleString('ko-KR')}만`;
  return `${e.toLocaleString('ko-KR')}억${man ? ` ${man.toLocaleString('ko-KR')}만` : ''}`;
};
const pyeong = (m) => (m / 3.305785).toFixed(1);

const SPACES = [
  { id: 'living', label: '거실', en: 'LIVING', img: '../assets/img/duplex.jpg', sub: '복층 거실 · 층고 3.92m · 다락으로 오르는 계단' },
  { id: 'kitchen', label: '주방', en: 'KITCHEN', img: '../assets/img/caravan.jpg', sub: '아일랜드 주방 · 거실과 이어진 일자 동선' },
  { id: 'terrace', label: '테라스', en: 'TERRACE', img: '../assets/img/river.jpg', sub: '한강을 마주한 창가 · 마포대교 야경' },
  { id: 'loft', label: '다락', en: 'LOFT', img: '../assets/img/tepee.jpg', sub: '다락 침실 · 한 층 위의 사적 공간' }
];

/* pins: approximate room anchors on each canonical drawing (normalised 0-1).
   They are snapped to open floor cells against the wall grid before display. */
const PINS = {
  a:  { living: [0.68, 0.62], kitchen: [0.42, 0.52], terrace: [0.30, 0.10] },
  a1: { living: [0.52, 0.38], kitchen: [0.80, 0.40], terrace: [0.20, 0.10] },
  b:  { living: [0.38, 0.55], kitchen: [0.55, 0.62], terrace: [0.60, 0.12] },
  d:  { living: [0.62, 0.45], kitchen: [0.32, 0.72], terrace: [0.30, 0.12] },
  e:  { living: [0.55, 0.60], kitchen: [0.30, 0.72], terrace: [0.55, 0.10] },
  f:  { living: [0.55, 0.55], kitchen: [0.45, 0.28], terrace: [0.45, 0.08] },
  g:  { living: [0.65, 0.62], kitchen: [0.45, 0.75], terrace: [0.28, 0.18] },
  h:  { living: [0.55, 0.35], kitchen: [0.35, 0.72], terrace: [0.35, 0.12] },
  i:  { living: [0.62, 0.55], kitchen: [0.45, 0.70], terrace: [0.35, 0.14] },
  j:  { living: [0.55, 0.45], kitchen: [0.55, 0.68], terrace: [0.35, 0.18] },
  k:  { living: [0.60, 0.60], kitchen: [0.45, 0.65], terrace: [0.30, 0.14] },
  l:  { living: [0.55, 0.55], kitchen: [0.42, 0.70], terrace: [0.30, 0.12] },
  loft: { loft: [0.52, 0.46] }
};

/* -------------------------------------------------------------- data set-up */
const byFloor = new Map();
for (const u of N.units) {
  const f = String(u.f);
  if (!byFloor.has(f)) byFloor.set(f, []);
  byFloor.get(f).push(u);
}
for (const arr of byFloor.values()) arr.sort((a, b) => a.u.localeCompare(b.u, 'en', { numeric: true }));

const FLOOR_ORDER = [...byFloor.keys()].sort((a, b) => {
  const k = (f) => (/^B/.test(f) ? -parseInt(f.slice(1), 10) : parseInt(f, 10));
  return k(b) - k(a);
});

const planKeyOf = (u) => (u && u.plan && N.plans[u.plan] ? u.plan : null);
const typesOfFloor = (f) => {
  const out = new Map();
  for (const u of byFloor.get(String(f)) || []) {
    if (!planKeyOf(u)) continue;
    const t = u.ty;
    if (!out.has(t)) out.set(t, { ty: t, n: 0, key: planKeyOf(u) });
    out.get(t).n += 1;
  }
  return [...out.values()].sort((a, b) => b.n - a.n || a.ty.localeCompare(b.ty));
};

/* ------------------------------------------------------------------- state */
const state = { step: 1, floor: '12', type: 'A', unit: null, space: 'living', level: 'f1', mode: 'city' };
let pendingSpace = null;

const app = $('#app');
const stages = { 1: $('#stageExt'), 2: $('#stagePlan'), 3: $('#stageInt') };
const tip = $('#tip');
const veil = $('#veil');
const drawer = $('#drawer');
const scrim = $('#scrim');
const live = $('#live');

const say = (t) => { live.textContent = t; };

/* ================================================================ EXTERIOR */
let ext = null;
const tipFloor = $('#tipFloor'), tipSeg = $('#tipSeg'), tipCount = $('#tipCount'),
  tipTypes = $('#tipTypes'), tipPrice = $('#tipPrice');

function floorSummary(f) {
  const arr = byFloor.get(String(f));
  if (!arr || !arr.length) return null;
  const seg = arr[0].seg;
  const types = [...new Set(arr.map((u) => u.ty))];
  const prices = arr.map((u) => u.p);
  const exs = arr.map((u) => u.ex);
  return {
    seg, count: arr.length, types,
    pMin: Math.min(...prices), pMax: Math.max(...prices),
    exMin: Math.min(...exs), exMax: Math.max(...exs)
  };
}

function typeList(types, max = 3) {
  if (types.length <= max) return types.join(' · ');
  return `${types.slice(0, max).join(' · ')} +${types.length - max}`;
}

function hoverFloor(f, x, y) {
  if (state.step !== 1 || state.mode !== 'tower') return;
  if (!f) { tip.classList.remove('on'); return; }
  const s = floorSummary(f);
  if (!s) { tip.classList.remove('on'); return; }
  tipFloor.textContent = FLOOR_LABEL(f).replace('F', '');
  tipFloor.nextElementSibling.textContent = /^B/.test(String(f)) ? '' : 'F';
  tipSeg.textContent = SEG_EN[s.seg];
  tipCount.textContent = `${s.count}실`;
  tipTypes.textContent = typeList(s.types);
  tipPrice.textContent = s.pMin === s.pMax ? eokShort(s.pMin) : `${(s.pMin / 1e8).toFixed(1)} – ${eokShort(s.pMax)}`;
  const w = tip.offsetWidth || 220;
  const left = Math.min(Math.max(x, w / 2 + 12), innerWidth - w / 2 - 12);
  tip.style.left = `${left}px`;
  tip.style.top = `${y}px`;
  tip.classList.add('on');
}

/* touch: tap a floor → sheet */
const tapcard = $('#tapcard');
let tapFloor = null;
const tpFloor = $('#tpFloor'), tpSeg = $('#tpSeg'), tpSub = $('#tpSub'),
  tpPrice = $('#tpPrice'), tpArea = $('#tpArea');

function openTap(f) {
  const s = floorSummary(f);
  if (!s) return;
  tapFloor = f;
  tpFloor.textContent = FLOOR_LABEL(f).replace('F', '');
  tpSeg.textContent = SEG_EN[s.seg];
  tpSub.textContent = `매각 가능 ${s.count}실 · ${typeList(s.types, 4)}`;
  tpPrice.textContent = s.pMin === s.pMax ? eokShort(s.pMin) : `${(s.pMin / 1e8).toFixed(1)} – ${eokShort(s.pMax)}`;
  tpArea.textContent = s.exMin === s.exMax ? `${s.exMin.toFixed(1)}㎡` : `${s.exMin.toFixed(1)} – ${s.exMax.toFixed(1)}㎡`;
  app.dataset.tap = '1';
  tapcard.hidden = false;
  requestAnimationFrame(() => tapcard.classList.add('on'));
  tip.classList.remove('on');
}
function closeTap() {
  app.dataset.tap = '';
  tapcard.classList.remove('on');
  setTimeout(() => { if (!tapcard.classList.contains('on')) tapcard.hidden = true; }, 380);
}
$('#tpClose').addEventListener('click', closeTap);
$('#tpOpen').addEventListener('click', () => { if (tapFloor) { closeTap(); goPlan(tapFloor); } });

/* ------------------------------------------------------------- site mode */
const sitePins = $('#sitePins');
const siteEls = $$('.site-pin').map((el) => ({ el, p: el.dataset.p }));

function setMode(mode, instant) {
  state.mode = mode;
  app.dataset.mode = mode;
  $$('.mode-toggle button').forEach((b) => b.classList.toggle('on', b.dataset.mode === mode));
  tip.classList.remove('on');
  closeTap();
  sitePins.setAttribute('aria-hidden', mode === 'city' ? 'false' : 'true');
  const hint = $('#extHint');
  if (hint) hint.lastElementChild.textContent = mode === 'city'
    ? '지도를 돌려 입지 확인 · 타워를 눌러 들어가기'
    : '층을 눌러 들어갑니다 · 드래그로 회전';
  if (mode === 'city') {
    sitePins.classList.add('on');
    if (ext && !instant) ext.cityView();
    else if (ext) ext.cityView();
    say('입지 뷰');
  } else {
    sitePins.classList.remove('on');
    if (ext) ext.towerView();
    say('타워 뷰 · 층을 눌러 들어갑니다');
  }
}
$$('.mode-toggle button').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode)));
$('#toTower').addEventListener('click', () => setMode('tower'));

/* keep the location labels glued to their 3D anchors */
function siteLoop() {
  requestAnimationFrame(siteLoop);
  if (!ext || state.step !== 1 || state.mode !== 'city') return;
  const sp = ext.sitePoints;
  for (const { el, p } of siteEls) {
    const pt = sp[p];
    if (!pt) continue;
    const q = ext.project(pt[0], pt[1], pt[2]);
    const vis = q.z < 1 && q.x > -0.1 && q.x < 1.1 && q.y > 0.02 && q.y < 0.98;
    el.style.opacity = vis ? '' : '0';
    el.style.left = `${q.x * 100}%`;
    el.style.top = `${q.y * 100}%`;
  }
}
siteLoop();

/* ================================================================== PLAN */
let plate = null;
let plans = null;
let occCache = new Map();

function occupancy(grid) {
  const key = `${grid.w}x${grid.h}:${grid.rows.length}`;
  if (occCache.has(key)) return occCache.get(key);
  const a = new Uint8Array(grid.w * grid.h);
  for (const [r, c, len] of grid.rows) {
    for (let i = 0; i < len; i += 1) a[r * grid.w + c + i] = 1;
  }
  occCache.set(key, a);
  return a;
}

/* push a pin off a wall onto the nearest open cell */
function snap(nx, ny, grid) {
  const occ = occupancy(grid);
  let c = Math.round(nx * (grid.w - 1));
  let r = Math.round(ny * (grid.h - 1));
  const free = (rr, cc) => rr >= 0 && cc >= 0 && rr < grid.h && cc < grid.w && !occ[rr * grid.w + cc];
  if (free(r, c)) return [c / (grid.w - 1), r / (grid.h - 1)];
  for (let rad = 1; rad < 26; rad += 1) {
    for (let dy = -rad; dy <= rad; dy += 1) {
      for (let dx = -rad; dx <= rad; dx += 1) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== rad) continue;
        if (free(r + dy, c + dx)) return [(c + dx) / (grid.w - 1), (r + dy) / (grid.h - 1)];
      }
    }
  }
  return [nx, ny];
}

function pinsFor(typeKey) {
  const entry = plans[typeKey];
  if (!entry) return [];
  const set = PINS[typeKey] || PINS.a;
  const out = [];
  for (const id of ['living', 'kitchen', 'terrace']) {
    const p = set[id];
    if (!p) continue;
    const sp = SPACES.find((s) => s.id === id);
    const [x, y] = snap(p[0], p[1], entry.f1.grid);
    out.push({ id, label: sp.label, level: 'f1', nx: x, ny: y });
  }
  if (entry.loft) {
    const rooms = (entry.loft.grid.rooms || []);
    const anchor = rooms.length ? [rooms[0].x, rooms[0].y] : [0.52, 0.46];
    const [x, y] = snap(anchor[0], anchor[1], entry.loft.grid);
    out.push({ id: 'loft', label: '다락', level: 'loft', nx: x, ny: y });
  }
  return out;
}

const planFloor = $('#planFloor'), planSeg = $('#planSeg'), planSub = $('#planSub');
const typebar = $('#typebar');

function setStep(n) {
  state.step = n;
  app.dataset.step = String(n);
  for (const [k, el] of Object.entries(stages)) el.classList.toggle('on', Number(k) === n);
  $$('#steps button').forEach((b) => b.classList.toggle('on', Number(b.dataset.step) === n));
  $$('#steps button').forEach((b) => {
    if (Number(b.dataset.step) === 2) b.disabled = !state.floor;
    if (Number(b.dataset.step) === 3) b.disabled = !state.unit;
  });
  const showDrawer = n !== 1;
  drawer.classList.toggle('on', showDrawer);
  drawer.setAttribute('aria-hidden', showDrawer ? 'false' : 'true');
  if (n === 1) { if (plate) plate.stop(); if (ext) ext.start(); }
  if (n === 2) { if (ext) ext.stop(); if (plate) plate.start(); }
  if (n === 3) { if (plate) plate.stop(); renderChips(); }
}

const isPhone = () => matchMedia('(max-width: 860px)').matches;

function goPlan(floor) {
  state.floor = String(floor);
  const s = floorSummary(floor);
  if (!s) return;
  veil.classList.add('on');
  const after = () => {
    enterPlan();
    setTimeout(() => veil.classList.remove('on'), 120);
  };
  if (state.step === 1 && ext) ext.focusFloor(floor, after);
  else setTimeout(after, 180);
}

function enterPlan() {
  const f = state.floor;
  const s = floorSummary(f);
  const types = typesOfFloor(f);
  setStep(2);

  planFloor.textContent = FLOOR_LABEL(f);
  planSeg.textContent = SEG_KO[s.seg];
  const total = (byFloor.get(f) || []).reduce((a, u) => a + u.p, 0);

  if (!types.length) {
    // retail / office floors: no canonical unit drawing
    typebar.innerHTML = '';
    planSub.textContent = `${SEG_KO[s.seg]} ${s.count}실 · ${eokShort(total)} · 이 층은 타입 도면 준비 중입니다`;
    $('#pinLayer').innerHTML = '';
    $('#glPlan').style.opacity = '.18';
    renderDrawer(f);
    say(`${FLOOR_LABEL(f)} ${SEG_KO[s.seg]} ${s.count}실`);
    return;
  }
  $('#glPlan').style.opacity = '1';

  const cur = types.find((t) => t.ty === state.type) || types[0];
  state.type = cur.ty;
  planSub.textContent = summaryLine(f, cur, total);
  renderTypebar(types);
  updateModel(cur.key);
  if (flat) applyFlatView();
  renderDrawer(f);
  if (!drawer.classList.contains('on') && !isPhone()) drawer.classList.add('on');
  if (pendingSpace) { const sp = pendingSpace; pendingSpace = null; setTimeout(() => openInterior(sp), 650); }
  say(`${FLOOR_LABEL(f)} ${SEG_KO[s.seg]} ${s.count}실`);
}

function summaryLine(f, t, total) {
  const ty = N.types[t.ty] || {};
  const area = ty.exMin === ty.exMax ? `${ty.exMin.toFixed(2)}㎡` : `${ty.exMin.toFixed(2)} – ${ty.exMax.toFixed(2)}㎡`;
  const theme = ty.theme && ty.theme[0] && ty.theme[0] !== '-' ? ` · ${ty.theme[0]} 테마` : '';
  return `${t.ty} 타입 ${t.n}실 · 전용 ${area}${theme} · 이 층 ${eokShort(total)}`;
}

function renderTypebar(types) {
  typebar.innerHTML = types.map((t) => `
    <button role="tab" data-ty="${t.ty}" data-key="${t.key}" aria-selected="${t.ty === state.type}">
      <b>${t.ty}</b><span>${t.n}실</span>
    </button>`).join('');
  $$('#typebar button').forEach((b) => b.classList.toggle('on', b.dataset.ty === state.type));
}

typebar.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  state.type = b.dataset.ty;
  $$('#typebar button').forEach((x) => {
    const on = x === b;
    x.classList.toggle('on', on);
    x.setAttribute('aria-selected', String(on));
  });
  const t = typesOfFloor(state.floor).find((x) => x.ty === state.type);
  planSub.textContent = summaryLine(state.floor, t, (byFloor.get(state.floor) || []).reduce((a, u) => a + u.p, 0));
  updateModel(b.dataset.key);
  // keep the drawer unit in step with the type being viewed
  const first = (byFloor.get(state.floor) || []).find((u) => u.ty === state.type);
  if (first) selectUnit(first, { scroll: false });
  say(`${state.type} 타입 평면`);
});

function makePlate() {
  const p = createPlate($('#glPlan'), {
    plans, pinLayer: $('#pinLayer'), base: './assets/iso/',
    onPin: (id) => openInterior(id)
  });
  return p;
}

function updateModel(key) {
  if (!plate) { plate = makePlate(); }
  inUseKey = key;
  plate.setModel(key, pinsFor(key));
  plate.setLevel(state.level);
  if (state.step === 2) plate.start();
}

let flat = false;
const planSheet = $('#planSheet'), planSheetImg = $('#planSheetImg'), planSheetCap = $('#planSheetCap');

function sheetFor() {
  const entry = plans && plans[inUseKey];
  if (!entry) return;
  const lv = state.level === 'loft' && entry.loft ? 'loft' : 'f1';
  if (!entry[lv]) return;
  planSheetImg.src = `./assets/iso/${entry[lv].img}`;
  planSheetCap.textContent = `${state.type} 타입 · ${lv === 'loft' ? '다락 층' : '1층'} · 정본 도면`;
}

function applyFlatView() {
  planSheet.classList.toggle('on', flat);
  planSheet.setAttribute('aria-hidden', flat ? 'false' : 'true');
  $('#glPlan').style.opacity = flat ? '.12' : '1';
  $('#pinLayer').style.opacity = flat ? '0' : '1';
  $('#flatBtn').textContent = flat ? '모형으로 보기' : '도면으로 보기';
  if (flat) sheetFor();
}

$('#flatBtn').addEventListener('click', () => {
  flat = !flat;
  applyFlatView();
  say(flat ? '정본 도면으로 보기' : '3D 모형으로 보기');
});

$('#planBack').addEventListener('click', () => { setStep(1); setMode('tower'); });
$$('.seg-toggle button').forEach((b) => {
  b.addEventListener('click', () => {
    state.level = b.dataset.level;
    $$('.seg-toggle button').forEach((x) => x.classList.toggle('on', x === b));
    if (plate) plate.setLevel(state.level);
    if (flat) sheetFor();
    say(state.level === 'loft' ? '다락 층' : '1층');
  });
});

/* ============================================================== INTERIOR */
const intBgA = $('#intA'), intBgB = $('#intB');
let intFlip = false;
const intTitle = $('#intTitle'), intSub = $('#intSub'), intType = $('#intType'), intChips = $('#intChips');

function renderChips() {
  intChips.innerHTML = SPACES.map((s) => `
    <button role="tab" data-sp="${s.id}" aria-selected="${s.id === state.space}">
      ${s.label}<span>${s.en}</span></button>`).join('');
  $$('#intChips button').forEach((b) => b.classList.toggle('on', b.dataset.sp === state.space));
}
intChips.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  showSpace(b.dataset.sp);
});

function showSpace(id) {
  const s = SPACES.find((x) => x.id === id) || SPACES[0];
  state.space = s.id;
  const fill = intFlip ? intBgA : intBgB;
  const clear = intFlip ? intBgB : intBgA;
  fill.style.backgroundImage = `url("${s.img}")`;
  fill.classList.add('on');
  clear.classList.remove('on');
  intFlip = !intFlip;
  intTitle.textContent = s.label;
  intSub.innerHTML = `${s.sub} · <span id="intType">${(state.unit && state.unit.ty) || state.type} TYPE${state.unit ? ` · ${state.unit.u}호` : ''}</span>`;
  renderChips();
  say(`${s.label} 내부`);
}

function openInterior(spaceId) {
  if (!state.unit) {
    const first = (byFloor.get(state.floor) || [])[0];
    if (first) selectUnit(first, { scroll: false });
  }
  setStep(3);
  showSpace(spaceId || state.space);
  if (isPhone()) { drawer.classList.add('on'); drawer.classList.remove('expanded'); scrim.hidden = true; }
}

$('#intBack').addEventListener('click', () => setStep(2));

/* ================================================================ DRAWER */
const uNo = $('#uNo'), uTy = $('#uTy'), uPrice = $('#uPrice'), uEx = $('#uEx'), uCt = $('#uCt'),
  uTh = $('#uTh'), uSt = $('#uSt'), uIdx = $('#uIdx'), uMail = $('#uMail'),
  uList = $('#uList'), dwK = $('#dwK'), dwTitle = $('#dwTitle'), dwCount = $('#dwCount'),
  dwUnit = $('#dwUnit');

function renderDrawer(f) {
  const arr = byFloor.get(String(f)) || [];
  const seg = arr[0] ? arr[0].seg : 'Residential';
  dwK.textContent = `${FLOOR_LABEL(f)} · ${SEG_EN[seg]}`;
  dwTitle.childNodes[0].nodeValue = FLOOR_LABEL(f) + ' ';
  dwCount.textContent = `${arr.length}실`;
  uList.innerHTML = arr.map((u) => `
    <button role="listitem" data-u="${u.u}">
      <span class="no">${u.u}</span>
      <span class="ty">${u.ty === 'Retail' ? 'SHOP' : u.ty === 'Office' ? 'OFFICE' : `${u.ty} TYPE`}</span>
      <span class="ar">${eokShort(u.p)}</span>
    </button>`).join('');
  $$('#uList button').forEach((b) => b.addEventListener('click', () => {
    const u = arr.find((x) => x.u === b.dataset.u);
    if (u) {
      selectUnit(u, { scroll: false });
      const key = planKeyOf(u);
      if (key && key !== plansKeyInUse()) {
        state.type = u.ty;
        renderTypebar(typesOfFloor(state.floor));
        planSub.textContent = summaryLine(state.floor, typesOfFloor(state.floor).find((t) => t.ty === u.ty), (byFloor.get(state.floor) || []).reduce((a, x) => a + x.p, 0));
        updateModel(key);
      }
      if (state.step === 2 && isPhone()) drawer.classList.add('expanded');
    }
  }));
  const keep = arr.find((u) => u.u === (state.unit && state.unit.u));
  const same = arr.find((u) => u.ty === state.type);
  if (arr.length) selectUnit(keep && keep.ty === state.type ? keep : (same || arr[0]), { scroll: false });
}

let inUseKey = null;
function plansKeyInUse() { return inUseKey; }

function selectUnit(u, { scroll = true } = {}) {
  state.unit = u;
  const arr = byFloor.get(String(u.f)) || [];
  const i = arr.indexOf(u);
  uNo.textContent = u.u;
  uTy.textContent = u.ty === 'Retail' ? 'SHOP' : u.ty === 'Office' ? 'OFFICE' : `${u.ty} TYPE`;
  uPrice.textContent = eokShort(u.p);
  uEx.textContent = `${u.ex.toFixed(2)}㎡ (${pyeong(u.ex)}평)`;
  uCt.textContent = `${u.ct.toFixed(2)}㎡ (${pyeong(u.ct)}평)`;
  uTh.textContent = u.th && u.th !== '-' ? `${u.ty} · ${u.th}` : u.ty;
  uSt.textContent = u.st === 'lease' ? '임대 운영 중' : u.st === 'rented' ? '임대 중' : '매각 가능';
  uIdx.textContent = `${i + 1} / ${arr.length}`;
  $$('#uList button').forEach((b) => b.classList.toggle('on', b.dataset.u === u.u));
  uMail.href = mailto(u);
  if (state.step === 3) {
    const sp = SPACES.find((s) => s.id === state.space) || SPACES[0];
    intSub.innerHTML = `${sp.sub} · <span id="intType">${u.ty} TYPE · ${u.u}호</span>`;
  }
  $$('#steps button').forEach((b) => { if (Number(b.dataset.step) === 3) b.disabled = false; });
  if (scroll && !isPhone()) {
    const row = $(`#uList button[data-u="${u.u}"]`);
    if (row) row.scrollIntoView({ block: 'nearest' });
  }
}

function mailto(u) {
  const subject = `[마포 뉴매드] ${u.u}호 ${u.ty} 타입 자료 요청`;
  const body = `마포 뉴매드 ${u.u}호(${FLOOR_LABEL(u.f)} · ${SEG_KO[u.seg]} · ${u.ty} 타입) 자료를 요청드립니다.\n\n`
    + `- 전용면적: ${u.ex.toFixed(2)}㎡\n- 계약면적: ${u.ct.toFixed(2)}㎡\n\n연락처:\n희망 상담 일정:\n\n감사합니다.`;
  return `mailto:${N.facts.mail}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

const stepUnit = (dir) => {
  const arr = byFloor.get(String(state.floor)) || [];
  if (!arr.length) return;
  const i = arr.indexOf(state.unit);
  const n = (i + dir + arr.length) % arr.length;
  selectUnit(arr[n]);
};
$('#uPrev').addEventListener('click', () => stepUnit(-1));
$('#uNext').addEventListener('click', () => stepUnit(1));

/* drawer open / close */
$('#drawerGrip').addEventListener('click', () => {
  if (isPhone()) {
    const open = drawer.classList.toggle('expanded');
    scrim.hidden = !open;
  } else {
    drawer.classList.toggle('on');
  }
});
$('#dwClose').addEventListener('click', () => {
  drawer.classList.remove('expanded');
  drawer.classList.remove('on');
  scrim.hidden = true;
});
scrim.addEventListener('click', () => { drawer.classList.remove('expanded'); scrim.hidden = true; });

/* ================================================================ CHROME */
$$('#steps button').forEach((b) => b.addEventListener('click', () => {
  const n = Number(b.dataset.step);
  if (n === 1) { setStep(1); setMode('tower'); }
  if (n === 2 && state.floor) { if (!plate) enterPlan(); else setStep(2); }
  if (n === 3 && state.unit) openInterior(state.space);
}));

/* floor stepping inside the section view */
function stepFloor(dir) {
  const i = FLOOR_ORDER.indexOf(String(state.floor));
  const n = Math.min(FLOOR_ORDER.length - 1, Math.max(0, i + dir));
  if (n === i) return;
  state.floor = FLOOR_ORDER[n];
  state.unit = null;
  enterPlan();
}
$('#floorUp').addEventListener('click', () => stepFloor(-1));
$('#floorDown').addEventListener('click', () => stepFloor(1));

addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (drawer.classList.contains('expanded')) { drawer.classList.remove('expanded'); scrim.hidden = true; return; }
    if (state.step === 3) setStep(2);
    else if (state.step === 2) setStep(1);
  }
  if (state.step === 3 && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
    stepUnit(e.key === 'ArrowRight' ? 1 : -1);
  }
});

addEventListener('resize', () => {
  if (plate) plate.resize();
  if (state.step === 1) { if (plate) plate.stop(); if (ext) ext.start(); }
  if (state.step === 2) { if (ext) ext.stop(); if (plate) plate.start(); }
  if (!isPhone() && state.step !== 1) drawer.classList.add('on');
});

/* mood (day / dusk / night) */
const MOODS = [0, 0.5, 1];
let moodIdx = 1;
$('#moodBtn').addEventListener('click', () => {
  moodIdx = (moodIdx + 1) % MOODS.length;
  if (ext) ext.setMood(MOODS[moodIdx]);
  $$('#moodBtn span').forEach((s, i) => s.classList.toggle('on', i === moodIdx));
  say(['낮', '황혼', '야간'][moodIdx]);
});

/* ================================================================== BOOT */
async function boot() {
  /* the massing drawings load in parallel so the 3D stage can appear at once */
  const plansPromise = fetch('./assets/iso/plans.json?v=47').then((r) => r.json()).catch((err) => {
    console.error('plans.json load failed', err);
    return {};
  });

  try {
    ext = createScene($('#glExt'), {
      onFloor: (type, f) => {
        if (state.mode === 'city') { setMode('tower'); return; }
        if (isPhone()) openTap(f); else goPlan(f);
      },
      onHover: (f, x, y) => hoverFloor(f, x, y)
    });
    ext.start();
  } catch (err) {
    console.error('WebGL init failed', err);
    $('#glExt').style.display = 'none';
    stages[1].style.background = 'url(../assets/img/aerial.jpg) center/cover no-repeat';
  }

  setStep(1);
  setMode('city');
  say('마포 뉴매드 · 입지 뷰');

  plans = await plansPromise;

  // deep link: #u=1201 / #f=12 / #t=A
  const h = new URLSearchParams(location.hash.replace(/^#/, ''));
  if (h.get('f') || h.get('u')) {
    const u = h.get('u') ? N.units.find((x) => x.u === h.get('u')) : null;
    const f = u ? u.f : h.get('f');
    if (byFloor.get(String(f))) {
      state.floor = String(f);
      if (u) state.type = u.ty;
      setTimeout(() => { goPlan(f); if (u) setTimeout(() => selectUnit(u, { scroll: false }), 900); }, 500);
    }
  }

  // deep link: #space=terrace
  if (h.get('space')) pendingSpace = h.get('space');

  say('마포 뉴매드 인터랙티브 쇼케이스');
}

boot();
