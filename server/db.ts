// The world's saved data: a small SQLite database inside the world's Durable Object.
// Each change to the tables is a new step at the end of STEPS, never an edit to an old one, so a saved
// world always upgrades in order (docs/design/online.md).

const STEPS: string[] = [
  // 1: players, their devices, people and link codes.
  `CREATE TABLE players (
     id TEXT PRIMARY KEY,
     created INTEGER NOT NULL
   );
   CREATE TABLE devices (
     hash TEXT PRIMARY KEY,
     player TEXT NOT NULL,
     created INTEGER NOT NULL,
     seen INTEGER NOT NULL
   );
   CREATE INDEX devices_player ON devices(player);
   CREATE TABLE people (
     id TEXT PRIMARY KEY,
     player TEXT NOT NULL,
     born INTEGER NOT NULL,
     look TEXT NOT NULL,
     x REAL NOT NULL,
     z REAL NOT NULL,
     yaw REAL NOT NULL,
     needs TEXT NOT NULL,
     needs_at INTEGER NOT NULL,
     act INTEGER NOT NULL DEFAULT 0,
     dies_at INTEGER,
     died INTEGER,
     cause TEXT
   );
   CREATE INDEX people_player ON people(player, died);
   CREATE INDEX people_dies ON people(died, dies_at);
   CREATE TABLE links (
     code TEXT PRIMARY KEY,
     player TEXT NOT NULL,
     expires INTEGER NOT NULL
   );`,
  // 2: people have names (people made before this have an empty one).
  `ALTER TABLE people ADD COLUMN name TEXT NOT NULL DEFAULT ''`,
];

/** Brings the tables up to date. Returns the version the data is now at. */
export function migrate(sql: SqlStorage): number {
  sql.exec('CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)');
  const row = sql.exec<{ value: string }>("SELECT value FROM meta WHERE key = 'version'").toArray()[0];
  let version = row ? Number(row.value) : 0;
  while (version < STEPS.length) {
    sql.exec(STEPS[version]);
    version++;
    sql.exec("INSERT INTO meta (key, value) VALUES ('version', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", String(version));
  }
  return version;
}

/** A person's row as saved. */
export interface PersonRow extends Record<string, SqlStorageValue> {
  id: string;
  player: string;
  name: string;
  born: number;
  look: string;
  x: number;
  z: number;
  yaw: number;
  needs: string;
  needs_at: number;
  act: number;
  dies_at: number | null;
  died: number | null;
  cause: string | null;
}
