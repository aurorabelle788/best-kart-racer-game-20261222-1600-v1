// Lantern Reef Kart GP — hand-in program (Node 22, standard library only).
//
// The game itself is the static site under game/ (index.html plus its ES modules,
// no build step, no network). This program copies game/ and screenshots/ from
// beside this file into the output directory — /output in the grader, or
// MAKEFUN_OUTPUT_DIR when run locally — and writes dossier.json there with the
// vendored make.fun library, which is the summary the judge reads.
//
// Local check:  mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const repoDir = fileURLToPath(new URL('.', import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's caps, so a local run refuses exactly what the grader would:
// at most 4 screenshots of 256 KiB, game/ at most 993 entries and 48 MiB,
// no path under game/ longer than 1000 bytes, dossier text capped at 160 KiB.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

mkdirSync(outputDir, { recursive: true });
cpSync(join(repoDir, 'game'), join(outputDir, 'game'), { recursive: true });
mkdirSync(join(outputDir, 'screenshots'), { recursive: true });
if (existsSync(join(repoDir, 'screenshots'))) {
  cpSync(join(repoDir, 'screenshots'), join(outputDir, 'screenshots'), { recursive: true });
}

/** Total bytes of every regular file under a directory, for the run report. */
function treeBytes(dir: string): number {
  let total = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) total += treeBytes(path);
    else if (entry.isFile()) total += statSync(path).size;
  }
  return total;
}

try {
  const dossier = buildDossier(outputDir, caps);
  writeFileSync(join(outputDir, 'dossier.json'), dossier);
  const shots = readdirSync(join(outputDir, 'screenshots')).filter((n) => !n.startsWith('.'));
  console.log(
    `Lantern Reef Kart GP handed in: game ${treeBytes(join(outputDir, 'game'))} bytes, `
    + `${shots.length} screenshots (${shots.sort().join(', ')}), `
    + `dossier.json ${dossier.length} bytes -> ${outputDir}`,
  );
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(`main.ts: no dossier.json written: ${err.message}`);
  console.error('Check the caps above: 4 screenshots max, 256 KiB each, game/ within limits.');
  process.exitCode = 1;
}
