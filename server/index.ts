// Next Life's server: a Cloudflare Worker that hands each request to its world (server/world.ts).
// Deployed from main by Cloudflare's Workers Builds (wrangler.jsonc). docs/design/online.md.
import { WORLDS } from '../src/sim/protocol';
import { World } from './world';

export { World };

interface Env {
  WORLD: DurableObjectNamespace<World>;
}

/** Pages the game is played from (the test and release links, their previews, and this computer). */
const ORIGINS = [
  /^https:\/\/next-life\.pages\.dev$/,
  /^https:\/\/[a-z0-9-]+\.next-life\.pages\.dev$/,
  /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/,
];

function allowed(origin: string | null): boolean {
  return !!origin && ORIGINS.some((re) => re.test(origin));
}

function cors(origin: string | null): Record<string, string> {
  if (!allowed(origin)) return {};
  return {
    'Access-Control-Allow-Origin': origin!,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const origin = request.headers.get('Origin');
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(origin) });
    if (url.pathname === '/') {
      return Response.json({ game: 'Next Life', ok: true }, { headers: { 'Cache-Control': 'no-store' } });
    }
    if (url.pathname === '/robots.txt') return new Response('User-agent: *\nDisallow: /v1/\n');
    const m = url.pathname.match(/^\/v1\/([a-z]+)\//);
    const world = m?.[1];
    if (!world || !(WORLDS as readonly string[]).includes(world)) {
      return Response.json({ error: 'bad-request' }, { status: 404, headers: cors(origin) });
    }
    // Only the game's own pages may talk to the server from a browser.
    if (origin && !allowed(origin)) return Response.json({ error: 'bad-request' }, { status: 403 });
    const stub = env.WORLD.get(env.WORLD.idFromName(world));
    const res = await stub.fetch(request);
    if (res.status === 101) return res;
    const out = new Response(res.body, res);
    for (const [k, v] of Object.entries(cors(origin))) out.headers.set(k, v);
    out.headers.set('Cache-Control', 'no-store');
    return out;
  },
} satisfies ExportedHandler<Env>;
