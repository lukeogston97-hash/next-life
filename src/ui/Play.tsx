// Playing: just the world, your needs top left, a button to switch view and Menu top right.
// The controls themselves are in src/ui/controls.ts.
import { useEffect, useRef, useState } from 'preact/hooks';
import type { Needs as NeedValues } from '../sim/needs';
import type { WorldView } from '../world/view';
import type { View } from '../world/player';
import { attachControls } from './controls';
import { Needs } from './Needs';
import { W } from './words';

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

  const toggle = () => setView(props.world.toggleView());

  useEffect(() => {
    if (props.elsewhere) return;
    const stop = attachControls(surface.current!, props.world.input, { base: base.current!, knob: knob.current! }, toggle);
    return stop;
  }, [props.elsewhere]);

  return (
    <div class="play">
      <div class="play-surface" ref={surface} />
      <div class="joy-base" ref={base} aria-hidden="true" />
      <div class="joy-knob" ref={knob} aria-hidden="true" />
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
