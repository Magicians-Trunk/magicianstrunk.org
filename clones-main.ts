import { execFile } from 'node:child_process';
import { rm } from 'node:fs/promises';
import { promisify } from 'node:util';
import { SHARED, writeClones } from './clones.ts';

const run = promisify(execFile);

/** The most that a command of the build may print, such as an install's log: 64 MiB. */
const MOST_PRINTED = 64 * 1024 * 1024;

/** The JSON at `url`. */
async function fetchJson(url: string): Promise<unknown> {
  const answer = await fetch(url);
  if (!answer.ok) {
    throw new Error(`${url} answered ${answer.status}`);
  }
  return answer.json();
}

/** Runs `command` with `args` in `cwd`, and gives what it printed. */
async function runIn(command: string, args: string[], cwd: string): Promise<string> {
  return (await run(command, args, { cwd, maxBuffer: MOST_PRINTED })).stdout;
}

/**
 * `node clones-main.ts`: in the site's own repository, clones each package whose reference the site
 * shows, at the tag of the version that the site installs, before the site's build.
 */
await writeClones(import.meta.dirname, SHARED, {
  fetchJson,
  run: runIn,
  remove: (folder) => rm(folder, { recursive: true, force: true }),
  say: (line) => void process.stdout.write(`${line}\n`),
});
