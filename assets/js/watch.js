import { film, runs, media, chapters } from '../data/watch.js';
import { initRoom } from './watch-room.js';
import { initGallery } from './watch-gallery.js';
const byId = (id) => document.getElementById('watch-' + id);
const dialog = byId('film');
function button(parent, label, action) {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = label;
  b.onclick = action;
  parent.append(b);
  return b;
}
function mark(parent, index) {
  [...parent.children].forEach((b, i) => b.setAttribute('aria-pressed', String(i === index)));
}
const recording = document.getElementById('task-recording'),
  clip = document.getElementById('record-video'),
  choices = document.getElementById('record-runs'),
  wipe = document.getElementById('capture-wipe');
function playClip(key) {
  clip.src = media(key + '.mp4');
  clip.play().catch(() => {});
}
function openRecording(i) {
  document.getElementById('recording-title').textContent = chapters[i].title;
  recording.showModal();
  choices.replaceChildren();
  wipe.hidden = i !== 0;
  clip.hidden = i === 0;
  if (i === 3) {
    runs.forEach((r, k) =>
      button(choices, r.id + ' · ' + r.label, () => {
        mark(choices, k);
        playClip(r.clip);
      }),
    );
    mark(choices, 0);
    playClip(runs[0].clip);
  } else if (i > 0) playClip(chapters[i].clip);
}
wipe.querySelector('input').oninput = (e) => wipe.style.setProperty('--split', e.target.value + '%');
document.getElementById('record-close').onclick = () => {
  clip.pause();
  recording.close();
};
recording.addEventListener('close', () => clip.pause());
initRoom(openRecording);
initGallery();
const master = byId('master'),
  acts = byId('acts');
let filmBlob,
  seekId = 0;
async function seekFilm(time) {
  const id = ++seekId;
  try {
    if (!master.readyState)
      await new Promise((resolve) => master.addEventListener('loadedmetadata', resolve, { once: true }));
    // A simple static server can return the entire MP4 even for byte-range requests.
    // A local blob gives the native player a seekable source on those hosts.
    if (
      time > 0 &&
      !master.src.startsWith('blob:') &&
      (!master.seekable.length || master.seekable.end(master.seekable.length - 1) < time)
    ) {
      master.pause();
      filmBlob ??= fetch(media(film.file))
        .then(async (response) => {
          if (!response.ok) throw new Error('Film could not be loaded');
          return URL.createObjectURL(await response.blob());
        })
        .catch((error) => {
          filmBlob = null;
          throw error;
        });
      const url = await filmBlob;
      if (id !== seekId || !dialog.open) return;
      if (master.src !== url) {
        master.src = url;
        await new Promise((resolve) => master.addEventListener('loadedmetadata', resolve, { once: true }));
      }
    }
    if (id !== seekId || !dialog.open) return;
    master.currentTime = time;
    await master.play();
  } catch {
    if (id === seekId && dialog.open) master.controls = true;
  }
}
byId('film-open').addEventListener('click', (e) => {
  if (typeof dialog.showModal !== 'function') return;
  e.preventDefault();
  dialog.showModal();
  if (!master.hasAttribute('src')) master.src = media(film.file);
  master.play().catch(() => {});
});
byId('close').addEventListener('click', () => {
  master.pause();
  dialog.close();
});
dialog.addEventListener('cancel', () => master.pause());
dialog.addEventListener('close', () => {
  seekId++;
  master.pause();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) master.pause();
});
film.acts.forEach((a) => {
  const seconds = Math.floor(a.frame / film.fps);
  const clock = Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
  button(acts, clock + ' · ' + a.title, () => seekFilm(a.frame / film.fps));
});
master.addEventListener('timeupdate', () =>
  mark(acts, film.acts.filter((a) => a.frame <= master.currentTime * film.fps).length - 1),
);
