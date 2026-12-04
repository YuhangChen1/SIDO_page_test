import * as T from 'three';

export function roomRouteOverlay(group, points, color, width = 3) {
  const create = (tag) => {
    const element = document.createElementNS('http://www.w3.org/2000/svg', tag);
    group.append(element);
    return element;
  };
  const route = create('path');
  route.setAttribute('fill', 'none');
  route.setAttribute('stroke-width', String(width));
  route.setAttribute('stroke-linecap', 'round');
  route.setAttribute('stroke-linejoin', 'round');
  route.setAttribute('stroke', color);
  if (width < 3) route.setAttribute('stroke-opacity', '0.39');
  const start = create('circle'),
    end = create('circle'),
    head = create('circle');
  start.setAttribute('r', '4');
  end.setAttribute('r', '4');
  head.setAttribute('r', '6');
  start.setAttribute('fill', color);
  end.setAttribute('fill', color);
  head.setAttribute('fill', '#fff5df');
  head.setAttribute('stroke', color);
  head.setAttribute('stroke-width', '3');
  const projected = new T.Vector3();
  let positions = [];
  function move(marker, point) {
    marker.style.display = point ? '' : 'none';
    if (point) {
      marker.setAttribute('cx', point[0]);
      marker.setAttribute('cy', point[1]);
    }
  }
  return {
    draw(camera, width, height) {
      positions = points.map((point) => {
        projected.copy(point).project(camera);
        if (Math.abs(projected.z) > 1) return null;
        return [(((projected.x + 1) * width) / 2).toFixed(1), (((1 - projected.y) * height) / 2).toFixed(1)];
      });
      let pen = 'M';
      route.setAttribute(
        'd',
        positions
          .map((point) => {
            if (!point) {
              pen = 'M';
              return '';
            }
            const segment = pen + point.join(' ');
            pen = 'L';
            return segment;
          })
          .join(' '),
      );
      move(start, positions[0]);
      move(end, positions[positions.length - 1]);
      group.style.display = '';
    },
    seek(index) {
      move(head, positions[index]);
    },
    hide() {
      group.style.display = 'none';
    },
  };
}

export function go2RoomPreview(canvas, { renderer, world }, dog) {
  const { width, height } = canvas;
  const pixels = new Uint8Array(width * height * 4);
  const ctx = canvas.getContext('2d', { alpha: false });
  const frame = ctx.createImageData(width, height);
  const row = width * 4;
  const target = new T.WebGLRenderTarget(width, height, { depthBuffer: true });
  // Preserve the main viewport's output transform when rendering into the thumbnail.
  target.isXRRenderTarget = true;
  target.texture.colorSpace = renderer.outputColorSpace;
  const camera = new T.PerspectiveCamera(53, width / height, 0.02, 100);
  const look = new T.Vector3();
  return (index) => {
    const data = dog.poseAt(index / (dog.frames.length - 1));
    const previous = renderer.getRenderTarget();
    const wasVisible = dog.root.visible;
    dog.root.visible = true;
    camera.position.fromArray(data.eye);
    camera.lookAt(look.fromArray(data.target));
    try {
      renderer.setRenderTarget(target);
      renderer.render(world, camera);
      renderer.readRenderTargetPixels(target, 0, 0, width, height, pixels);
      for (let y = 0; y < height; y++) {
        const start = (height - y - 1) * row;
        frame.data.set(pixels.subarray(start, start + row), y * row);
      }
      ctx.putImageData(frame, 0, 0);
      canvas.hidden = false;
    } finally {
      renderer.setRenderTarget(previous);
      dog.root.visible = wasVisible;
    }
  };
}
