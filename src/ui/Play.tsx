// Playing: the world, your needs top left and Menu top right. Like Pocket Life, you tap: the ground for a
// small menu with Walk here (a quick double tap walks straight there), a thing for Inspect and Walk here.
// Inspect walks over if it's out of reach, then says what it is over it. The controls themselves are in
// src/ui/controls.ts, the camera in src/world/follow.ts.
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { Needs as NeedValues } from '../sim/needs';
import type { Picked, WorldView } from '../world/view';
import { attachControls } from './controls';
import { Needs } from './Needs';
import { W } from './words';

/** A second tap this soon after the first, and this near it, walks straight there (as in Pocket Life). */
const DOUBLE_MS = 420;
const DOUBLE_PX = 45;
/** A menu left alone goes after this long. */
const MENU_MS = 8000;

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

interface Action {
  label: string;
  run: () => void;
}

/** What a thing is called (content/words.json, things); things without a name can't be inspected. */
const nameOf = (picked: Picked): string | undefined => (W.things as Record<string, string>)[picked.kind];

export function Play(props: PlayProps) {
  const surface = useRef<HTMLDivElement>(null);
  const menuBox = useRef<HTMLDivElement>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; actions: Action[]; key: number } | null>(null);
  const menuOpen = useRef(false);
  menuOpen.current = menu !== null;
  const firstTap = useRef<{ at: number; x: number; y: number } | null>(null);
  // A press that only closed the menu doesn't also count as a tap.
  const swallow = useRef(false);

  const actionsFor = (picked: Picked): Action[] => {
    const name = nameOf(picked);
    const inspect: Action[] = name
      ? [{ label: W.play.inspect, run: () => void props.world.reach(picked).then((ok) => ok && props.world.showTag(name, picked)) }]
      : [];
    const walk: Action = { label: W.play.walkHere, run: () => props.world.walkTo(picked) };
    // On the ground, walking is the main thing; on a thing, looking at it.
    return picked.ground ? [walk, ...inspect] : [...inspect, walk];
  };

  const openMenu = (x: number, y: number, picked: Picked) => setMenu({ x, y, actions: actionsFor(picked), key: performance.now() });

  const onTap = (x: number, y: number, at: number) => {
    if (swallow.current) {
      swallow.current = false;
      return;
    }
    const picked = props.world.pick(x, y);
    if (!picked) {
      setMenu(null);
      return;
    }
    if (!picked.ground) {
      firstTap.current = null;
      openMenu(x, y, picked);
      return;
    }
    // The ground: one tap opens Walk here (a faint ring shows where), a quick second tap walks there.
    const first = firstTap.current;
    if (!first || at - first.at > DOUBLE_MS || Math.hypot(x - first.x, y - first.y) > DOUBLE_PX) {
      firstTap.current = { at, x, y };
      props.world.showRing(picked);
      openMenu(x, y, picked);
      return;
    }
    firstTap.current = null;
    setMenu(null);
    props.world.walkTo(picked);
  };

  const onMenuAsked = (x: number, y: number) => {
    firstTap.current = null;
    swallow.current = false;
    const picked = props.world.pick(x, y);
    if (!picked) return;
    if (picked.ground) props.world.showRing(picked);
    openMenu(x, y, picked);
  };

  useEffect(() => {
    if (props.elsewhere) return;
    const el = surface.current!;
    const letGo = props.world.attachCamera(el);
    const stop = attachControls(el, props.world.cameraKeys, { onTap, onMenu: onMenuAsked, onCameraKey: () => setMenu(null) });
    // Pressing anywhere else closes the menu, and that press doesn't also do anything (unless it's the
    // second tap of a double tap, which walks).
    const onPress = (e: PointerEvent) => {
      if (!menuOpen.current || menuBox.current?.contains(e.target as Node)) return;
      setMenu(null);
      if (e.target !== el) return;
      const first = firstTap.current;
      const second = first && e.timeStamp - first.at <= DOUBLE_MS && Math.hypot(e.clientX - first.x, e.clientY - first.y) <= DOUBLE_PX;
      if (!second) swallow.current = true;
    };
    document.addEventListener('pointerdown', onPress, true);
    return () => {
      document.removeEventListener('pointerdown', onPress, true);
      stop();
      letGo();
    };
  }, [props.elsewhere]);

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

  // Just below and right of the tap, kept on the screen.
  useLayoutEffect(() => {
    const box = menuBox.current;
    if (!menu || !box) return;
    const w = box.offsetWidth;
    const h = box.offsetHeight;
    box.style.left = `${Math.round(Math.min(Math.max(8, menu.x + 8), window.innerWidth - w - 8))}px`;
    box.style.top = `${Math.round(Math.min(Math.max(64, menu.y + 8), window.innerHeight - h - 8))}px`;
  }, [menu]);

  return (
    <div class="play">
      <div class="play-surface" ref={surface} />
      {menu && (
        <div class="act-menu" ref={menuBox} key={menu.key} role="menu">
          {menu.actions.map((a) => (
            <button
              type="button"
              class="act-btn"
              role="menuitem"
              onClick={() => {
                setMenu(null);
                a.run();
              }}
            >
              {a.label}
            </button>
          ))}
        </div>
      )}
      <Needs read={props.readNeeds} />
      <div class="play-top">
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
