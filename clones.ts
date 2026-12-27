/**
 * The clones of the shared packages that the site's build makes in its own repository. The npm
 * packages hold no reference and no playground, so the build clones each package at the tag of
 * the version that the site installs, and writes them there.
 */
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, sep } from 'node:path';
import { z } from 'zod';

const resolver = createRequire(import.meta.url);

/**
 * The folder of the package `name` as the site installs it: in The Trunk, the package itself, and in
 * the site's own repository, the package from npm. It looks for the folder as Node does, since some
 * packages export no entry to resolve.
 */
export function installedFolder(name: string): string {
  for (const modules of resolver.resolve.paths(name) ?? []) {
    const folder = join(modules, name);
    if (existsSync(join(folder, 'package.json'))) {
      return realpathSync(folder);
    }
  }
  throw new Error(`magicianstrunk.org does not install ${name}`);
}

/**
 * Whether `installed`, the folder of a package as the site installs it, comes from npm, as in the
 * site's own repository. In The Trunk, the package is a folder of the workspace, outside any
 * `node_modules`.
 */
export const isFromNpm = (installed: string): boolean =>
  installed.split(sep).includes('node_modules');

/**
 * The published shared packages whose docs and reference the site shows: the shared config, UI,
 * docs site, command line, file layer, git repository and test tooling.
 */
export const SHARED = [
  'config',
  'ui',
  'docs-site',
  'command-line',
  'filesystem',
  'git-repository',
  'test-utils',
];

/** The shared package whose playground, its static Storybook, the site serves. */
export const PLAYGROUND = 'ui';

/** The folder of the site `site` that holds the clones. */
export const clonesFolder = (site: string) => join(site, 'clones');

/** The tag of the release of the shared package `name` at `version`, such as `config-v0.1.0`. */
export const releaseTag = (name: string, version: string) => `${name}-v${version}`;

/** The public repository of the shared package `name`, as git clones it. */
export const repositoryOf = (name: string) => `https://github.com/Magicians-Trunk/${name}`;

/** The address of npm's attestations of the shared package `name` at `version`. */
export const attestationsOf = (name: string, version: string) =>
  `https://registry.npmjs.org/-/npm/v1/attestations/@magicians%2f${name}@${version}`;

/** The predicate type of npm's provenance, which names the commit that the release built. */
const PROVENANCE = 'https://slsa.dev/provenance/v1';

/** npm's attestations of a version, as far as its provenance goes. */
const Attestations = z.object({
  attestations: z
    .array(
      z.object({
        predicateType: z.string(),
        bundle: z.object({ dsseEnvelope: z.object({ payload: z.string() }) }),
      }),
    )
    .optional(),
});

/** The provenance statement in an attestation's payload, as far as its source goes. */
const Statement = z.object({
  predicate: z.object({
    buildDefinition: z.object({
      resolvedDependencies: z.array(
        z.object({ uri: z.string(), digest: z.object({ gitCommit: z.string() }) }),
      ),
    }),
  }),
});

/** What the site's build reads and runs. */
export type CloneSources = {
  /** The JSON at a URL. */
  fetchJson: (url: string) => Promise<unknown>;
  /** Runs `command` with `args` in the folder `cwd`, and gives what it printed. */
  run: (command: string, args: string[], cwd: string) => Promise<string>;
  /** Removes the folder `folder`, and all that it holds. */
  remove: (folder: string) => Promise<void>;
  /** Writes one line of what it says. */
  say: (line: string) => void;
};

/** The JSON at `url`. An answer that is an error stops the build, and names `url` and its status. */
export async function fetchJson(url: string): Promise<unknown> {
  const answer = await fetch(url);
  if (!answer.ok) {
    throw new Error(`${url} answered ${answer.status}`);
  }
  return answer.json();
}

/**
 * The commit that npm's provenance names for the shared package `name` at `version`, from
 * `attestations`. The provenance must name the package's public repository and the tag of its
 * release, so the commit is the one that the release built.
 */
export function provenanceCommit(name: string, version: string, attestations: unknown): string {
  const tag = releaseTag(name, version);
  const provenance = Attestations.parse(attestations).attestations?.find(
    ({ predicateType }) => predicateType === PROVENANCE,
  );
  if (provenance === undefined) {
    throw new Error(`npm has no provenance of @magicians/${name} ${version}`);
  }
  const statement = Statement.parse(
    JSON.parse(Buffer.from(provenance.bundle.dsseEnvelope.payload, 'base64').toString('utf8')),
  );
  const [source] = statement.predicate.buildDefinition.resolvedDependencies;
  const expected = `git+${repositoryOf(name)}@refs/tags/${tag}`;
  if (source?.uri !== expected) {
    throw new Error(
      `npm's provenance of @magicians/${name} ${version} names ${source?.uri}, not ${expected}`,
    );
  }
  return source.digest.gitCommit;
}

/**
 * TypeDoc's option that lets it write a reference with warnings in it. A release never changes, so a
 * warning about one, such as a type that its reference leaves out, does not stop the site's build.
 */
const KEEPS_WARNINGS = ['--treatValidationWarningsAsErrors', 'false'];

/**
 * Clones the shared package `name` at the tag of `version` into `folder`, and checks the commit
 * against npm's provenance. Then it installs the clone, and writes its reference. The clone of the
 * {@link PLAYGROUND} package also builds, which writes its playground.
 */
export async function cloneRelease(
  name: string,
  version: string,
  folder: string,
  sources: CloneSources,
): Promise<void> {
  const { run, say } = sources;
  const tag = releaseTag(name, version);
  const attestations = await sources.fetchJson(attestationsOf(name, version));
  const commit = provenanceCommit(name, version, attestations);
  await run('git', ['clone', '--depth', '1', '--branch', tag, repositoryOf(name), folder], '.');
  const cloned = (await run('git', ['rev-parse', 'HEAD'], folder)).trim();
  if (cloned !== commit) {
    throw new Error(
      `The tag ${tag} is at ${cloned}, but npm's provenance of @magicians/${name} ${version} names ${commit}`,
    );
  }
  say(`${name}: cloned ${tag} at ${commit}, the commit that npm's provenance names.`);
  await run('vp', ['install', '--frozen-lockfile'], folder);
  await run('vp', ['run', 'docs:reference', ...KEEPS_WARNINGS], folder);
  if (name === PLAYGROUND) {
    await run('vp', ['run', 'build'], folder);
  }
}

/**
 * Clones each of `names`, the shared packages whose reference the site shows, into the site
 * `site`'s clones folder, each at the version that the site installs. The clone of the
 * {@link PLAYGROUND} package builds its playground too. It removes the clones of an earlier build
 * first.
 */
export async function writeClones(
  site: string,
  names: readonly string[],
  sources: CloneSources,
): Promise<void> {
  const folder = clonesFolder(site);
  await sources.remove(folder);
  for (const name of names) {
    const { version }: { version: string } = JSON.parse(
      readFileSync(join(installedFolder(`@magicians/${name}`), 'package.json'), 'utf8'),
    );
    await cloneRelease(name, version, join(folder, name), sources);
  }
}
