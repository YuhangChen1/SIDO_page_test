import { createDepthSorter } from './watch-capture-sort.js';

let sort;
self.onmessage = ({ data }) => {
  if (data.positions) {
    sort = createDepthSorter(data.positions);
    return;
  }
  const { direction, order, ends } = data;
  sort(direction, order, ends);
  self.postMessage({ direction, order, ends }, [order.buffer, ends.buffer]);
};
