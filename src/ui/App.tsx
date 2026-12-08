// The game's screens over the live world: home, making a person, playing, and the end of a life.
// Play asks the server who you are (src/net/client.ts) and goes on from there.
import { useEffect, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import whatsNew from '../../content/whats-new.json';
import { GAITS, advanceNeeds, type Needs as NeedValues } from '../sim/needs';
import type { Look } from '../sim/people';
import type { PersonState, ServerMessage } from '../sim/protocol';
import { GameClient, ServerError, WORLD, type Live } from '../net/client';
import type { QualityChoice } from '../world/quality';
import type { WorldView } from '../world/view';
import { Create } from './Create';
import { Death } from './Death';
import { Devices } from './Devices';
import { Play } from './Play';
import { W } from './words';

type Panel = 'news' | 'settings' | null;
type Screen = 'home' | 'entering' | 'create' | 'play' | 'dead';

export interface AppProps {
  versionLabel: string;
  quality: QualityChoice;
  onQuality: (q: QualityChoice) => void;
  world: WorldView;
  /** For the checks in tools/screens.mjs. */
  report?: (state: Record<string, unknown>) => void;
}

const client = new GameClient();
const SEEN_KEY = `nl.${WORLD}.seen-death`;

function seenDeath(id: string): boolean {
  try {
    return localStorage.getItem(SEEN_KEY) === id;
  } catch {
    return false;
  }
}

function markDeathSeen(id: string) {
  try {
    localStorage.setItem(SEEN_KEY, id);
  } catch {
    // Not kept: the screen may show once more next time.
  }
}

export function App({ versionLabel, quality, onQuality, world, report }: AppProps) {
  const [panel, setPanel] = useState<Panel>(null);
  const [note, setNote] = useState<'feedback' | null>(null);
  const [screen, setScreen] = useState<Screen>('home');
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [dead, setDead] = useState<PersonState | null>(null);
  const [reconnecting, setReconnecting] = useState(false);
  const [elsewhere, setElsewhere] = useState(false);
  const noteTimer = useRef<number>();
  const live = useRef<Live | null>(null);
  const needs = useRef<{ needs: NeedValues; at: number; act: number } | null>(null);

  useEffect(() => report?.({ screen, world: WORLD, server: client.base }), [screen]);

  const showSoon = () => {
    setNote('feedback');
    window.clearTimeout(noteTimer.current);
    noteTimer.current = window.setTimeout(() => setNote(null), 2600);
  };

  /** Needs now: from the server's last word, run on with what you're doing now. */
  const readNeeds = (): NeedValues | null => {
    const n = needs.current;
    if (!n) return null;
    const gait = screen === 'play' ? world.you().gait : n.act;
    return advanceNeeds(n.needs, GAITS[gait] ?? 'idle', (client.now() - n.at) / 1000).needs;
  };

  const onMessage = (msg: ServerMessage) => {
    switch (msg.t) {
      case 'welcome': {
        setElsewhere(false);
        needs.current = { needs: msg.person.needs, at: msg.person.needsAt, act: msg.person.act };
        world.others.reset(msg.people);
        const you = world.you();
        if (Math.hypot(you.x - msg.person.x, you.z - msg.person.z) > 3) world.correct(msg.person.x, msg.person.z);
        break;
      }
      case 'needs':
        needs.current = { needs: msg.needs, at: msg.at, act: msg.act };
        break;
      case 'moves':
        world.others.moves(msg.list, msg.now);
        break;
      case 'pos':
        world.correct(msg.x, msg.z);
        break;
      case 'person':
        world.others.upsert(msg.person);
        break;
      case 'gone':
        world.others.remove(msg.id);
        break;
      case 'died':
        endLive();
        world.leavePlay();
        setDead(msg.person);
        setScreen('dead');
        break;
      case 'replaced':
        setElsewhere(true);
        break;
      case 'error':
        if (msg.code === 'old-game') {
          endLive();
          world.leavePlay();
          setProblem(W.problems.old);
          setScreen('home');
        } else if (msg.code === 'no-person' || msg.code === 'unknown-device') {
          endLive();
          void play();
        }
        break;
    }
  };

  const openLive = () => {
    live.current?.close();
    live.current = client.live({ message: onMessage, connection: (up) => setReconnecting(!up) });
  };

  const endLive = () => {
    live.current?.close();
    live.current = null;
    setReconnecting(false);
  };

  // While playing: tell the server where you are.
  useEffect(() => {
    if (screen !== 'play') return;
    const t = window.setInterval(() => {
      const you = world.you();
      live.current?.move(you.x, you.z, you.yaw, you.gait);
    }, 100);
    return () => window.clearInterval(t);
  }, [screen]);

  const startPlaying = async (person: PersonState) => {
    needs.current = { needs: person.needs, at: person.needsAt, act: person.act };
    await world.enterPlay(person, client.now());
    setScreen('play');
    openLive();
  };

  const play = async () => {
    setProblem(null);
    setScreen('entering');
    try {
      const me = await client.me();
      if (me.person) await startPlaying(me.person);
      else if (me.last && !seenDeath(me.last.id)) {
        setDead(me.last);
        setScreen('dead');
      } else setScreen('create');
    } catch (err) {
      setProblem(err instanceof ServerError && err.code === 'offline' ? W.problems.offline : W.problems.old);
      world.leavePlay();
      setScreen('home');
    }
  };

  const begin = async (look: Look, name: string) => {
    setBusy(true);
    setProblem(null);
    try {
      const person = await client.makePerson(look, name);
      await startPlaying(person);
    } catch (err) {
      if (err instanceof ServerError && err.code === 'already-alive') void play();
      else setProblem(err instanceof ServerError && err.code === 'offline' ? W.problems.offline : W.problems.old);
    } finally {
      setBusy(false);
    }
  };

  const toMenu = () => {
    endLive();
    world.leavePlay();
    setElsewhere(false);
    setScreen('home');
  };

  if (screen === 'play') {
    return (
      <Play
        world={world}
        onMenu={toMenu}
        readNeeds={readNeeds}
        reconnecting={reconnecting}
        elsewhere={elsewhere}
        onPlayHere={() => {
          setElsewhere(false);
          openLive();
        }}
      />
    );
  }
  if (screen === 'create') {
    return (
      <Create
        world={world}
        busy={busy}
        problem={problem}
        onBegin={begin}
        onBack={() => {
          world.leavePlay();
          setProblem(null);
          setScreen('home');
        }}
      />
    );
  }
  if (screen === 'dead' && dead) {
    return (
      <Death
        person={dead}
        onNext={() => {
          markDeathSeen(dead.id);
          setScreen('create');
        }}
      />
    );
  }

  return (
    <>
      <main class={`home${panel ? ' is-covered' : ''}`} aria-hidden={panel ? 'true' : undefined}>
        <h1 class="home-title">Next Life</h1>
        <nav class="home-menu" aria-label="Home">
          <MenuButton primary onClick={() => void play()} busy={screen === 'entering'}>
            {W.home.play}
          </MenuButton>
          <MenuButton onClick={() => setPanel('news')}>{W.home.whatsNew}</MenuButton>
          <MenuButton onClick={() => setPanel('settings')}>{W.home.settings}</MenuButton>
          <MenuButton onClick={showSoon} note={note === 'feedback'}>
            {W.home.feedback}
          </MenuButton>
        </nav>
        {problem && (
          <p class="home-problem" role="alert">
            {problem}
          </p>
        )}
        <p class="home-version">{versionLabel}</p>
      </main>
      {panel === 'news' && (
        <Sheet title={W.home.whatsNew} onClose={() => setPanel(null)}>
          <WhatsNew />
        </Sheet>
      )}
      {panel === 'settings' && (
        <Sheet title={W.home.settings} onClose={() => setPanel(null)}>
          <Settings quality={quality} onQuality={onQuality} />
          <Devices client={client} onLinked={() => undefined} />
        </Sheet>
      )}
    </>
  );
}

function MenuButton(props: { primary?: boolean; note?: boolean; busy?: boolean; onClick: () => void; children: ComponentChildren }) {
  return (
    <div class={`menu-item${props.primary ? ' is-primary' : ''}${props.busy ? ' is-busy' : ''}`}>
      <button type="button" class="menu-button" onClick={props.onClick} disabled={props.busy}>
        {props.children}
      </button>
      <span class={`menu-note${props.note ? ' is-shown' : ''}`} role="status">
        {props.note ? W.home.comingSoon : ''}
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
            {W.sheet.close}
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
  // Nothing listed yet (Luke, 8 Dec 2026): no key either.
  if (entries.length === 0) return <div class="news" />;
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

function Settings(props: { quality: QualityChoice; onQuality: (q: QualityChoice) => void }) {
  const choices: { value: QualityChoice; label: string }[] = [
    { value: 'auto', label: W.settings.auto },
    { value: 'low', label: W.settings.low },
    { value: 'medium', label: W.settings.medium },
    { value: 'high', label: W.settings.high },
  ];
  return (
    <div class="settings">
      <fieldset class="setting">
        <legend>{W.settings.graphics}</legend>
        <div class="choices">
          {choices.map((c) => (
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
