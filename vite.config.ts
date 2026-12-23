import { defineConfig } from 'vite-plus';
import { checkTasks } from '@magicians/config/check-tasks';
import { fmt } from '@magicians/config/format';
import { lint } from '@magicians/config/lint';
import { installedFolder, isFromNpm, PLAYGROUND, SHARED } from './clones.ts';

const tasks = checkTasks(import.meta.dirname, {
  build: 'nuxt generate',
  typecheck: 'nuxt typecheck',
  test: {},
  lint: 'vp lint',
});

/**
 * The tasks that write what the site's build reads first, in The Trunk. The site links config's,
 * ui's, docs-site's, command-line's, filesystem's, git-repository's and test-utils' references,
 * which no commit holds, and `nuxt generate` fails on a link that leads nowhere. So the build writes
 * those references first. It writes ui's playground first too, which the site serves. ui's own build
 * task is cached, and a cache hit writes no files, so the site has a task of its own, which writes
 * the playground each time, to a folder of the site.
 */
const inTheTrunk = {
  tasks: {
    [`playground:${PLAYGROUND}`]: {
      command: `vp exec storybook build -o ../magicianstrunk-org/playgrounds/${PLAYGROUND}`,
      cwd: `../${PLAYGROUND}`,
      cache: false,
      dependsOn: [`@magicians/${PLAYGROUND}#prepare:playground`],
    },
  },
  dependsOn: [
    `playground:${PLAYGROUND}`,
    ...SHARED.map((name) => `@magicians/${name}#docs:reference`),
  ],
};

/**
 * The task that writes what the site's build reads first, in its own repository: the clones of the
 * packages, each at the tag of the version that the site installs, with each reference and ui's
 * playground (see: clones.ts).
 */
const inItsOwnRepository = {
  tasks: { clones: { command: 'node clones-main.ts', cache: false } },
  dependsOn: ['clones'],
};

const before = isFromNpm(installedFolder(`@magicians/${PLAYGROUND}`))
  ? inItsOwnRepository
  : inTheTrunk;

/** This package's checks, as Vite Tasks cached on what they read, and its lint and format rules. */
export default defineConfig({
  lint,
  fmt,
  run: {
    tasks: {
      ...tasks,
      ...before.tasks,
      build: { ...tasks.build, dependsOn: before.dependsOn },
    },
  },
});
