import { media } from '../data/watch.js';

// Each sheet stores 12 consecutive frames, with the recorded RGB directly below its Gaussian render.
export function egoComparison(surface, prefix, frameCount, interact) {
  const box = document.createElement('div'),
    canvas = document.createElement('canvas');
  box.className = 'ego-comparison';
  box.hidden = true;
  canvas.width = 480;
  canvas.height = 270;
  canvas.setAttribute('aria-label', 'Synchronized head-camera comparison');
  const label = document.createElement('label'),
    slider = document.createElement('input');
  slider.type = 'range';
  slider.min = 0;
  slider.max = 100;
  slider.value = 50;
  slider.setAttribute('aria-label', 'Blend 3DGS render and recorded camera frame');
  label.append('3DGS render', slider, 'Recorded RGB');
  const status = document.createElement('span');
  status.setAttribute('role', 'status');
  box.append(canvas, label, status);
  surface.append(box);
  const ctx = canvas.getContext('2d', { alpha: false }),
    sheets = new Map();
  let sample = 0,
    disposed = false;
  function sheet(i) {
    let img = sheets.get(i);
    if (!img) {
      img = new Image();
      img.crossOrigin = 'anonymous';
      sheets.set(i, img);
      img.onload = () => {
        if (!disposed && !box.hidden && Math.floor(sample / 12) === i) paint();
      };
      img.onerror = () => {
        if (!disposed && !box.hidden && Math.floor(sample / 12) === i) paint();
      };
      img.src = media(prefix + '-' + i + '.webp');
    }
    return img;
  }
  function paint() {
    const i = Math.floor(sample / 12),
      img = sheet(i),
      k = sample % 12,
      x = (k % 4) * 480,
      y = Math.floor(k / 4) * 270;
    for (const key of sheets.keys()) if (Math.abs(key - i) > 1) sheets.delete(key);
    const ready = img.complete && img.naturalWidth > 0;
    canvas.style.visibility = ready ? 'visible' : 'hidden';
    status.hidden = !!ready;
    status.textContent = ready ? '' : img.complete ? 'Frame unavailable' : 'Loading camera frame…';
    slider.disabled = !ready;
    if (!ready) return;
    ctx.globalAlpha = 1;
    ctx.drawImage(img, x, y, 480, 270, 0, 0, 480, 270);
    ctx.globalAlpha = Number(slider.value) / 100;
    ctx.drawImage(img, x, y + 810, 480, 270, 0, 0, 480, 270);
    ctx.globalAlpha = 1;
    box.dataset.frame = String(sample);
    if (i + 1 < Math.ceil(frameCount / 12)) sheet(i + 1);
  }
  slider.oninput = () => {
    interact();
    paint();
  };
  return {
    show(index) {
      if (!box.hidden && sample === index) return;
      sample = index;
      box.hidden = false;
      paint();
    },
    hide() {
      box.hidden = true;
    },
    dispose() {
      disposed = true;
      box.remove();
      for (const img of sheets.values()) img.onload = img.onerror = null;
      sheets.clear();
    },
  };
}
