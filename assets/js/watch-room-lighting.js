import * as T from 'three';
import { vec } from './watch-space.js';

export const roomLightModes = ['Ceiling lights', 'Floor uplighting', 'Window daylight', 'Flashlight'];

export function roomLighting({ world, renderer, sun, fill, camera }, room) {
  const groups = roomLightModes.map((name) => {
    const group = new T.Group();
    group.name = name;
    group.visible = false;
    world.add(group);
    return group;
  });
  function spot(group, position, target, color, intensity, distance, angle, penumbra) {
    const light = new T.SpotLight(color, intensity, distance, angle, penumbra);
    light.position.fromArray(position);
    light.target.position.fromArray(target);
    group.add(light, light.target);
    return light;
  }

  for (const [x, z] of [
    [-1.8, 3.1],
    [-4.6, 4.5],
    [-7.4, 5.9],
    [-10.2, 7.3],
  ]) {
    spot(groups[0], [x, 0.66, z], [x, -0.74, z], 0xffe7c7, 7, 6, 1.04, 0.95);
  }
  // Use the V2 uplight and window positions in the exported Y-up coordinates.
  for (const [x, z] of [
    [-1.7, 6.8],
    [-5.8, 8.85],
    [-2.2, -0.25],
    [-6.2, 1.77],
  ]) {
    spot(
      groups[1],
      [x, -1.33, z],
      [x, 0.76, z + (z > 4 ? 0.65 : -0.65)],
      0xffb577,
      20,
      6,
      0.82,
      0.94,
    );
  }
  // Project a soft window opening onto the table, chairs and opposite wall.
  const pane = document.createElement('canvas');
  pane.width = pane.height = 128;
  const ctx = pane.getContext('2d');
  ctx.fillStyle = '#161616';
  ctx.fillRect(0, 0, 128, 128);
  ctx.filter = 'blur(2px)';
  ctx.fillStyle = '#fff';
  for (const x of [10, 66]) ctx.fillRect(x, 34, 51, 60);
  const daylight = spot(groups[2], [-2.9, 0.56, 7.38], [-5.4, -0.98, 2.8], 0xffebcd, 152, 15, 0.84, 0.62);
  daylight.map = new T.CanvasTexture(pane);
  const flash = spot(groups[3], [0, 0, 0], [0, 0, -1], 0xfff3de, 80, 19, 0.34, 0.88);
  for (const light of [daylight, flash]) {
    light.castShadow = true;
    light.shadow.mapSize.set(1024, 1024);
    light.shadow.camera.near = 0.1;
    light.shadow.normalBias = 0.009;
    light.shadow.bias = -0.00012;
  }
  // The daylight rig and its furniture are stationary while this preset is open.
  daylight.shadow.autoUpdate = false;
  const reflectance = new Map();
  room.traverse((mesh) => {
    if (!mesh.isMesh) return;
    mesh.castShadow = /^(ConfTable_|TableTop|Wall_|North_DoorAlcoves|Backrest|SeatCushion|WhiteSpandex|PET_|LabelSleeve|RedScrewCap)/.test(mesh.name);
    mesh.receiveShadow = true;
    for (const material of [].concat(mesh.material)) {
      if (material.isMeshStandardMaterial) reflectance.set(material, material.envMapIntensity);
    }
  });
  const cameraOffset = vec([0.17, -0.13, -0.1]);
  const white = new T.Color(0xffecd5);
  const neutral = new T.Color(0xfff2dc);
  const flashEye = new T.Vector3();
  const flashTarget = new T.Vector3();
  let previous = -1;

  return (mode) => {
    if (previous !== mode) {
      groups.forEach((group, index) => {
        group.visible = mode === index;
      });
      fill.color.set([0xffebd5, 0xe2c3ad, 0xd3e5ff, 0xb3c8e8][mode] ?? neutral);
      fill.intensity = [0.85, 0.4, 0.85, 0.22][mode] ?? 1.15;
      sun.color.set(mode === 2 ? 0xdbeaff : white);
      sun.intensity = [0.36, 0.09, 0.32, 0][mode] ?? 1.65;
      const reflection = [0.62, 0.19, 0.48, 0.075][mode] ?? 1;
      for (const [material, intensity] of reflectance) material.envMapIntensity = intensity * reflection;
      renderer.shadowMap.enabled = mode === 2 || mode === 3;
      if (renderer.shadowMap.enabled) renderer.shadowMap.type = T.PCFSoftShadowMap;
      if (mode === 2) daylight.shadow.needsUpdate = true;
      previous = mode;
    }
    if (mode === 3) {
      flashEye.copy(cameraOffset).applyMatrix4(camera.matrixWorld);
      camera.getWorldDirection(flashTarget).multiplyScalar(6).add(flashEye);
      flash.position.copy(flashEye);
      flash.target.position.copy(flashTarget);
    }
  };
}
