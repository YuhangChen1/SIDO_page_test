import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { media } from '../data/watch.js';

const draco = new DRACOLoader(new T.LoadingManager().setURLModifier(window.sidoAsset)).setDecoderPath('lib/three/examples/jsm/libs/draco/gltf/').setWorkerLimit(2);
const loader = new GLTFLoader().setDRACOLoader(draco);
export const clamp = (x) => Math.max(0, Math.min(1, x));
export const smooth = (x) => {
  const t = clamp(x);
  return t * t * (3 - 2 * t);
};
export const between = (x, a, b) => smooth((x - a) / (b - a));
export const vec = (a) => new T.Vector3(...a);
export function studio(canvas) {
  const touch = matchMedia('(pointer: coarse)').matches;
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: !touch,
    alpha: false,
    powerPreference: touch ? 'low-power' : 'high-performance',
  });
  renderer.toneMapping = T.ACESFilmicToneMapping;
  const world = new T.Scene();
  world.background = new T.Color(0x130f1c);
  const source = new RoomEnvironment(),
    pmrem = new T.PMREMGenerator(renderer);
  world.environment = pmrem.fromScene(source, 0.05).texture;
  source.dispose();
  pmrem.dispose();
  const fill = new T.HemisphereLight(0xfff2dc, 0x8a8099, 1.15),
    sun = new T.DirectionalLight(0xffecd5, 1.65);
  sun.position.set(3, 9, 5);
  world.add(fill, sun);
  const camera = new T.PerspectiveCamera(46, 1, 0.022, 300);
  function resize(inspectDetail = false) {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (w && h) {
      // Match the display in Capture while keeping large viewports within five megapixels.
      const ratio = touch
        ? Math.min(devicePixelRatio, 1.5, Math.sqrt(1_000_000 / (w * h)))
        : inspectDetail
        ? Math.min(devicePixelRatio, Math.sqrt(5_000_000 / (w * h)))
        : Math.min(devicePixelRatio, 1.5);
      renderer.setDrawingBufferSize(w, h, ratio);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }
  }
  return { world, renderer, camera, fill, sun, resize };
}
export async function model(file, signal) {
  const r = await fetch(media(file + '.glb'), { signal });
  if (!r.ok) throw new Error(file + ' ' + r.status);
  const bytes = await r.arrayBuffer();
  signal?.throwIfAborted();
  const result = (await loader.parseAsync(bytes, '')).scene;
  if (signal?.aborted) {
    release(result);
    signal.throwIfAborted();
  }
  return result;
}
export async function motion(file, signal) {
  const r = await fetch(media(file + '.json'), { signal });
  if (!r.ok) throw new Error(file + ' ' + r.status);
  return r.json();
}
export function release(root) {
  const resources = new Set(),
    bitmaps = new Set();
  root.traverse((n) => {
    if (n.geometry) resources.add(n.geometry);
    for (const m of [].concat(n.material || [])) {
      resources.add(m);
      for (const t of Object.values(m))
        if (t?.isTexture) {
          resources.add(t);
          bitmaps.add(t.source?.data);
        }
    }
  });
  resources.forEach((r) => r.dispose());
  bitmaps.forEach((b) => b?.close?.());
  root.removeFromParent();
}
const axisX = vec([1, 0, 0]),
  axisY = vec([0, 1, 0]),
  axisZ = vec([0, 0, 1]);
// The workbench, fixture and Panda motion share this exported tabletop datum.
const workbenchTop = 0.930045;
export function robot(type, mesh, frames, workspace) {
  const root = new T.Group(),
    heading = new T.Group(),
    coords = new T.Group();
  root.add(heading);
  heading.add(coords);
  coords.rotation.x = -Math.PI / 2;
  coords.add(mesh);
  const links = new Map();
  mesh.traverse((n) => links.set(n.name, { node: n, rot: n.quaternion.clone(), pos: n.position.clone() }));
  const q = new T.Quaternion();
  function rotate(name, axis, angle) {
    const link = links.get(name);
    link.node.quaternion.copy(link.rot).multiply(q.setFromAxisAngle(axis, angle));
  }
  let stone;
  if (type === 'panda') {
    // Move the static abrasive tray and its contents clear of the receiving fixture.
    workspace?.traverse((part) => {
      if (part.material?.name === 's12_ply' || part.material?.name === 'Finish___stones___SiC')
        part.position.z -= 0.115;
    });
    heading.position.set(8.54, workbenchTop + 0.012, -11.02);
    heading.rotation.y = T.MathUtils.degToRad(-162);
    const tray = new T.Group();
    tray.position.set(7.94, workbenchTop + 0.001, -10.98);
    tray.rotation.y = (-8 * Math.PI) / 180;
    root.add(tray);
    const metal = new T.MeshStandardMaterial({ color: 0x545967, metalness: 0.68, roughness: 0.4 });
    for (const [x, y, z, w, h, d] of [
      [0, 0.003, 0, 0.24, 0.006, 0.16],
      [-0.118, 0.013, 0, 0.004, 0.02, 0.16],
      [0.118, 0.013, 0, 0.004, 0.02, 0.16],
      [0, 0.013, -0.078, 0.24, 0.02, 0.004],
      [0, 0.013, 0.078, 0.24, 0.02, 0.004],
    ]) {
      const m = new T.Mesh(new T.BoxGeometry(w, h, d), metal);
      m.position.set(x, y, z);
      tray.add(m);
    }
    stone = new T.Mesh(
      new T.BoxGeometry(0.09, 0.044, 0.055),
      new T.MeshStandardMaterial({ color: 0x71594c, roughness: 0.92 }),
    );
    root.add(stone);
  }
  const legs = ['FL', 'FR', 'RL', 'RR'];
  function poseAt(t) {
    const f = frames[Math.min(frames.length - 1, Math.round(clamp(t) * (frames.length - 1)))];
    if (type === 'panda') {
      f.q7.forEach((angle, i) => rotate('link' + (1 + i), axisZ, angle));
      for (const n of ['left_finger', 'right_finger']) {
        const l = links.get(n);
        l.node.position.copy(l.pos).addScaledVector(axisY.clone().applyQuaternion(l.rot), f.q_fg);
      }
      stone.position.set(f.st_xy[0], Math.max(workbenchTop + 0.001, f.st_bz) + 0.022, -f.st_xy[1]);
      stone.rotation.y = (f.st_yw * Math.PI) / 180;
    } else {
      heading.position.fromArray(f.p);
      heading.rotation.y = T.MathUtils.degToRad(f.yaw);
      coords.rotation.set(-Math.PI / 2, 0, 0);
      mesh.rotation.y = 0.021 * Math.cos(2 * f.phase);
      for (const leg of legs) {
        const phase = f.phase + (['FR', 'RL'].includes(leg) ? Math.PI : 0);
        rotate(leg + '_hip', axisX, (leg.endsWith('L') ? 0.04 : -0.04) + 0.025 * Math.sin(phase));
        rotate(leg + '_thigh', axisY, 0.72 + 0.26 * Math.sin(phase));
        rotate(leg + '_calf', axisY, -1.44 - 0.32 * Math.max(0, Math.cos(phase)));
      }
      root.updateMatrixWorld(true);
      let lowest = Infinity;
      for (const leg of legs) {
        const foot = links.get(leg + '_calf').node.localToWorld(new T.Vector3(0, 0, -0.213));
        lowest = Math.min(lowest, foot.y - 0.022);
      }
      heading.position.y += f.p[1] - lowest;
    }
    return f;
  }
  poseAt(0);
  return { root, mesh, poseAt, frames, tableHeight: type === 'panda' ? workbenchTop : undefined };
}
