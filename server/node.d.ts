// The one Node module the server uses (Workers provide it with the nodejs_compat flag in wrangler.jsonc).
declare module 'node:crypto' {
  interface Hash {
    update(data: string): Hash;
    digest(encoding: 'hex'): string;
  }
  export function createHash(algorithm: 'sha256'): Hash;
}
