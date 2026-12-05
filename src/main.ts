// Next Life starts here: the loading screen, then the live world with the home screen over it.
import './ui/style.css';
import { h, render } from 'preact';
import version from '../content/version.json';
import { makeClock } from './sim/clock';
import { App } from './ui/App';
import { loadQualityChoice, resolveQuality, saveQualityChoice, type QualityChoice } from './world/quality';
import { startWorld } from './world/view';

const isRelease = __NL_CHANNEL__ === 'release';
const versionLabel = isRelease ? `v${version.version}` : `v${version.version} (test ${version.build})`;

const boot = document.getElementById('boot')!;
const bar = document.getElementById('boot-bar')!;
const problem = document.getElementById('boot-problem')!;

// For the checks in tools/screens.mjs.
const status: Record<string, unknown> & { ready: boolean; backend: string; errors: string[]; where: () => unknown } = {
  ready: false,
  backend: '',
  errors: [],
  where: () => null,
};
(window as unknown as { __nl: typeof status }).__nl = status;
window.addEventListener('error', (e) => status.errors.push(String(e.message)));
window.addEventListener('unhandledrejection', (e) => status.errors.push(String(e.reason)));

function showProblem(text: string) {
  boot.classList.remove('is-done');
  boot.classList.add('has-problem');
  problem.textContent = text;
}

function changeQuality(choice: QualityChoice) {
  saveQualityChoice(choice);
  // Start the world again with the new setting.
  location.reload();
}

async function start() {
  const choice = loadQualityChoice(location.search);
  const quality = resolveQuality(choice);
  const host = document.getElementById('world')!;
  try {
    let markReady: () => void = () => {};
    const ready = new Promise<void>((r) => (markReady = r));
    const view = await startWorld(host, {
      quality,
      // WebGL 2 for now: it's the path that's been checked. ?gl=webgpu tries WebGPU (docs/design/world-look.md).
      forceWebGL: new URLSearchParams(location.search).get('gl') !== 'webgpu',
      clock: makeClock(location.search),
      onProgress: (share) => {
        bar.style.transform = `scaleX(${share})`;
      },
      onReady: () => markReady(),
    });
    status.backend = view.backend;
    status.where = () => view.where();
    status.others = () => view.others.count;
    status.inspect = (x: number, y: number) => view.inspect(x, y);
    await ready;
    status.ready = true;
    render(
      h(App, { versionLabel, quality: choice, onQuality: changeQuality, world: view, report: (s: Record<string, unknown>) => Object.assign(status, s) }),
      document.getElementById('ui')!,
    );
    boot.classList.add('is-done');
  } catch (err) {
    status.errors.push(String(err));
    showProblem("The world couldn't start on this device. Updating your browser may help.");
  }
}

start();
