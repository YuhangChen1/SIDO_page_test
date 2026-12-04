// WATCH uses the December 3 V2 edit. The separate Hero has its own timeline.
export const media = (name) => window.sidoAsset('assets/watch/' + name);
export const chapters = [
  {
    title: 'Capture & reconstruction',
    image: 'gs-109',
    caption: 'Compare the original Gaussian scan with the simulation scene from the same camera.',
  },
  {
    title: 'Relighting',
    image: 'relight-109',
    clip: 'relight-109',
    preview: 'preview-relight-109',
    caption:
      'The room under four lighting setups: ceiling lights, floor uplighting, window daylight and a flashlight.',
  },
  {
    title: 'Tabletop collisions',
    image: 'physx-109',
    clip: 'physx-109',
    preview: 'preview-physx-109',
    previewPoster: 'preview-physx-109',
    previewAutoplay: true,
    caption:
      'Tap a bottle to tip it. Hold and drag up to lift it, then flick and release to throw. Release while still to drop it.',
  },
  {
    title: 'Go2 walkthrough',
    image: 'go2-109',
    caption: 'Follow Unitree Go2 along 6.7 m of carpet beside the conference table.',
  },
];
export const runs = [
  { id: '#109', label: 'Conference hall', kind: 'real', clip: 'go2-109' },
  { id: 'FB52', label: 'Bearing housing factory', kind: 'syn', clip: 'go2-fb52' },
  { id: '#103', label: 'Conference room', kind: 'real', clip: 'go2-103' },
  { id: '#036', label: 'Dining hall', kind: 'real', clip: 'go2-036' },
  { id: 'S05', label: 'Brackish House', kind: 'syn', clip: 'go2-s05' },
  { id: 'S03-007', label: 'Artisan grocery', kind: 'syn', clip: 'go2-s03' },
];
export const film = {
  file: 'film-v2.mp4',
  fps: 24,
  acts: [
    { frame: 0, title: 'Scene collection' },
    { frame: 172, title: 'Real to sim' },
    { frame: 824, title: 'Generated worlds' },
    { frame: 1558, title: 'Go2 walkthroughs' },
  ],
};
export const scenes = [
  {
    id: 'S05',
    key: 's05',
    title: 'Brackish House',
    view: 'The hotel entrance',
    camera: { position: [0.55, 1.58, -1.24], target: [-7.86, 1.33072, -3.96898], fov: 44.0959 },
  },
  {
    id: 'S03-007',
    key: 's03',
    title: 'Artisan grocery',
    view: 'The bottle display',
    camera: { position: [2.625, 1.149, -1.852], target: [2.52769, 0.92592, -2.20268], fov: 28.4093 },
  },
  {
    id: 'S01',
    key: 's01',
    title: 'Qianjin vise factory',
    view: 'The assembly line',
    lighting: [
      { label: 'Night shift', image: 's01' },
      { label: 'Daylight', image: 's01-daylight' },
      { label: 'Cool overhead', image: 's01-overhead' },
    ],
  },
];
