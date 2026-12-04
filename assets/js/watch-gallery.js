import * as T from 'three';
import { studio, model, motion, robot, release, vec, clamp, smooth } from './watch-space.js';
import { robotPerspective } from './watch-perspective.js';
import { bindCanvasPinch } from './watch-pinch.js';
import { scenes, media } from '../data/watch.js';

const tasks = [
  {
    key: 'room-109',
    id: 'Hesai #109',
    title: 'Conference hall patrol',
    action: 'Unitree Go2 · Head camera in Isaac Sim',
    type: 'go2',
    route: 'route-109-head',
    poster: 'go2-109',
    reference: 'go2-109',
    initialMode: 'scene',
    pair: 'ego109',
    headFov: (2 * Math.atan(20.25 / 30) * 180) / Math.PI,
  },
  {
    key: 'fb52',
    id: 'S01 · FB52',
    title: 'Bearing housing factory',
    action: 'Unitree Go2 · 11.4 m machine-aisle patrol',
    type: 'go2',
    poster: 'go2-fb52',
    reference: 'go2-fb52',
    initialMode: 'scene',
    recordedFov: (2 * Math.atan(20.25 / 48) * 180) / Math.PI,
  },
  {
    key: 'workbench',
    title: 'Inspection workbench',
    id: 'Galvanized tray factory',
    action: 'Franka Panda · Pick and place',
    poster: 'workbench',
    type: 'panda',
    camera: { position: [7.42, 1.72, -9.25], target: [8.16, 1.18, -10.82], fov: 46.6 },
    reference: 'workbench',
  },
  {
    ...scenes[0],
    action: 'Unitree Go2 · Lobby traversal',
    type: 'go2',
    poster: 'go2-s05',
    reference: 'go2-s05',
  },
  {
    ...scenes[1],
    action: 'Unitree Go2 · Aisle traversal',
    type: 'go2',
    poster: 'go2-s03',
    reference: 'go2-s03',
  },
  { ...scenes[2], action: 'Assembly line · Lighting study' },
];
function lightingStudy(surface, controls, presets) {
  const images = presets.map(({ image, label }) => {
    const frame = document.createElement('img');
    frame.className = 'work-lighting-frame';
    frame.alt = 'Assembly line · ' + label;
    frame.src = media(image + '.webp');
    return frame;
  });
  surface.prepend(...images);
  const comparison = document.createElement('div');
  comparison.className = 'work-lighting-comparison';
  const slider = document.createElement('input');
  slider.type = 'range';
  slider.min = '0';
  slider.max = String(presets.length - 1);
  slider.step = '0.02';
  slider.value = '0';
  slider.setAttribute('aria-label', 'Compare assembly line lighting');
  const labels = document.createElement('div');
  labels.className = 'work-lighting-labels';
  labels.setAttribute('aria-hidden', 'true');
  for (const { label } of presets) {
    const name = document.createElement('span');
    name.textContent = label;
    labels.append(name);
  }
  comparison.append(slider, labels);
  controls.append(comparison);
  function update() {
    const value = slider.valueAsNumber;
    const closest = Math.round(value);
    const before = Math.floor(value);
    const after = Math.ceil(value);
    images.forEach((frame, index) => {
      frame.style.opacity = String(clamp(value - index + 1));
      frame.setAttribute('aria-hidden', String(index !== closest));
    });
    slider.setAttribute(
      'aria-valuetext',
      before === after
        ? presets[before].label
        : presets[before].label +
            ' to ' +
            presets[after].label +
            ', ' +
            Math.round((value - before) * 100) +
            '%',
    );
  }
  slider.oninput = update;
  update();
}
export function initGallery() {
  const track = document.getElementById('work-track'),
    dots = document.getElementById('work-dots'),
    play = document.getElementById('work-play');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let active = -1,
    visible = false,
    playing = !reduced.matches,
    advance = !reduced.matches,
    ended = false,
    engine,
    env,
    actor,
    inspection,
    controller,
    sceneTime = 0,
    raf = 0,
    last = 0,
    drag = null,
    manual = false,
    original = false,
    transition = null,
    loaded = false,
    chooseTimer;
  const globe = document.createElement('canvas');
  globe.id = 'work-canvas';
  globe.tabIndex = 0;
  globe.setAttribute('aria-label', 'Live workspace. Drag or use arrow keys to orbit.');
  const cards = tasks.map((s, i) => {
    const card = document.createElement('article');
    card.className = 'work-card';
    card.dataset.key = s.key;
    card.innerHTML =
      '<div class="work-window"><div class="work-caption"><small></small><h4></h4><p></p></div><div class="work-controls"></div></div>';
    const surface = card.querySelector('.work-window');
    const controls = card.querySelector('.work-controls');
    card.querySelector('small').textContent = s.id;
    card.querySelector('h4').textContent = s.title;
    card.querySelector('.work-caption p').textContent = s.action;
    controls.append(workspacePicker(i));
    if (s.lighting) {
      card.classList.add('work-lighting');
      lightingStudy(surface, controls, s.lighting);
    } else {
      surface.insertAdjacentHTML(
        'afterbegin',
        '<img class="work-poster" loading="lazy" alt=""><img class="work-reference" hidden alt="Original camera render">',
      );
      controls.insertAdjacentHTML(
        'beforeend',
        '<span class="work-status" role="status"></span><button class="work-view" type="button">Original camera</button><input class="work-blend" type="range" min="0" max="100" value="50" aria-label="Original frame opacity" hidden><button class="work-retry" type="button" hidden>Retry 3D</button>',
      );
      card.querySelector('.work-poster').src = media(s.poster + '.webp');
      card.querySelector('.work-poster').alt = s.title;
      const view = card.querySelector('.work-view');
      view.hidden = !!s.pair;
      view.onclick = switchMode;
      card.querySelector('.work-retry').onclick = () => activate(i, true);
      card.querySelector('.work-blend').oninput = (e) =>
        (card.querySelector('.work-reference').style.opacity = e.target.value / 100);
    }
    track.append(card);
    card.onclick = (e) => {
      if (i !== active && !e.target.closest('button,input')) go(i);
    };
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('aria-label', s.title);
    const thumb = document.createElement('img');
    thumb.src = media((s.poster ?? s.key) + '.webp');
    thumb.alt = '';
    thumb.loading = 'lazy';
    b.title = s.title;
    b.append(thumb);
    b.onclick = () => go(i);
    dots.append(b);
    return card;
  });
  function workspacePicker(index) {
    const picker = document.createElement('div');
    picker.className = 'work-picker';
    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'work-picker-toggle';
    trigger.setAttribute('aria-label', 'Switch workspace, ' + tasks[index].title);
    trigger.setAttribute('aria-haspopup', 'menu');
    trigger.setAttribute('aria-controls', 'workspace-menu-' + index);
    trigger.setAttribute('aria-expanded', 'false');
    const title = document.createElement('span');
    title.textContent = tasks[index].title;
    trigger.append(title);

    const menu = document.createElement('div');
    menu.className = 'work-picker-menu';
    menu.id = 'workspace-menu-' + index;
    menu.setAttribute('role', 'menu');
    menu.setAttribute('aria-label', 'Choose workspace');
    menu.hidden = true;
    const items = tasks.map((task, i) => {
      const item = document.createElement('button');
      item.type = 'button';
      item.setAttribute('role', 'menuitemradio');
      item.setAttribute('aria-checked', String(i === index));
      item.tabIndex = -1;
      item.textContent = task.title;
      item.onclick = () => {
        setOpen(false);
        go(i, true);
        if (i !== index) activate(i);
        cards[i].querySelector('.work-picker-toggle').focus({ preventScroll: true });
      };
      menu.append(item);
      return item;
    });
    function setOpen(open, focus = index) {
      trigger.setAttribute('aria-expanded', String(open));
      menu.hidden = !open;
      if (open) {
        advance = ended = pendingAuto = false;
        syncPlay();
        items[focus].focus();
      }
    }
    trigger.onclick = () => setOpen(menu.hidden);
    picker.onfocusout = (event) => {
      if (!picker.contains(event.relatedTarget)) setOpen(false);
    };
    picker.onkeydown = (event) => {
      if (event.key === 'Escape' && !menu.hidden) {
        event.preventDefault();
        event.stopPropagation();
        setOpen(false);
        trigger.focus();
        return;
      }
      const direction = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
      if (menu.hidden && direction) {
        event.preventDefault();
        setOpen(true, direction < 0 ? items.length - 1 : index);
      } else if (!menu.hidden && (direction || event.key === 'Home' || event.key === 'End')) {
        event.preventDefault();
        const current = items.indexOf(document.activeElement);
        const next =
          event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? items.length - 1
              : (current + direction + items.length) % items.length;
        items[next].focus();
      } else if (!menu.hidden && event.key === 'Tab') {
        trigger.focus();
        setOpen(false);
      }
    };
    picker.append(trigger, menu);
    return picker;
  }
  document.addEventListener('pointerdown', (event) => {
    const menu = cards[active]?.querySelector('.work-picker-menu');
    if (menu && !menu.hidden && !menu.parentElement.contains(event.target)) {
      menu.hidden = true;
      menu.previousElementSibling.setAttribute('aria-expanded', 'false');
    }
  });
  function go(i, direct = false) {
    const a = cards[i],
      x =
        track.scrollLeft +
        a.getBoundingClientRect().left -
        track.getBoundingClientRect().left -
        parseFloat(getComputedStyle(track).paddingLeft);
    track.scrollTo({ left: x, behavior: direct || reduced.matches ? 'instant' : 'smooth' });
  }
  function nearest() {
    const center = track.getBoundingClientRect().left + track.clientWidth / 2;
    return cards.reduce(
      (best, c, i) =>
        Math.abs(c.getBoundingClientRect().left + c.offsetWidth / 2 - center) <
        Math.abs(cards[best].getBoundingClientRect().left + cards[best].offsetWidth / 2 - center)
          ? i
          : best,
      0,
    );
  }
  function syncPlay() {
    play.textContent = ended ? 'Replay tour' : playing && advance ? 'Pause tour' : 'Play tour';
    play.setAttribute('aria-pressed', String(playing && advance));
  }
  function schedule() {
    if (!raf && visible && loaded && !document.hidden) raf = requestAnimationFrame(draw);
  }
  const pivot = new T.Vector3(),
    displacement = new T.Vector3(),
    polar = new T.Spherical();
  function nativeView() {
    const task = tasks[active];
    if (task.type === 'go2') {
      const f = actor.frames[0];
      return { position: f.eye, target: f.target, fov: task.recordedFov ?? 49 };
    }
    return task.camera;
  }
  function standardView(time) {
    const task = tasks[active],
      phase = clamp(time / 9);
    const n = nativeView();
    if (task.type === 'go2') {
      const f =
        actor.frames[Math.min(actor.frames.length - 1, Math.round(phase * (actor.frames.length - 1)))];
      return { position: vec(f.eye).add(vec([0.15, 0.1, 0.08])), target: vec(f.target), fov: 52 };
    }
    const at = vec(n.target),
      off = vec(n.position).sub(at);
    off.applyAxisAngle(vec([0, 1, 0]), 0.24 * Math.sin(phase * Math.PI));
    return { position: at.clone().add(off), target: at, fov: n.fov };
  }
  function applyPose(pos, at, fov) {
    engine.camera.position.copy(pos);
    pivot.copy(at);
    engine.camera.lookAt(at);
    engine.camera.fov = fov;
    engine.camera.updateProjectionMatrix();
  }
  function switchMode() {
    if (!loaded) return;
    const c = cards[active];
    advance = false;
    manual = false;
    ended = false;
    syncPlay();
    original = !original;
    last = 0;
    transition = {
      from: engine.camera.position.clone(),
      at: pivot.clone(),
      fov: engine.camera.fov,
      start: performance.now(),
      duration: reduced.matches ? 1 : 1050,
    };
    c.querySelector('.work-view').textContent = original ? 'Back to 3D' : 'Original camera';
    c.querySelector('.work-reference').hidden = true;
    c.querySelector('.work-blend').hidden = true;
    if (original) {
      sceneTime = 0;
      c.querySelector('.work-reference').src = media(tasks[active].reference + '.webp');
    }
    schedule();
  }
  function draw(now) {
    raf = 0;
    if (!visible || !loaded || document.hidden) return;
    const elapsed = (now - (last || now)) / 1000;
    last = now;
    if (playing && !original && !transition) sceneTime += Math.min(0.24, elapsed);
    if (sceneTime >= 9 && playing && !original) {
      if (advance) {
        if (active < cards.length - 1) {
          advance = false;
          go(active + 1);
          pendingAuto = true;
        } else {
          ended = true;
          advance = playing = false;
          syncPlay();
        }
      }
      sceneTime = advance || !playing ? 9 : 0;
    }
    const task = tasks[active],
      c = cards[active];
    const pose = actor?.poseAt(original ? 0 : sceneTime / 9);
    if (task.type === 'panda' && pose)
      c.querySelector('.work-status').textContent = pose.phase.replace(/^.*?  /, '').toLowerCase();
    if (!manual) {
      const native = nativeView(),
        v = original
          ? { position: vec(native.position), target: vec(native.target), fov: native.fov }
          : standardView(sceneTime);
      if (transition) {
        const u = clamp((now - transition.start) / transition.duration),
          a = smooth(u);
        applyPose(
          transition.from.clone().lerp(v.position, a),
          transition.at.clone().lerp(v.target, a),
          T.MathUtils.lerp(transition.fov, v.fov, a),
        );
        if (u >= 1) {
          transition = null;
          if (original) {
            const im = c.querySelector('.work-reference'),
              range = c.querySelector('.work-blend');
            im.hidden = range.hidden = false;
            im.style.opacity = range.value / 100;
          }
        }
      } else applyPose(v.position, v.target, v.fov);
    }
    dots.children[active].style.setProperty('--progress', Math.round((sceneTime / 9) * 100) + '%');
    if (inspection && !original) inspection.render(engine.camera, sceneTime / 9, now);
    else {
      inspection?.hide();
      engine.renderer.render(engine.world, engine.camera);
    }
    c.classList.add('live');
    if (transition || (playing && !original)) schedule();
  }
  let pendingAuto = false;
  async function activate(i, force = false) {
    if (i === active && !force) return;
    controller?.abort();
    const job = new AbortController();
    controller = job;
    loaded = false;
    inspection?.dispose();
    inspection = null;
    if (env) {
      release(env);
      env = null;
    }
    if (actor) {
      release(actor.root);
      actor = null;
    }
    active = i;
    original = manual = false;
    transition = null;
    sceneTime = last = 0;
    drag = null;
    if (pendingAuto) {
      advance = true;
      pendingAuto = false;
    }
    syncPlay();
    const s = tasks[i],
      c = cards[i];
    cards.forEach((it, k) => {
      it.classList.toggle('active', k === i);
      it.classList.remove('live');
      const reference = it.querySelector('.work-reference');
      if (reference) {
        reference.hidden = true;
        it.querySelector('.work-blend').hidden = true;
        it.querySelector('.work-view').textContent = 'Original camera';
      }
      it.querySelector('.work-controls').inert = k !== i;
      it.querySelector('.work-picker-menu').hidden = true;
      it.querySelector('.work-picker-toggle').setAttribute('aria-expanded', 'false');
      dots.children[k].setAttribute('aria-pressed', String(k === i));
    });
    if (s.lighting) {
      globe.remove();
      c.classList.add('live');
      dots.children[i].style.setProperty('--progress', '100%');
      if (playing && advance) {
        ended = true;
        playing = advance = false;
        syncPlay();
      }
      return;
    }
    c.querySelector('.work-window').prepend(globe);
    const status = c.querySelector('.work-status');
    status.textContent = 'Loading 3D…';
    c.querySelector('.work-retry').hidden = true;
    try {
      engine ??= studio(globe);
      engine.resize();
      const assets = await Promise.allSettled([
        model(s.key, job.signal),
        s.type ? model(s.type, job.signal) : null,
        s.type
          ? motion(s.route ?? (s.type === 'panda' ? 'panda-motion' : 'route-' + s.key), job.signal)
          : null,
      ]);
      if (job.signal.aborted || assets.some((x) => x.status === 'rejected')) {
        for (const a of assets.slice(0, 2)) if (a.status === 'fulfilled' && a.value) release(a.value);
        if (job.signal.aborted) return;
        throw assets.find((a) => a.status === 'rejected').reason;
      }
      env = assets[0].value;
      engine.world.add(env);
      if (s.type) {
        actor = robot(s.type, assets[1].value, assets[2].value, env);
        engine.world.add(actor.root);
        inspection = robotPerspective(
          engine,
          actor,
          s.type,
          c.querySelector('.work-window'),
          c.querySelector('.work-window'),
          {
            draw: schedule,
            playing: () => playing,
            setPlaying(value) {
              playing = value;
              last = 0;
              syncPlay();
            },
            seek(value) {
              sceneTime = value * 9;
            },
            interact() {
              advance = ended = false;
              syncPlay();
            },
          },
          s.initialMode,
          { subject: s.action.split(' · ').at(-1), pair: s.pair, headFov: s.headFov },
        );
      }
      loaded = true;
      status.textContent = s.type === 'go2' ? 'Kinematic gait' : 'Drag to orbit';
      engine.resize();
      schedule();
    } catch (error) {
      if (job.signal.aborted) return;
      console.warn('Workspace load:', error);
      status.textContent = '3D unavailable';
      c.querySelector('.work-retry').hidden = false;
    }
  }
  function orbit(dx, dy, zoom = 1) {
    if (!loaded || original || inspection?.allowsOrbit === false) return;
    advance = false;
    syncPlay();
    if (inspection?.orbitPlaced(dx, dy, zoom)) {
      schedule();
      return;
    }
    manual = true;
    displacement.copy(engine.camera.position).sub(pivot);
    polar.setFromVector3(displacement);
    polar.theta -= dx * 0.006;
    polar.phi = clamp((polar.phi + dy * 0.005) / Math.PI) * Math.PI;
    const distance = vec(nativeView().position).distanceTo(vec(nativeView().target));
    polar.radius = T.MathUtils.clamp(polar.radius * zoom, distance * 0.4, distance * 2.5);
    polar.makeSafe();
    engine.camera.position.copy(pivot).add(displacement.setFromSpherical(polar));
    engine.camera.lookAt(pivot);
    schedule();
  }
  globe.onpointerdown = (e) => {
    if (e.pointerType === 'touch' || original || inspection?.allowsOrbit === false || e.button !== 0) return;
    drag = { x: e.clientX, y: e.clientY, id: e.pointerId };
    globe.setPointerCapture(e.pointerId);
  };
  globe.onpointermove = (e) => {
    if (drag && e.pointerId === drag.id) {
      orbit(e.clientX - drag.x, e.clientY - drag.y);
      drag.x = e.clientX;
      drag.y = e.clientY;
    }
  };
  globe.onpointerup = globe.onpointercancel = () => (drag = null);
  globe.onkeydown = (e) => {
    if (['ArrowLeft', 'ArrowRight'].includes(e.key)) {
      e.preventDefault();
      orbit(e.key === 'ArrowLeft' ? -17 : 17, 0);
    }
  };
  bindCanvasPinch(globe, (zoom, dx, dy) => orbit(dx, dy, zoom));
  play.onclick = () => {
    if (ended || tasks[active]?.lighting) {
      ended = false;
      playing = advance = true;
      go(0);
    } else if (playing && advance) {
      playing = advance = false;
    } else {
      playing = advance = true;
      manual = false;
      if (original) switchMode();
      advance = true;
    }
    last = 0;
    syncPlay();
    schedule();
  };
  syncPlay();
  track.addEventListener(
    'scroll',
    () => {
      clearTimeout(chooseTimer);
      chooseTimer = setTimeout(() => {
        if (visible) activate(nearest());
      }, 100);
    },
    { passive: true },
  );
  new ResizeObserver(() => {
    engine?.resize();
    schedule();
  }).observe(track);
  new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    last = 0;
    if (visible) {
      activate(nearest());
      schedule();
    }
  }).observe(track);
  document.addEventListener('visibilitychange', () => {
    last = 0;
    schedule();
  });
}
