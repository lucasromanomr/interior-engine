import { MathUtils } from 'three';
import { bindTouchGestures } from './touch.js';

const MOVEMENT_KEYS = {
  KeyW: 'w',
  KeyA: 'a',
  KeyS: 's',
  KeyD: 'd',
  ArrowUp: 'w',
  ArrowLeft: 'a',
  ArrowDown: 's',
  ArrowRight: 'd',
  ShiftLeft: 'shift',
  ShiftRight: 'shift',
};

export function bindGameInput(game, scene, actions) {
  const canvas = scene.canvas;
  const wheelOptions = { passive: false };

  function dismissOverlays() {
    actions.closePanel();
    actions.hideHelp();
  }

  const shortcuts = {
    KeyC: actions.toggleCamera,
    KeyQ: () => actions.rotateCamera(-1),
    KeyE: () => actions.rotateCamera(1),
    KeyN: actions.toggleNight,
    KeyL: actions.toggleLight,
    KeyM: actions.toggleAudio,
    KeyP: actions.cycleWalls,
    KeyB: () => {
      if (scene.bairro) actions.toggleMap();
    },
  };

  const windowHandlers = {
    keydown(event) {
      if (
        canvas.closest('[inert]') ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        event.target.matches?.('input,select')
      )
        return;
      const movement = MOVEMENT_KEYS[event.code];
      if (movement) {
        game.teclas.add(movement);
        if (movement !== 'shift') {
          event.preventDefault();
          dismissOverlays();
        }
        return;
      }
      if (event.repeat) return;
      if (shortcuts[event.code]) shortcuts[event.code]();
      else if (event.code === 'Space' && !event.target.closest?.('#jpainel')) {
        event.preventDefault();
        if (game.preso) return;
        if (game.tarefa?.ocupa) return actions.interrupt();
        const target = actions.nearestTarget();
        if (target) actions.interact(target);
        else actions.noNearbyTarget();
      } else if (event.code === 'Escape') {
        if (actions.mobile?.dismiss()) return;
        if (actions.isPanelOpen()) actions.closePanel();
        else if (scene.bairro && actions.isMapOpen()) actions.toggleMap(false);
        else if (actions.isHelpOpen()) actions.hideHelp();
        else if (game.tarefa && !game.preso) actions.interrupt();
        else actions.end();
      }
    },
    keyup(event) {
      const movement = MOVEMENT_KEYS[event.code];
      if (movement) game.teclas.delete(movement);
    },
    blur() {
      game.teclas.clear();
      game.toque = null;
    },
    resize() {
      scene.sujo = true;
    },
  };

  const canvasHandlers = {
    pointermove(event) {
      const touch = game.toque;
      const view = game.vista;
      if (
        touch &&
        touch.id === event.pointerId &&
        view &&
        (touch.girou || Math.hypot(event.clientX - touch.x, event.clientY - touch.y) > 6)
      ) {
        touch.girou = true;
        game.mouse = null;
        view.destino = touch.az - (event.clientX - touch.x) * 0.007;
        view.inclina = MathUtils.clamp(touch.el + (event.clientY - touch.y) * 0.005, 0.1, 1.24);
        return;
      }
      if (event.pointerType !== 'touch') game.mouse = [event.clientX, event.clientY];
    },
    pointerleave() {
      game.mouse = null;
    },
    pointerdown(event) {
      if (event.button || !event.isPrimary) return;
      canvas.focus({ preventScroll: true });
      dismissOverlays();
      if (game.preso) return;
      canvas.setPointerCapture(event.pointerId);
      game.toque = {
        id: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        az: game.vista?.destino,
        el: game.vista?.inclina,
      };
    },
    lostpointercapture(event) {
      if (event.pointerId === game.toque?.id) game.toque = null;
    },
    pointerup(event) {
      const touch = game.toque;
      if (event.pointerId !== touch?.id) return;
      game.toque = null;
      if (
        touch.girou ||
        game.preso ||
        Math.hypot(event.clientX - touch.x, event.clientY - touch.y) > 8
      )
        return;
      if (event.pointerType === 'touch') navigator.vibrate?.(12);
      actions.selectPoint(event.clientX, event.clientY);
    },
    wheel(event) {
      event.preventDefault();
      const factor = Math.exp(event.deltaY * 0.0012);
      if (game.vista) {
        game.vista.zoom = MathUtils.clamp(game.vista.zoom * factor, 0.42, 2);
        return;
      }
      const zoom = scene.dentro?.k ? 'zoomDentro' : 'zoomFora';
      game[zoom] = Math.min(3, Math.max(0.35, game[zoom] * factor));
    },
  };

  const pointerHandlers = actions.mobile ? [] : Object.entries(canvasHandlers);
  const unbindTouch = actions.mobile && bindTouchGestures(canvas, actions.mobile);
  for (const [type, handler] of Object.entries(windowHandlers))
    window.addEventListener(type, handler);
  for (const [type, handler] of pointerHandlers) {
    canvas.addEventListener(type, handler, type === 'wheel' ? wheelOptions : undefined);
  }
  canvas.focus({ preventScroll: true });

  return function unbindGameInput() {
    unbindTouch?.();
    for (const [type, handler] of Object.entries(windowHandlers))
      window.removeEventListener(type, handler);
    for (const [type, handler] of pointerHandlers) {
      canvas.removeEventListener(type, handler, type === 'wheel' ? wheelOptions : undefined);
    }
    canvas.style.cursor = '';
  };
}
