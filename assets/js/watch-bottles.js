import * as T from 'three';

// Dimensions and resting poses come from the visible #109 bottle assemblies.
export function tabletopBottles(room) {
  const parts = new Map(),
    owners = new Map(),
    ray = new T.Raycaster();
  room.updateWorldMatrix(true, true);
  room.traverse((mesh) => {
    if (!mesh.isMesh) return;
    const material = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    const id = material?.name.match(/^P_109_Water_Bottle_([0-9]+)_/i)?.[1];
    if (id) {
      if (!parts.has(id)) parts.set(id, []);
      parts.get(id).push(mesh);
    }
  });
  const bottles = [];
  for (const meshes of parts.values()) {
    const bounds = new T.Box3();
    for (const mesh of meshes) bounds.expandByObject(mesh, true);
    const base = bounds.getCenter(new T.Vector3());
    base.y = bounds.min.y;
    const size = bounds.getSize(new T.Vector3());
    const group = new T.Group();
    room.add(group);
    group.position.copy(room.worldToLocal(base.clone()));
    for (const mesh of meshes) group.attach(mesh);
    const bottle = {
      group,
      base: group.position.clone(),
      height: size.y,
    };
    bottles.push(bottle);
    for (const mesh of meshes) owners.set(mesh, bottle);
  }
  const targets = [...owners.keys()];
  function hitAt(x, y, camera) {
    ray.setFromCamera({ x, y }, camera);
    const hit = ray.intersectObjects(targets, false)[0];
    if (!hit) return;
    const bottle = owners.get(hit.object);
    return { bottle, localPoint: bottle.group.worldToLocal(hit.point) };
  }
  function pick(x, y, camera, rect, tolerance) {
    const direct = hitAt(x, y, camera);
    if (direct) return direct;
    // Search outwards in CSS pixels. Each successful ray still lands on the bottle surface.
    for (let radius = 4; radius <= tolerance; radius += 4) {
      const samples = Math.ceil(2 * Math.PI * radius / 5);
      for (let i = 0; i < samples; i++) {
        const angle = 2 * Math.PI * i / samples;
        const hit = hitAt(x + 2 * radius * Math.cos(angle) / rect.width,
          y + 2 * radius * Math.sin(angle) / rect.height, camera);
        if (hit) return hit;
      }
    }
  }
  function nearest(camera) {
    const point = new T.Vector3();
    let best,
      distance = Infinity;
    for (const b of bottles) {
      b.group.localToWorld(point.set(0, b.height / 2, 0));
      point.project(camera);
      if (point.z < -1 || point.z > 1 || Math.abs(point.x) > 0.95 || Math.abs(point.y) > 0.95) continue;
      const d = point.x * point.x + point.y * point.y;
      if (d < distance) {
        distance = d;
        best = b;
      }
    }
    return best;
  }
  return { pick, nearest, bodies: bottles };
}
