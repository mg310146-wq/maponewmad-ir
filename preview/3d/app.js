/* Mapo Newmad — 3D preview UI */
import { createScene, floorBase, floorTop, floorCenter } from './scene.js';

const N = window.NM;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

/* --------------------------------------------------------------- helpers */
const SEG_KO = { Residential: '주거', 'Co-living': '코리빙', Retail: '상가', Office: '업무' };
const SEG_EN = { Residential: 'RESIDENCE', 'Co-living': 'CO-LIVING', Retail: 'RETAIL', Office: 'OFFICE' };
const SEG_COLOR = { Residential: '#e6e2d9', 'Co-living': '#b08d62', Retail: '#8fa6a2', Office: '#7b8794' };
const F_LABEL = (f) => (f === 'B1' || f === 'B2' ? f : `${f}F`);
const won = (v) => N.wonShort(v);

const byFloor = new Map();
for (const u of N.units) {
  if (!byFloor.has(u.f)) byFloor.set(u.f, []);
  byFloor.get(u.f).push(u);
}
for (const arr of byFloor.values()) {
  arr.sort((a, b) => a.u.localeCompare(b.u, 'en', { numeric: true }));
}
const segOfFloor = (f) => {
  const arr = byFloor.get(f);
  return arr && arr.length ? arr[0].seg : null;
};

/* ----------------------------------------------------------------- videos */
(function heroVideo() {
  const a = $('#vidA'), b = $('#vidB');
  if (!a || !b) return;
  let active = a, standby = b;
  a.play().catch(() => {});
  setInterval(() => {
    if (!active.duration || active.paused) return;
    if (active.currentTime > active.duration - 1.25) {
      try { standby.currentTime = 0.05; } catch (e) { /* not ready */ }
      standby.play().catch(() => {});
      standby.classList.remove('b');
      active.classList.add('b');
      const t = active; active = standby; standby = t;
    }
  }, 90);
  // pause the hero videos when it is off-screen (battery / decode cost)
  const io = new IntersectionObserver((es) => {
    for (const e of es) {
      if (e.isIntersecting) active.play().catch(() => {});
      else { a.pause(); b.pause(); }
    }
  }, { threshold: 0.08 });
  io.observe($('.hero'));
})();

/* ------------------------------------------------------------------ topbar */
const topBar = $('#top');
addEventListener('scroll', () => {
  topBar.classList.toggle('solid', scrollY > innerHeight * 0.7);
}, { passive: true });

/* ------------------------------------------------------------------- scene */
const canvas = $('#gl');
let scene = null;
try {
  scene = createScene(canvas, { onFloor: (type, f) => selectFloor(f) });
} catch (err) {
  console.error('WebGL init failed', err && err.stack ? err.stack : err);
  const tw = $('.tower');
  tw.style.background = 'url(../assets/img/aerial.jpg) center/cover no-repeat';
  canvas.style.display = 'none';
}

if (scene) {
  const io = new IntersectionObserver((es) => {
    for (const e of es) {
      if (e.isIntersecting) scene.start(); else scene.stop();
    }
  }, { threshold: 0.06 });
  io.observe($('#tower'));
}

/* -------------------------------------------------------------------- rail */
const rail = $('#rail');
const RAIL_FLOORS = [];
for (let n = 20; n >= 3; n -= 1) RAIL_FLOORS.push(String(n));
RAIL_FLOORS.push('2', '1', 'B1', 'B2');

rail.innerHTML = RAIL_FLOORS.map((f) => {
  const seg = segOfFloor(f);
  const cls = seg ? 'fl' : 'fl empty';
  const label = f === 'B1' || f === 'B2' ? f : `${f}F`;
  const tag = seg ? `<i></i><span>${SEG_KO[seg]}</span>` : '<i></i><span>—</span>';
  return `<button class="${cls}" data-f="${f}" ${seg ? '' : 'tabindex="-1" aria-disabled="true"'}>
    <b>${label}</b>${tag}</button>`;
}).join('');

rail.addEventListener('click', (e) => {
  const b = e.target.closest('.fl');
  if (!b || b.classList.contains('empty')) return;
  selectFloor(b.dataset.f);
});

/* ------------------------------------------------------------- panel render */
const pFloor = $('#pFloor'), pSeg = $('#pSeg'), pSub = $('#pSub');
const pLegend = $('#pLegend'), pUnits = $('#pUnits'), pHint = $('#pHint');

let current = null;

function renderDefault() {
  pFloor.textContent = '—';
  pSeg.textContent = 'SELECT';
  pSub.textContent = '층을 누르면 그 층의 분양 호실이 열립니다. 타워를 드래그하면 360도로 돌릴 수 있습니다.';
  pLegend.style.display = '';
  pUnits.innerHTML = '';
  pHint.innerHTML = 'DRAG 회전 · WHEEL 확대 · TAP 층 선택<br>합계 145실 · 1,711.3억';
}

function selectFloor(raw) {
  const f = String(raw);
  const arr = byFloor.get(f);
  if (!arr || !arr.length) return;
  current = f;
  if (scene) scene.focusFloor(f);

  $$('.fl').forEach((el) => el.classList.toggle('on', el.dataset.f === String(f)));

  const seg = arr[0].seg;
  const floors = [...new Set(arr.map((u) => u.f))];
  const isRetail = seg === 'Retail';
  const isOffice = seg === 'Office';

  pFloor.innerHTML = `${F_LABEL(f)}<small>${arr.length}</small>`;
  pSeg.textContent = SEG_EN[seg];
  pLegend.style.display = 'none';

  let sub;
  if (isRetail) sub = `${f === 'B1' ? '지하 1층' : '1층'} 상가 · 전용 ${Math.min(...arr.map((u) => u.ex)).toFixed(1)}–${Math.max(...arr.map((u) => u.ex)).toFixed(1)}㎡`;
  else if (isOffice) sub = '지하 2층 업무시설 · 전용 55.5–137.5㎡';
  else if (seg === 'Co-living') sub = '코리빙 · 전용 25.8–76.0㎡';
  else sub = '복층 주거 · 거실 3.92m + 다락 1.10m';

  pSub.textContent = sub;

  pUnits.innerHTML = `
    <div class="cnt"><b>분양 가능 ${arr.length}실</b><span>${seg === 'Residential' ? 'DUPLEX' : SEG_EN[seg]}</span></div>
    <div class="ulist" role="list">
      ${arr.map((u) => `
        <button class="urow" role="listitem" data-u="${u.u}">
          <span class="no">${u.u}</span>
          <span class="ty">${u.ty === 'Retail' || u.ty === 'Office' ? (u.ty === 'Retail' ? 'SHOP' : 'OFFICE') : `${u.ty} TYPE`}</span>
          <span class="ar2">${u.ex.toFixed(1)}㎡</span>
          <span class="pr">${won(u.p)}</span>
        </button>`).join('')}
    </div>`;
  pHint.innerHTML = `${F_LABEL(f)} · ${SEG_KO[seg]} · ${arr.length}실<br>호실을 누르면 평면도와 분양가가 열립니다.`;

  pUnits.scrollTop = 0;

  // on phones the panel sits under the canvas — bring the opened floor into view
  if (matchMedia('(max-width: 860px)').matches) {
    const panel = document.getElementById('panel');
    if (panel) {
      const y = panel.getBoundingClientRect().top + window.scrollY - 66;
      window.scrollTo({ top: y, behavior: 'smooth' });
    }
  }
}

pUnits.addEventListener('click', (e) => {
  const b = e.target.closest('.urow');
  if (!b) return;
  openSheet(b.dataset.u);
});

$('#pReset').addEventListener('click', () => {
  current = null;
  $$('.fl').forEach((el) => el.classList.remove('on'));
  if (scene) scene.resetView();
  renderDefault();
});
renderDefault();

/* ------------------------------------------------------------------- mood */
const mood = $('#mood');
const moodLabels = $$('.mood span');
let moodRaf = 0;
mood.addEventListener('input', () => {
  const t = Number(mood.value) / 100;
  if (scene) scene.setMood(t);
  const idx = t < 0.25 ? 0 : t < 0.75 ? 1 : 2;
  moodLabels.forEach((s, i) => s.classList.toggle('on', i === idx));
  cancelAnimationFrame(moodRaf);
  moodRaf = requestAnimationFrame(() => {});
});

/* ------------------------------------------------------------------- sheet */
const sheet = $('#sheet');
const sheetPlan = $('#sheetPlan');
const sK = $('#sK'), sNo = $('#sNo'), sTy = $('#sTy'), sSub = $('#sSub'), sDl = $('#sDl'), sMail = $('#sMail');
let sheetUnit = null;
let sheetList = [];

function openSheet(uid) {
  const u = N.units.find((x) => x.u === uid);
  if (!u) return;
  sheetUnit = u;
  sheetList = (byFloor.get(u.f) || []).map((x) => x.u);
  const seg = u.seg;

  sK.textContent = `${SEG_EN[seg]} · ${F_LABEL(u.f)}`;
  sNo.childNodes[0].nodeValue = u.u;
  sTy.textContent = seg === 'Retail' ? 'SHOP' : seg === 'Office' ? 'OFFICE' : `${u.ty} TYPE`;
  sSub.textContent = seg === 'Residential'
    ? `마포 뉴매드 복층 주거 · ${u.th} 테마`
    : seg === 'Co-living' ? `마포 뉴매드 코리빙 · ${u.th} 테마` : `마포 뉴매드 ${SEG_KO[seg]}`;

  const plan = u.plan && N.plans[u.plan];
  sheetPlan.innerHTML = plan
    ? `<img src="${plan}" alt="${u.u}호 ${u.ty} 타입 평면도" loading="eager">`
    : '<div class="ph-empty">평면도 준비 중</div>';

  const ppp = u.p / (u.ct / 3.305785);
  const rows = [
    ['전용면적', `${u.ex.toFixed(2)}㎡ <span style="color:var(--dim);font-size:11px">(${(u.ex / 3.305785).toFixed(1)}평)</span>`],
    ['계약면적', `${u.ct.toFixed(2)}㎡ <span style="color:var(--dim);font-size:11px">(${(u.ct / 3.305785).toFixed(1)}평)</span>`],
    ['분양가', won(u.p)],
    ['계약면적 평당', `${Math.round(ppp / 1e4).toLocaleString('ko-KR')}만원`],
    ['층', F_LABEL(u.f)],
    ['상태', u.st === 'lease' ? '임대 운영 중' : u.st === 'rented' ? '임대 중' : '분양 가능']
  ];
  sDl.innerHTML = rows.map(([k, v], i) =>
    `<div><dt>${k}</dt><dd class="${i === 2 ? 'big' : ''}">${v}</dd></div>`).join('');

  sMail.href = `mailto:ir@maponewmad.com?subject=${encodeURIComponent(`[마포 뉴매드] ${u.u}호 분양 문의`)}&body=${encodeURIComponent(`안녕하십니까.\n마포 뉴매드 ${u.u}호(${u.ty} 타입, 전용 ${u.ex.toFixed(2)}㎡) 자료를 요청드립니다.\n\n감사합니다.`)}`;

  sheet.classList.add('on');
  document.body.style.overflow = 'hidden';
}

function stepSheet(dir) {
  if (!sheetList.length || !sheetUnit) return;
  const i = sheetList.indexOf(sheetUnit.u);
  const n = (i + dir + sheetList.length) % sheetList.length;
  openSheet(sheetList[n]);
}

function closeSheet() {
  sheet.classList.remove('on');
  document.body.style.overflow = '';
}
$('#sheetClose').addEventListener('click', closeSheet);
$('#sPrev').addEventListener('click', () => stepSheet(-1));
$('#sNext').addEventListener('click', () => stepSheet(1));
sheet.addEventListener('click', (e) => { if (e.target === sheet) closeSheet(); });
addEventListener('keydown', (e) => {
  if (!sheet.classList.contains('on')) return;
  if (e.key === 'Escape') closeSheet();
  if (e.key === 'ArrowRight') stepSheet(1);
  if (e.key === 'ArrowLeft') stepSheet(-1);
});

/* ------------------------------------------------------------------ labels */
const labelEls = $$('.lbl').map((el) => ({
  el, pt: {
    river: [10, 8, -300],
    road: [72, 5, 40],
    station: [-33, 11, 26]
  }[el.dataset.pt]
}));

function labelLoop() {
  requestAnimationFrame(labelLoop);
  if (!scene || !labelEls.length) return;
  if (matchMedia('(max-width: 860px)').matches) return;
  const rect = $('#tower').getBoundingClientRect();
  if (rect.bottom < 0 || rect.top > innerHeight) return;
  for (const { el, pt } of labelEls) {
    const p = scene.project(pt[0], pt[1], pt[2]);
    const x = p.x * 100, y = p.y * 100;
    const visible = p.z < 1 && x > -5 && x < 105 && y > 0 && y < 100;
    el.style.left = `${x}%`;
    el.style.top = `${y}%`;
    el.style.opacity = visible ? '' : '0';
  }
}
labelLoop();

/* ------------------------------------------------------------ deep links */
// #f=12 / #u=1201
const hash = new URLSearchParams(location.hash.replace(/^#/, ''));
if (hash.get('f')) setTimeout(() => selectFloor(hash.get('f')), 900);
if (hash.get('u')) setTimeout(() => openSheet(hash.get('u')), 1000);
