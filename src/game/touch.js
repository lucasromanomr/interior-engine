const HOLD_DELAY = 320;
const DRAG_DISTANCE = 14;
const TURN_ANGLE = Math.PI / 7;

export function bindTouchGestures(canvas, actions) {
  const pointers = new Map();
  const options = { passive: false };
  let gesture, timer;

  function measurePair() {
    const [first, second] = pointers.values();
    const dx = second.x - first.x;
    const dy = second.y - first.y;
    return { distance: Math.hypot(dx, dy), angle: Math.atan2(dy, dx) };
  }

  function startFollowing() {
    if (gesture?.mode !== 'tap') return;
    gesture.mode = 'follow';
    actions.follow(gesture.x, gesture.y);
  }

  function stopFollowing() {
    clearTimeout(timer);
    if (gesture?.mode === 'follow') actions.release();
  }

  function cancel() {
    stopFollowing();
    pointers.clear();
    gesture = null;
  }

  function release(event) {
    if (!pointers.delete(event.pointerId) || !gesture) return;
    if (gesture.mode === 'pair') {
      if (pointers.size === 2) Object.assign(gesture, measurePair());
      if (!pointers.size) gesture = null;
      return;
    }
    const tap = gesture.mode === 'tap' && event.type === 'pointerup';
    stopFollowing();
    if (!pointers.size) gesture = null;
    if (tap) actions.tap(event.clientX, event.clientY);
  }

  const handlers = {
    pointerdown(event) {
      if (event.button) return;
      event.preventDefault();
      canvas.setPointerCapture(event.pointerId);
      const x = event.clientX;
      const y = event.clientY;
      pointers.set(event.pointerId, { x, y });
      if (pointers.size === 1) {
        if (actions.dismiss()) {
          gesture = { mode: 'dismissed' };
          return;
        }
        gesture = { mode: 'tap', x, y, startX: x, startY: y };
        timer = setTimeout(startFollowing, HOLD_DELAY);
      } else if (pointers.size === 2 && gesture.mode !== 'dismissed') {
        stopFollowing();
        gesture = { mode: 'pair', ...measurePair() };
      }
    },
    pointermove(event) {
      if (!pointers.has(event.pointerId)) return;
      const x = event.clientX;
      const y = event.clientY;
      pointers.set(event.pointerId, { x, y });
      if (gesture.mode === 'pair') {
        if (pointers.size !== 2) return;
        const { distance, angle } = measurePair();
        if (gesture.distance > 20 && distance > 20) actions.zoom(distance / gesture.distance);
        gesture.distance = distance;
        const turn = angle - gesture.angle;
        const delta = Math.atan2(Math.sin(turn), Math.cos(turn));
        if (Math.abs(delta) > TURN_ANGLE) {
          actions.rotate(Math.sign(delta));
          gesture.angle = angle;
        }
      } else if (gesture.mode !== 'dismissed') {
        Object.assign(gesture, { x, y });
        if (gesture.mode === 'follow') actions.follow(x, y);
        else if (Math.hypot(x - gesture.startX, y - gesture.startY) > DRAG_DISTANCE) {
          clearTimeout(timer);
          startFollowing();
        }
      }
    },
    pointerup: release,
    pointercancel: release,
    lostpointercapture: release,
    wheel(event) {
      event.preventDefault();
      actions.zoom(Math.exp(-event.deltaY * 0.0012));
    },
  };

  window.addEventListener('blur', cancel);
  for (const [type, handler] of Object.entries(handlers))
    canvas.addEventListener(type, handler, options);
  return () => {
    cancel();
    window.removeEventListener('blur', cancel);
    for (const [type, handler] of Object.entries(handlers))
      canvas.removeEventListener(type, handler, options);
  };
}
