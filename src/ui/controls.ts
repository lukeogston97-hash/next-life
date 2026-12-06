// Controls while playing, the same on a phone and a computer, like Pocket Life's:
// - tap or click the world for a small menu of what you can do there (src/ui/Play.tsx); a quick double tap
//   on the ground walks straight there. Holding a finger down, or the right mouse button, opens the menu too.
// - drag to turn the camera round your person, pinch or the mouse wheel to zoom, two fingers twist to turn
//   (src/world/follow.ts takes those from the same surface)
// - on a computer W A S D slide the camera, Q and E turn it round, R and F tilt it
import type { CameraKeys } from '../world/follow';

/** A press that's let go this quickly and hardly moves is a tap (as in Pocket Life). */
const TAP_MS = 550;
const TAP_MOVE = 12; // pixels
/** Holding a finger down this long, without moving, opens the menu. */
const HOLD_MS = 500;

export interface ControlEvents {
  /** A tap or click on the world, at a point on the screen; at is when it was let go (event time, ms). */
  onTap: (x: number, y: number, at: number) => void;
  /** Asked for the menu (right-click, or holding a finger down): no walking on a double tap. */
  onMenu: (x: number, y: number) => void;
  /** A camera key went down (the menu closes, as in Pocket Life). */
  onCameraKey: () => void;
}

const CAMERA_KEYS: Record<string, [keyof CameraKeys, number]> = {
  KeyW: ['ahead', 1],
  KeyS: ['ahead', -1],
  KeyD: ['right', 1],
  KeyA: ['right', -1],
  ArrowUp: ['ahead', 1],
  ArrowDown: ['ahead', -1],
  ArrowRight: ['right', 1],
  ArrowLeft: ['right', -1],
  KeyE: ['turn', 1],
  KeyQ: ['turn', -1],
  KeyR: ['tilt', 1],
  KeyF: ['tilt', -1],
};

const typing = (el: EventTarget | null) => el instanceof HTMLElement && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);

/** Starts the controls on the play surface. Returns a function that stops them. */
export function attachControls(surface: HTMLElement, keys: CameraKeys, events: ControlEvents): () => void {
  const held = new Set<string>();
  const readKeys = () => {
    keys.ahead = keys.right = keys.turn = keys.tilt = 0;
    for (const code of held) {
      const k = CAMERA_KEYS[code];
      if (k) keys[k[0]] += k[1];
    }
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (!CAMERA_KEYS[e.code] || e.ctrlKey || e.metaKey || e.altKey || typing(e.target)) return;
    e.preventDefault();
    held.add(e.code);
    readKeys();
    events.onCameraKey();
  };
  const onKeyUp = (e: KeyboardEvent) => {
    held.delete(e.code);
    readKeys();
  };
  const onBlur = () => {
    held.clear();
    readKeys();
  };

  // Presses on the world: where and when each started, and whether it's a tap. Two fingers at once are
  // a pinch or a twist, never a tap.
  const presses = new Map<number, { x: number; y: number; at: number; moved: number }>();
  let multi = false;
  let hold: number | null = null;
  const cancelHold = () => {
    if (hold !== null) window.clearTimeout(hold);
    hold = null;
  };
  const onPointerDown = (e: PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    // Event times, not when the page gets round to them, so a busy page doesn't turn taps into holds.
    presses.set(e.pointerId, { x: e.clientX, y: e.clientY, at: e.timeStamp, moved: 0 });
    if (presses.size > 1) multi = true;
    cancelHold();
    if (e.pointerType !== 'mouse' && presses.size === 1) {
      const id = e.pointerId;
      hold = window.setTimeout(() => {
        hold = null;
        const p = presses.get(id);
        if (!p || multi || p.moved > TAP_MOVE) return;
        presses.delete(id); // not a tap when it's let go
        events.onMenu(p.x, p.y);
      }, HOLD_MS);
    }
  };
  const onPointerMove = (e: PointerEvent) => {
    const p = presses.get(e.pointerId);
    if (!p) return;
    p.moved = Math.max(p.moved, Math.hypot(e.clientX - p.x, e.clientY - p.y));
    if (p.moved > TAP_MOVE) cancelHold();
  };
  const onPointerEnd = (e: PointerEvent) => {
    const p = presses.get(e.pointerId);
    presses.delete(e.pointerId);
    cancelHold();
    const wasMulti = multi;
    if (presses.size === 0) multi = false;
    if (!p || e.type !== 'pointerup' || wasMulti) return;
    if (p.moved > TAP_MOVE || e.timeStamp - p.at > TAP_MS) return;
    events.onTap(e.clientX, e.clientY, e.timeStamp);
  };
  const onContextMenu = (e: MouseEvent) => {
    e.preventDefault();
    events.onMenu(e.clientX, e.clientY);
  };

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  surface.addEventListener('pointerdown', onPointerDown);
  surface.addEventListener('pointermove', onPointerMove);
  surface.addEventListener('pointerup', onPointerEnd);
  surface.addEventListener('pointercancel', onPointerEnd);
  surface.addEventListener('contextmenu', onContextMenu);

  return () => {
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('blur', onBlur);
    surface.removeEventListener('pointerdown', onPointerDown);
    surface.removeEventListener('pointermove', onPointerMove);
    surface.removeEventListener('pointerup', onPointerEnd);
    surface.removeEventListener('pointercancel', onPointerEnd);
    surface.removeEventListener('contextmenu', onContextMenu);
    cancelHold();
    held.clear();
    readKeys();
  };
}
