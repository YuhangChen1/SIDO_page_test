const reel = document.querySelector('#syn-reel');
const menu = document.querySelector('#syn-reel-scenes');
const cdn = 'https://static.cdn.inspatio.cn/sido-page/';
const thumbnailPath = 'assets/data/syn-reel-thumbnails.webp';
// The sprite contains one 140 × 104 frame per scene, stacked in this order.
const thumbnailIds = ['025', '029', '035', '058', '081', '089', '105', '118', '131', '135', '178', '188'];
// December 7 delivery: scene_summary.csv and distinct normalized labels in object_instances.parquet.
const sceneStats = {
  '025': { category: 'Industrial manufacturing', placements: 402, regions: 14, labels: 81 },
  '029': { category: 'Industrial manufacturing', placements: 466, regions: 16, labels: 89 },
  '035': { category: 'Warehousing', placements: 4483, regions: 12, labels: 51 },
  '058': { category: 'Warehousing', placements: 759, regions: 11, labels: 45 },
  '081': { category: 'Retail', placements: 2300, regions: 8, labels: 80 },
  '089': { category: 'Retail', placements: 6494, regions: 15, labels: 99 },
  '105': { category: 'Restaurant', placements: 662, regions: 13, labels: 144 },
  '118': { category: 'Restaurant', placements: 722, regions: 14, labels: 153 },
  '131': { category: 'Hotel', area: 361, placements: 191, regions: 13, labels: 93 },
  '135': { category: 'Hotel' },
  '178': { category: 'Residential', placements: 167, regions: 10, labels: 94 },
  '188': { category: 'Residential', area: 81, placements: 173, regions: 8, labels: 111 },
};
const number = new Intl.NumberFormat('en-US');

async function startReel() {
  const assets = window.SIDO_ASSETS ?? await fetch(new URL('../data/cdn.json', import.meta.url))
    .then(response => response.json());
  const clips = Object.keys(assets)
    .filter(path => /^assets\/video\/syn-demo\/syn-\d+\.mp4$/.test(path))
    .sort()
    .map(path => ({
      id: path.slice(path.lastIndexOf('-') + 1, -4),
      src: window.SIDO_ASSETS ? window.sidoAsset(path) : cdn + assets[path],
    }));
  if (!clips.length) return;

  const thumbnails = window.SIDO_ASSETS
    ? window.sidoAsset(thumbnailPath)
    : new URL('../data/syn-reel-thumbnails.webp', import.meta.url).href;
  const cards = clips.map(({ id }, index) => {
    const item = document.createElement('li');
    const card = document.createElement('button');
    card.type = 'button';
    card.setAttribute('aria-controls', 'syn-reel');
    const thumbnail = document.createElement('span');
    thumbnail.className = 'syn-reel-thumb';
    thumbnail.setAttribute('aria-hidden', 'true');
    const row = thumbnailIds.indexOf(id);
    if (row >= 0) {
      thumbnail.style.backgroundImage = `url("${thumbnails}")`;
      thumbnail.style.backgroundSize = `70px ${thumbnailIds.length * 52}px`;
      thumbnail.style.backgroundPosition = `0 -${row * 52}px`;
    }
    const copy = document.createElement('span');
    copy.className = 'syn-reel-card-copy';
    const title = document.createElement('strong');
    const { category, area, placements, regions, labels } = sceneStats[id] ?? {};
    title.textContent = category ?? 'Generated scene';
    copy.append(title);
    const lines = [
      [`Scene ${id}`, area == null ? '' : `${number.format(area)} m²`],
      [placements == null ? '' : `${number.format(placements)} object placements`],
      [
        regions == null ? '' : `${number.format(regions)} regions`,
        labels == null ? '' : `${number.format(labels)} object categories`,
      ],
    ];
    for (const line of lines) {
      const summary = line.filter(Boolean).join(' · ');
      if (!summary) continue;
      const detail = document.createElement('small');
      detail.textContent = summary;
      copy.append(detail);
    }
    card.append(thumbnail, copy);
    card.addEventListener('click', () => {
      if (card === activeCard && !reel.error) return;
      failures = 0;
      select(index);
    });
    item.append(card);
    menu.append(item);
    return card;
  });

  let current = 0;
  let failures = 0;
  let activeCard;
  function select(index) {
    current = index;
    activeCard?.removeAttribute('aria-current');
    activeCard = cards[index];
    activeCard.setAttribute('aria-current', 'true');
    const { offsetLeft, offsetTop, offsetWidth, offsetHeight } = activeCard.parentElement;
    if (offsetLeft < menu.scrollLeft || offsetLeft + offsetWidth > menu.scrollLeft + menu.clientWidth) {
      menu.scrollLeft = offsetLeft;
    }
    if (offsetTop < menu.scrollTop || offsetTop + offsetHeight > menu.scrollTop + menu.clientHeight) {
      menu.scrollTop = offsetTop;
    }
    reel.src = clips[index].src;
  }
  function advance() {
    select((current + 1) % clips.length);
  }
  reel.addEventListener('ended', advance);
  reel.addEventListener('playing', () => { failures = 0; });
  reel.addEventListener('error', () => {
    failures += 1;
    if (failures < clips.length) advance();
  });
  select(0);
}

const observer = new IntersectionObserver(([entry]) => {
  if (!entry.isIntersecting) return;
  observer.disconnect();
  startReel().catch(error => console.error('Could not load HiFiScenes-Syn previews', error));
}, { rootMargin: '300px' });
observer.observe(reel);
