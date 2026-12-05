// The home screen: the name, four buttons and the version, straight over the live world.
// Play goes into the world (src/ui/Play.tsx); Menu there comes back here.
import { useEffect, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import whatsNew from '../../content/whats-new.json';
import type { QualityChoice } from '../world/quality';
import type { WorldView } from '../world/view';
import { Play } from './Play';

type Panel = 'news' | 'settings' | null;
type Note = 'feedback' | null;

export interface AppProps {
  versionLabel: string;
  quality: QualityChoice;
  onQuality: (q: QualityChoice) => void;
  world: WorldView;
}

export function App({ versionLabel, quality, onQuality, world }: AppProps) {
  const [panel, setPanel] = useState<Panel>(null);
  const [note, setNote] = useState<Note>(null);
  const [playing, setPlaying] = useState(false);
  const noteTimer = useRef<number>();

  const showSoon = (which: Note) => {
    setNote(which);
    window.clearTimeout(noteTimer.current);
    noteTimer.current = window.setTimeout(() => setNote(null), 2600);
  };

  const play = () => {
    world.enterPlay();
    setPlaying(true);
  };
  const leave = () => {
    world.leavePlay();
    setPlaying(false);
  };

  if (playing) return <Play world={world} onMenu={leave} />;

  return (
    <>
      <main class={`home${panel ? ' is-covered' : ''}`} aria-hidden={panel ? 'true' : undefined}>
        <h1 class="home-title">Next Life</h1>
        <nav class="home-menu" aria-label="Home">
          <MenuButton primary onClick={play}>
            Play
          </MenuButton>
          <MenuButton onClick={() => setPanel('news')}>What's new</MenuButton>
          <MenuButton onClick={() => setPanel('settings')}>Settings</MenuButton>
          <MenuButton onClick={() => showSoon('feedback')} note={note === 'feedback'}>
            Feedback
          </MenuButton>
        </nav>
        <p class="home-version">{versionLabel}</p>
      </main>
      {panel === 'news' && (
        <Sheet title="What's new" onClose={() => setPanel(null)}>
          <WhatsNew />
        </Sheet>
      )}
      {panel === 'settings' && (
        <Sheet title="Settings" onClose={() => setPanel(null)}>
          <Settings quality={quality} onQuality={onQuality} />
        </Sheet>
      )}
    </>
  );
}

function MenuButton(props: { primary?: boolean; note?: boolean; onClick: () => void; children: ComponentChildren }) {
  return (
    <div class={`menu-item${props.primary ? ' is-primary' : ''}`}>
      <button type="button" class="menu-button" onClick={props.onClick}>
        {props.children}
      </button>
      <span class={`menu-note${props.note ? ' is-shown' : ''}`} role="status">
        {props.note ? 'Coming soon' : ''}
      </span>
    </div>
  );
}

function Sheet(props: { title: string; onClose: () => void; children: ComponentChildren }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') props.onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      before?.focus?.();
    };
  }, []);
  const id = `sheet-${props.title.replace(/\W+/g, '-').toLowerCase()}`;
  return (
    <div class="sheet-shade" onClick={(e) => e.target === e.currentTarget && props.onClose()}>
      <section class="sheet" role="dialog" aria-modal="true" aria-labelledby={id}>
        <header class="sheet-head">
          <h2 id={id}>{props.title}</h2>
          <button type="button" class="sheet-close" ref={closeRef} onClick={props.onClose}>
            Close
          </button>
        </header>
        <div class="sheet-body">{props.children}</div>
      </section>
    </div>
  );
}

type Entry = { version: string; date: string; from?: string; added?: string[]; improved?: string[]; fixed?: string[] };

const SYMBOLS = [
  ['added', '+'],
  ['improved', '~'],
  ['fixed', '−'],
] as const;

function formatDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${d} ${months[m - 1]} ${y}`;
}

function WhatsNew() {
  const entries = whatsNew.entries as Entry[];
  return (
    <div class="news">
      <p class="news-key">
        <span>+ Added</span>
        <span>~ Improved</span>
        <span>{'−'} Fixed</span>
      </p>
      {entries.map((e) => (
        <article class="news-entry" key={e.version}>
          <h3>
            <span>v{e.version}</span>
            <time dateTime={e.date}>{formatDate(e.date)}</time>
          </h3>
          <ul>
            {SYMBOLS.flatMap(([list, sym]) =>
              (e[list] ?? []).map((line) => (
                <li key={list + line}>
                  <span class="news-sym" aria-hidden="true">
                    {sym}
                  </span>
                  {line}
                </li>
              )),
            )}
          </ul>
        </article>
      ))}
    </div>
  );
}

const CHOICES: { value: QualityChoice; label: string }[] = [
  { value: 'auto', label: 'Auto' },
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Medium' },
  { value: 'high', label: 'High' },
];

function Settings(props: { quality: QualityChoice; onQuality: (q: QualityChoice) => void }) {
  return (
    <div class="settings">
      <fieldset class="setting">
        <legend>Graphics</legend>
        <div class="choices">
          {CHOICES.map((c) => (
            <button
              type="button"
              key={c.value}
              class={`choice${props.quality === c.value ? ' is-on' : ''}`}
              aria-pressed={props.quality === c.value}
              onClick={() => props.quality !== c.value && props.onQuality(c.value)}
            >
              {c.label}
            </button>
          ))}
        </div>
      </fieldset>
    </div>
  );
}
