import * as T from 'three';
import { createDepthSorter, depthBin, depthBinEnds } from './watch-capture-sort.js';
import { media } from '../data/watch.js';

const gaussianVertex = `
  uniform float pixels;
  uniform float pointLimit;
  uniform bool cutaway;
  uniform vec2 clipMargin;
  attribute vec3 covA;
  attribute vec3 covB;
  attribute vec4 rgba;
  flat varying vec4 color;
  flat varying vec4 ellipse;

  void main() {
    vec4 p = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * p;
    if (cutaway) {
      // Bounds along and across the #109 hall, from the reconstructed floor.
      vec2 room = mat2(0.89, 0.45, -0.45, 0.89) * position.xz;
      if (position.y > 0.86 || any(lessThan(room, vec2(-14.05, -2.4))) || any(greaterThan(room, vec2(2.25, 6.10)))) {
        gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        gl_PointSize = 1.0;
        return;
      }
    }
    if (gl_Position.w <= 0.0 || any(greaterThan(abs(gl_Position.xy), gl_Position.w * clipMargin))) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      gl_PointSize = 1.0;
      return;
    }
    float depth = max(0.045, -p.z);
    float focal = 0.5 * pixels * projectionMatrix[1][1];
    vec3 back = vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]);
    vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
    vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    vec3 dx = (right + back * p.x / depth) * focal / depth;
    vec3 dy = (up + back * p.y / depth) * focal / depth;
    mat3 cov = mat3(covA, vec3(covA.y, covB.x, covB.y), vec3(covA.z, covB.y, covB.z));
    // Project the original 3D covariance into screen space. A small low-pass term
    // stabilizes subpixel splats and fills the finest gaps from sampling.
    cov *= 1.32 / 128.0;
    float xx = max(0.0, dot(dx, cov * dx)) + 0.48;
    float xy = dot(dx, cov * dy);
    float yy = max(0.0, dot(dy, cov * dy)) + 0.48;
    float determinant = max(0.0001, xx * yy - xy * xy);
    float size = clamp(6.0 * sqrt(max(xx, yy)), 1.0, pointLimit);
    gl_PointSize = size;
    ellipse = vec4(yy, -xy, xx, size) / vec4(vec3(determinant), 1.0);
    color = rgba;
  }
`;
const gaussianFragment = `
  flat varying vec4 color;
  flat varying vec4 ellipse;
  void main() {
    vec2 d = vec2(gl_PointCoord.x - 0.5, 0.5 - gl_PointCoord.y) * ellipse.w;
    float q = ellipse.x*d.x*d.x + 2.0*ellipse.y*d.x*d.y + ellipse.z*d.y*d.y;
    float opacity = min(0.98, color.a * 1.20) * exp(-0.5 * q);
    if (q > 9.0 || opacity < 0.009) discard;
    gl_FragColor = vec4(color.rgb, opacity);
  }
`;

export async function loadRoomCapture(redraw) {
  const response = await fetch(media('capture-109-splats.bin.gz'));
  if (!response.ok) throw new Error('Scan unavailable');
  const bytes = await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const header = new DataView(bytes);
  const count = header.getUint32(0, true);
  if (!count || bytes.byteLength !== 28 + count * 22) throw new Error('Incomplete scan');
  const packedPositions = new Uint16Array(bytes, 28, count * 3);
  const packedCov = new Uint16Array(bytes, 28 + count * 6, count * 6);
  const colors = new Uint8Array(bytes, 28 + count * 18, count * 4);
  const positions = new Float32Array(count * 3);
  const covA = new Uint16Array(count * 3),
    covB = new Uint16Array(count * 3);
  const origins = [4, 8, 12].map((i) => header.getFloat32(i, true));
  const scales = [16, 20, 24].map((i) => header.getFloat32(i, true) / 65535);
  for (let i = 0; i < count * 3; i += 3) {
    for (let axis = 0; axis < 3; axis++) {
      positions[i + axis] = origins[axis] + packedPositions[i + axis] * scales[axis];
      covA[i + axis] = packedCov[2 * i + axis];
      covB[i + axis] = packedCov[2 * i + 3 + axis];
    }
  }

  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.BufferAttribute(positions, 3));
  geometry.setAttribute('covA', new T.Float16BufferAttribute(covA, 3));
  geometry.setAttribute('covB', new T.Float16BufferAttribute(covB, 3));
  geometry.setAttribute('rgba', new T.BufferAttribute(colors, 4, true));
  const order = new Uint32Array(count);
  const index = new T.BufferAttribute(order, 1).setUsage(T.DynamicDrawUsage);
  geometry.setIndex(index);
  const material = new T.ShaderMaterial({
    uniforms: {
      pixels: { value: 600 },
      pointLimit: { value: 96 },
      cutaway: { value: false },
      clipMargin: { value: new T.Vector2() },
    },
    vertexShader: gaussianVertex,
    fragmentShader: gaussianFragment,
    transparent: true,
    depthWrite: false,
  });
  const scan = new T.Scene();
  scan.background = new T.Color(0x25222a);
  const splats = new T.Points(geometry, material);
  splats.frustumCulled = false;
  scan.add(splats);

  let worker;
  try {
    worker = new Worker(window.SIDO_ASSETS?.['assets/js/watch-capture-worker.js'] ?? new URL('./watch-capture-worker.js', import.meta.url), { type: 'module' });
    worker.postMessage({ positions });
    worker.onerror = () => {
      worker.terminate();
      worker = null;
      redraw();
    };
  } catch {
    worker?.terminate();
    worker = null;
  }
  const direction = new T.Vector3(),
    sortedDirection = new T.Vector3();
  const ends = depthBinEnds();
  let sortOnMain,
    spareOrder = new Uint32Array(count),
    spareEnds = depthBinEnds();
  if (worker) {
    worker.onmessage = ({ data }) => {
      spareOrder = data.order;
      spareEnds = data.ends;
      order.set(spareOrder);
      ends.set(spareEnds);
      sortedDirection.fromArray(data.direction);
      index.needsUpdate = true;
      cacheValid = false;
      redraw();
    };
  }
  function sort(camera) {
    camera.getWorldDirection(direction);
    if (direction.dot(sortedDirection) > 0.999997) return;
    if (!worker || !sortedDirection.lengthSq()) {
      sortOnMain ??= createDepthSorter(positions);
      sortOnMain(direction.toArray(), order, ends);
      sortedDirection.copy(direction);
      index.needsUpdate = true;
    } else if (spareOrder) {
      // At most one job in flight. Each result schedules a frame for the newest camera pose.
      worker.postMessage({ direction: direction.toArray(), order: spareOrder, ends: spareEnds }, [
        spareOrder.buffer,
        spareEnds.buffer,
      ]);
      spareOrder = spareEnds = null;
    }
  }

  const cachedView = new T.Matrix4(),
    cachedProjection = new T.Matrix4();
  const size = new T.Vector2(),
    framebufferOrigin = new T.Vector2();
  const composite = new T.Scene(),
    screen = new T.Camera();
  const compositeMaterial = new T.ShaderMaterial({
    uniforms: {
      scanFrame: { value: null },
      meshFrame: { value: null },
      size: { value: size },
      divider: { value: 0 },
    },
    vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `
      uniform sampler2D scanFrame;
      uniform sampler2D meshFrame;
      uniform vec2 size;
      uniform float divider;
      void main() {
        vec2 uv = gl_FragCoord.xy / size;
        gl_FragColor = gl_FragCoord.x < divider ? texture2D(scanFrame, uv) : texture2D(meshFrame, uv);
      }
    `,
    depthTest: false,
    depthWrite: false,
  });
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2), compositeMaterial);
  quad.frustumCulled = false;
  composite.add(quad);
  let scanFrame,
    meshFrame,
    cacheValid = false,
    previousCut = -1,
    previousCutaway;
  const sceneRadius = Math.hypot(...scales.map((value) => value * 65535));

  return (engine, fraction, cutaway = false) => {
    const { renderer, world, camera } = engine;
    const w = renderer.domElement.clientWidth,
      h = renderer.domElement.clientHeight;
    const cut = Math.round(w * fraction);
    const ratio = renderer.getPixelRatio();
    renderer.getDrawingBufferSize(size);
    const sameView =
      cutaway === previousCutaway &&
      scanFrame?.image.width === size.x &&
      scanFrame.image.height === size.y &&
      cachedView.equals(camera.matrixWorldInverse) &&
      cachedProjection.equals(camera.projectionMatrix);
    if (!sameView) {
      cacheValid = false;
      cachedView.copy(camera.matrixWorldInverse);
      cachedProjection.copy(camera.projectionMatrix);
    }
    previousCutaway = material.uniforms.cutaway.value = cutaway;
    material.uniforms.pixels.value = h * ratio;
    material.uniforms.pointLimit.value = 96 * ratio;
    material.uniforms.clipMargin.value.set(1 + 96 / w, 1 + 96 / h);

    function renderScan() {
      sort(camera);
      // Exclude bins behind the near plane, including a margin for the angular
      // difference while the worker sorts the latest view.
      const slack = direction.distanceTo(sortedDirection) * sceneRadius;
      const farthestBin = depthBin(camera.position.dot(sortedDirection) - slack);
      geometry.setDrawRange(0, ends[farthestBin]);
      renderer.render(scan, camera);
    }

    if (cutaway) {
      previousCut = -1;
      renderScan();
      return;
    }
    // The camera is stationary while the divider is moved. Capture each source
    // at native resolution and composite later slider updates on the GPU.
    if (cacheValid || (sameView && cut !== previousCut)) {
      if (!cacheValid) {
        renderScan();
        renderer.copyFramebufferToTexture(framebufferOrigin, scanFrame);
        renderer.render(world, camera);
        renderer.copyFramebufferToTexture(framebufferOrigin, meshFrame);
        cacheValid = true;
      }
      compositeMaterial.uniforms.divider.value = Math.floor(cut * ratio);
      renderer.render(composite, screen);
    } else {
      if (!scanFrame || scanFrame.image.width !== size.x || scanFrame.image.height !== size.y) {
        scanFrame?.dispose();
        meshFrame?.dispose();
        scanFrame = new T.FramebufferTexture(size.x, size.y);
        meshFrame = new T.FramebufferTexture(size.x, size.y);
        compositeMaterial.uniforms.scanFrame.value = scanFrame;
        compositeMaterial.uniforms.meshFrame.value = meshFrame;
      }
      renderer.setScissorTest(true);
      try {
        if (cut) {
          renderer.setScissor(0, 0, cut, h);
          renderScan();
        }
        if (cut < w) {
          renderer.setScissor(cut, 0, w - cut, h);
          renderer.render(world, camera);
        }
      } finally {
        renderer.setScissorTest(false);
      }
    }
    previousCut = cut;
  };
}
