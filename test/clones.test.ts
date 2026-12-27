import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import {
  attestationsOf,
  clonesFolder,
  cloneRelease,
  fetchJson,
  installedFolder,
  isFromNpm,
  provenanceCommit,
  releaseTag,
  repositoryOf,
  writeClones,
} from '../clones.ts';
import type { CloneSources } from '../clones.ts';

const COMMIT = 'ee8ca6fcb524ce3511285983f9a6ca032ca69e28';

/** npm's attestations of a version whose provenance names `uri` and `commit`. */
const attestations = (uri: string, commit = COMMIT) => ({
  attestations: [
    {
      predicateType: 'https://github.com/npm/attestation/tree/main/specs/publish/v0.1',
      bundle: { dsseEnvelope: { payload: '' } },
    },
    {
      predicateType: 'https://slsa.dev/provenance/v1',
      bundle: {
        dsseEnvelope: {
          payload: Buffer.from(
            JSON.stringify({
              predicate: {
                buildDefinition: {
                  resolvedDependencies: [{ uri, digest: { gitCommit: commit } }],
                },
              },
            }),
          ).toString('base64'),
        },
      },
    },
  ],
});

/** The provenance of the release of `name` at `version`, as npm gives it. */
const released = (name: string, version: string, commit = COMMIT) =>
  attestations(
    `git+https://github.com/Magicians-Trunk/${name}@refs/tags/${name}-v${version}`,
    commit,
  );

/** The version of the shared package `name` that the site installs. */
const installedVersion = (name: string): string =>
  JSON.parse(readFileSync(join(installedFolder(`@magicians/${name}`), 'package.json'), 'utf8'))
    .version;

/** Sources that answer as npm and git would for releases at `commit`, and record each call. */
function sources(cloned = COMMIT) {
  const calls: string[] = [];
  const said: string[] = [];
  const fake: CloneSources = {
    fetchJson: (url) => {
      calls.push(`fetch ${url}`);
      const [, name, version] = /@magicians%2f(.+)@(.+)$/.exec(url)!;
      return Promise.resolve(released(name!, version!));
    },
    run: (command, args, cwd) => {
      calls.push(`${cwd}: ${command} ${args.join(' ')}`);
      return Promise.resolve(args[0] === 'rev-parse' ? `${cloned}\n` : '');
    },
    remove: (folder) => {
      calls.push(`remove ${folder}`);
      return Promise.resolve();
    },
    say: (line) => void said.push(line),
  };
  return { fake, calls, said };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the fetch of the clone step', () => {
  const url = attestationsOf('config', '0.1.0');

  it('gives the JSON at a URL', async () => {
    const fetched = vi.fn<typeof fetch>(() => Promise.resolve(Response.json({ attestations: [] })));
    vi.stubGlobal('fetch', fetched);
    await expect(fetchJson(url)).resolves.toEqual({ attestations: [] });
    expect(fetched).toHaveBeenCalledExactlyOnceWith(url);
  });

  it('stops on an answer that is an error, and names the URL and the status', async () => {
    vi.stubGlobal('fetch', () => Promise.resolve(Response.json({}, { status: 503 })));
    await expect(fetchJson(url)).rejects.toThrow(`${url} answered 503`);
  });
});

describe('the clones of the shared packages', () => {
  it('name the tag, the repository and the attestations of a release', () => {
    expect(releaseTag('config', '0.1.0')).toBe('config-v0.1.0');
    expect(repositoryOf('config')).toBe('https://github.com/Magicians-Trunk/config');
    expect(attestationsOf('config', '0.1.0')).toBe(
      'https://registry.npmjs.org/-/npm/v1/attestations/@magicians%2fconfig@0.1.0',
    );
    expect(clonesFolder('/site')).toBe('/site/clones');
  });

  it("take the commit that npm's provenance names for the release's tag", () => {
    expect(provenanceCommit('config', '0.1.0', released('config', '0.1.0'))).toBe(COMMIT);
  });

  it('stop on a release with no provenance, or one that names another repository or tag', () => {
    expect(() => provenanceCommit('config', '0.1.0', {})).toThrow(
      'npm has no provenance of @magicians/config 0.1.0',
    );
    expect(() => provenanceCommit('config', '0.1.0', released('config', '0.0.9'))).toThrow(
      "npm's provenance of @magicians/config 0.1.0 names git+https://github.com/Magicians-Trunk/config@refs/tags/config-v0.0.9, not git+https://github.com/Magicians-Trunk/config@refs/tags/config-v0.1.0",
    );
    const none = { ...released('config', '0.1.0') };
    const [, slsa] = none.attestations;
    slsa!.bundle.dsseEnvelope.payload = Buffer.from(
      JSON.stringify({ predicate: { buildDefinition: { resolvedDependencies: [] } } }),
    ).toString('base64');
    expect(() => provenanceCommit('config', '0.1.0', none)).toThrow('names undefined, not');
  });

  it('clone a release at its tag, check the commit, then install it and write its reference', async () => {
    const { fake, calls, said } = sources();
    await cloneRelease('config', '0.1.0', '/site/clones/config', fake);
    expect(calls).toEqual([
      `fetch ${attestationsOf('config', '0.1.0')}`,
      '.: git clone --depth 1 --branch config-v0.1.0 https://github.com/Magicians-Trunk/config /site/clones/config',
      '/site/clones/config: git rev-parse HEAD',
      '/site/clones/config: vp install --frozen-lockfile',
      '/site/clones/config: vp run docs:reference --treatValidationWarningsAsErrors false',
    ]);
    expect(said).toEqual([
      `config: cloned config-v0.1.0 at ${COMMIT}, the commit that npm's provenance names.`,
    ]);
  });

  it('build the release of the playground package too', async () => {
    const { fake, calls } = sources();
    await cloneRelease('ui', '0.2.0', '/site/clones/ui', fake);
    expect(calls.at(-1)).toBe('/site/clones/ui: vp run build');
  });

  it("stop before the install when the tag is not at the commit that npm's provenance names", async () => {
    const { fake, calls } = sources('0'.repeat(40));
    await expect(cloneRelease('config', '0.1.0', '/site/clones/config', fake)).rejects.toThrow(
      `The tag config-v0.1.0 is at ${'0'.repeat(40)}, but npm's provenance of @magicians/config 0.1.0 names ${COMMIT}`,
    );
    expect(calls.at(-1)).toBe('/site/clones/config: git rev-parse HEAD');
  });

  it('clone each package at the version that the site installs, after the clones of an earlier build go, and build ui', async () => {
    const { fake, calls } = sources();
    await writeClones('/site', ['config', 'ui'], fake);
    expect(calls[0]).toBe('remove /site/clones');
    expect(calls.filter((call) => call.includes('git clone'))).toEqual([
      `.: git clone --depth 1 --branch config-v${installedVersion('config')} https://github.com/Magicians-Trunk/config /site/clones/config`,
      `.: git clone --depth 1 --branch ui-v${installedVersion('ui')} https://github.com/Magicians-Trunk/ui /site/clones/ui`,
    ]);
    expect(calls.filter((call) => call.endsWith('vp run build'))).toEqual([
      '/site/clones/ui: vp run build',
    ]);
  });

  it('tell a package from npm by the folder where the site installs it', () => {
    expect(isFromNpm('/site/node_modules/.pnpm/x/node_modules/@magicians/ui')).toBe(true);
    expect(isFromNpm('/trunk/packages/@magicians/ui')).toBe(false);
  });
});
