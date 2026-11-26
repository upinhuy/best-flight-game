// Merpati Express — the hand-in program (Node 22, standard library only).
//
// It copies this repository's game/ and screenshots/ beside it into the
// grader's output directory and writes dossier.json there, the summary the
// judge reads, using the kit's vendored buildDossier library.
//
// Run it outside the grader with MAKEFUN_OUTPUT_DIR standing in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const repoRoot = fileURLToPath(new URL('.', import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(outDir, { recursive: true });
cpSync(join(repoRoot, 'game'), join(outDir, 'game'), { recursive: true });

const shotsDir = join(repoRoot, 'screenshots');
if (!existsSync(shotsDir)) {
  throw new Error('screenshots/ is missing: the entry needs 3-4 game screenshots');
}
mkdirSync(join(outDir, 'screenshots'), { recursive: true });
cpSync(shotsDir, join(outDir, 'screenshots'), { recursive: true });

// The caps mirror the gate's own limits, so a local run refuses exactly
// what the sealed scorer would refuse: at most 4 screenshots of 256 KiB,
// at most 993 game files totalling 48 MiB, paths under 1000 bytes, and a
// dossier text capped at 160 KiB.
const dossier = buildDossier(outDir, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
});

// Fail loudly instead of handing the judge an imageless dossier: a
// screenshot-less entry cannot show the game, and the grader scores
// what it can see.
// buildDossier returns bytes, not a string: decode before parsing.
const parsed = JSON.parse(new TextDecoder().decode(dossier));
const shotCount = Array.isArray(parsed.images) ? parsed.images.length : 0;
if (shotCount < 3) {
  throw new Error(`dossier holds only ${shotCount} screenshot(s); expected 3-4`);
}
console.error(`dossier ok: ${shotCount} screenshots, cover ${parsed.cover}, ${parsed.text.length} text bytes`);

writeFileSync(join(outDir, 'dossier.json'), dossier);
