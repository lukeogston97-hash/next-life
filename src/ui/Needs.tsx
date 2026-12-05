// Health, hunger, thirst and energy: four thin rings with an icon in each. A full ring is full.
import { useEffect, useState } from 'preact/hooks';
import { NEED_ORDER, type Needs as NeedValues } from '../sim/needs';
import { W } from './words';

const ICONS: Record<string, string> = {
  health: 'M12 19.5s-6.5-4.1-6.5-9.2A3.6 3.6 0 0 1 12 8.2a3.6 3.6 0 0 1 6.5 2.1c0 5.1-6.5 9.2-6.5 9.2z',
  hunger: 'M7.6 4.5v5.2a2.2 2.2 0 0 0 4.4 0V4.5M9.8 4.5v15M15.9 4.5c-1.6.5-2.5 2.6-2.5 5.2c0 2 .9 3.3 2.5 3.5v6.3',
  thirst: 'M12 4.5c2.8 3.6 5.6 6.8 5.6 9.7a5.6 5.6 0 0 1-11.2 0c0-2.9 2.8-6.1 5.6-9.7z',
  energy: 'M13.2 4L7 13.2h4.4l-.9 6.8 6.5-9.3h-4.5z',
};

const R = 15;
const LENGTH = 2 * Math.PI * R;

/** Shows needs, asking for fresh values once a second (they change slowly). */
export function Needs(props: { read: () => NeedValues | null }) {
  const [needs, setNeeds] = useState(props.read());
  useEffect(() => {
    const t = window.setInterval(() => setNeeds(props.read()), 1000);
    return () => window.clearInterval(t);
  }, [props.read]);
  if (!needs) return null;
  return (
    <div class="needs">
      {NEED_ORDER.map((id) => {
        const v = Math.max(0, Math.min(100, needs[id] ?? 0));
        const low = v <= 20;
        const label = `${(W.play.needs as Record<string, string>)[id] ?? id} ${Math.round(v)}%`;
        return (
          <div class={`need${low ? ' is-low' : ''}`} key={id} role="img" aria-label={label} title={label}>
            <svg viewBox="0 0 36 36" width="36" height="36" aria-hidden="true">
              <circle class="need-back" cx="18" cy="18" r="17.6" />
              <circle class="need-track" cx="18" cy="18" r={R} />
              {/* Empty shows no ring at all (a zero-length line would still draw a dot). */}
              {v > 0 && (
                <circle
                  class="need-fill"
                  cx="18"
                  cy="18"
                  r={R}
                  stroke-dasharray={`${(LENGTH * v) / 100} ${LENGTH}`}
                  transform="rotate(-90 18 18)"
                />
              )}
              <path class="need-icon" d={ICONS[id] ?? ''} transform="translate(6 6)" />
            </svg>
          </div>
        );
      })}
    </div>
  );
}
