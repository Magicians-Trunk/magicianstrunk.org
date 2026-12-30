import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import type { DocsConfig } from '@magicians/docs-site/shared/docs.ts';
import { defineNuxtConfig } from 'nuxt/config';
import { nuxt } from '@magicians/config/nuxt';
import { clonesFolder, installedFolder, isFromNpm, PLAYGROUND, SHARED } from './clones.ts';

const installed = createRequire(import.meta.url);

/** The site's own address, as its package names it. */
const { homepage }: { homepage: string } = installed('./package.json');

/**
 * The two development practices, Developing in Private and Developing in Public, by their file. Each
 * has the same name in The Trunk and in each public repository, so the site has one route for each.
 */
export const PRACTICES = ['DEVELOPING-IN-PRIVATE.md', 'DEVELOPING-IN-PUBLIC.md'];

/**
 * The folder that holds the {@link PRACTICES}, from the site's folder `site`: in the site's own
 * repository, its root, where publishing copies them beside CONTRIBUTING.md, and in The Trunk, the
 * standards' GitHub folder.
 */
export function practicesFolder(site: string): string {
  return existsSync(join(site, PRACTICES[0]!))
    ? site
    : join(site, '../../../docs/standards/github');
}

/**
 * The folder of the reference of the shared package `name`, which the site installs at `packageFolder`,
 * from the site's folder `site`: in The Trunk, where the package's `vp run docs:reference` writes
 * it, and in the site's own repository, in the package's clone, since the npm package holds none.
 */
export const referenceFolder = (site: string, name: string, packageFolder: string) =>
  join(isFromNpm(packageFolder) ? join(clonesFolder(site), name) : packageFolder, 'docs/reference');

/**
 * The folder of ui's playground, its static Storybook, from the site's folder `site`, with
 * `uiFolder`, the folder where the site installs ui: in The Trunk, where the site's `playground:ui`
 * task writes it, and in the site's own repository, where the build of ui's clone writes it.
 */
export const playgroundFolder = (site: string, uiFolder: string) =>
  isFromNpm(uiFolder)
    ? join(clonesFolder(site), 'ui/storybook-static')
    : join(site, 'playgrounds/ui');

/**
 * magicianstrunk.org's books. The site's own README, which links each shared package, is at the top
 * of the site. Each shared package's README, from the package as the site installs it, is under the
 * package's name without its scope, split into pages at its headings. The reference of each package in
 * SHARED, from its {@link referenceFolder}, is under the package's folder name and /reference. A
 * reference shows only once the build writes it. Each practice is a page of its
 * own, at the top under its file name without `.md`. Each page of a package shows the version that the
 * site installs.
 *
 * The site serves ui's playground, its static Storybook, at /ui/playground/, from its
 * {@link playgroundFolder}.
 */
export const docs: DocsConfig = {
  origin: homepage,
  books: {
    '': { root: import.meta.dirname, entries: ['README.md'], split: false },
    ...Object.fromEntries(
      SHARED.map((name) => [
        `/${name}`,
        {
          root: installedFolder(`@magicians/${name}`),
          entries: ['README.md'],
          split: true,
          package: installedFolder(`@magicians/${name}`),
        },
      ]),
    ),
    // A book's pages are under its route and their path in its folder, so this one's are at the top.
    '/': { root: practicesFolder(import.meta.dirname), entries: PRACTICES, split: false },
    ...Object.fromEntries(
      SHARED.map((name) => [
        `/${name}/reference`,
        {
          root: referenceFolder(import.meta.dirname, name, installedFolder(`@magicians/${name}`)),
          entries: ['api/README.md'],
          split: false,
          package: installedFolder(`@magicians/${name}`),
        },
      ]),
    ),
  },
  served: {
    '/ui/playground/': playgroundFolder(
      import.meta.dirname,
      installedFolder(`@magicians/${PLAYGROUND}`),
    ),
  },
};

/**
 * magicianstrunk.org: the docs of the published shared packages, as a docs site from the shared docs
 * layer. Each push to the main of the site's own repository publishes it to GitHub Pages.
 */
export default defineNuxtConfig({
  ...nuxt,
  extends: ['@magicians/docs-site'],
  modules: ['@nuxt/test-utils/module'],
  app: { head: { link: [{ rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' }] } },
  runtimeConfig: { docs },
  // After a build in the site's own repository, its clones hold whole packages, which the site's
  // own typecheck does not read.
  typescript: { tsConfig: { exclude: ['../clones'] } },
});
