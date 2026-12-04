import { media } from '../data/watch.js';

const fps = 24;
const colors = ['#ffaf7c', '#92dec8', '#c4adff'];

// The export contains the ground path and yaw. Estimate specific force at that
// reference, assuming a level body, using Three's Y-up, yaw-about-Y frame.
function routeSamples(frames) {
  let distance = 0;
  return frames.map((frame, i) => {
    const last = frames.length - 1;
    const mid = Math.max(1, Math.min(last - 1, i));
    const [a, b, c] = frames.slice(mid - 1, mid + 2).map((f) => f.p);
    const acc = a.map((value, k) => (value - 2 * b[k] + c[k]) * fps ** 2);
    const angle = (frame.yaw * Math.PI) / 180;
    const lo = Math.max(0, i - 1),
      hi = Math.min(last, i + 1);
    const turn = ((frames[hi].yaw - frames[lo].yaw) * Math.PI) / 180;
    const yawRate = (Math.atan2(Math.sin(turn), Math.cos(turn)) * fps) / (hi - lo);
    if (i) distance += Math.hypot(...frame.p.map((value, k) => value - frames[i - 1].p[k]));
    return {
      acc: [
        Math.cos(angle) * acc[0] - Math.sin(angle) * acc[2],
        -Math.sin(angle) * acc[0] - Math.cos(angle) * acc[2],
        acc[1] + 9.80665,
      ],
      gyro: [0, 0, yawRate],
      distance,
    };
  });
}

function signalPlot(panel, samples, key, label) {
  const figure = document.createElement('figure');
  const heading = document.createElement('figcaption');
  const readout = document.createElement('output');
  const canvas = document.createElement('canvas');
  canvas.width = 320;
  canvas.height = 42;
  canvas.setAttribute('aria-hidden', 'true');
  heading.textContent = label;
  figure.append(heading, canvas, readout);
  panel.append(figure);
  const max = Math.max(0.1, ...samples.flatMap((sample) => sample[key].map(Math.abs)));
  const axes = colors.map((color, axis) => {
    const value = document.createElement('span');
    value.style.color = color;
    readout.append(value);
    const path = new Path2D();
    samples.forEach((s, k) => {
      const x = (k / (samples.length - 1)) * (canvas.width - 1),
        y = canvas.height / 2 - (s[key][axis] / max) * (canvas.height / 2 - 3);
      if (k) path.lineTo(x, y);
      else path.moveTo(x, y);
    });
    return { path, value, color };
  });
  const ctx = canvas.getContext('2d');
  return (index) => {
    const w = canvas.width,
      h = canvas.height,
      x = (index / (samples.length - 1)) * (w - 1);
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#776980';
    ctx.fillRect(0, h / 2, w, 1);
    axes.forEach(({ path, value, color }, axis) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.5;
      ctx.stroke(path);
      value.textContent = 'XYZ'[axis] + ' ' + samples[index][key][axis].toFixed(2);
    });
    ctx.fillStyle = '#fff';
    ctx.fillRect(Math.round(x), 0, 1, h);
  };
}

export function framePanel(host, frames, { type, subject, sheet }) {
  const panel = document.createElement('details');
  panel.className = 'frame-panel';
  const summary = document.createElement('summary');
  summary.textContent = type === 'go2' ? 'Frame notes & IMU' : 'Frame notes';
  const caption = document.createElement('p'),
    stamp = document.createElement('small');
  const picture = document.createElement('div');
  if (sheet) {
    picture.className = 'frame-still';
    picture.setAttribute('role', 'img');
  }
  panel.append(summary);
  if (sheet) panel.append(picture);
  panel.append(caption, stamp);
  const samples = type === 'go2' ? routeSamples(frames) : null;
  const plots = [];
  if (samples) {
    const info = document.createElement('small');
    info.className = 'imu-source';
    info.textContent = 'IMU estimate from route · 24 Hz · level body. X forward, Y left, Z up.';
    panel.append(info);
    plots.push(
      signalPlot(panel, samples, 'acc', 'Specific force (m/s²)'),
      signalPlot(panel, samples, 'gyro', 'Angular velocity (rad/s)'),
    );
  }
  host.append(panel);
  let current = 0,
    last = -1;
  function update(index) {
    current = index;
    if (!panel.open || last === index || panel.hidden) return;
    last = index;
    if (sheet) {
      if (!picture.style.backgroundImage) picture.style.backgroundImage = 'url("' + media(sheet) + '")';
      picture.style.backgroundPosition =
        ((index % 10) / 9) * 100 + '% ' + (Math.floor(index / 10) / 11) * 100 + '%';
      picture.setAttribute('aria-label', 'Original render at frame ' + (index + 1));
    }
    stamp.textContent =
      'Frame ' +
      (index + 1) +
      ' / ' +
      frames.length +
      (samples ? ' · ' + (index / fps).toFixed(2) + ' s' : '');
    if (samples) {
      const distance = samples[index].distance.toFixed(1);
      caption.textContent = subject + ' · ' + distance + ' m along the route.';
    } else
      caption.textContent = subject + ' · ' + frames[index].phase.replace(/^.*?  /, '').toLowerCase() + '.';
    plots.forEach((draw) => draw(index));
  }
  panel.ontoggle = () => {
    last = -1;
    update(current);
  };
  return {
    update(index) {
      panel.hidden = false;
      update(index);
    },
    hide() {
      panel.hidden = true;
      last = -1;
    },
    dispose() {
      panel.remove();
    },
  };
}
