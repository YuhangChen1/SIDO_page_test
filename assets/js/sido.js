/* SIDO project page: intro, navigation rail, hero video, chapters, charts, real-scene BEV explorer, galleries. */
(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const fmt = (n) => Math.round(n).toLocaleString('en-US');
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const NS = 'http://www.w3.org/2000/svg';
  const svgEl = (tag, attrs = {}) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); return e; };

  /* ---------------- video timeline (seconds in hero.mp4; written by _build/video/assemble.py) ---------------- */
  const CHAPTERS = [
    { t: 0.0, end: 6.0, kind: 'syn', title: 'A whole syn scene', d: 'Cut-away overview of a 2,000 m² industrial plant.' },
    { t: 6.0, end: 15.0, kind: 'real', title: 'Walk through a real scan', d: '3DGS of a captured meeting room.' },
    { t: 15.0, end: 17.0, kind: 'real', title: 'Real · instances drop in', d: 'Each box is one object of its Isaac Sim stage.' },
    { t: 19.0, end: 26.5, kind: 'syn', title: 'Walk through a syn scene', d: 'A furnished restaurant, rendered in Cycles.' },
    { t: 26.5, end: 31.5, kind: 'syn', title: 'Syn · objects fall in', d: 'Chairs, tables and tableware, one instance at a time.' },
    { t: 31.5, end: 34.0, kind: 'syn', title: 'Every object, separable', d: 'All instances in the hall, revealed at once.' },
  ];
  if (window.SIDO_VIDEO && Array.isArray(window.SIDO_VIDEO.chapters)) CHAPTERS.splice(0, CHAPTERS.length, ...window.SIDO_VIDEO.chapters);

  /* ---------------- intro (EASG-style, 4 stages) ---------------- */
  function initIntro() {
    const intro = $('#intro');
    const stage = $('#intro-stage');
    if (!intro || !stage) return;
    const bars = $$('.intro-progress span', intro);
    const N = 4;
    let s = 0;
    let lock = false;
    let done = false;
    const show = (k) => {
      s = k;
      stage.dataset.stage = String(k);
      bars.forEach((b, i) => b.classList.toggle('on', i <= k));
    };
    const finish = () => {
      if (done) return;
      done = true;
      intro.classList.add('hidden');
      document.body.classList.remove('intro-lock');
      window.scrollTo(0, 0);
      const v = $('#hero-video');
      if (v) v.play().catch(() => {});
      setTimeout(() => intro.classList.add('retired'), 750);
      try { sessionStorage.setItem('sido-intro-seen', '1'); } catch (e) { /* storage unavailable */ }
    };
    const step = (dir) => {
      if (lock || done) return;
      lock = true;
      setTimeout(() => { lock = false; }, 720);
      if (dir > 0) { if (s >= N - 1) finish(); else show(s + 1); }
      else if (s > 0) show(s - 1);
    };
    let seen = false;
    try { seen = sessionStorage.getItem('sido-intro-seen') === '1'; } catch (e) { /* storage unavailable */ }
    if (seen || location.hash.length > 1) { intro.classList.add('hidden', 'retired'); document.body.classList.remove('intro-lock'); done = true; return; }
    intro.addEventListener('wheel', (e) => { e.preventDefault(); if (Math.abs(e.deltaY) > 4) step(Math.sign(e.deltaY)); }, { passive: false });
    let ty = null;
    intro.addEventListener('touchstart', (e) => { ty = e.touches[0].clientY; }, { passive: true });
    intro.addEventListener('touchmove', (e) => { if (ty === null) return; const d = ty - e.touches[0].clientY; if (Math.abs(d) > 40) { step(Math.sign(d)); ty = null; } }, { passive: true });
    intro.addEventListener('click', (e) => { if (e.target.closest('.intro-skip')) return; step(1); });
    $('#intro-skip').addEventListener('click', finish);
    window.addEventListener('keydown', (e) => {
      if (done) return;
      if (['ArrowDown', 'PageDown', ' ', 'Enter'].includes(e.key)) { e.preventDefault(); step(1); }
      else if (['ArrowUp', 'PageUp'].includes(e.key)) { e.preventDefault(); step(-1); }
      else if (e.key === 'Escape') finish();
    });
    show(0);
    initField($('#intro-field'), () => s, () => done);
  }

  /* Intro background: thousands of small "objects" (boxes) scattered over a large floor plan, drifting and twinkling.
     Stage 0 = dense scene; stage 1 = they blur into one mass; stage 2 = few, sparse; stage 3 = dense and outlined (separable). */
  function initField(cv, getStage, isDone) {
    if (!cv) return;
    const ctx = cv.getContext('2d');
    let W = 0; let H = 0; let dpr = 1;
    const rnd = (a, b) => a + Math.random() * (b - a);
    const P = [];
    const resize = () => {
      dpr = Math.min(2, window.devicePixelRatio || 1);
      W = cv.clientWidth; H = cv.clientHeight;
      cv.width = W * dpr; cv.height = H * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);
    const count = Math.round(Math.min(1400, (W * H) / 900));
    for (let i = 0; i < count; i++) {
      // clusters = "rooms"
      P.push({ u: Math.random(), v: Math.random(), s: rnd(2, 7), r: rnd(0, Math.PI), h: rnd(250, 285), ph: rnd(0, 6.28), keep: Math.random() < 0.08 });
    }
    let a = [1, 0, 0, 0];
    const t0 = performance.now();
    const draw = (now) => {
      if (isDone()) { ctx.clearRect(0, 0, W, H); return; }
      const t = (now - t0) / 1000;
      const st = getStage();
      for (let k = 0; k < 4; k++) a[k] += ((k === st ? 1 : 0) - a[k]) * 0.06;
      ctx.clearRect(0, 0, W, H);
      // isometric-ish floor projection
      const cx = W / 2; const cy = H * 0.56; const sx = W * 0.62; const sy = H * 0.34;
      for (const p of P) {
        const x0 = (p.u - 0.5) * 2; const y0 = (p.v - 0.5) * 2;
        const x = cx + (x0 - y0) * sx * 0.5 + Math.sin(t * 0.2 + p.ph) * 2;
        const y = cy + (x0 + y0) * sy * 0.5 + Math.cos(t * 0.17 + p.ph) * 2;
        const vis = a[0] + a[3] + a[1] * 0.9 + a[2] * (p.keep ? 1 : 0.03);
        if (vis < 0.02) continue;
        const tw = 0.55 + 0.45 * Math.sin(t * 1.3 + p.ph * 3);
        const blur = a[1];
        const size = p.s * (1 + blur * 1.6) * (p.keep ? 1 + a[2] * 1.8 : 1);
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(p.r * (1 - blur));
        ctx.globalAlpha = Math.min(1, vis) * (0.18 + 0.32 * tw) * (1 - 0.55 * blur);
        ctx.fillStyle = `hsl(${p.h + a[3] * ((p.ph * 57) % 120 - 60)}, ${60 + a[3] * 30}%, ${72 - blur * 10}%)`;
        ctx.fillRect(-size / 2, -size / 2, size, size);
        if (a[3] > 0.05 || (p.keep && a[2] > 0.05)) {
          ctx.globalAlpha = Math.max(a[3], p.keep ? a[2] : 0) * 0.85;
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 0.7;
          ctx.strokeRect(-size / 2 - 1.5, -size / 2 - 1.5, size + 3, size + 3);
        }
        ctx.restore();
      }
      if (!reduceMotion) requestAnimationFrame(draw);
    };
    requestAnimationFrame(draw);
  }

  /* ---------------- header, rail, scroll spy ---------------- */
  function initNav() {
    const header = $('.site-header');
    const secs = $$('[data-section]');
    const rail = $('#rail');
    const bars = $('#rail-bars');
    const navLinks = $$('.header-nav a');
    secs.forEach((sec) => {
      const b = document.createElement('button');
      b.className = 'rail-bar';
      b.type = 'button';
      b.setAttribute('aria-label', sec.dataset.section);
      b.addEventListener('click', () => sec.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth' }));
      b.addEventListener('mouseenter', () => setCard(sec));
      bars.appendChild(b);
    });
    const setCard = (sec) => { $('#rail-title').textContent = sec.dataset.section; $('#rail-copy').textContent = sec.dataset.copy || ''; };
    const onScroll = () => {
      const y = window.innerHeight * 0.4;
      let cur = secs[0];
      for (const s of secs) if (s.getBoundingClientRect().top <= y) cur = s;
      const idx = secs.indexOf(cur);
      $$('.rail-bar', bars).forEach((b, i) => b.classList.toggle('on', i === idx));
      setCard(cur);
      const dark = cur.classList.contains('section-dark') || cur.classList.contains('hero');
      rail.classList.toggle('dark', dark);
      // header colour follows the section beneath it
      let under = null;
      for (const s of $$('main > section')) { const r = s.getBoundingClientRect(); if (r.top <= 58 && r.bottom > 58) { under = s; break; } }
      header.classList.toggle('light', !!under && under.classList.contains('section-paper'));
      navLinks.forEach((a) => a.classList.toggle('on', a.getAttribute('href') === '#' + cur.id));
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
  }

  /* ---------------- hero video + chapter chip ---------------- */
  function initHero() {
    const v = $('#hero-video');
    const chip = $('#hero-chip');
    const btn = $('#hero-pause');
    if (!v) return;
    if (reduceMotion) v.removeAttribute('autoplay');
    else if (!document.body.classList.contains('intro-lock')) v.play().catch(() => {});
    const label = (t) => { for (const c of CHAPTERS) if (t >= c.t && t < c.end) return c; return null; };
    v.addEventListener('timeupdate', () => {
      const c = label(v.currentTime);
      if (!c) return;
      chip.classList.toggle('real', c.kind === 'real');
      chip.querySelector('span').textContent = (c.kind === 'real' ? 'SIDO-Real · ' : 'SIDO-Syn · ') + c.title.replace(/^(Real|Syn) · /, '');
    });
    btn.addEventListener('click', () => {
      if (v.paused) { v.play(); btn.classList.remove('paused'); btn.setAttribute('aria-label', 'Pause background video'); }
      else { v.pause(); btn.classList.add('paused'); btn.setAttribute('aria-label', 'Play background video'); }
    });
    // pause when scrolled away
    new IntersectionObserver((es) => es.forEach((e) => { if (!e.isIntersecting) v.pause(); else if (!btn.classList.contains('paused') && !document.body.classList.contains('intro-lock')) v.play().catch(() => {}); }), { threshold: 0.05 }).observe(v);
  }

  function initChapters() {
    const v = $('#main-video');
    const ol = $('#chapters');
    if (!v || !ol) return;
    const items = CHAPTERS.map((c) => {
      const li = document.createElement('li');
      const m = Math.floor(c.t / 60); const s = Math.floor(c.t % 60);
      li.innerHTML = `<button type="button"><span class="t">${m}:${String(s).padStart(2, '0')}<span class="tag ${c.kind}">${c.kind === 'real' ? 'REAL' : 'SYN'}</span></span><span class="d">${esc(c.title)}</span><span class="bar"><i></i></span></button>`;
      li.querySelector('button').addEventListener('click', () => { v.currentTime = c.t + 0.01; v.play().catch(() => {}); });
      ol.appendChild(li);
      return li;
    });
    v.addEventListener('timeupdate', () => {
      const t = v.currentTime;
      CHAPTERS.forEach((c, i) => {
        const on = t >= c.t && t < c.end;
        const b = items[i].querySelector('button');
        b.classList.toggle('on', on);
        b.querySelector('.bar i').style.width = (t >= c.end ? 100 : on ? ((t - c.t) / (c.end - c.t)) * 100 : 0) + '%';
      });
    });
  }

  /* ---------------- stats count-up ---------------- */
  function initCounters() {
    const dds = $$('[data-count]');
    const io = new IntersectionObserver((es) => es.forEach((e) => {
      if (!e.isIntersecting) return;
      io.unobserve(e.target);
      const n = +e.target.dataset.count;
      if (reduceMotion) return;
      const t0 = performance.now();
      const tick = (now) => {
        const k = Math.min(1, (now - t0) / 1300);
        e.target.textContent = fmt(n * (1 - Math.pow(1 - k, 3)));
        if (k < 1) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }), { threshold: 0.4 });
    dds.forEach((d) => io.observe(d));
  }

  /* ---------------- charts ---------------- */
  // Categorical palette for the inner rings (fixed order). Outer ring: lighter/darker steps of the parent hue.
  const PAL_REAL = ['#6e4fe0', '#e08a3c', '#2f9e8f', '#c2508a', '#4f86d9', '#9a7b2f', '#7d5fb0', '#d0614a', '#5a8f3a'];
  const PAL_SYN = ['#8d6cf5', '#f2a65a', '#3fb8a5', '#e06aa4', '#5f9cf0', '#d8b04a', '#a58bff', '#ef7a5f', '#78b85a', '#b78ee8', '#e2c27a', '#62c3d6', '#f08fb8', '#9fb7f2', '#c9a26a', '#8bd0a2', '#d59de8', '#a9a9c8'];
  const SYN_CAT_COL = { Residential: '#f4c98f', Hotel: '#e9a3c4', Restaurant: '#f29a7a', Retail: '#9fd3c8', Warehouse: '#a9b8f0', Industrial: '#c7b8e6' };
  function shade(hex, k) {
    const n = parseInt(hex.slice(1), 16);
    let r = n >> 16; let g = (n >> 8) & 255; let b = n & 255;
    const f = (c) => Math.round(k > 0 ? c + (255 - c) * k : c * (1 + k));
    return '#' + [f(r), f(g), f(b)].map((c) => c.toString(16).padStart(2, '0')).join('');
  }
  function arc(cx, cy, r0, r1, a0, a1) {
    const p = (r, a) => [cx + r * Math.sin(a), cy - r * Math.cos(a)];
    const large = a1 - a0 > Math.PI ? 1 : 0;
    const [x0, y0] = p(r1, a0); const [x1, y1] = p(r1, a1); const [x2, y2] = p(r0, a1); const [x3, y3] = p(r0, a0);
    return `M${x0},${y0}A${r1},${r1} 0 ${large} 1 ${x1},${y1}L${x2},${y2}A${r0},${r0} 0 ${large} 0 ${x3},${y3}Z`;
  }
  function sunburst(host, data, opts) {
    const total = data.reduce((s, d) => s + d.value, 0);
    const S = 400; const c = S / 2;
    const svg = svgEl('svg', { viewBox: `0 0 ${S} ${S}`, role: 'img', 'aria-label': opts.label });
    const tip = document.createElement('div'); tip.className = 'tip' + (opts.dark ? ' dark' : ''); tip.hidden = true;
    const center = svgEl('g', { class: 'center' });
    const cn = svgEl('text', { class: 'n', x: c, y: c + 4 }); const cl = svgEl('text', { class: 'l', x: c, y: c + 24 });
    center.append(cn, cl);
    const setCenter = (n, l) => { cn.textContent = n; cl.textContent = l; };
    setCenter(fmt(total), opts.unit);
    let a = 0;
    const paths = [];
    data.forEach((d, i) => {
      const col = opts.colors[i % opts.colors.length];
      const a1 = a + (d.value / total) * Math.PI * 2;
      const inner = svgEl('path', { d: arc(c, c, 78, 140, a, a1), fill: col });
      inner.dataset.l = d.name;
      paths.push({ el: inner, d, parent: null, col });
      svg.appendChild(inner);
      let b = a;
      d.children.forEach((ch, j) => {
        const b1 = b + (ch.value / total) * Math.PI * 2;
        const ccol = opts.childColor ? opts.childColor(ch, col, j) : shade(col, 0.25 + 0.45 * (j / Math.max(1, d.children.length)));
        const outer = svgEl('path', { d: arc(c, c, 142, 192, b, b1), fill: ccol });
        paths.push({ el: outer, d: ch, parent: d, col: ccol });
        svg.appendChild(outer);
        b = b1;
      });
      a = a1;
    });
    svg.appendChild(center);
    host.append(svg, tip);
    const lg = document.createElement('div'); lg.className = 'sb-legend';
    lg.innerHTML = data.map((d, i) => `<span><i style="background:${opts.colors[i % opts.colors.length]}"></i>${esc(d.name)}</span>`).join('');
    host.after(lg);
    paths.forEach((p) => {
      p.el.addEventListener('mousemove', (e) => {
        host.classList.add('hovering');
        paths.forEach((q) => q.el.classList.toggle('hot', q === p || q.parent === p.d || p.parent === q.d));
        const share = (p.d.value / total) * 100;
        tip.innerHTML = p.parent
          ? `<b>${esc(p.d.name)}</b><small>${esc(p.parent.name)} · ${fmt(p.d.value)} ${opts.unit} · ${share.toFixed(1)}%</small>`
          : `<b>${esc(p.d.name)}</b><small>${fmt(p.d.value)} ${opts.unit} · ${share.toFixed(1)}%</small>`;
        const r = host.getBoundingClientRect();
        tip.hidden = false;
        tip.style.left = Math.min(r.width - tip.offsetWidth - 4, e.clientX - r.left + 14) + 'px';
        tip.style.top = e.clientY - r.top + 12 + 'px';
        setCenter(fmt(p.d.value), p.d.name.length > 22 ? p.d.name.slice(0, 21) + '…' : p.d.name);
      });
      p.el.addEventListener('mouseleave', () => { host.classList.remove('hovering'); paths.forEach((q) => q.el.classList.remove('hot')); tip.hidden = true; setCenter(fmt(total), opts.unit); });
      if (opts.onClick) p.el.addEventListener('click', () => opts.onClick(p.d, p.parent));
    });
  }
  function histogram(host, h, opts) {
    const W = 520; const H = 250; const L = 34; const B = 30; const T = 14; const R = 8;
    const svg = svgEl('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': opts.label });
    const n = h.counts.length; const maxC = Math.max(...h.counts);
    const x0 = h.edges[0]; const x1 = h.edges[n];
    const sx = (v) => L + ((v - x0) / (x1 - x0)) * (W - L - R);
    const sy = (c) => H - B - (c / maxC) * (H - B - T);
    const tip = document.createElement('div'); tip.className = 'tip'; tip.hidden = true;
    const step = Math.ceil(maxC / 4 / 5) * 5 || 1;
    for (let c = 0; c <= maxC; c += step) {
      svg.appendChild(svgEl('line', { x1: L, x2: W - R, y1: sy(c), y2: sy(c) }));
      const t = svgEl('text', { x: L - 6, y: sy(c) + 3, 'text-anchor': 'end' }); t.textContent = c; svg.appendChild(t);
    }
    h.counts.forEach((c, i) => {
      if (!c) return;
      const bx = sx(h.edges[i]) + 1; const bw = Math.max(1, sx(h.edges[i + 1]) - sx(h.edges[i]) - 2);
      const r = svgEl('rect', { class: 'b', x: bx, y: sy(c), width: bw, height: H - B - sy(c), rx: 2 });
      r.addEventListener('mousemove', (e) => {
        tip.innerHTML = `<b>${fmt(c)} scenes</b><small>${fmt(h.edges[i])}–${fmt(h.edges[i + 1])} m²</small>`;
        const rr = host.getBoundingClientRect(); tip.hidden = false;
        tip.style.left = Math.min(rr.width - tip.offsetWidth - 4, e.clientX - rr.left + 12) + 'px'; tip.style.top = e.clientY - rr.top - 40 + 'px';
      });
      r.addEventListener('mouseleave', () => { tip.hidden = true; });
      svg.appendChild(r);
    });
    opts.ticks.forEach((v) => { const t = svgEl('text', { x: sx(v), y: H - B + 16, 'text-anchor': 'middle' }); t.textContent = fmt(v); svg.appendChild(t); });
    const xl = svgEl('text', { x: W - R, y: H - 2, 'text-anchor': 'end' }); xl.textContent = 'floor area (m²)'; svg.appendChild(xl);
    const m = svgEl('line', { class: 'med', x1: sx(opts.median), x2: sx(opts.median), y1: T - 4, y2: H - B });
    svg.appendChild(m);
    const mt = svgEl('text', { x: sx(opts.median) + 5, y: T + 6 }); mt.textContent = `median ${fmt(opts.median)} m²`; svg.appendChild(mt);
    host.style.position = 'relative';
    host.append(svg, tip);
  }

  /* ---------------- galleries ---------------- */
  function tile(img, alt, title, meta) {
    const d = document.createElement('figure');
    d.className = 'tile'; d.style.margin = '0';
    d.innerHTML = `<img class="main" loading="lazy" src="${img}" alt="${esc(title)} — cut-away view"><img class="alt" loading="lazy" src="${alt}" alt="${esc(title)} — top-down view"><figcaption class="cap"><b>${esc(title)}</b><span>${esc(meta)}</span></figcaption>`;
    return d;
  }
  function initGalleries() {
    const R = window.SIDO_REAL; const S = window.SIDO_SYN;
    const rg = $('#real-gallery');
    if (R && rg) {
      R.gallery.forEach((g) => {
        const t = tile(`assets/img/real/${g.key}_iso.webp`, `assets/img/real/${g.key}_bev.webp`, g.l3, `${g.key} · ${g.l2} · ${fmt(g.area)} m² · ${fmt(g.n)} objects`);
        t.dataset.l2 = g.l2; t.dataset.l3 = g.l3;
        rg.appendChild(t);
      });
    }
    const sg = $('#syn-gallery');
    if (S && sg) S.gallery.forEach((g) => sg.appendChild(tile(`assets/img/syn/${g.key}_iso.webp`, `assets/img/syn/${g.key}_bev.webp`, g.cat, `${g.key} · ${fmt(g.area)} m² · ${fmt(g.n)} objects · ${g.regions} regions`)));
  }
  function filterReal(d, parent) {
    const lab = $('#real-filter-label'); const clr = $('#real-filter-clear');
    const key = parent ? 'l3' : 'l2';
    let shown = 0;
    $$('#real-gallery .tile').forEach((t) => { const ok = t.dataset[key] === d.name; t.classList.toggle('out', !ok); shown += ok; });
    lab.textContent = `· ${d.name}` + (shown ? '' : ' (no gallery render for this type yet)');
    clr.hidden = false;
    if (!shown) $$('#real-gallery .tile').forEach((t) => t.classList.remove('out'));
  }

  function initCharts() {
    const S = window.SIDO_STATS;
    if (!S) return;
    sunburst($('#real-sunburst'), S.real.sunburst, { label: 'SIDO-Real scene types', unit: 'scenes', colors: PAL_REAL, onClick: filterReal });
    sunburst($('#syn-sunburst'), S.syn.sunburst, { label: 'SIDO-Syn region types', unit: 'regions', colors: PAL_SYN, dark: true, childColor: (ch) => SYN_CAT_COL[ch.name] || '#cccccc' });
    const sl = $('#syn-sunburst').nextElementSibling;
    if (sl) sl.innerHTML = '<span style="opacity:.7">Outer ring:</span> ' + Object.entries(SYN_CAT_COL).map(([k, c]) => `<span><i style="background:${c}"></i>${k}</span>`).join('');
    histogram($('#real-hist'), S.real.area, { label: 'SIDO-Real floor area histogram', median: S.real.area_median, ticks: [0, 200, 400, 600, 800] });
    histogram($('#syn-hist'), S.syn.area, { label: 'SIDO-Syn floor area histogram', median: S.syn.area_median, ticks: [0, 1000, 2000, 3000, 4000] });
    $('#real-filter-clear').addEventListener('click', () => { $$('#real-gallery .tile').forEach((t) => t.classList.remove('out')); $('#real-filter-label').textContent = ''; $('#real-filter-clear').hidden = true; });
  }

  /* ---------------- real BEV explorer ---------------- */
  const instCol = (k) => `hsl(${((k * 0.618) % 1) * 360}, 72%, 62%)`;
  const CAT_PAL = ['#f2a65a', '#8d6cf5', '#3fb8a5', '#e06aa4', '#5f9cf0', '#d8b04a', '#ef7a5f', '#78b85a', '#62c3d6', '#c9a26a'];
  function initBev() {
    const R = window.SIDO_REAL;
    if (!R || !R.bev.length) return;
    const list = $('#bev-list'); const img = $('#bev-img'); const svg = $('#bev-svg'); const canvas = $('#bev-canvas');
    const meta = $('#bev-meta'); const cats = $('#bev-cats'); const tip = $('#bev-tip'); const stage = $('#bev-stage');
    let mode = 'inst'; let cur = null; let catSel = null; let catColor = {};
    const render = () => {
      const b = cur;
      svg.setAttribute('viewBox', `0 0 ${b.w} ${b.h}`);
      svg.innerHTML = '';
      b.objects.forEach((o, k) => {
        const col = mode === 'cat' ? (catColor[o.c] || '#bbbbbb') : instCol(k + 1);
        const r = svgEl('rect', { x: o.r[0], y: o.r[1], width: Math.max(2, o.r[2]), height: Math.max(2, o.r[3]), fill: col, stroke: col, rx: 1.5 });
        r.dataset.c = o.c; r.dataset.k = k;
        if (catSel && o.c === catSel) r.classList.add('hot');
        svg.appendChild(r);
      });
      canvas.classList.toggle('dim', !!catSel);
      canvas.classList.toggle('off', mode === 'off');
    };
    const load = (b) => {
      cur = b; catSel = null;
      $$('button', list).forEach((x) => x.setAttribute('aria-selected', String(x.dataset.k === b.key)));
      img.src = `assets/img/bev/${b.key}.webp`;
      img.alt = `Top-down cut-away of real scene ${b.key} (${b.l3})`;
      const counts = {};
      b.objects.forEach((o) => { counts[o.c] = (counts[o.c] || 0) + 1; });
      const top = Object.entries(counts).sort((x, y) => y[1] - x[1]);
      catColor = {};
      top.forEach(([c], i) => { catColor[c] = i < CAT_PAL.length ? CAT_PAL[i] : '#b9b2cc'; });
      meta.innerHTML = `<h5>${esc(b.l3)}</h5><dl><dt>scene</dt><dd>${b.key}</dd><dt>type</dt><dd>${esc(b.l2)}</dd><dt>floor area</dt><dd>${fmt(b.area)} m²</dd><dt>object instances</dt><dd>${fmt(b.objects.length)}</dd><dt>categories</dt><dd>${top.length}</dd></dl>`;
      cats.innerHTML = top.slice(0, 14).map(([c, n]) => `<button type="button" data-c="${esc(c)}" aria-pressed="false"><i style="background:${catColor[c]}"></i>${esc(c)} <small>${n}</small></button>`).join('');
      $$('button', cats).forEach((btn) => btn.addEventListener('click', () => {
        catSel = catSel === btn.dataset.c ? null : btn.dataset.c;
        $$('button', cats).forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.c === catSel)));
        render();
      }));
      render();
    };
    R.bev.forEach((b) => {
      const btn = document.createElement('button');
      btn.type = 'button'; btn.setAttribute('role', 'tab'); btn.dataset.k = b.key;
      btn.innerHTML = `<b>${esc(b.l3)}</b><span>${b.key} · ${fmt(b.area)} m² · ${b.objects.length} obj.</span>`;
      btn.addEventListener('click', () => load(b));
      list.appendChild(btn);
    });
    $$('[data-bev-color]').forEach((btn) => btn.addEventListener('click', () => {
      mode = btn.dataset.bevColor;
      $$('[data-bev-color]').forEach((x) => x.setAttribute('aria-pressed', String(x === btn)));
      render();
    }));
    svg.addEventListener('mousemove', (e) => {
      const r = e.target.closest('rect');
      if (!r) { tip.hidden = true; return; }
      const o = cur.objects[+r.dataset.k];
      tip.innerHTML = `<b>${esc(o.c)}</b><small>instance #${+r.dataset.k + 1} · ${o.s.map((v) => v.toFixed(2)).join(' × ')} m</small>`;
      const sr = stage.getBoundingClientRect();
      tip.hidden = false;
      tip.style.left = Math.min(sr.width - tip.offsetWidth - 6, e.clientX - sr.left + 14) + 'px';
      tip.style.top = Math.max(6, e.clientY - sr.top - 44) + 'px';
    });
    svg.addEventListener('mouseleave', () => { tip.hidden = true; });
    svg.addEventListener('click', (e) => {
      const r = e.target.closest('rect');
      if (!r) return;
      const c = r.dataset.c;
      catSel = catSel === c ? null : c;
      $$('button', cats).forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.c === catSel)));
      render();
    });
    load(R.bev[0]);
  }

  /* ---------------- misc ---------------- */
  function initBib() {
    const b = $('#bib-copy');
    if (!b) return;
    b.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText($('#bib-text').textContent); b.textContent = 'Copied'; } catch (e) { b.textContent = 'Select & copy'; }
      setTimeout(() => { b.textContent = 'Copy'; }, 1600);
    });
  }

  document.addEventListener('DOMContentLoaded', () => {
    initIntro();
    initNav();
    initHero();
    initChapters();
    initCounters();
    initCharts();
    initGalleries();
    initBev();
    initBib();
  });
})();
