// When your person dies: what they died of and how long they lived, then a new life.
import type { PersonState } from '../sim/protocol';
import { W, duration, fill } from './words';

export function Death(props: { person: PersonState; onNext: () => void }) {
  const { person } = props;
  const causes = W.death.causes as Record<string, string>;
  const cause = causes[person.cause ?? 'health'] ?? causes.health;
  const lived = fill(W.death.lived, { time: duration((person.died ?? person.born) - person.born) });
  return (
    <div class="death" role="dialog" aria-modal="true" aria-labelledby="death-title">
      <div class="death-body">
        {person.name && <p class="death-name">{person.name}</p>}
        <h2 id="death-title" class="death-title">
          {W.death.title}
        </h2>
        <p class="death-line">{cause}</p>
        <p class="death-line is-soft">{lived}</p>
        <button type="button" class="action" onClick={props.onNext} autoFocus>
          {W.death.next}
        </button>
      </div>
    </div>
  );
}
