import loadPhysX from '../../lib/physx/physx-js-webidl.mjs';
import * as T from 'three';

export async function createTablePhysics(bottles, room) {
  const px = await loadPhysX({ locateFile: (name) => window.sidoAsset('lib/physx/' + name) }),
    api = px;
  const allocator = new px.PxDefaultAllocator(),
    errors = new px.PxDefaultErrorCallback();
  const foundation = api.CreateFoundation(api.PHYSICS_VERSION, allocator, errors),
    scale = new px.PxTolerancesScale();
  const physics = api.CreatePhysics(api.PHYSICS_VERSION, foundation, scale),
    desc = new px.PxSceneDesc(scale);
  const v = new px.PxVec3(0, -9.81, 0),
    pose = new px.PxTransform(px.PxIDENTITYEnum.PxIdentity);
  desc.gravity = v;
  desc.bounceThresholdVelocity = 0.5;
  desc.cpuDispatcher = api.DefaultCpuDispatcherCreate(0);
  desc.filterShader = api.DefaultFilterShader();
  const scene = physics.createScene(desc),
    material = physics.createMaterial(0.55, 0.5, 0.22);
  const wallMaterial = physics.createMaterial(0.45, 0.4, 0.48);
  const cooking = new px.PxCookingParams(scale);
  const shapes = new px.PxShapeFlags(
    px.PxShapeFlagEnum.eSCENE_QUERY_SHAPE | px.PxShapeFlagEnum.eSIMULATION_SHAPE,
  );
  const filter = new px.PxFilterData(1, 1, 0, 0),
    bodies = [],
    axis = new T.Vector3(),
    offset = new T.Vector3();
  const inverse = new T.Matrix4().copy(room.matrixWorld).invert();
  const point = new T.Vector3();
  const tabletop = room.getObjectByName('ConfTable_109_Monumental_Mesh');
  if (!tabletop?.isMesh) throw new Error('Conference table geometry is missing');
  const tableRay = new T.Raycaster();
  const down = new T.Vector3(0, -1, 0);
  const surfaceOrigin = new T.Vector3();
  function surfaceAt(x, z) {
    surfaceOrigin.set(x, 3, z);
    tableRay.set(surfaceOrigin, down);
    return tableRay.intersectObject(tabletop, false)[0]?.point.y;
  }
  function setPoints(data, vertices) {
    const points = new px.Vector_PxVec3(vertices.length / 3);
    const address = points.data().ptr;
    new Float32Array(px.HEAPU8.buffer, address, vertices.length).set(vertices);
    data.data = address;
    data.count = vertices.length / 3;
    data.stride = 12;
    return points;
  }
  function meshPoints(mesh, vertices, center) {
    const position = mesh.geometry.attributes.position;
    const matrix = new T.Matrix4().multiplyMatrices(inverse, mesh.matrixWorld);
    for (let i = 0; i < position.count; i++) {
      point.fromBufferAttribute(position, i).applyMatrix4(matrix).sub(center);
      vertices.push(point.x, point.y, point.z);
    }
  }
  function cookStaticMesh(mesh) {
    const vertices = [];
    meshPoints(mesh, vertices, new T.Vector3());
    const indices = mesh.geometry.index.array;
    const meshDesc = new px.PxTriangleMeshDesc();
    const points = setPoints(meshDesc.points, vertices);
    const triangles = new px.Vector_PxU32(indices.length);
    const address = triangles.data().ptr;
    px.HEAPU32.set(indices, address / 4);
    meshDesc.triangles.data = address;
    meshDesc.triangles.count = indices.length / 3;
    meshDesc.triangles.stride = 12;
    try {
      return api.CreateTriangleMesh(cooking, meshDesc);
    } finally {
      px.destroy(points);
      px.destroy(triangles);
      px.destroy(meshDesc);
    }
  }
  function cookBottle(bottle, center) {
    const vertices = [];
    bottle.group.traverse((mesh) => {
      if (mesh.isMesh && !mesh.name.startsWith('WaterVolume')) meshPoints(mesh, vertices, center);
    });
    const meshDesc = new px.PxConvexMeshDesc();
    const flags = new px.PxConvexFlags(px.PxConvexFlagEnum.eCOMPUTE_CONVEX);
    meshDesc.flags = flags;
    const points = setPoints(meshDesc.points, vertices);
    try {
      return api.CreateConvexMesh(cooking, meshDesc);
    } finally {
      px.destroy(points);
      px.destroy(flags);
      px.destroy(meshDesc);
    }
  }
  function vector(x, y, z) {
    v.x = x;
    v.y = y;
    v.z = z;
    return v;
  }
  function transform(x, y, z) {
    pose.p = vector(x, y, z);
    return pose;
  }
  function body(geo, p, dynamic, surfaceMaterial = material) {
    const a = dynamic ? physics.createRigidDynamic(p) : physics.createRigidStatic(p);
    const shape = physics.createShape(geo, surfaceMaterial, true, shapes);
    shape.setContactOffset(0.008);
    shape.setRestOffset(0.002);
    shape.setSimulationFilterData(filter);
    a.attachShape(shape);
    shape.release();
    scene.addActor(a);
    px.destroy(geo);
    if (dynamic) {
      a.setSolverIterationCounts(8, 2);
      a.setRigidBodyFlag(px.PxRigidBodyFlagEnum.eENABLE_SPECULATIVE_CCD, true);
    }
    return a;
  }
  function addStaticMesh(mesh, surfaceMaterial) {
    const collider = cookStaticMesh(mesh);
    if (!collider?.ptr) throw new Error('Could not cook collider for ' + mesh.name);
    body(new px.PxTriangleMeshGeometry(collider), transform(0, 0, 0), false, surfaceMaterial);
    collider.release();
  }
  addStaticMesh(tabletop, material);
  room.traverse((mesh) => {
    if (mesh.isMesh && /^(Wall_|North_DoorAlcoves_)/.test(mesh.name)) addStaticMesh(mesh, wallMaterial);
  });
  wallMaterial.release();
  body(new px.PxBoxGeometry(12, 0.08, 10), transform(-4.4, -1.59, 4.3), false);
  for (const b of bottles) {
    const { x, y, z } = b.base;
    const center = new T.Vector3(x, y + b.height / 2, z);
    const hull = cookBottle(b, center);
    if (!hull?.ptr) throw new Error('Could not cook a water bottle');
    const origin = Math.max(y, (surfaceAt(x, z) ?? y) + 0.004);
    const a = body(new px.PxConvexMeshGeometry(hull), transform(x, origin + b.height / 2, z), true);
    hull.release();
    px.PxRigidBodyExt.prototype.setMassAndUpdateInertia(a, 0.35);
    bodies.push([a, b, origin]);
  }
  px.destroy(cooking);
  const radius = 0.13;
  const sphereGeometry = new T.SphereGeometry(radius, 24, 16);
  const shadowGeometry = new T.PlaneGeometry(radius * 3, radius * 3).rotateX(-Math.PI / 2);
  const shadowMaterial = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexShader: `varying vec2 point;
      void main() {
        point = uv * 2.0 - 1.0;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `varying vec2 point;
      void main() {
        gl_FragColor = vec4(0.08, 0.045, 0.026, 0.43 * (1.0 - smoothstep(0.08, 1.0, length(point))));
      }`,
  });
  const balls = [0x2785e8, 0x3c9ff1, 0x2365c4].map((color, i) => {
    const mesh = new T.Mesh(sphereGeometry, new T.MeshStandardMaterial({ color, roughness: 0.28 }));
    mesh.name = 'Tabletop ball ' + (i + 1);
    const shadow = new T.Mesh(shadowGeometry, shadowMaterial);
    room.add(mesh, shadow);
    const actor = body(new px.PxSphereGeometry(radius), transform(i, -8, 0), true);
    px.PxRigidBodyExt.prototype.setMassAndUpdateInertia(actor, 2);
    return { actor, mesh, shadow };
  });
  let running = false,
    remainder = 0;
  let grabbed = null;
  const grabTarget = new T.Vector3(), followVelocity = new T.Vector3();
  const anchorOffset = new T.Vector3(), bounds = new T.Box3();
  let bottomOffset = 0;
  let sampleX = NaN, sampleZ = NaN, tableHeight;
  const lock = px.PxRigidDynamicLockFlagEnum;
  function lockGrabRotation(enabled) {
    for (const flag of [lock.eLOCK_ANGULAR_X, lock.eLOCK_ANGULAR_Y, lock.eLOCK_ANGULAR_Z]) {
      grabbed.setRigidDynamicLockFlag(flag, enabled);
    }
  }
  function grab(bottle, localPoint, target) {
    grabbed = bodies.find(([, entry]) => entry === bottle)?.[0];
    if (!grabbed) return false;
    const center = bottle.group.localToWorld(new T.Vector3(0, bottle.height / 2, 0));
    sampleX = sampleZ = NaN;
    anchorOffset.copy(localPoint);
    anchorOffset.y -= bottle.height / 2;
    anchorOffset.applyQuaternion(bottle.group.quaternion);
    bottomOffset = center.y - bounds.setFromObject(bottle.group, true).min.y;
    lockGrabRotation(true);
    grabbed.setAngularVelocity(vector(0, 0, 0));
    moveGrab(target);
    running = true;
    return true;
  }
  function moveGrab(target) {
    grabTarget.copy(target).sub(anchorOffset);
  }
  function releaseGrab(velocity = new T.Vector3()) {
    if (!grabbed) return;
    lockGrabRotation(false);
    grabbed.setLinearVelocity(vector(velocity.x, velocity.y, velocity.z));
    grabbed = null;
    running = true;
  }
  function reset() {
    releaseGrab();
    for (const [a, b, origin] of bodies) {
      const { x, z } = b.base;
      a.setGlobalPose(transform(x, origin + b.height / 2, z), false);
      a.setLinearVelocity(vector(0, 0, 0));
      a.setAngularVelocity(v);
      a.putToSleep();
      b.group.position.set(x, origin, z);
      b.group.quaternion.identity();
    }
    for (const [i, { actor, mesh, shadow }] of balls.entries()) {
      actor.setGlobalPose(transform(i, -8, 0), false);
      actor.setLinearVelocity(vector(0, 0, 0));
      actor.setAngularVelocity(v);
      actor.putToSleep();
      mesh.visible = shadow.visible = false;
    }
    running = false;
    remainder = 0;
  }
  function launch(bottle) {
    const anchor = bottle ?? bottles[0];
    if (!anchor) return;
    const candidates = [...bottles].sort(
      (a, b) => a.base.distanceToSquared(anchor.base) - b.base.distanceToSquared(anchor.base),
    );
    const targets = [];
    for (const candidate of candidates) {
      if (targets.every((item) => item.base.distanceTo(candidate.base) >= 0.65)) targets.push(candidate);
      if (targets.length === balls.length) break;
    }
    for (const [i, ball] of balls.entries()) {
      const { actor, mesh } = ball;
      const target = (targets[i] ?? candidates[i]).base;
      // Launch each ball from a different position on the table's long axis.
      axis.set(0.89, 0, -0.45).normalize();
      if ((target.x + 4.25) * axis.x + (target.z - 4.29) * axis.z < 0) axis.negate();
      const distance = 0.57 + 0.13 * i;
      const x = target.x - axis.x * distance,
        z = target.z - axis.z * distance;
      actor.setGlobalPose(transform(x, (surfaceAt(x, z) ?? target.y) + radius + 0.007, z));
      actor.setAngularVelocity(vector(0, 0, 0));
      const speed = 2.65 - 0.24 * i;
      actor.setLinearVelocity(vector(axis.x * speed, 0, axis.z * speed));
      mesh.visible = true;
      syncBall(ball);
    }
    running = true;
  }
  function tip(b, camera) {
    const pair = bodies.find(([, entry]) => entry === b);
    if (!pair) return false;
    const a = pair[0];
    axis.copy(b.group.position).sub(camera.position);
    axis.y = 0;
    axis.normalize();
    a.setLinearVelocity(vector(axis.x * 0.32, 0.13, axis.z * 0.32));
    a.setAngularVelocity(vector(axis.z * 9, 0, -axis.x * 9));
    running = true;
    return true;
  }
  function sync(a, mesh, halfHeight) {
    const tr = a.getGlobalPose(),
      pos = tr.p,
      rot = tr.q;
    mesh.quaternion.set(rot.x, rot.y, rot.z, rot.w);
    mesh.position.set(pos.x, pos.y, pos.z).sub(offset.set(0, halfHeight, 0).applyQuaternion(mesh.quaternion));
  }
  function syncBall({ actor, mesh, shadow }) {
    sync(actor, mesh, 0);
    const { x, y, z } = mesh.position;
    const surface = surfaceAt(x, z);
    shadow.visible = surface !== undefined && Math.abs(y - radius - surface) < 0.055;
    if (shadow.visible) shadow.position.set(x, surface + 0.003, z);
  }
  function advance(dt) {
    if (!running) return false;
    remainder += Math.min(dt, 0.075);
    while (remainder >= 1 / 90) {
      if (grabbed) {
        // Drive the dynamic body through the solver so furniture can block the drag.
        const { p } = grabbed.getGlobalPose();
        followVelocity.set(grabTarget.x - p.x, grabTarget.y - p.y, grabTarget.z - p.z)
          .multiplyScalar(65).clampLength(0, 4);
        // Sample along the next solver step, including when crossing the table edge.
        const x = p.x + followVelocity.x / 90, z = p.z + followVelocity.z / 90;
        if (!(Math.abs(x - sampleX) < 0.001 && Math.abs(z - sampleZ) < 0.001)) {
          sampleX = x;
          sampleZ = z;
          tableHeight = surfaceAt(x, z);
        }
        let minY = -1.51 + bottomOffset;
        if (tableHeight !== undefined && p.y >= tableHeight - 0.005) minY = tableHeight + bottomOffset + 0.003;
        followVelocity.y = T.MathUtils.clamp(followVelocity.y, (minY - p.y) * 90, (0.7 - p.y) * 90);
        grabbed.setLinearVelocity(vector(followVelocity.x, followVelocity.y + 9.81 / 90, followVelocity.z));
      }
      scene.simulate(1 / 90);
      scene.fetchResults(true);
      remainder -= 1 / 90;
    }
    for (const [a, b] of bodies) sync(a, b.group, b.height / 2);
    for (const ball of balls) if (ball.mesh.visible) syncBall(ball);
    running =
      !!grabbed || bodies.some(([a]) => !a.isSleeping()) ||
      balls.some(({ actor, mesh }) => mesh.visible && !actor.isSleeping());
    return running;
  }
  reset();
  return { reset, launch, tip, grab, moveGrab, releaseGrab, advance };
}
