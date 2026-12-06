// Playing: just the world, your needs top left, a button to switch view and Menu top right, and the
// name of whatever you inspect. The controls themselves are in src/ui/controls.ts.
import { useEffect, useRef, useState } from 'preact/hooks';
import type { Needs as NeedValues } from '../sim/needs';
import type { WorldView } from '../world/view';
import type { View } from '../world/player';
import { attachControls, type InspectAt } from './controls';
import { Needs } from './Needs';
import { W } from './words';

/** How long a thing's name shows after inspecting it. */
const SEEN_MS = 2600;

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

  const toggle = () => setView(props.world.toggleView());

  const inspect = (at: InspectAt) => {
    const point = at === 'aim' ? aimPoint(viewNow.current) : at;
    const kind = props.world.inspect(point.x, point.y);
    // Things without a name in content/words.json show nothing (the forest floor: Luke, 6 Dec 2026).
    const name = kind ? (W.things as Record<string, string>)[kind] : undefined;
    setSeen(name ? { name, ...point, key: performance.now() } : null);
  };

  // The name shows at once, then fades and goes.
  useEffect(() => {
    if (!seen) return;
    const t = window.setTimeout(() => (seen.going ? setSeen(null) : setSeen({ ...seen, going: true })), seen.going ? 450 : SEEN_MS);
    return () => window.clearTimeout(t);
  }, [seen]);

  useEffect(() => {
    if (props.elsewhere) return;
    const stop = attachControls(surface.current!, props.world.input, { base: base.current!, knob: knob.current! }, { onToggleView: toggle, onInspect: inspect, onAim: setAiming });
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
      {seen && (
        <p class={`seen${seen.going ? ' is-going' : ''}`} key={seen.key} style={{ transform: `translate(${seen.x}px, ${seen.y}px) translate(-50%, 0.85rem)` }} role="status">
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
