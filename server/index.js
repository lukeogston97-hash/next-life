// Next Life's server. Started again from zero (8 Dec 2026): nothing here yet.
import { DurableObject } from 'cloudflare:workers';

// The old world's Durable Object, kept empty only so Cloudflare accepts the deploy (CLAUDE.md, Hosting).
export class World extends DurableObject {}

export default {
  fetch() {
    return new Response('Nothing here yet', { status: 404 });
  },
};
