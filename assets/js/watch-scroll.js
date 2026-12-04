// Scrolling is the source of truth. The assisted gesture animates scrollY to a hold.
export function roomScroll(section, stage, change) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const stops = [0, 1];
  let progress = 0,
    tween = 0,
    lastTime = -Infinity,
    lastDelta = 0,
    consumed = false;
  const pinTop = () => parseFloat(getComputedStyle(stage).top) || 0;
  const range = () => Math.max(1, section.offsetHeight - stage.offsetHeight);
  const origin = () => scrollY + section.getBoundingClientRect().top - pinTop();
  const read = () => {
    if (!reduced.matches) progress = Math.max(0, Math.min(1, (scrollY - origin()) / range()));
    change(progress);
  };
  const cancel = () => {
    cancelAnimationFrame(tween);
    tween = 0;
  };
  function go(p, instant = false) {
    cancel();
    if (reduced.matches) {
      progress = p;
      change(p);
      return;
    }
    if (instant) {
      scrollTo({ top: origin() + p * range(), behavior: 'instant' });
      read();
      return;
    }
    const start = scrollY,
      end = origin() + p * range(),
      t0 = performance.now(),
      duration = 1600;
    function tick(now) {
      const u = Math.min(1, (now - t0) / duration);
      scrollTo({ top: start + (end - start) * (u * u * (3 - 2 * u)), behavior: 'instant' });
      read();
      if (u < 1) tween = requestAnimationFrame(tick);
      else tween = 0;
    }
    tween = requestAnimationFrame(tick);
  }
  const next = () => stops.find((x) => x > progress + 0.012);
  function eligible() {
    const box = stage.getBoundingClientRect();
    return (
      !reduced.matches &&
      box.top <= pinTop() + 3 &&
      box.bottom > innerHeight * 0.65 &&
      !document.querySelector('dialog[open]')
    );
  }
  stage.addEventListener(
    'wheel',
    (e) => {
      if (e.ctrlKey || Math.abs(e.deltaX) > Math.abs(e.deltaY) || e.target.closest('input')) return;
      if (e.deltaY < 0) {
        cancel();
        consumed = false;
        return;
      }
      if (!eligible() || !e.deltaY) return;
      const d = Math.abs(e.deltaY),
        now = e.timeStamp,
        fresh = now - lastTime > 160 || d > lastDelta * 1.55 + 4;
      lastDelta = d;
      lastTime = now;
      if (fresh) consumed = false;
      if (tween || consumed) {
        e.preventDefault();
        return;
      }
      const n = next();
      if (n === undefined) return;
      e.preventDefault();
      consumed = true;
      go(n);
    },
    { passive: false },
  );
  let startTouch,
    captured = false;
  stage.addEventListener(
    'touchstart',
    (e) => {
      startTouch = e.touches.length === 1 ? [e.touches[0].clientX, e.touches[0].clientY] : null;
      captured = false;
    },
    { passive: true },
  );
  stage.addEventListener(
    'touchmove',
    (e) => {
      if (!startTouch || !eligible() || e.touches.length !== 1 || e.target.closest('button, input')) return;
      const dy = startTouch[1] - e.touches[0].clientY,
        dx = startTouch[0] - e.touches[0].clientX;
      if (dy < 0) {
        cancel();
        return;
      }
      if (Math.abs(dx) > dy || dy < 9) return;
      if (captured) {
        if (e.cancelable) e.preventDefault();
        return;
      }
      const n = next();
      if (n !== undefined) {
        if (e.cancelable) e.preventDefault();
        captured = true;
        go(n);
      }
    },
    { passive: false },
  );
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape' || e.key === 'PageUp' || e.key === 'ArrowUp') cancel();
  });
  addEventListener('scroll', read, { passive: true });
  addEventListener('resize', read);
  reduced.addEventListener('change', () => {
    cancel();
    read();
  });
  read();
  return {
    next() {
      const n = next();
      if (n === undefined)
        document
          .getElementById('watch-gallery')
          .scrollIntoView({ behavior: reduced.matches ? 'instant' : 'smooth' });
      else go(n);
    },
    back() {
      go(0);
    },
    go,
  };
}
