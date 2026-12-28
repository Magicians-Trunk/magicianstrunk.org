import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { linksOf } from '@magicians/docs-site/server/utils/markdown.ts';
import { siteNow } from '@magicians/docs-site/server/utils/read.ts';
import { inOrder } from '@magicians/docs-site/server/utils/site.ts';
import { crawl } from '@magicians/docs-site/testing/crawl.ts';
import { describe, expect, it } from 'vite-plus/test';
import {
  docs,
  playgroundFolder,
  PRACTICES,
  practicesFolder,
  referenceFolder,
} from '../nuxt.config.ts';
import { installedFolder, SHARED } from '../clones.ts';

/** The site as the repository holds it. */
const site = siteNow(docs);

/**
 * The site without its references, which only a docs:reference run writes. So the crawl reads the
 * same pages whatever a build left on the disk.
 */
const guidesOnly = siteNow({
  ...docs,
  books: Object.fromEntries(
    Object.entries(docs.books).filter(([route]) => !route.endsWith('/reference')),
  ),
});

/** Whether `url` leads to the reference of a shared package, which {@link guidesOnly} leaves out. */
const leadsToReference = (url: string) =>
  SHARED.some((name) => url.startsWith(`${docs.origin}/${name}/reference/`));

const SITE = resolve(import.meta.dirname, '..');

/** The shared package `name` as the site installs it, in its own node_modules. */
const installedAt = (name: string) => realpathSync(join(SITE, 'node_modules/@magicians', name));

/**
 * The folder that holds the two development practices: The Trunk's standards, or in the site's own
 * repository, its root.
 */
const STANDARDS = practicesFolder(SITE);

/** Where the reference of `name` is, which shows only once the build writes it. */
const referenceOf = (name: string) => referenceFolder(SITE, name, installedAt(name));

describe('magicianstrunk.org', () => {
  it('shows only its own README, the READMEs of the shared config, UI, docs site, command line, file layer, git repository and test tooling, and the two practices', () => {
    const guides = site.pages.filter(
      (page) => !SHARED.some((name) => page.source.file.startsWith(referenceOf(name))),
    );
    const shown = new Set(guides.map((page) => page.source.file));
    expect([...shown]).toEqual([
      join(SITE, 'README.md'),
      join(installedAt('config'), 'README.md'),
      join(installedAt('ui'), 'README.md'),
      join(installedAt('docs-site'), 'README.md'),
      join(installedAt('command-line'), 'README.md'),
      join(installedAt('filesystem'), 'README.md'),
      join(installedAt('git-repository'), 'README.md'),
      join(installedAt('test-utils'), 'README.md'),
      join(STANDARDS, 'DEVELOPING-IN-PRIVATE.md'),
      join(STANDARDS, 'DEVELOPING-IN-PUBLIC.md'),
    ]);
  });

  it('shows each practice as a page of its own, under its file name', () => {
    expect(docs.books['/']).toEqual({ root: STANDARDS, entries: PRACTICES, split: false });
    for (const file of PRACTICES) {
      const pages = site.pages.filter((page) => page.source.file === join(STANDARDS, file));
      expect(pages.map((page) => page.route)).toEqual([`/${file.replace(/\.md$/, '')}`]);
    }
  });

  it("reads the practices from the site's own root where publishing copied them, and from The Trunk's standards where it did not", () => {
    const folder = mkdtempSync(join(tmpdir(), 'site-'));
    try {
      expect(practicesFolder(folder)).toBe(join(folder, '../../../docs/standards/github'));
      writeFileSync(join(folder, PRACTICES[0]!), '# Developing in Private\n');
      expect(practicesFolder(folder)).toBe(folder);
    } finally {
      rmSync(folder, { recursive: true });
    }
  });

  it('reads each shared README from the package it installs, never from a folder beside it', () => {
    for (const name of SHARED) {
      expect(docs.books[`/${name}`]!.root).toBe(installedAt(name));
    }
  });

  it("reads config's, ui's, docs-site's, command-line's, filesystem's, git-repository's and test-utils' references from each package as it installs it, from each reference's own README", () => {
    expect(SHARED).toEqual([
      'config',
      'ui',
      'docs-site',
      'command-line',
      'filesystem',
      'git-repository',
      'test-utils',
    ]);
    for (const name of SHARED) {
      expect(docs.books[`/${name}/reference`]).toEqual({
        root: referenceOf(name),
        entries: ['api/README.md'],
        split: false,
        package: installedAt(name),
      });
    }
  });

  it("names a package that it does not install, or one of Node's own", () => {
    expect(() => installedFolder('@magicians/not-installed')).toThrow(
      'magicianstrunk.org does not install @magicians/not-installed',
    );
    // Node's own modules have no folder to look in.
    expect(() => installedFolder('node:fs')).toThrow('magicianstrunk.org does not install node:fs');
  });

  it("opens on its own README, which names the site, and puts each package's pages under its folder name", () => {
    expect(site.pages[0]!.source.file).toBe(join(SITE, 'README.md'));
    expect(site.pages[0]!.route).toBe('/');
    expect(site.title).toBe('magicianstrunk.org');
    for (const name of SHARED) {
      const pages = site.pages.filter((page) => page.source.file.startsWith(installedAt(name)));
      expect(pages[0]!.route).toBe(`/${name}`);
      expect(pages.every((page) => page.route.startsWith(`/${name}`))).toBe(true);
    }
  });

  it('shows the version of each package it installs on its pages, and none on its own', () => {
    for (const { path, package: documented } of site.navigation) {
      const name = SHARED.find((each) => `${path}/`.startsWith(`/${each}/`));
      const manifest: unknown =
        name && JSON.parse(readFileSync(join(installedAt(name), 'package.json'), 'utf8'));
      expect(manifest ?? {}).toMatchObject(documented ?? {});
      expect(documented?.name).toBe(name && `@magicians/${name}`);
    }
  });

  it('lists every page in the navigation, each once', () => {
    expect(inOrder(site.navigation).map((item) => item.path)).toEqual(
      site.pages.map((page) => page.route),
    );
  });

  it("serves ui's playground at /ui/playground/, from the folder that its build writes, where no page is", () => {
    expect(docs.served).toEqual({ '/ui/playground/': playgroundFolder(SITE, installedAt('ui')) });
    expect(site.pages.filter((page) => `${page.route}/`.startsWith('/ui/playground/'))).toEqual([]);
  });

  it("takes a reference and the playground from The Trunk's packages, and from the clones where it installs them from npm", () => {
    const fromNpm = '/site/node_modules/.pnpm/@magicians+ui@0.2.0/node_modules/@magicians/ui';
    expect(referenceFolder('/site', 'ui', '/trunk/packages/@magicians/ui')).toBe(
      '/trunk/packages/@magicians/ui/docs/reference',
    );
    expect(referenceFolder('/site', 'ui', fromNpm)).toBe('/site/clones/ui/docs/reference');
    expect(playgroundFolder('/site', '/trunk/packages/@magicians/ui')).toBe('/site/playgrounds/ui');
    expect(playgroundFolder('/site', fromNpm)).toBe('/site/clones/ui/storybook-static');
  });

  it('leads a link to the playground there', () => {
    const url = `${docs.origin}/ui/playground/`;
    expect(site.resolve(site.pages[0]!, url)).toBe('/ui/playground/');
  });

  it("links ui's playground from a page of ui", () => {
    const linking = site.pages.filter(
      (page) =>
        page.source.file === join(installedAt('ui'), 'README.md') &&
        page.nodes
          .flatMap((node) => linksOf(node))
          .some(({ url }) => site.resolve(page, url) === '/ui/playground/'),
    );
    expect(linking).not.toEqual([]);
  });

  it('has no dead link on any page but the references, other than the links to the references', () => {
    // The site draws a dead link as its text, so the crawl never meets one.
    expect(guidesOnly.dead.filter(({ url }) => !leadsToReference(url))).toEqual([]);
  });

  it('leads every link on every page but the references, crawled from the first, to a page and heading it has', async () => {
    const { reached, broken } = await crawl(guidesOnly);
    expect(broken).toEqual([]);
    expect(reached.toSorted()).toEqual(guidesOnly.pages.map((page) => page.route).toSorted());
  });
});
