// Keep pinch gestures on the canvas while CSS still allows one-finger scrolling.
export function bindCanvasPinch(canvas, zoom, onTouchPinch) {
  const options = { passive: false };
  let touchPinching = false;
  let previousTouch = null;
  let gestureScale = 0;
  const preventZoom = (event) => {
    if (event.cancelable) event.preventDefault();
  };
  function touchSample(touches) {
    if (touches.length !== 2) return null;
    const [a, b] = Array.from(touches);
    return {
      x: (a.clientX + b.clientX) / 2,
      y: (a.clientY + b.clientY) / 2,
      distance: Math.max(1, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)),
    };
  }
  function touchStart(event) {
    if (event.targetTouches.length < 2) return;
    preventZoom(event);
    touchPinching = true;
    previousTouch = touchSample(event.targetTouches);
    onTouchPinch?.();
  }
  function touchMove(event) {
    if (!touchPinching) return;
    preventZoom(event);
    const current = touchSample(event.targetTouches);
    if (current && previousTouch) {
      zoom(
        previousTouch.distance / current.distance,
        current.x - previousTouch.x,
        current.y - previousTouch.y,
      );
    }
    previousTouch = current;
  }
  function touchEnd(event) {
    previousTouch = null;
    touchPinching = event.targetTouches.length >= 2;
  }
  canvas.addEventListener('touchstart', touchStart, options);
  canvas.addEventListener('touchmove', touchMove, options);
  canvas.addEventListener('touchend', touchEnd);
  canvas.addEventListener('touchcancel', touchEnd);

  // Chromium and Firefox report trackpad pinch as a wheel event with Ctrl held.
  canvas.addEventListener(
    'wheel',
    (event) => {
      if (!event.ctrlKey) return;
      preventZoom(event);
      if (!touchPinching && !gestureScale) {
        zoom(Math.exp(Math.max(-0.16, Math.min(0.16, event.deltaY * 0.012))), 0, 0);
      }
    },
    options,
  );

  // Safari can send trackpad gestures to the document rather than the canvas.
  const capture = { ...options, capture: true };
  window.addEventListener(
    'gesturestart',
    (event) => {
      const target = event.target;
      const pageTarget =
        !(target instanceof Element) || target === document.body || target === document.documentElement;
      const atCanvas =
        target === canvas ||
        (pageTarget && document.elementFromPoint(event.clientX, event.clientY) === canvas) ||
        (pageTarget && !event.clientX && !event.clientY && canvas.matches(':hover'));
      if (!atCanvas) return;
      preventZoom(event);
      gestureScale = event.scale || 1;
    },
    capture,
  );
  window.addEventListener(
    'gesturechange',
    (event) => {
      if (!gestureScale) return;
      preventZoom(event);
      if (event.scale > 0) {
        if (!touchPinching) zoom(gestureScale / event.scale, 0, 0);
        gestureScale = event.scale;
      }
    },
    capture,
  );
  window.addEventListener(
    'gestureend',
    (event) => {
      if (!gestureScale) return;
      preventZoom(event);
      gestureScale = 0;
    },
    capture,
  );
}
