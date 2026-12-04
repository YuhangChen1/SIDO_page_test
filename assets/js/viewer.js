/* SIDO-Syn interactive viewer: load a web-simplified scene (GLB with per-node extras instance_id / semantic_class / room),
   recolour by instance or category, drop the objects in one by one, pull the scene apart, click to inspect. */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const $ = (s) => document.querySelector(s);
const $$ = (s) => Array.from(document.querySelectorAll(s));
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmt = (n) => Math.round(n).toLocaleString('en-US');
const pretty = (s) => String(s).replace(/[_.]+/g, ' ').trim();
const STRUCT = /(^|_)(door|doors|window|wall|floor|ceiling|architecture|roof|stair|stairs|column|beam|railing|curtain_wall|light_linear|light_pendant|light_downlight|frame)($|_)/;
const CAT_PAL = ['#8d6cf5', '#f2a65a', '#3fb8a5', '#e06aa4', '#5f9cf0', '#d8b04a', '#ef7a5f', '#78b85a', '#62c3d6', '#c9a26a', '#b78ee8', '#9fd3c8', '#f08fb8', '#a9b8f0'];
const instColor = (k) => new THREE.Color().setHSL((k * 0.618) % 1, 0.72, 0.56);
const CUT = 1.5; // walls, doors and windows are cut away this far above the floor (like the paper's cut-away renders)

const S = window.SIDO_SYN;
const host = $('#v-main');
if (S && host) {
  const observer = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) return;
    observer.disconnect();
    init();
  }, { rootMargin: '240px' });
  observer.observe(host);
}

function init() {
  const canvas = $('#v-canvas');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setClearColor(0x000000, 0);
  renderer.localClippingEnabled = true;
  const cutPlane = new THREE.Plane(new THREE.Vector3(0, -1, 0), CUT);
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.92;
  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(renderer), 0.04).texture;
  scene.add(new THREE.HemisphereLight(0xf2ecff, 0x2a2140, 0.6));
  const sun = new THREE.DirectionalLight(0xffffff, 1.1);
  sun.position.set(0.6, 1, 0.35);
  scene.add(sun);
  const camera = new THREE.PerspectiveCamera(40, 1, 0.05, 2000);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.maxPolarAngle = Math.PI * 0.495;
  controls.autoRotateSpeed = 0.6;

  const draco = new DRACOLoader(new THREE.LoadingManager().setURLModifier(window.sidoAsset));
  draco.setDecoderPath('lib/three/examples/jsm/libs/draco/gltf/');
  const loader = new GLTFLoader();
  loader.setDRACOLoader(draco);

  const ui = {
    side: $('#v-side'), info: $('#v-info'), legend: $('#v-legend'), sel: $('#v-sel'), tip: $('#v-tip'),
    loading: $('#v-loading'), loadText: $('#v-load-text'), explode: $('#v-explode'), arch: $('#v-arch'), rot: $('#v-rot'),
  };
  const dimMat = new THREE.MeshBasicMaterial({ color: 0x8a78c8, transparent: true, opacity: 0.07, depthWrite: false });
  const dimCut = dimMat.clone();
  dimCut.clippingPlanes = [cutPlane];
  const withCut = (m) => { const c = m.clone(); c.clippingPlanes = [cutPlane]; c.side = THREE.DoubleSide; return c; };
  const selBox = new THREE.Box3Helper(new THREE.Box3(), 0xffffff);
  selBox.visible = false;
  scene.add(selBox);

  let cur = null; // current scene state
  let mode = 'app';
  let catHi = null;
  let selected = null;
  let anim = null;
  let needs = true;
  const cache = new Map();

  /* ---------- scene list ---------- */
  S.viewer.forEach((v) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'v-card'; b.dataset.id = v.id;
    const th = v.thumb ? `style="background-image:url('${window.sidoAsset(v.thumb)}')"` : '';
    b.innerHTML = `<span class="th" ${th}></span><span><b>${esc(v.cat)}</b><span>${v.id} · ${fmt(v.area)} m²</span><span>${fmt(v.n)} objects · ${v.mb} MB</span></span>`;
    b.addEventListener('click', () => load(v));
    ui.side.appendChild(b);
  });

  /* ---------- loading + indexing ---------- */
  async function load(v) {
    if (cur && cur.v.id === v.id) return;
    $$('.v-card').forEach((b) => b.classList.toggle('on', b.dataset.id === v.id));
    ui.loading.hidden = false;
    ui.loadText.textContent = `Loading ${v.id} (${v.mb} MB)…`;
    let gltf = cache.get(v.id);
    if (!gltf) {
      try {
        gltf = await loader.loadAsync(window.sidoAsset(v.file), (e) => { if (e.total) ui.loadText.textContent = `Loading ${v.id} · ${Math.round((e.loaded / e.total) * 100)}%`; });
      } catch (err) {
        ui.loadText.textContent = 'Could not load this scene (serve the page over http, not file://).';
        return;
      }
      cache.set(v.id, gltf);
    }
    if (cur) scene.remove(cur.root);
    anim = null;
    cur = index(v, gltf.scene);
    cutPlane.constant = cur.floorY + CUT;
    scene.add(cur.root);
    ui.loading.hidden = true;
    catHi = null; deselect();
    ui.explode.value = 0;
    setExplode(0);
    ui.arch.checked = true;
    setArch(true);
    applyColors();
    fit();
    renderInfo();
    renderLegend();
    drop();
  }

  function index(v, root) {
    root.traverse((o) => {
      if (o.isMesh) { if (!o.userData._orig) o.userData._orig = o.material; o.material = o.userData._orig; }
      if (o.userData._base) o.position.copy(o.userData._base); else o.userData._base = o.position.clone();
      o.visible = true;
    });
    root.updateMatrixWorld(true);
    const inst = [];
    const instOf = new Map();
    root.traverse((o) => {
      if (o.userData && o.userData.instance_id !== undefined && !instOf.has(o)) {
        let p = o.parent; let nested = false;
        while (p) { if (p.userData && p.userData.instance_id !== undefined) { nested = true; break; } p = p.parent; }
        if (nested) return;
        let sem = o.userData.semantic_class;
        if (!sem) o.traverse((c) => { if (!sem && c.userData && c.userData.semantic_class) sem = c.userData.semantic_class; });
        if (!sem) sem = String(o.userData.instance_id).split('.')[0];
        const it = { obj: o, id: String(o.userData.instance_id), cat: sem, room: o.userData.room || '', meshes: [], k: 0 };
        o.traverse((c) => { if (c.isMesh) { it.meshes.push(c); instOf.set(c, it); } });
        instOf.set(o, it);
        if (it.meshes.length) inst.push(it);
      }
    });
    // instance extent; flat context geometry (yards, aprons, ground plates) reaching far beyond it is hidden
    const ib = new THREE.Box3();
    inst.forEach((it) => ib.expandByObject(it.obj));
    const reach = ib.clone().expandByVector(new THREE.Vector3(3, 50, 3));
    const arch = [];
    const all = ib.clone();
    root.traverse((o) => {
      if (!o.isMesh || instOf.has(o)) return;
      const b = new THREE.Box3().setFromObject(o);
      const sz = b.getSize(new THREE.Vector3());
      if (!reach.containsBox(b) && (sz.y < 0.8 || Math.min(sz.x, sz.z) < 0.4)) { o.visible = false; return; }
      arch.push(o);
      all.union(b);
    });
    const floorY = all.min.y;
    const ctr = all.getCenter(new THREE.Vector3());
    // categories (fixed colour order by frequency)
    const counts = {};
    inst.forEach((it) => { counts[it.cat] = (counts[it.cat] || 0) + 1; });
    const cats = Object.entries(counts).sort((a, b) => b[1] - a[1]);
    const catCol = {};
    cats.forEach(([c], i) => { catCol[c] = new THREE.Color(i < CAT_PAL.length ? CAT_PAL[i] : '#9c94b8'); });
    inst.sort((a, b) => (a.obj.name < b.obj.name ? -1 : 1));
    const tmp = new THREE.Vector3();
    inst.forEach((it, k) => {
      it.k = k + 1;
      it.box = new THREE.Box3().setFromObject(it.obj);
      it.size = it.box.getSize(new THREE.Vector3());
      it.c = it.box.getCenter(new THREE.Vector3());
      it.base = it.obj.userData._base.clone();
      it.struct = STRUCT.test(it.cat) || it.size.x * it.size.z > 9;
      const worldBase = it.obj.getWorldPosition(new THREE.Vector3());
      const toLocal = (off) => (it.obj.parent ? it.obj.parent.worldToLocal(tmp.copy(worldBase).add(off)).clone().sub(it.base) : off.clone());
      const above = Math.max(0, it.box.min.y - floorY);
      const rad = new THREE.Vector3(it.c.x - ctr.x, 0, it.c.z - ctr.z);
      it.explodeOff = it.struct ? new THREE.Vector3() : toLocal(rad.multiplyScalar(0.35).add(new THREE.Vector3(0, 0.9 + 2.6 * above, 0)));
      it.upUnit = toLocal(new THREE.Vector3(0, 1, 0));
      it.matApp = it.meshes.map((m) => (it.struct ? withCut(m.userData._orig) : m.userData._orig));
      it.matInst = new THREE.MeshStandardMaterial({ color: instColor(it.k), roughness: 0.6, metalness: 0 });
      it.matCat = new THREE.MeshStandardMaterial({ color: catCol[it.cat], roughness: 0.6, metalness: 0 });
      if (it.struct) { it.matInst = withCut(it.matInst); it.matCat = withCut(it.matCat); }
      it.above = above;
    });
    arch.forEach((m) => { m.userData._app = withCut(m.userData._orig); });
    const archMat = withCut(new THREE.MeshStandardMaterial({ color: 0xb4adc6, roughness: 0.9 }));
    return { v, root, inst, instOf, arch, archMat, all, floorY, ctr, cats, catCol };
  }

  /* ---------- appearance ---------- */
  function applyColors() {
    if (!cur) return;
    cur.inst.forEach((it) => {
      const dim = catHi && it.cat !== catHi;
      it.meshes.forEach((m, i) => {
        m.material = dim ? (it.struct ? dimCut : dimMat) : mode === 'inst' ? it.matInst : mode === 'cat' ? it.matCat : it.matApp[i];
      });
    });
    cur.arch.forEach((m) => { m.material = catHi ? dimCut : mode === 'app' ? m.userData._app : cur.archMat; });
    ui.legend.hidden = mode !== 'cat';
    needs = true;
  }
  $$('#v-color button').forEach((b) => b.addEventListener('click', () => {
    mode = b.dataset.c;
    $$('#v-color button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    applyColors();
  }));
  function renderInfo() {
    const v = cur.v;
    ui.info.innerHTML = `<div class="t">${esc(v.cat)} · ${v.id}</div><div class="s">${fmt(v.area)} m² · ${fmt(v.n)} objects · ${v.regions} regions (full scene)</div>
      <div class="chips"><span class="chip"><b>${fmt(cur.inst.length)}</b> instances shown</span><span class="chip"><b>${cur.cats.length}</b> categories</span></div>`;
  }
  function renderLegend() {
    const top = cur.cats.slice(0, 14);
    ui.legend.innerHTML = '<h6>Categories · click to isolate</h6>' + top.map(([c, n]) => `<button type="button" data-c="${esc(c)}"><i style="background:#${cur.catCol[c].getHexString()}"></i>${esc(pretty(c))}<small>${n}</small></button>`).join('')
      + (cur.cats.length > top.length ? `<button type="button" disabled><i style="background:#9c94b8"></i>${cur.cats.length - top.length} more<small></small></button>` : '');
    $$('#v-legend button[data-c]').forEach((b) => b.addEventListener('click', () => {
      catHi = catHi === b.dataset.c ? null : b.dataset.c;
      $$('#v-legend button').forEach((x) => x.classList.toggle('on', x.dataset.c === catHi));
      applyColors();
    }));
  }

  /* ---------- camera ---------- */
  function fit(top = false) {
    const b = cur.all;
    const size = b.getSize(new THREE.Vector3());
    const c = b.getCenter(new THREE.Vector3());
    const r = Math.max(size.x, size.z) * 0.5;
    const d = r / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * (top ? 1.15 : 1.05);
    controls.target.set(c.x, cur.floorY + Math.min(1, size.y * 0.3), c.z);
    const dir = top ? new THREE.Vector3(0.001, 1, 0.001) : new THREE.Vector3(-0.62, 0.78, 0.82);
    camera.position.copy(controls.target).add(dir.normalize().multiplyScalar(d));
    camera.near = Math.max(0.05, d / 400); camera.far = d * 8;
    camera.updateProjectionMatrix();
    controls.update();
    needs = true;
  }
  $('#v-reset').addEventListener('click', () => { if (!cur) return; catHi = null; deselect(); ui.explode.value = 0; setExplode(0); ui.arch.checked = true; setArch(true); applyColors(); $$('#v-legend button').forEach((x) => x.classList.remove('on')); fit(); });
  $('#v-top').addEventListener('click', () => cur && fit(true));
  ui.rot.addEventListener('change', () => { controls.autoRotate = ui.rot.checked; });
  ui.arch.addEventListener('change', () => setArch(ui.arch.checked));
  function setArch(on) { if (!cur) return; cur.arch.forEach((m) => { m.visible = on; }); needs = true; }

  /* ---------- object-level motion ---------- */
  let explodeS = 0;
  function place(it, dropDy = 0) {
    it.obj.position.copy(it.base).addScaledVector(it.explodeOff, explodeS).addScaledVector(it.upUnit, dropDy);
  }
  function setExplode(s) {
    explodeS = s;
    if (cur) cur.inst.forEach((it) => place(it, anim ? anim.dy.get(it) || 0 : 0));
    updateSelBox();
    needs = true;
  }
  ui.explode.addEventListener('input', () => setExplode(+ui.explode.value));

  function drop() {
    if (!cur) return;
    const movers = cur.inst.filter((it) => !it.struct);
    const ax = new THREE.Vector3(1, 0, 0.35).normalize();
    const proj = movers.map((it) => it.c.dot(ax));
    const lo = Math.min(...proj); const hi = Math.max(...proj);
    const span = Math.max(1, hi - lo);
    const dur = Math.min(3.2, 1.2 + span / 12);
    const g = 9.0;
    const plan = new Map();
    movers.forEach((it, i) => {
      const h = it.above > 0.3 ? 0.9 : 1.6;
      const ts = ((proj[i] - lo) / span) * dur + (it.above > 0.3 ? 0.45 : 0) + Math.random() * 0.35;
      plan.set(it, { ts, h, tf: Math.sqrt((2 * h) / g) });
    });
    anim = { t0: performance.now(), plan, dy: new Map(), end: dur + 1.6, g };
    movers.forEach((it) => { it.obj.visible = false; });
    needs = true;
  }
  function stepDrop(now) {
    const t = (now - anim.t0) / 1000;
    for (const [it, p] of anim.plan) {
      if (t < p.ts) { it.obj.visible = false; continue; }
      it.obj.visible = true;
      const u = t - p.ts;
      let dy = 0;
      if (u < p.tf) dy = p.h - 0.5 * anim.g * u * u;
      else if (u < p.tf + 0.24) dy = 0.045 * p.h * Math.sin((Math.PI * (u - p.tf)) / 0.24);
      anim.dy.set(it, dy);
      place(it, dy);
    }
    if (t > anim.end) {
      for (const it of anim.plan.keys()) { it.obj.visible = true; place(it, 0); }
      anim = null;
    }
    updateSelBox();
  }
  $('#v-drop').addEventListener('click', drop);

  /* ---------- picking ---------- */
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  function pick(e) {
    if (!cur) return null;
    const r = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hits = ray.intersectObjects(cur.root.children, true);
    for (const h of hits) {
      if (!h.object.visible || h.object.material === dimMat || h.object.material === dimCut) continue;
      if (h.object.material.clippingPlanes && h.point.y > cutPlane.constant) continue;
      let o = h.object; let vis = true;
      while (o) { if (!o.visible) { vis = false; break; } o = o.parent; }
      if (!vis) continue;
      const it = cur.instOf.get(h.object);
      return it || 'arch';
    }
    return null;
  }
  function updateSelBox() {
    if (!selected) { selBox.visible = false; return; }
    selBox.box.setFromObject(selected.obj);
    selBox.visible = true;
  }
  function deselect() { selected = null; ui.sel.hidden = true; selBox.visible = false; needs = true; }
  function select(it) {
    selected = it;
    updateSelBox();
    const col = mode === 'cat' ? '#' + cur.catCol[it.cat].getHexString() : '#' + instColor(it.k).getHexString();
    const s = it.size;
    ui.sel.innerHTML = `<div class="k">category</div><div class="v"><i style="background:${col}"></i>${esc(pretty(it.cat))}</div>
      <div class="k">instance</div><div class="v">${esc(it.id)}</div>${it.room ? `<div class="k">room</div><div class="v">${esc(pretty(it.room))}</div>` : ''}
      <div class="k">bounding box (m)</div><div class="v">${s.x.toFixed(2)} × ${s.z.toFixed(2)} × ${s.y.toFixed(2)}</div>`;
    ui.sel.hidden = false;
    needs = true;
  }
  let down = null;
  canvas.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; });
  canvas.addEventListener('pointerup', (e) => {
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) return;
    const it = pick(e);
    if (it && it !== 'arch') select(it); else deselect();
  });
  let lastHover = 0;
  canvas.addEventListener('pointermove', (e) => {
    if (e.buttons || performance.now() - lastHover < 70) return;
    lastHover = performance.now();
    const it = pick(e);
    if (!it || it === 'arch') { ui.tip.hidden = true; canvas.style.cursor = ''; return; }
    canvas.style.cursor = 'pointer';
    const r = host.getBoundingClientRect();
    ui.tip.innerHTML = `<b>${esc(pretty(it.cat))}</b>${it.room ? `<small>${esc(pretty(it.room))}</small>` : ''}`;
    ui.tip.hidden = false;
    ui.tip.style.left = Math.min(r.width - ui.tip.offsetWidth - 6, e.clientX - r.left + 14) + 'px';
    ui.tip.style.top = Math.max(6, e.clientY - r.top - 42) + 'px';
  });
  canvas.addEventListener('pointerleave', () => { ui.tip.hidden = true; });
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape') deselect(); });

  /* ---------- loop ---------- */
  controls.addEventListener('change', () => { needs = true; });
  const resize = () => {
    const w = host.clientWidth; const h = host.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / Math.max(1, h);
    camera.updateProjectionMatrix();
    needs = true;
  };
  new ResizeObserver(resize).observe(host);
  resize();
  let visible = false;
  new IntersectionObserver((es) => es.forEach((e) => {
    visible = e.isIntersecting;
    if (visible && !cur) load(S.viewer[0]);
  }), { rootMargin: '300px' }).observe(host);
  const loop = (now) => {
    requestAnimationFrame(loop);
    if (!visible) return;
    if (anim) { stepDrop(now); needs = true; }
    if (controls.autoRotate) needs = true;
    controls.update();
    if (!needs) return;
    needs = false;
    renderer.render(scene, camera);
  };
  requestAnimationFrame(loop);
}
