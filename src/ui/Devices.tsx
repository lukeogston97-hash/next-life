// Playing the same person on another device: show a code here, or type one shown on the other device.
import { useState } from 'preact/hooks';
import { LINK_MINUTES } from '../sim/protocol';
import { ServerError, type GameClient } from '../net/client';
import { W } from './words';

export function Devices(props: { client: GameClient; onLinked: () => void }) {
  const [code, setCode] = useState<string | null>(null);
  const [typed, setTyped] = useState('');
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const show = async () => {
    setBusy(true);
    setNote(null);
    try {
      await props.client.me(); // makes sure this device is a player first
      const c = await props.client.linkCode();
      setCode(c.code);
    } catch (err) {
      setNote(err instanceof ServerError && err.code === 'offline' ? W.problems.offline : W.devices.badCode);
    } finally {
      setBusy(false);
    }
  };

  const use = async (e: Event) => {
    e.preventDefault();
    if (!typed.trim()) return;
    setBusy(true);
    setNote(null);
    try {
      await props.client.useCode(typed);
      setTyped('');
      setNote(W.devices.linked);
      props.onLinked();
    } catch (err) {
      setNote(err instanceof ServerError && err.code === 'offline' ? W.problems.offline : W.devices.badCode);
    } finally {
      setBusy(false);
    }
  };

  return (
    <fieldset class="setting devices">
      <legend>{W.devices.title}</legend>
      {code ? (
        <div class="device-code">
          <p class="code" aria-live="polite">
            {code.slice(0, 4)} {code.slice(4)}
          </p>
          <p class="setting-help">{W.devices.showHelp.replace('10', String(LINK_MINUTES))}</p>
        </div>
      ) : (
        <button type="button" class="choice" disabled={busy} onClick={show}>
          {W.devices.show}
        </button>
      )}
      <form class="device-enter" onSubmit={use}>
        <label for="device-code">{W.devices.enter}</label>
        <div class="device-row">
          <input
            id="device-code"
            class="text-input"
            inputMode="text"
            autoComplete="off"
            autoCapitalize="characters"
            spellcheck={false}
            maxLength={12}
            value={typed}
            onInput={(e) => setTyped((e.currentTarget as HTMLInputElement).value)}
          />
          <button type="submit" class="choice" disabled={busy || !typed.trim()}>
            {W.devices.use}
          </button>
        </div>
        <p class="setting-help">{W.devices.leaveBehind}</p>
      </form>
      {note && (
        <p class="setting-note" role="status">
          {note}
        </p>
      )}
    </fieldset>
  );
}
