import * as T from 'three';
import { egoComparison } from './watch-ego.js';
import { framePanel } from './watch-telemetry.js';

// Offsets are in each model link's local metric coordinates. These are virtual camera mounts.
const rigs = {
  panda: {
    mount: 'hand',
    eye: [0.109, 0, -0.05],
    forward: [-0.6, 0, 1],
    up: [-1, 0, 0],
    fov: 62,
    depth: 0.12,
    points: {
      base: ['link0', [0, 0, 0.1]],
      shoulder: ['link1'],
      upper: ['link3'],
      elbow: ['link4'],
      forearm: ['link5'],
      wrist: ['hand'],
      left: ['left_finger', [0, 0.004, 0.048]],
      right: ['right_finger', [0, 0.004, 0.048]],
    },
    chains: [
      ['base', 'shoulder', 'upper', 'elbow', 'forearm', 'wrist', 'left'],
      ['wrist', 'right'],
    ],
    labels: [
      ['base', 'Base', -1],
      ['wrist', 'Wrist', 1],
      ['left', 'Left finger', -1],
      ['right', 'Right finger', 1],
    ],
    cameraLabel: 'Wrist camera',
  },
  go2: {
    mount: 'base',
    eye: [0.335, 0, 0.035],
    forward: [1, 0, -0.1],
    up: [0, 0, 1],
    fov: 78,
    depth: 0.42,
    points: { body: ['base', [0, 0, 0.045]] },
    chains: [],
    labels: [
      ['body', 'Body', -1],
      ['eye', 'Front camera', 1],
      ['FLfoot', 'Left forefoot', -1],
      ['FRfoot', 'Right forefoot', 1],
    ],
    cameraLabel: 'Front camera',
  },
};
for (const leg of ['FL', 'FR', 'RL', 'RR']) {
  for (const joint of ['hip', 'thigh', 'calf']) rigs.go2.points[leg + joint] = [leg + '_' + joint];
  rigs.go2.points[leg + 'foot'] = [leg + '_calf', [0, 0, -0.213]];
  rigs.go2.chains.push(['body', leg + 'hip', leg + 'thigh', leg + 'calf', leg + 'foot']);
}
const aspect = 16 / 9;
const accent = 0x83dfcd;
const annotationLayer = 1;
function setOverlay(object, order) {
  object.layers.set(annotationLayer);
  object.renderOrder = order;
  object.frustumCulled = false;
  return object;
}
function button(text, parent, onClick) {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = text;
  b.onclick = onClick;
  parent.append(b);
  return b;
}
function svgNode(tag, parent) {
  const n = document.createElementNS('http://www.w3.org/2000/svg', tag);
  parent.append(n);
  return n;
}
export function robotPerspective(
  engine,
  actor,
  type,
  surface,
  controlsHost,
  playback,
  initialMode = 'placed',
  frameInfo,
) {
  const { world, renderer } = engine,
    spec = rigs[type];
  const mount = actor.mesh.getObjectByName(spec.mount);
  const points = Object.fromEntries(
    Object.entries({ ...spec.points, eye: [spec.mount, spec.eye] }).map(([key, [name, offset]]) => [
      key,
      {
        node: actor.mesh.getObjectByName(name),
        local: new T.Vector3(...(offset || [0, 0, 0])),
        world: new T.Vector3(),
      },
    ]),
  );
  const forward = new T.Vector3(...spec.forward).normalize(),
    up = new T.Vector3(...spec.up).normalize();
  const orientation = new T.Quaternion(),
    look = new T.Vector3(),
    projected = new T.Vector3();
  const fov = frameInfo?.headFov ?? spec.fov;
  const wristCamera = type === 'panda';
  const ego = new T.PerspectiveCamera(fov, aspect, wristCamera ? 0.025 : 0.009, 300),
    display = new T.PerspectiveCamera();
  const rearAim = new T.Vector3(),
    rearOffset = new T.Vector3(),
    heading = new T.Vector3();
  const rearOrbit = new T.Spherical(),
    sceneOrbit = new T.Spherical();
  const cameraUp = new T.Vector3(0, 1, 0);
  let rearYaw = 0,
    rearPitch = 0,
    rearZoom = 1;
  ego.name = 'Robot first person';
  display.name = 'Robot scene view';
  const target = new T.WebGLRenderTarget(wristCamera ? 640 : 384, wristCamera ? 360 : 216, {
    minFilter: T.LinearFilter,
    magFilter: T.LinearFilter,
    generateMipmaps: false,
  });
  const helpers = new T.Group();
  helpers.name = 'Robot inspection';
  world.add(helpers);
  const rigLines = spec.chains.flatMap((chain) =>
    chain.slice(1).flatMap((key, i) => [points[chain[i]], points[key]]),
  );
  const bodyGeo = new T.BufferGeometry();
  const xyz = new T.Float32BufferAttribute(new Float32Array(rigLines.length * 3), 3);
  xyz.setUsage(T.DynamicDrawUsage);
  bodyGeo.setAttribute('position', xyz);
  const line = new T.LineSegments(
    bodyGeo,
    new T.LineBasicMaterial({
      color: accent,
      depthTest: false,
      depthWrite: false,
      transparent: true,
      opacity: 0.85,
    }),
  );
  helpers.add(setOverlay(line, 4));
  const markerGeo = new T.BufferGeometry(),
    joints = Object.values(points),
    markers = new T.Float32BufferAttribute(new Float32Array(joints.length * 3), 3);
  markers.setUsage(T.DynamicDrawUsage);
  markerGeo.setAttribute('position', markers);
  const dots = new T.Points(
    markerGeo,
    new T.PointsMaterial({
      color: 0xc8fff4,
      size: 3.2,
      sizeAttenuation: false,
      depthTest: false,
      depthWrite: false,
    }),
  );
  helpers.add(setOverlay(dots, 5));
  const screenRig = new T.Group();
  screenRig.name = 'Robot camera frustum';
  helpers.add(screenRig);
  const d = spec.depth,
    h = d * Math.tan(T.MathUtils.degToRad(fov / 2)),
    w = h * aspect;
  const corners = [
    [-w, -h, -d],
    [w, -h, -d],
    [w, h, -d],
    [-w, h, -d],
  ];
  const rays = corners.flatMap((p, i) => [[0, 0, 0], p, p, corners[(i + 1) % 4]]);
  const screenCorners = corners.map((p) => new T.Vector3(...p));
  const corner = new T.Vector3();
  const frustum = new T.LineSegments(
    new T.BufferGeometry().setFromPoints(rays.map((p) => new T.Vector3(...p))),
    new T.LineBasicMaterial({ color: 0xf3ac77, transparent: true, opacity: 0.9, depthWrite: false }),
  );
  screenRig.add(setOverlay(frustum, 2));
  const screen = new T.Mesh(
    new T.PlaneGeometry(2 * w, 2 * h),
    new T.MeshBasicMaterial({ map: target.texture, side: T.DoubleSide, depthTest: true, depthWrite: true }),
  );
  screen.name = 'Live robot camera image';
  screen.position.z = -d;
  screenRig.add(setOverlay(screen, 1));
  // The monitor and overlays occupy layer 1. The robot camera renders only the physical scene on layer 0.
  const svg = svgNode('svg', surface);
  svg.classList.add('robot-labels');
  svg.setAttribute('aria-hidden', 'true');
  const labels = spec.labels.map(([key, text, side]) => {
    const g = svgNode('g', svg);
    const leader = svgNode('line', g),
      pin = svgNode('circle', g),
      box = svgNode('rect', g),
      label = svgNode('text', g);
    pin.setAttribute('r', 2.7);
    box.setAttribute('rx', 4);
    box.setAttribute('height', 17);
    label.textContent = text;
    g.dataset.anchor = key;
    return { g, leader, pin, box, label, point: points[key], side, width: text.length * 6 + 12 };
  });
  const comparison =
    frameInfo?.pair && egoComparison(surface, frameInfo.pair, actor.frames.length, playback.interact);
  const notes = frameInfo && framePanel(surface, actor.frames, { type, ...frameInfo });
  const bar = document.createElement('div');
  bar.className = 'robot-toolbar';
  controlsHost.append(bar);
  const views = document.createElement('div');
  views.className = 'robot-modes';
  views.setAttribute('role', 'group');
  views.setAttribute('aria-label', 'Robot perspective');
  bar.append(views);
  let mode = initialMode,
    labelOn = true,
    blend = 0,
    fromBlend = 0,
    toBlend = 0,
    rearBlend = Number(initialMode === 'placed'),
    fromRear = rearBlend,
    toRear = rearBlend,
    started = 0,
    duration = 0,
    lastSample = -1;
  const buttons = new Map();
  for (const [key, name] of [
    ['scene', '3D view'],
    ['placed', 'Camera in 3D'],
    ['ego', 'First person'],
  ]) {
    const b = button(name, views, () => select(key));
    b.dataset.view = key;
    if (key !== 'scene') b.title = 'Virtual ' + spec.cameraLabel.toLowerCase();
    buttons.set(key, b);
  }
  const motion = document.createElement('div');
  motion.className = 'robot-motion';
  bar.append(motion);
  const labelsButton = button('Labels', motion, () => {
    labelOn = !labelOn;
    playback.interact();
    sync();
    playback.draw();
  });
  const play = button('Play', motion, () => {
    playback.interact();
    playback.setPlaying(!playback.playing());
    sync();
    playback.draw();
  });
  const scrub = document.createElement('input');
  scrub.type = 'range';
  scrub.min = '0';
  scrub.max = String(actor.frames.length - 1);
  scrub.step = '1';
  scrub.value = '0';
  scrub.setAttribute('aria-label', 'Robot motion frame');
  motion.append(scrub);
  scrub.oninput = () => {
    playback.interact();
    playback.setPlaying(false);
    playback.seek(+scrub.value / (actor.frames.length - 1));
    sync();
    playback.draw();
  };
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  function sync() {
    bar.dataset.view = mode;
    for (const [key, b] of buttons) b.setAttribute('aria-pressed', String(key === mode));
    labelsButton.setAttribute('aria-pressed', String(labelOn));
    labelsButton.disabled = mode === 'ego';
    play.textContent = playback.playing() ? 'Pause' : 'Play';
    play.setAttribute('aria-label', playback.playing() ? 'Pause robot motion' : 'Play robot motion');
  }
  function select(key) {
    playback.interact();
    if (key === mode) {
      if (key === 'placed') resetPlacedView();
      playback.draw();
      return;
    }
    fromBlend = blend;
    toBlend = key === 'ego' ? 1 : 0;
    fromRear = rearBlend;
    toRear = Number(key === 'placed');
    if (key === 'placed') resetPlacedView();
    started = performance.now();
    duration =
      reduced.matches || (wristCamera && (key === 'ego' || mode === 'ego'))
        ? 0
        : 650 * Math.max(Math.abs(toBlend - fromBlend), Math.abs(toRear - fromRear));
    mode = key;
    sync();
    playback.draw();
  }
  function resetPlacedView() {
    rearYaw = rearPitch = 0;
    rearZoom = 1;
  }
  function orbitPlaced(dx, dy, zoom = 1) {
    if (mode !== 'placed') return false;
    rearYaw -= dx * 0.006;
    rearPitch = T.MathUtils.clamp(rearPitch + dy * 0.005, -0.6, 0.55);
    rearZoom = T.MathUtils.clamp(rearZoom * zoom, 0.6, 2.2);
    return true;
  }
  function frameRear(external) {
    if (wristCamera) {
      rearAim.copy(points.left.world).lerp(points.right.world, 0.5).lerp(points.wrist.world, 0.4);
      rearAim.y += 0.15;
      rearOffset.set(-0.34, 1.05, 1.08);
    } else {
      ego.getWorldDirection(heading);
      heading.y = 0;
      heading.normalize();
      rearAim.copy(points.body.world).addScaledVector(heading, 0.3);
      rearAim.y += 0.2;
      rearOffset.crossVectors(heading, cameraUp).multiplyScalar(0.55).addScaledVector(heading, -1.85);
      rearOffset.y = 0.74;
    }
    rearOrbit.setFromVector3(rearOffset);
    rearOrbit.theta += rearYaw;
    rearOrbit.phi += rearPitch;
    rearOrbit.radius *= rearZoom;
    if (rearBlend < 1) {
      // Orbit the actor during the transition to the camera-follow view.
      sceneOrbit.setFromVector3(rearOffset.copy(external.position).sub(rearAim));
      const angle = rearOrbit.theta - sceneOrbit.theta;
      rearOrbit.theta = sceneOrbit.theta + Math.atan2(Math.sin(angle), Math.cos(angle)) * rearBlend;
      rearOrbit.radius = T.MathUtils.lerp(sceneOrbit.radius, rearOrbit.radius, rearBlend);
      rearOrbit.phi = T.MathUtils.lerp(sceneOrbit.phi, rearOrbit.phi, rearBlend);
      external.getWorldDirection(look);
      look.multiplyScalar(sceneOrbit.radius).add(external.position).lerp(rearAim, rearBlend);
    } else {
      look.copy(rearAim);
    }
    rearOrbit.makeSafe();
    display.position.copy(rearAim).add(rearOffset.setFromSpherical(rearOrbit));
    display.lookAt(look);
    const portrait = external.aspect < 0.85;
    const rearFov =
      2 * Math.atan(Math.tan(T.MathUtils.degToRad(46 / 2)) * Math.max(1, 0.9 / external.aspect));
    display.fov = T.MathUtils.lerp(external.fov, T.MathUtils.radToDeg(rearFov), rearBlend);
    const { clientWidth: width, clientHeight: height } = renderer.domElement;
    const rightInset = surface.id === 'room-stage' && external.aspect > 1.25 ? 0.065 : 0;
    display.setViewOffset(
      width,
      height,
      -width * rightInset * rearBlend,
      height * (portrait ? 0.14 : 0.065) * rearBlend,
      width,
      height,
    );
  }
  function projectLabels(camera, width, height) {
    const gap = 19,
      margin = 8,
      top = 11,
      bottom = height - 26;
    const sides = [[], []];
    for (const l of labels) {
      projected.copy(l.point.world).project(camera);
      const on =
        projected.z >= -1 && projected.z <= 1 && Math.abs(projected.x) < 0.99 && Math.abs(projected.y) < 0.98;
      l.g.style.display = on ? '' : 'none';
      if (!on) continue;
      l.x = ((projected.x + 1) * width) / 2;
      l.y = ((1 - projected.y) * height) / 2;
      sides[l.side > 0 ? 1 : 0].push(l);
    }
    for (const side of sides) {
      side.sort((a, b) => a.y - b.y);
      let previous = top - gap;
      side.forEach((l) => {
        l.row = Math.max(previous + gap, Math.min(l.y, bottom));
        previous = l.row;
      });
      for (let i = side.length - 1; i >= 0; i--) {
        const l = side[i];
        l.row = Math.min(l.row, i === side.length - 1 ? bottom : side[i + 1].row - gap);
      }
      for (const l of side) {
        const reach = width < 500 ? 28 : 48;
        const bx = Math.max(
            margin,
            Math.min(width - l.width - margin, l.x + (l.side > 0 ? reach : -reach - l.width)),
          ),
          by = l.row - 8.5;
        const end = l.side > 0 ? bx : bx + l.width;
        l.leader.setAttribute('x1', l.x);
        l.leader.setAttribute('y1', l.y);
        l.leader.setAttribute('x2', end);
        l.leader.setAttribute('y2', l.row);
        l.pin.setAttribute('cx', l.x);
        l.pin.setAttribute('cy', l.y);
        l.box.setAttribute('x', bx);
        l.box.setAttribute('y', by);
        l.box.setAttribute('width', l.width);
        l.label.setAttribute('x', bx + 6);
        l.label.setAttribute('y', l.row + 3.5);
      }
    }
  }
  function hide() {
    comparison?.hide();
    delete surface.dataset.perspective;
    notes?.hide();
    helpers.visible = false;
    svg.style.display = 'none';
    bar.hidden = true;
  }
  function render(external, phase, now) {
    bar.hidden = false;
    helpers.visible = true;
    const sample = Math.round(T.MathUtils.clamp(phase, 0, 1) * (actor.frames.length - 1));
    notes?.update(sample);
    scrub.value = String(sample);
    sync();
    actor.root.updateWorldMatrix(true, true);
    for (const p of joints) p.world.copy(p.local).applyMatrix4(p.node.matrixWorld);
    mount.getWorldQuaternion(orientation);
    ego.position.copy(points.eye.world);
    ego.up.copy(up).applyQuaternion(orientation);
    look.copy(forward).applyQuaternion(orientation).add(ego.position);
    const frame = actor.frames[sample];
    if (frame.head) {
      ego.position.fromArray(frame.head);
      points.eye.world.copy(ego.position);
      ego.up.set(0, 1, 0);
      look.fromArray(frame.forward).add(ego.position);
    }
    ego.lookAt(look);
    ego.updateMatrixWorld();
    screenRig.position.copy(ego.position);
    screenRig.quaternion.copy(ego.quaternion);
    if (wristCamera) {
      const lowest = Math.min(
        ...screenCorners.map((point) => corner.copy(point).applyQuaternion(ego.quaternion).y),
      );
      const clearance = ego.position.y - actor.tableHeight - 0.012;
      screenRig.scale.setScalar(T.MathUtils.clamp(clearance / -lowest, 0, 1));
    }
    const u = duration ? Math.min(1, (now - started) / duration) : 1;
    const ease = u * u * (3 - 2 * u);
    blend = T.MathUtils.lerp(fromBlend, toBlend, ease);
    rearBlend = T.MathUtils.lerp(fromRear, toRear, ease);
    const placed = (mode === 'placed' || (mode === 'ego' && u < 1)) && blend < 0.76;
    screenRig.visible = placed;
    line.visible = dots.visible = labelOn && blend < 0.65;
    if (line.visible) {
      rigLines.forEach((p, i) => xyz.setXYZ(i, p.world.x, p.world.y, p.world.z));
      xyz.needsUpdate = true;
      joints.forEach((p, i) => markers.setXYZ(i, p.world.x, p.world.y, p.world.z));
      markers.needsUpdate = true;
    }
    if (placed && sample !== lastSample) {
      const prev = renderer.getRenderTarget();
      renderer.setRenderTarget(target);
      renderer.render(world, ego);
      renderer.setRenderTarget(prev);
      lastSample = sample;
    }
    display.copy(external, false);
    display.layers.enable(annotationLayer);
    if (rearBlend > 0) frameRear(external);
    if (blend > 0) {
      display.clearViewOffset();
      display.position.lerp(ego.position, blend);
      display.quaternion.slerp(ego.quaternion, blend);
      const egoFov =
        2 * Math.atan(Math.tan(T.MathUtils.degToRad(ego.fov / 2)) * Math.max(1, aspect / external.aspect));
      display.fov = T.MathUtils.lerp(display.fov, T.MathUtils.radToDeg(egoFov), blend);
      display.near = T.MathUtils.lerp(external.near, ego.near, blend);
      display.zoom = T.MathUtils.lerp(external.zoom, 1, blend);
      display.updateProjectionMatrix();
    }
    display.updateMatrixWorld();
    surface.dataset.perspective = mode;
    if (comparison && mode === 'ego' && blend >= 1) comparison.show(sample);
    else comparison?.hide();
    renderer.render(world, display);
    svg.style.display = line.visible ? '' : 'none';
    if (line.visible)
      projectLabels(display, renderer.domElement.clientWidth, renderer.domElement.clientHeight);
    if (u < 1) playback.draw();
  }
  function dispose() {
    comparison?.dispose();
    delete surface.dataset.perspective;
    notes?.dispose();
    helpers.removeFromParent();
    helpers.traverse((n) => {
      n.geometry?.dispose();
      n.material?.dispose();
    });
    target.dispose();
    svg.remove();
    bar.remove();
  }
  hide();
  return {
    render,
    hide,
    dispose,
    orbitPlaced,
    resetPlacedView,
    get allowsOrbit() {
      return mode !== 'ego';
    },
  };
}
