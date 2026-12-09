import * as T from 'three';
import { studio, model, motion, robot, vec, between } from './watch-space.js';
import { robotPerspective } from './watch-perspective.js';
import { bindCanvasPinch } from './watch-pinch.js';
import { tabletopBottles } from './watch-bottles.js';
import { loadRoomCapture } from './watch-capture.js';
import { go2RoomPreview, roomRouteOverlay } from './watch-room-preview.js';
import { roomScroll } from './watch-scroll.js';
import { roomLighting, roomLightModes } from './watch-room-lighting.js';
import { chapters, media } from '../data/watch.js';

// #109 V2 task positions and shot cameras in the exported scene's Y-up coordinates.
const taskViews = [
  { pin: [1.1, -0.55, 0.8], eye: [0.8, 0.08, 3.18], at: [-5.85, -0.62, 5.25], color: '#f1aa65' },
  { pin: [-6.5, 0.08, 8.8], eye: [0.82, 0.12, 3.15], at: [-5.8, -0.6, 5.2], color: '#c1adff' },
  { pin: [-3.27, -0.62, 2.9], eye: [0.25, -0.02, 4.24], at: [-1.12, -0.63, 3.36], color: '#8ed9cb' },
  {
    pin: [0.5344, -1.4562, 4.6674],
    eye: [-0.8312, -0.6476, 5.4244],
    at: [0.5344, -1.1962, 4.6674],
    color: '#ffca72',
  },
];
const walkKeys = ['KeyW', 'KeyA', 'KeyS', 'KeyD'];
const markerLabels = ['Capture', 'Lighting', 'Physics', 'Go2 route'];
export function initRoom(openRecording) {
  const $ = (id) => document.getElementById(id),
    section = $('watch-story'),
    stage = $('room-stage'),
    canvas = $('room-canvas'),
    list = $('room-tasks'),
    hotspots = $('room-hotspots');
  const touch = matchMedia('(pointer: coarse)').matches;
  const detail = $('room-detail'),
    title = $('room-title'),
    next = $('room-next'),
    back = $('room-back'),
    load = $('room-load');
  const moveHint = $('room-move');
  const bottleTip = $('room-bottle-tip');
  const bottlePoint = new T.Vector3();
  let tipTarget, showBottleTip = true;
  function tipBottle(bottle) {
    if (physics?.tip(bottle, space.camera)) {
      showBottleTip = false;
      schedule();
    }
  }
  bottleTip.onclick = (event) => {
    if (!event.detail) tipBottle(tipTarget); // Keyboard activation
  };
  const routeControls = $('room-route-controls');
  const routeButtons = [...routeControls.querySelectorAll('[data-route]')];
  const scanControls = $('room-scan-controls'),
    scanPosition = $('room-scan-position'),
    scanView = $('room-scan-view');
  const previewCanvas = document.createElement('canvas');
  previewCanvas.width = 192;
  previewCanvas.height = 108;
  previewCanvas.hidden = true;
  const videoPreviews = [];
  let routeMode = 'go2',
    go2Overlay,
    scanOverlay,
    scanPoints,
    scanStops,
    scanEye = false,
    scanYaw = 0,
    scanPitch = 0,
    renderPreview,
    previewTimer,
    previewTick,
    previewTime = 0,
    previewFrame = 0;
  let scanRequested = false;
  routeButtons.forEach(
    (button) =>
      (button.onclick = () => {
        routeMode = button.dataset.route;
        scanEye = false;
        scanYaw = scanPitch = 0;
        scanControls.hidden = routeMode !== 'scan';
        if (routeMode === 'scan') prepareTask(0);
        scanView.textContent = 'View in 3DGS';
        for (const choice of routeButtons) choice.setAttribute('aria-pressed', String(choice === button));
        schedule();
      }),
  );
  scanView.onclick = () => {
    scanEye = !scanEye;
    scanView.textContent = scanEye ? 'Back to route' : 'View in 3DGS';
    schedule();
  };
  scanPosition.oninput = () => {
    scanPosition.setAttribute(
      'aria-valuetext',
      `Scan position ${+scanPosition.value + 1} of ${scanStops.length}`,
    );
    scanYaw = scanPitch = 0;
    schedule();
  };
  const held = new Set();
  const blockers = [],
    walkEye = new T.Vector3(),
    walkAngles = new T.Spherical();
  const forward = new T.Vector3(),
    step = new T.Vector3(),
    ray = new T.Raycaster();
  let walking = false;
  const low = matchMedia('(prefers-reduced-motion: reduce)');
  const previewButton = $('room-preview-play');
  let previewEnabled = !low.matches;
  function setPreviews(enabled) {
    previewEnabled = enabled;
    previewButton.textContent = enabled ? 'Pause previews' : 'Play previews';
    syncPreviews();
  }
  previewButton.onclick = () => setPreviews(!previewEnabled);
  let p = 0,
    selected = 3,
    hover = -1,
    visible = false,
    busy = false,
    space,
    route,
    dog,
    inspection,
    bottles,
    roomAsset,
    physics,
    renderCapture,
    pendingPhysics,
    pendingCapture,
    split = 0.5,
    path,
    raf = 0,
    last = 0,
    clock = 0,
    light = 0,
    applyLighting,
    lastUi = '',
    drag = null,
    yaw = 0,
    pitch = 0,
    zoom = 1,
    manualPlay = false;
  const cards = [],
    markers = [],
    pins = [],
    exterior = [];
  function schedule() {
    if (!raf && visible && pins.length === 4 && !document.hidden) raf = requestAnimationFrame(draw);
  }
  function setHover(i) {
    if (hover === i) return;
    hover = i;
    updateCards();
    syncPreviews();
    schedule();
  }
  function updateCards() {
    cards.forEach((b, i) => {
      b.setAttribute('aria-pressed', String(selected === i));
      markers[i].classList.toggle('highlight', i === hover);
    });
  }
  function patrolControls() {
    return selected === 3 && p >= 0.92;
  }
  function tabletopActive() {
    return selected === 2 && p >= 0.92;
  }
  function enterTask(i, direct = false) {
    physics?.reset();
    showBottleTip = true;
    selected = i;
    clock = 0;
    resetView();
    setHover(-1);
    updateCards();
    nav.go(1, direct);
    updateUI();
    schedule();
    if (!direct) next.focus({ preventScroll: true });
  }
  for (const i of [3, 2, 1, 0]) {
    const item = chapters[i];
    const marker = document.createElement('button');
    marker.type = 'button';
    marker.setAttribute('aria-label', 'Enter ' + item.title);
    marker.style.setProperty('--ink-task', taskViews[i].color);
    const name = document.createElement('span');
    name.textContent = markerLabels[i];
    marker.append(name);
    hotspots.append(marker);
    markers[i] = marker;
    const b = document.createElement('button');
    b.type = 'button';
    b.style.setProperty('--ink-task', taskViews[i].color);
    const entry = document.createElement('div');
    entry.className = 'room-task';
    const thumb = document.createElement('span');
    thumb.className = 'room-task-thumb';
    const poster = document.createElement('img');
    poster.src = media((item.previewPoster ?? item.image) + '.webp');
    poster.alt = '';
    thumb.append(poster);
    const clip = i === 3 ? item.image : item.clip;
    if (i === 3) thumb.append(previewCanvas);
    if (item.preview) {
      const preview = document.createElement('video');
      preview.hidden = true;
      preview.playsInline = preview.muted = preview.loop = true;
      preview.preload = 'none';
      preview.setAttribute('aria-hidden', 'true');
      videoPreviews.push({ index: i, video: preview, source: item.preview, autoplay: item.previewAutoplay });
      thumb.append(preview);
    }
    const label = document.createElement('span');
    label.className = 'room-task-label';
    label.textContent = item.title;
    const live = document.createElement('small');
    live.textContent = 'Open 3D';
    label.append(live);
    b.append(thumb, label);
    entry.append(b);
    if (clip) {
      const play = document.createElement('button');
      play.type = 'button';
      play.className = 'room-task-video';
      play.setAttribute('aria-label', 'Play ' + item.title + ' video');
      play.textContent = '▶';
      play.onclick = () => {
        openRecording(i);
        syncPreviews();
      };
      play.onfocus = () => setHover(i);
      play.onblur = () => setHover(-1);
      entry.append(play);
    }
    entry.onpointerenter = () => setHover(i);
    entry.onpointerleave = () => setHover(-1);
    list.append(entry);
    cards[i] = b;

    b.onfocus = () => setHover(i);
    b.onblur = () => setHover(-1);
    marker.onpointerenter = entry.onpointerenter;
    marker.onpointerleave = entry.onpointerleave;
    marker.onfocus = b.onfocus;
    marker.onblur = b.onblur;
    marker.onclick = b.onclick = () => enterTask(i);
  }
  const switches = [...$('room-switch').querySelectorAll('button')];
  switches.forEach((b) => (b.onclick = () => enterTask(Number(b.dataset.task), true)));
  function inOverview() {
    return p < 0.77;
  }
  function thumbFrame() {
    const now = performance.now();
    previewTime += now - previewTick;
    previewTick = now;
    previewFrame = Math.floor(previewTime * 0.024) % route.length;
    renderPreview(previewFrame);
    go2Overlay.seek(previewFrame);
  }
  function syncPreviews() {
    const overviewVisible =
      visible && inOverview() && !document.hidden && !document.querySelector('dialog[open]');
    const live = overviewVisible && previewEnabled && renderPreview && (hover < 0 || hover === 3);
    if (live && !previewTimer) {
      previewTick = performance.now();
      thumbFrame();
      previewTimer = setInterval(thumbFrame, 1000 / 12);
    } else if (!live && previewTimer) {
      clearInterval(previewTimer);
      previewTimer = null;
    }
    for (const { index, video: preview, source, autoplay } of videoPreviews) {
      const active = hover === index || (hover < 0 && autoplay);
      if (overviewVisible && previewEnabled && active) {
        if (!preview.src) preview.src = media(source + '.mp4');
        if (!preview.paused) continue;
        preview
          .play()
          .then(() => {
            preview.hidden = preview.paused;
          })
          .catch(() => {});
      } else {
        preview.pause();
        preview.hidden = true;
      }
    }
  }
  function prepareOverview() {
    if (scanRequested) return;
    scanRequested = true;
    if (!touch) prepareTask(0);
    motion('capture-route-109')
      .then((points) => {
        scanPoints = points.map(vec);
        const inside = [];
        scanPoints.forEach(({ x, y, z }, index) => {
          // Use interior positions with clear views across the hall, away from the table and walls.
          const along = 0.89 * x - 0.45 * z;
          const across = 0.45 * x + 0.89 * z;
          if (along < -13.2 || along > 1.3 || across < -1.4 || across > 5.1 || y < -0.45) return;
          if (along > -10.6 && along < 0.9 && across > -0.9 && across < 2.9 && y < 0.06) return;
          inside.push(index);
        });
        const count = Math.min(96, inside.length);
        if (count < 2) throw new Error('Not enough scan positions inside the conference hall');
        scanStops = Array.from(
          { length: count },
          (_, i) => inside[Math.round((i * (inside.length - 1)) / (count - 1))],
        );
        scanOverlay = roomRouteOverlay($('room-scan-route'), scanPoints, '#a9ecdc', 1.5);
        scanPosition.max = String(count - 1);
        scanPosition.value = '0';
        scanPosition.oninput();
        routeButtons[1].disabled = false;
        schedule();
      })
      .catch((error) => console.warn('Capture trajectory unavailable', error));
  }
  function prepareTask(task) {
    if (!roomAsset) return;
    if (task === 0 && !renderCapture && !pendingCapture) {
      pendingCapture = loadRoomCapture(schedule)
        .then((view) => {
          renderCapture = view;
        })
        .catch(() => {
          if (selected === 0)
            $('room-description').textContent = 'Scan unavailable. Select Capture to retry.';
        })
        .finally(() => {
          pendingCapture = null;
          schedule();
        });
    }
    if (task === 2 && !physics && !pendingPhysics) {
      pendingPhysics = import('./watch-physics.js')
        .then((m) => m.createTablePhysics(bottles.bodies, roomAsset))
        .then((sim) => {
          physics = sim;
        })
        .catch((e) => {
          console.warn('PhysX', e);
          if (selected === 2)
            $('room-description').textContent = 'PhysX unavailable. Select Physics to retry.';
        })
        .finally(() => {
          pendingPhysics = null;
          schedule();
        });
    }
  }
  function updateUI() {
    const step = inOverview() ? 1 : 2;
    const task = selected;
    for (const b of switches)
      b.setAttribute('aria-pressed', String(step !== 1 && Number(b.dataset.task) === task));
    if (step === 2) prepareTask(task);
    stage.dataset.task = step === 1 ? 'overview' : String(task);
    const state = step + ':' + selected;
    list.hidden = list.inert = step === 2;
    routeControls.hidden = previewButton.hidden = step === 2;
    previewButton.textContent = previewEnabled ? 'Pause previews' : 'Play previews';
    detail.hidden = step === 1;
    back.hidden = step === 1;
    next.textContent =
      step === 2 ? 'Robot workspaces ↓' : 'Open ' + (task === 3 ? 'Go2' : markerLabels[task]) + ' ↓';
    stage.dataset.step = String(step);
    if (lastUi !== state) {
      lastUi = state;
      title.textContent = step === 2 ? chapters[selected].title : 'Conference hall';
      $('room-description').textContent = chapters[task].caption;
      const actions = $('room-actions');
      actions.replaceChildren();
      actions.removeAttribute('role');
      actions.removeAttribute('aria-label');
      function action(name, fn) {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = name;
        b.onclick = () => fn(b);
        actions.append(b);
      }

      if (step === 2 && task === 0) {
        const label = document.createElement('label');
        label.className = 'room-split';
        label.textContent = 'Scan';
        const slider = document.createElement('input');
        slider.type = 'range';
        slider.min = 0;
        slider.max = 100;
        slider.value = split * 100;
        slider.setAttribute('aria-label', 'Scan and Sim comparison divider');
        slider.oninput = () => {
          split = slider.value / 100;
          schedule();
        };
        label.append(slider, 'Sim');
        actions.append(label);
      }
      if (step === 2 && task === 2) {
        action('Roll 3 balls', () => {
          if (physics) {
            showBottleTip = false;
            physics.launch(bottles.nearest(space.camera));
            schedule();
          }
        });
        action('Tip a bottle', () => {
          if (physics && space && tabletopActive()) {
            tipBottle(bottles.nearest(space.camera));
          }
        });
        action('Reset scene', () => {
          cancelDrag();
          showBottleTip = true;
          physics?.reset();
          schedule();
        });
      }
      if (step === 2 && task === 1) {
        actions.setAttribute('role', 'group');
        actions.setAttribute('aria-label', 'Lighting presets');
        roomLightModes.forEach((name, index) => {
          action(name, () => {
            light = index;
            [...actions.children].forEach((button, i) => button.setAttribute('aria-pressed', String(i === light)));
            schedule();
          });
          actions.lastElementChild.setAttribute('aria-pressed', String(index === light));
        });
      }
      if (task === 3) action('Go2 recordings', () => openRecording(3));
    }
  }
  updateCards();
  const nav = roomScroll(section, stage, (value) => {
    const wasTabletop = tabletopActive();
    p = value;
    if (!canWalk() && walking) resetView();
    if (wasTabletop && !tabletopActive()) {
      cancelDrag();
      showBottleTip = true;
      physics?.reset();
    }
    if (roomAsset && inOverview()) prepareOverview();
    updateUI();
    syncPreviews();
    schedule();
  });
  next.onclick = () => nav.next();
  back.onclick = () => {
    nav.back();
    next.focus({ preventScroll: true });
  };
  function resetView() {
    cancelDrag();
    walking = false;
    yaw = pitch = 0;
    zoom = 1;
    scanYaw = scanPitch = 0;
    inspection?.resetPlacedView();
    held.clear();
    schedule();
  }
  $('room-reset').onclick = resetView;

  function canWalk() {
    return !!space && p >= 0.94 && selected !== 3;
  }
  function moveCamera(dt) {
    forward.setFromSpherical(walkAngles);
    step.set(0, 0, 0);
    const along = Number(held.has('KeyW')) - Number(held.has('KeyS'));
    const across = Number(held.has('KeyD')) - Number(held.has('KeyA'));
    step.set(
      -Math.sin(walkAngles.theta) * along + Math.cos(walkAngles.theta) * across,
      0,
      -Math.cos(walkAngles.theta) * along - Math.sin(walkAngles.theta) * across,
    );
    if (step.lengthSq() && dt) {
      ray.set(walkEye, step.normalize());
      // Probe at tabletop height as well so higher starting cameras still stop at furniture.
      ray.ray.origin.y = Math.min(walkEye.y, -0.75);
      const distance = 1.55 * Math.min(dt, 0.05);
      ray.near = 0;
      ray.far = distance + 0.2;
      const hit = ray.intersectObjects(blockers, false)[0];
      walkEye.addScaledVector(step, hit ? Math.max(0, hit.distance - 0.2) : distance);
    }
    space.camera.position.copy(walkEye);
    space.camera.lookAt(target.copy(walkEye).sub(forward));
  }
  const target = new T.Vector3(),
    eye = new T.Vector3(),
    offset = new T.Vector3(),
    sph = new T.Spherical();
  function draw(now) {
    raf = 0;
    if (!visible || !space || document.hidden) return;
    const dt = Math.min(0.1, (now - (last || now)) / 1000);
    last = now;
    const dive = between(p, 0.38, 0.94);
    const overview = inOverview();
    const showScan = overview && routeMode === 'scan';
    const scanIndex = showScan ? scanStops?.[+scanPosition.value] : undefined;
    const inScan = scanIndex !== undefined && scanEye && !!renderCapture;
    scanView.disabled = !renderCapture;
    const focus = taskViews[selected];
    const playing =
      patrolControls() && (low.matches ? manualPlay : !manualPlay) && !document.querySelector('dialog[open]');
    if (playing) clock = (clock + dt) % 5;
    const frame = patrolControls() ? dog.poseAt(clock / 5) : route[0];
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    const center = vec([-4.45, -0.65, 4.35]);
    const distance = Math.max(14, 24 / (w / h));
    eye.set(distance * 0.2, distance * 0.89, distance * 0.25).add(center);
    target.copy(center);
    eye.lerp(vec(selected === 3 ? frame.eye : focus.eye), dive);
    target.lerp(vec(selected === 3 ? frame.target : focus.at), dive);
    offset.copy(eye).sub(target);
    sph.setFromVector3(offset);
    sph.theta += yaw;
    sph.phi = Math.max(0.001, Math.min(Math.PI * 0.9, sph.phi + pitch));
    space.camera.position.copy(target).add(offset.setFromSpherical(sph));
    space.camera.up.set(0, 1, 0);
    space.camera.lookAt(target);
    if (inScan) {
      space.camera.position.copy(scanPoints[scanIndex]);
      offset.copy(center).sub(space.camera.position);
      sph.setFromVector3(offset);
      sph.theta += scanYaw;
      sph.phi = T.MathUtils.clamp(sph.phi + scanPitch, 0.12, Math.PI - 0.12);
      space.camera.lookAt(target.copy(space.camera.position).add(offset.setFromSpherical(sph)));
    }
    const walkable = canWalk();
    if (walking && walkable) moveCamera(dt);
    moveHint.hidden = !walkable;
    if (walkable) canvas.setAttribute('aria-describedby', moveHint.id);
    else canvas.removeAttribute('aria-describedby');
    stage.dataset.walk = String(walking && walkable);
    space.camera.zoom = zoom;
    space.camera.clearViewOffset();
    space.camera.updateMatrixWorld();
    space.renderer.clippingPlanes[0].constant = T.MathUtils.lerp(0.32, 3, dive);
    for (const mesh of exterior) mesh.visible = dive > 0.75;
    applyLighting(selected === 1 && p > 0.84 ? light : -1);
    path.visible = patrolControls();
    dog.root.visible = patrolControls();
    const showGo2 = overview && routeMode === 'go2';
    if (showGo2) {
      go2Overlay.draw(space.camera, w, h);
      go2Overlay.seek(previewFrame);
    } else go2Overlay.hide();
    if (scanIndex !== undefined && !inScan) {
      scanOverlay.draw(space.camera, w, h);
      scanOverlay.seek(scanIndex);
    } else scanOverlay?.hide();
    hotspots.hidden = !overview;
    markers.forEach((marker, i) => {
      const pos = pins[i].clone().project(space.camera),
        x = ((pos.x + 1) * w) / 2,
        y = ((1 - pos.y) * h) / 2;
      marker.hidden =
        showScan ||
        (hover !== i && i !== 3) ||
        pos.z < -1 ||
        pos.z > 1 ||
        x < 22 ||
        y < 22 ||
        x > w - 22 ||
        y > h - 22;
      marker.style.left = x + 'px';
      marker.style.top = y + 'px';
    });
    const bottleMoving = tabletopActive() && physics?.advance(dt);
    tipTarget = tabletopActive() && physics && showBottleTip ? bottles.nearest(space.camera) : null;
    bottleTip.hidden = !tipTarget;
    if (tipTarget) {
      bottlePoint.set(0, tipTarget.height, 0);
      tipTarget.group.localToWorld(bottlePoint).project(space.camera);
      bottleTip.style.left = ((bottlePoint.x + 1) * w / 2) + 'px';
      bottleTip.style.top = ((1 - bottlePoint.y) * h / 2) + 'px';
    }
    const comparing = selected === 0 && p >= 0.92 && !!renderCapture;
    if (comparing !== (stage.dataset.compare === 'true')) space.resize(comparing);
    stage.dataset.compare = String(comparing);
    stage.dataset.scanOverview = String(overview && !!renderCapture);
    stage.style.setProperty('--divider', split * 100 + '%');
    stage.dataset.physics = physics ? 'ready' : pendingPhysics ? 'loading' : 'idle';
    for (const b of $('room-actions').querySelectorAll('button')) if (tabletopActive()) b.disabled = !physics;
    if (inspection && patrolControls()) {
      inspection.render(space.camera, clock / 5, now);
    } else {
      inspection?.hide();
      if (comparing) renderCapture(space, split);
      else if (overview && renderCapture) renderCapture(space, 1, !inScan);
      else space.renderer.render(space.world, space.camera);
    }
    stage.dataset.loaded = 'true';
    const waiting = (tabletopActive() && pendingPhysics) || (selected === 0 && p >= 0.92 && pendingCapture);
    load.hidden = !waiting;
    if (waiting) load.textContent = tabletopActive() ? 'Loading PhysX…' : 'Loading scan…';
    if (playing || bottleMoving || (walking && walkable && held.size)) schedule();
  }
  async function start() {
    if (busy) return;
    busy = true;
    load.textContent = 'Loading the room…';
    load.hidden = false;
    try {
      space ??= studio(canvas);
      space.resize();
      space.renderer.clippingPlanes = [new T.Plane(vec([0, -1, 0]), 0.32)];
      const [room, rig, frames] = await Promise.all([model('room-109'), model('go2'), motion('route-109')]);
      const anisotropy = Math.min(8, space.renderer.capabilities.getMaxAnisotropy());
      room.traverse((mesh) => {
        if (!mesh.isMesh) return;
        for (const material of [].concat(mesh.material)) {
          if (material.map && anisotropy > 1) material.map.anisotropy = anisotropy;
        }
        if (/^Arch_.*Exterior/.test(mesh.name)) exterior.push(mesh);
        if (/^(Wall_|North_DoorAlcoves|ConfTable_|Curtain)/.test(mesh.name)) blockers.push(mesh);
      });
      roomAsset = room;
      bottles = tabletopBottles(room);
      if (inOverview()) prepareOverview();
      else prepareTask(selected);
      route = frames;
      dog = robot('go2', rig, route);
      space.world.add(room, dog.root);
      applyLighting = roomLighting(space, room);
      go2Overlay = roomRouteOverlay(
        $('room-go2-route'),
        route.map((f) => vec(f.p)),
        '#ffbc76',
      );
      if (!touch) {
        renderPreview = go2RoomPreview(previewCanvas, space, dog);
        renderPreview(0);
      }
      inspection = robotPerspective(
        space,
        dog,
        'go2',
        stage,
        detail,
        {
          draw: schedule,
          playing: () => (low.matches ? manualPlay : !manualPlay),
          setPlaying(value) {
            manualPlay = low.matches ? value : !value;
            last = 0;
          },
          seek(value) {
            clock = value * 5;
          },
          interact() {},
        },
        'scene',
        { subject: 'Go2 patrols beside the conference table', sheet: 'frames-109.webp' },
      );
      path = new T.Line(
        new T.BufferGeometry().setFromPoints(route.map((f) => vec(f.p).add(vec([0, 0.035, 0])))),
        new T.LineBasicMaterial({ color: 0xffae53, transparent: true, depthTest: false }),
      );
      path.renderOrder = 2;
      space.world.add(path);
      taskViews.forEach((t) => pins.push(vec(t.pin)));
      syncPreviews();
      schedule();
    } catch (err) {
      console.warn('Room load failed', err);
      load.textContent = 'Room unavailable. ';
      const b = document.createElement('button');
      b.textContent = 'Retry 3D';
      b.onclick = start;
      load.append(b);
      busy = false;
    }
  }
  function rotate(dx, dy) {
    if (inOverview() && routeMode === 'scan' && scanEye) {
      scanYaw -= dx * 0.005;
      scanPitch = T.MathUtils.clamp(scanPitch + dy * 0.004, -1.4, 1.4);
      schedule();
      return;
    }
    if (patrolControls() && !inspection?.allowsOrbit) return;
    if (patrolControls() && inspection.orbitPlaced(dx, dy)) {
      schedule();
      return;
    }
    if (walking) {
      walkAngles.theta -= dx * 0.005;
      walkAngles.phi = T.MathUtils.clamp(walkAngles.phi + dy * 0.004, 0.16, Math.PI - 0.16);
      schedule();
      return;
    }
    yaw -= dx * 0.005;
    pitch = Math.max(-0.65, Math.min(1.15, pitch + dy * 0.004));
    schedule();
  }
  function pickBottle(e) {
    const rect = canvas.getBoundingClientRect();
    return bottles.pick(
      (2 * (e.clientX - rect.left)) / rect.width - 1,
      1 - (2 * (e.clientY - rect.top)) / rect.height,
      space.camera, rect, e.pointerType === 'touch' ? 16 : 8,
    );
  }
  function liftBottle() {
    if (!drag?.bottle || drag.moved || !tabletopActive()) return;
    const anchor = drag.bottle.group.localToWorld(drag.localPoint.clone());
    if (!physics.grab(drag.bottle, drag.localPoint, anchor)) return;
    const projected = anchor.clone().project(space.camera);
    const rect = canvas.getBoundingClientRect();
    // A press on the floating hint keeps its initial distance from the bottle.
    drag.lift = {
      depth: projected.z,
      offsetX: rect.left + (projected.x + 1) * rect.width / 2 - drag.startX,
      offsetY: rect.top + (1 - projected.y) * rect.height / 2 - drag.startY,
      target: anchor.clone(),
      samples: [{ time: performance.now(), position: anchor }],
    };
    showBottleTip = false;
    stage.dataset.holding = 'true';
    schedule();
  }
  function moveBottle(e) {
    const lift = drag.lift;
    const rect = canvas.getBoundingClientRect();
    lift.target.set(
      2 * (e.clientX + lift.offsetX - rect.left) / rect.width - 1,
      1 - 2 * (e.clientY + lift.offsetY - rect.top) / rect.height,
      lift.depth,
    ).unproject(space.camera);
    physics.moveGrab(lift.target);
    // Keep recent pointer samples independent of the rendering frame rate.
    const time = e.timeStamp;
    lift.samples.push({ time, position: lift.target.clone() });
    while (lift.samples.length > 1 && lift.samples[1].time <= time - 120) lift.samples.shift();
  }
  function cancelDrag() {
    if (!drag) return;
    clearTimeout(drag.timer);
    if (drag.lift) physics.releaseGrab();
    const id = drag.id;
    drag = null;
    delete stage.dataset.holding;
    if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
    schedule();
  }
  function beginDrag(e) {
    if (!e.isPrimary || e.button !== 0) return;
    cancelDrag();
    if (e.pointerType === 'mouse') canvas.focus({ preventScroll: true });
    let hit;
    if (tabletopActive() && physics) {
      hit = e.target === bottleTip && tipTarget
        ? { bottle: tipTarget, localPoint: new T.Vector3(0, tipTarget.height, 0) }
        : pickBottle(e);
    }
    drag = {
      id: e.pointerId, startX: e.clientX, startY: e.clientY,
      moved: false, x: e.clientX, y: e.clientY, touch: e.pointerType === 'touch',
      bottle: hit?.bottle, localPoint: hit?.localPoint,
    };
    if (hit) drag.timer = setTimeout(liftBottle, 350);
    if (!drag.touch || hit) canvas.setPointerCapture(e.pointerId);
  }
  bottleTip.onpointerdown = canvas.onpointerdown = beginDrag;
  canvas.onpointermove = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    if (drag.lift) {
      moveBottle(e);
      return;
    }
    if (Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) > 6) {
      drag.moved = true;
      clearTimeout(drag.timer);
    }
    if (drag.bottle && !drag.moved) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (drag.touch && Math.abs(dy) > Math.abs(dx)) return;
    rotate(dx, drag.touch ? 0 : dy);
    drag.x = e.clientX;
    drag.y = e.clientY;
  };
  canvas.onpointerup = (e) => {
    if (drag?.id !== e.pointerId) return;
    if (drag.lift) {
      moveBottle(e);
      const { target, samples } = drag.lift;
      const first = samples[0];
      const elapsed = T.MathUtils.clamp(e.timeStamp - first.time, 16, 120);
      const velocity = target.clone().sub(first.position).multiplyScalar(1000 / elapsed);
      const ahead = space.camera.getWorldDirection(new T.Vector3());
      ahead.y = 0;
      velocity.addScaledVector(ahead.normalize(), Math.max(0, velocity.y) * 0.8);
      physics.releaseGrab(velocity.clampLength(0, 6));
      drag.lift = null;
    } else if (!drag.moved && drag.bottle) tipBottle(drag.bottle);
    cancelDrag();
  };
  canvas.onpointercancel = canvas.onlostpointercapture = (e) => {
    if (drag?.id === e.pointerId) cancelDrag();
  };
  for (const surface of [canvas, bottleTip]) {
    surface.addEventListener('contextmenu', (e) => {
      if (drag?.bottle) e.preventDefault();
    });
    for (const type of ['touchstart', 'touchmove']) {
      surface.addEventListener(type, (e) => {
        if (!drag?.bottle || e.touches.length !== 1) return;
        if (e.cancelable) e.preventDefault();
        e.stopPropagation();
      }, { passive: false });
    }
  }
  bindCanvasPinch(
    canvas,
    (scale) => {
      if (drag?.lift || !space || (patrolControls() && !inspection?.allowsOrbit)) return;
      if (!patrolControls() || !inspection.orbitPlaced(0, 0, scale)) {
        zoom = T.MathUtils.clamp(zoom / scale, 0.75, 2.5);
      }
      schedule();
    },
    cancelDrag,
  );
  canvas.onkeydown = (e) => {
    if (drag?.lift) {
      if (e.key === 'Escape') cancelDrag();
      return;
    }
    if (['ArrowLeft', 'ArrowRight'].includes(e.key)) {
      e.preventDefault();
      rotate(e.key === 'ArrowLeft' ? -18 : 18, 0);
    } else if (walkKeys.includes(e.code) && canWalk() && !e.metaKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault();
      if (!walking) {
        walkEye.copy(space.camera.position);
        space.camera.getWorldDirection(forward).negate();
        walkAngles.setFromVector3(forward);
        last = 0;
        walking = true;
      }
      held.add(e.code);
      schedule();
    } else if (e.key === 'Escape' && walking) {
      resetView();
    }
  };
  canvas.onkeyup = (e) => held.delete(e.code);
  canvas.onblur = () => held.clear();
  window.addEventListener('blur', () => {
    held.clear();
    cancelDrag();
  });
  new ResizeObserver(() => {
    space?.resize(stage.dataset.compare === 'true');
    schedule();
  }).observe(canvas);
  new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    if (!visible) cancelDrag();
    last = 0;
    if (visible && !busy) start();
    syncPreviews();
    schedule();
  }).observe(stage);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) cancelDrag();
    held.clear();
    syncPreviews();
    schedule();
  });
  low.addEventListener('change', () => setPreviews(!low.matches));
  document.querySelectorAll('dialog').forEach((d) => {
    new MutationObserver(syncPreviews).observe(d, { attributes: true, attributeFilter: ['open'] });
    d.addEventListener('close', schedule);
  });
}
