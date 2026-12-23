// @vitest-environment node
import { execFile, execFileSync, spawn, spawnSync } from 'node:child_process';
import { dirname } from 'node:path';
import { promisify } from 'node:util';
import { refusedGit, repositoryOf } from '@magicians/config/vitest/repository-git';
import { describe, expect, it } from 'vite-plus/test';

const startedIn = process.cwd();
const checkout = repositoryOf(startedIn)!;

describe("the magicianstrunk.org site's tests", () => {
  it('runs behind the guard: git in the repository it runs from throws instead of running', () => {
    expect(() => execFileSync('git', ['status'])).toThrow(refusedGit(startedIn));
    expect(() => spawnSync('git', ['status'], { cwd: checkout })).toThrow(refusedGit(checkout));
    expect(() => spawn('git', ['-C', checkout, 'status'], { cwd: dirname(checkout) })).toThrow(
      refusedGit(checkout),
    );
    expect(() => execFile('git', ['status'], () => {})).toThrow(refusedGit(startedIn));
    expect(() => promisify(execFile)('git', ['status'])).toThrow(refusedGit(startedIn));
  });
});
