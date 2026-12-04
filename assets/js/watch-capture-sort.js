const binCount = 4096;
const binsPerMeter = 90;
const centerBin = binCount / 2;

export function depthBin(depth) {
  return Math.max(0, Math.min(binCount - 1, (centerBin - depth * binsPerMeter) | 0));
}

// Stable back-to-front order. Translation does not change the order.
export function createDepthSorter(positions) {
  const offsets = new Uint32Array(binCount);
  const keys = new Uint16Array(positions.length / 3);
  return ([x, y, z], order, ends) => {
    offsets.fill(0);
    for (let i = 0, j = 0; i < keys.length; i++, j += 3) {
      const key = depthBin(x * positions[j] + y * positions[j + 1] + z * positions[j + 2]);
      keys[i] = key;
      offsets[key]++;
    }
    let start = 0;
    for (let i = 0; i < binCount; i++) {
      const end = start + offsets[i];
      ends[i] = end;
      offsets[i] = start;
      start = end;
    }
    for (let i = 0; i < keys.length; i++) order[offsets[keys[i]]++] = i;
  };
}

export function depthBinEnds() {
  return new Uint32Array(binCount);
}
