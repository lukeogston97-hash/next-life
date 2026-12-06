// Playing: just the world, your needs top left, a button to switch view and Menu top right. Tapping a
// thing within reach (or clicking it on a computer) brings up a small menu of what you can do with it:
// for now, Inspect, which says what it is. The controls themselves are in src/ui/controls.ts.
import { useEffect, useRef, useState } from 'preact/hooks';
import type { Needs as NeedValues } from '../sim/needs';
import type { WorldView } from '../world/view';
import type { View } from '../world/player';
import { attachControls, type InspectAt } from './controls';
import { Needs } from './Needs';
import { W } from './words';

/** How long a thing's name shows after inspecting it, and how long its menu waits to be used. */
const SEEN_MS = 2600;
const MENU_MS = 6000;

/** Where a menu or name shows for a tap at x, y: just below it, or just above it near the bottom of the
 *  screen, and never off the sides. */
function bubbleAt(x: number, y: number): string {
  const across = Math.min(window.innerWidth - 80, Math.max(80, x));
  const above = y > window.innerHeight - 110;
  return `translate(${across}px, ${y}px) translate(-50%, ${above ? 'calc(-100% - 0.6rem)' : '0.6rem'})`;
}

/** Where the aiming dot sits: the middle of the screen, or above your head in third person. */
function aimPoint(view: View): { x: number; y: number } {
  return { x: window.innerWidth / 2, y: window.innerHeight * (view === 'third' ? 0.38 : 0.5) };
}

export interface PlayProps {
  world: WorldView;
  onMenu: () => void;
  readNeeds: () => NeedValues | null;
  /** Lost the connection and trying again. */
  reconnecting: boolean;
  /** Another device took over this person. */
  elsewhere: boolean;
  onPlayHere: () => void;
}

export function Play(props: PlayProps) {
  const surface = useRef<HTMLDivElement>(null);
  const base = useRef<HTMLDivElement>(null);
  const knob = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<View>(props.world.view());
  const viewNow = useRef(view);
  viewNow.current = view;
  const [aiming, setAiming] = useState(false);
  const [seen, setSeen] = useState<{ name: string; x: number; y: number; key: number; going?: boolean } | null>(null);
  const [menu, setMenu] = useState<{ name: string; x: number; y: number; key: number } | null>(null);

  const toggle = () => setView(props.world.toggleView());

  // A tap or click on the world: a menu for the thing there, if it's within reach and has a name
  // (things without a name in content/words.json, like the forest floor, have none: Luke, 6 Dec 2026).
  const tapped = (at: InspectAt) => {
    const point = at === 'aim' ? aimPoint(viewNow.current) : at;
    const kind = props.world.inspect(point.x, point.y);
    const name = kind ? (W.things as Record<string, string>)[kind] : undefined;
    setSeen(null);
    setMenu(name ? { name, ...point, key: performance.now() } : null);
    // On a computer the world has the mouse: let it go, so the menu can be clicked.
    if (name && at === 'aim' && document.pointerLockElement) document.exitPointerLock();
  };

  const inspect = () => {
    if (!menu) return;
    setSeen({ name: menu.name, x: menu.x, y: menu.y, key: performance.now() });
    setMenu(null);
  };

  // The name shows at once, then fades and goes.
  useEffect(() => {
    if (!seen) return;
    const t = window.setTimeout(() => (seen.going ? setSeen(null) : setSeen({ ...seen, going: true })), seen.going ? 450 : SEEN_MS);
    return () => window.clearTimeout(t);
  }, [seen]);

  // Touching or clicking the world again closes the menu (a tap may then open another).
  useEffect(() => {
    const el = surface.current;
    if (!el) return;
    const close = () => setMenu(null);
    el.addEventListener('pointerdown', close);
    return () => el.removeEventListener('pointerdown', close);
  }, []);

  // A menu left alone goes after a while, or at once with Escape.
  useEffect(() => {
    if (!menu) return;
    const t = window.setTimeout(() => setMenu(null), MENU_MS);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMenu(null);
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener('keydown', onKey);
    };
  }, [menu]);

  useEffect(() => {
    if (props.elsewhere) return;
    const stop = attachControls(surface.current!, props.world.input, { base: base.current!, knob: knob.current! }, { onToggleView: toggle, onInspect: tapped, onAim: setAiming });
    return () => {
      stop();
      setAiming(false);
    };
  }, [props.elsewhere]);

  const aim = aimPoint(view);

  return (
    <div class="play">
      <div class="play-surface" ref={surface} />
      <div class="joy-base" ref={base} aria-hidden="true" />
      <div class="joy-knob" ref={knob} aria-hidden="true" />
      {aiming && <div class="aim" style={{ transform: `translate(${aim.x}px, ${aim.y}px)` }} aria-hidden="true" />}
      {menu && (
        <div class="tap-menu" key={menu.key} style={{ transform: bubbleAt(menu.x, menu.y) }}>
          <button type="button" class="tap-action" onClick={inspect}>
            {W.play.inspect}
          </button>
        </div>
      )}
      {seen && (
        <p class={`seen${seen.going ? ' is-going' : ''}`} key={seen.key} style={{ transform: bubbleAt(seen.x, seen.y) }} role="status">
          {seen.name}
        </p>
      )}
      <Needs read={props.readNeeds} />
      <div class="play-top">
        <button type="button" class="play-view" onClick={toggle} aria-label={W.play.switchView} title={W.play.switchViewKey}>
          {view === 'first' ? <PersonIcon /> : <EyeIcon />}
        </button>
        <button type="button" class="play-menu" onClick={props.onMenu}>
          {W.play.menu}
        </button>
      </div>
      {props.reconnecting && !props.elsewhere && (
        <p class="play-status" role="status">
          {W.play.reconnecting}
        </p>
      )}
      {props.elsewhere && (
        <div class="play-elsewhere" role="dialog" aria-modal="true">
          <p>{W.play.elsewhere}</p>
          <button type="button" class="action" onClick={props.onPlayHere}>
            {W.play.playHere}
          </button>
        </div>
      )}
    </div>
  );
}

// Third person: a figure. First person: an eye. The button shows the view it switches to.
function PersonIcon() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round">
      <circle cx="12" cy="6" r="2.6" />
      <path d="M12 9.5v6.5M12 16l-3 5M12 16l3 5M7.5 12.5l4.5-2.5 4.5 2.5" />
    </svg>
  );
}

function EyeIcon() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round">
      <path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6z" />
      <circle cx="12" cy="12" r="2.8" />
    </svg>
  );
}
