// Controls for the playable test, the same idea on every device:
// - computer: W A S D or the arrow keys to walk, Shift to run, the mouse to look (click the world
//   to hand it the mouse; Escape gives it back), V to switch first and third person
// - phone or tablet: a joystick wherever the left thumb touches, drag on the right to look
import type { PlayInput } from '../world/player';

export interface JoystickParts {
  base: HTMLElement;
  knob: HTMLElement;
}

const MOUSE_TURN = 0.0022; // radians a pixel
const TOUCH_TURN = 0.0055;
const JOY_RADIUS = 56; // pixels
const RUN_PUSH = 0.92; // a joystick pushed this far runs

const KEYS: Record<string, [number, number]> = {
  KeyW: [0, 1],
  ArrowUp: [0, 1],
  KeyS: [0, -1],
  ArrowDown: [0, -1],
  KeyA: [-1, 0],
  ArrowLeft: [-1, 0],
  KeyD: [1, 0],
  ArrowRight: [1, 0],
};

/** Starts the controls on the play surface. Returns a function that stops them. */
export function attachControls(surface: HTMLElement, input: PlayInput, joy: JoystickParts, onToggleView: () => void): () => void {
  const held = new Set<string>();
  const keyMove = { x: 0, y: 0, run: false };
  const joyMove = { x: 0, y: 0, run: false };

  const combine = () => {
    input.strafe = Math.max(-1, Math.min(1, keyMove.x + joyMove.x));
    input.forward = Math.max(-1, Math.min(1, keyMove.y + joyMove.y));
    input.run = keyMove.run || joyMove.run;
  };

  const readKeys = () => {
    keyMove.x = 0;
    keyMove.y = 0;
    for (const code of held) {
      const k = KEYS[code];
      if (k) {
        keyMove.x += k[0];
        keyMove.y += k[1];
      }
    }
    keyMove.run = held.has('ShiftLeft') || held.has('ShiftRight');
    combine();
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.code === 'KeyV' && !e.repeat) onToggleView();
    if (KEYS[e.code] || e.code.startsWith('Shift')) {
      held.add(e.code);
      readKeys();
      e.preventDefault();
    }
  };
  const onKeyUp = (e: KeyboardEvent) => {
    held.delete(e.code);
    readKeys();
  };
  // Letting go of everything if the window loses focus, so you don't keep walking.
  const onBlur = () => {
    held.clear();
    readKeys();
  };

  // Mouse: look while the world has the mouse, or by dragging where it can't have it.
  let dragging = false;
  const locked = () => document.pointerLockElement === surface;
  const onMouseMove = (e: MouseEvent) => {
    if (!locked() && !dragging) return;
    input.turnYaw += e.movementX * MOUSE_TURN;
    input.turnPitch += e.movementY * MOUSE_TURN;
  };

  // Touch: one joystick (left half) and one look finger (right half) at a time.
  let joyId: number | null = null;
  let lookId: number | null = null;
  let joyX = 0;
  let joyY = 0;
  let lookX = 0;
  let lookY = 0;

  const showJoy = (x: number, y: number, kx: number, ky: number, on: boolean) => {
    joy.base.style.transform = `translate(${x}px, ${y}px)`;
    joy.knob.style.transform = `translate(${x + kx}px, ${y + ky}px)`;
    joy.base.classList.toggle('is-on', on);
    joy.knob.classList.toggle('is-on', on);
  };

  const onPointerDown = (e: PointerEvent) => {
    if (e.pointerType === 'mouse') {
      if (!locked()) {
        const ask = surface.requestPointerLock?.();
        // Some browsers can't hand over the mouse: then drag to look.
        if (!ask || typeof (ask as Promise<void>).catch !== 'function') dragging = true;
        else (ask as Promise<void>).catch(() => (dragging = true));
      }
      return;
    }
    try {
      surface.setPointerCapture(e.pointerId);
    } catch {
      // Not every pointer can be captured; the moves still arrive while it's over the world.
    }
    if (e.clientX < window.innerWidth / 2 && joyId === null) {
      joyId = e.pointerId;
      joyX = e.clientX;
      joyY = e.clientY;
      showJoy(joyX, joyY, 0, 0, true);
    } else if (lookId === null) {
      lookId = e.pointerId;
      lookX = e.clientX;
      lookY = e.clientY;
    }
    e.preventDefault();
  };

  const onPointerMove = (e: PointerEvent) => {
    if (e.pointerId === joyId) {
      let dx = e.clientX - joyX;
      let dy = e.clientY - joyY;
      const d = Math.hypot(dx, dy);
      if (d > JOY_RADIUS) {
        dx *= JOY_RADIUS / d;
        dy *= JOY_RADIUS / d;
      }
      joyMove.x = dx / JOY_RADIUS;
      joyMove.y = -dy / JOY_RADIUS;
      joyMove.run = d >= JOY_RADIUS * RUN_PUSH;
      showJoy(joyX, joyY, dx, dy, true);
      combine();
    } else if (e.pointerId === lookId) {
      input.turnYaw += (e.clientX - lookX) * TOUCH_TURN;
      input.turnPitch += (e.clientY - lookY) * TOUCH_TURN;
      lookX = e.clientX;
      lookY = e.clientY;
    }
  };

  const onPointerEnd = (e: PointerEvent) => {
    if (e.pointerType === 'mouse') {
      dragging = false;
      return;
    }
    if (e.pointerId === joyId) {
      joyId = null;
      joyMove.x = joyMove.y = 0;
      joyMove.run = false;
      showJoy(joyX, joyY, 0, 0, false);
      combine();
    } else if (e.pointerId === lookId) {
      lookId = null;
    }
  };

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  document.addEventListener('mousemove', onMouseMove);
  surface.addEventListener('pointerdown', onPointerDown);
  surface.addEventListener('pointermove', onPointerMove);
  surface.addEventListener('pointerup', onPointerEnd);
  surface.addEventListener('pointercancel', onPointerEnd);
  const onMouseUp = () => (dragging = false);
  window.addEventListener('mouseup', onMouseUp);

  return () => {
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('blur', onBlur);
    document.removeEventListener('mousemove', onMouseMove);
    surface.removeEventListener('pointerdown', onPointerDown);
    surface.removeEventListener('pointermove', onPointerMove);
    surface.removeEventListener('pointerup', onPointerEnd);
    surface.removeEventListener('pointercancel', onPointerEnd);
    window.removeEventListener('mouseup', onMouseUp);
    if (locked()) document.exitPointerLock();
    held.clear();
    keyMove.x = keyMove.y = joyMove.x = joyMove.y = 0;
    keyMove.run = joyMove.run = false;
    combine();
  };
}
