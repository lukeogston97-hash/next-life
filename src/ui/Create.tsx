// Making a person: a name, sex, age, height, weight, hair, hair colour and skin, shown on the person
// standing in the world as you choose (content/people.json has the choices, content/words.json the words).
import { useEffect, useRef, useState } from 'preact/hooks';
import { AGE, HAIR, HAIR_COLOURS, NAME, PEOPLE, SEXES, SKINS, checkName, defaultLook, heightRange, randomEyes, settleLook, tidyName, weightRange, type Look, type Sex } from '../sim/people';
import type { WorldView } from '../world/view';
import { W, fill } from './words';

export interface CreateProps {
  world: WorldView;
  onBegin: (look: Look, name: string) => void;
  onBack: () => void;
  busy: boolean;
  problem: string | null;
}

export function Create(props: CreateProps) {
  // Eye colour isn't a choice: picked at random, in realistic shares, for each new person.
  const [look, setLook] = useState<Look>(() => ({ ...defaultLook('male'), eyes: randomEyes(Math.random) }));
  const [name, setName] = useState('');
  const drag = useRef<{ id: number; x: number } | null>(null);
  // Begin needs a name: a person can't start without one.
  const named = checkName(name);
  const begin = () => {
    if (named && !props.busy) props.onBegin(look, named);
  };

  useEffect(() => {
    void props.world.showCreate(look);
  }, []);

  const change = (next: Partial<Look>) => {
    const settled = settleLook({ ...look, ...next });
    setLook(settled);
    props.world.updateCreate(settled);
  };

  const pickSex = (sex: Sex) => {
    if (sex === look.sex) return;
    const d = PEOPLE.defaults[sex];
    const [lo, hi] = heightRange(sex, look.age);
    const height = Math.round(Math.min(hi, Math.max(lo, PEOPLE.height[sex].default)));
    const m = height / 100;
    change({ sex, height, weight: Math.round(PEOPLE.bmi.default * m * m), hair: d.hair });
  };

  const [hLo, hHi] = heightRange(look.sex, look.age);
  const [wLo, wHi] = weightRange(look.height);
  const styles = W.create.styles as Record<string, string>;

  return (
    <div class="create">
      <div
        class="create-stage"
        onPointerDown={(e) => {
          drag.current = { id: e.pointerId, x: e.clientX };
          (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (drag.current?.id !== e.pointerId) return;
          props.world.turnPreview((e.clientX - drag.current.x) * 0.012);
          drag.current.x = e.clientX;
        }}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
      />
      <section class="create-panel" aria-label="New person">
        <div class="create-body">
          <div class="choices create-sex" role="group">
            {SEXES.map((s) => (
              <button type="button" key={s} class={`choice${look.sex === s ? ' is-on' : ''}`} aria-pressed={look.sex === s} onClick={() => pickSex(s)}>
                {W.create[s]}
              </button>
            ))}
          </div>
          <Slider label={W.create.age} value={look.age} min={AGE.min} max={AGE.max} shown={fill(W.create.years, { n: look.age })} onInput={(age) => change({ age })} />
          <Slider label={W.create.height} value={look.height} min={hLo} max={hHi} shown={fill(W.create.cm, { n: look.height })} onInput={(height) => change({ height })} />
          <Slider label={W.create.weight} value={look.weight} min={wLo} max={wHi} shown={fill(W.create.kg, { n: look.weight })} onInput={(weight) => change({ weight })} />
          <div class="create-row">
            <span class="create-label">{W.create.hair}</span>
            <div class="choices">
              {HAIR.map((h) => (
                <button type="button" key={h.id} class={`choice${look.hair === h.id ? ' is-on' : ''}`} aria-pressed={look.hair === h.id} onClick={() => change({ hair: h.id })}>
                  {styles[h.id] ?? h.id}
                </button>
              ))}
            </div>
          </div>
          <Swatches label={W.create.colour} options={HAIR_COLOURS} value={look.hairColour} onPick={(hairColour) => change({ hairColour })} />
          <Swatches label={W.create.skin} options={SKINS} value={look.skin} onPick={(skin) => change({ skin })} />
        </div>
        {props.problem && (
          <p class="create-problem" role="alert">
            {props.problem}
          </p>
        )}
        <div class="create-actions">
          <button type="button" class="link-button" onClick={props.onBack}>
            {W.create.back}
          </button>
          <input
            class="create-name"
            type="text"
            value={name}
            placeholder={W.create.name}
            aria-label={W.create.name}
            maxLength={NAME.max * 2}
            autoComplete="off"
            autoCapitalize="words"
            spellcheck={false}
            enterKeyHint="go"
            onInput={(e) => {
              const field = e.currentTarget as HTMLInputElement;
              const tidy = tidyName(field.value);
              if (tidy !== field.value) field.value = tidy;
              setName(tidy);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') begin();
            }}
          />
          <button type="button" class="action" disabled={props.busy || !named} onClick={begin}>
            {W.create.begin}
          </button>
        </div>
      </section>
    </div>
  );
}

function Slider(props: { label: string; value: number; min: number; max: number; shown: string; onInput: (v: number) => void }) {
  const id = `slider-${props.label.toLowerCase()}`;
  return (
    <div class="create-row">
      <label class="create-label" for={id}>
        {props.label}
      </label>
      <span class="create-value">{props.shown}</span>
      <input
        id={id}
        class="slider"
        type="range"
        min={props.min}
        max={props.max}
        step={1}
        value={props.value}
        style={{ '--fill': `${((props.value - props.min) / Math.max(1, props.max - props.min)) * 100}%` }}
        onInput={(e) => props.onInput(Number((e.currentTarget as HTMLInputElement).value))}
      />
    </div>
  );
}

function Swatches(props: { label: string; options: { id: string; colour: string }[]; value: string; onPick: (id: string) => void }) {
  return (
    <div class="create-row">
      <span class="create-label">{props.label}</span>
      <div class="swatches" role="radiogroup" aria-label={props.label}>
        {props.options.map((o) => (
          <button
            type="button"
            key={o.id}
            role="radio"
            aria-checked={props.value === o.id}
            aria-label={o.id}
            class={`swatch${props.value === o.id ? ' is-on' : ''}`}
            style={{ background: o.colour }}
            onClick={() => props.onPick(o.id)}
          />
        ))}
      </div>
    </div>
  );
}
