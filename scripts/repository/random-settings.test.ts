// Walks the script for GitHub through random states and random answers, and checks what must always be
// true. GitHub is played by testing/gh.ts, in the form of GitHub's documents and not from a real account.
//
// The seeds are fixed. To play others, or to repeat a failed one:
//   RANDOM_SEED=17 RANDOM_COUNT=1 pnpm vitest run scripts/repository/random-settings.test.ts
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { git } from '../../test/helpers.js';
import { emptyRemote, PlayedGitHub, project } from './testing/project.js';
import { readSettings } from './settings.ts';

const FIRST = Number(process.env.RANDOM_SEED ?? 1);
const COUNT = Number(process.env.RANDOM_COUNT ?? 8);

it.each(Array.from({ length: COUNT }, (_, index) => FIRST + index))(
  'the script for GitHub does only what was answered, in every state (seed %i)',
  async (seed) => {
    let state = seed * 7919;
    const next = () => {
      state = (state * 1664525 + 1013904223) >>> 0;
      return state / 2 ** 32;
    };
    for (let skip = 0; skip < 5; skip++) next();
    const one = <T>(...all: readonly T[]): T => all[Math.floor(next() * all.length)] as T;

    const folder = project({ names: one('', 'Blue Heron\n') });
    const file = join(folder, '.github/repository.json');
    const wish = one('private', 'private', 'public');
    writeFileSync(file, readFileSync(file, 'utf8').replace('"private"', JSON.stringify(wish)));
    const isThere = one('no', 'private', 'public');
    const repository = {
      name: 'openspec-autobuild',
      private: isThere === 'private',
      description: one(null, 'By hand'),
      has_wiki: one(true, false),
    };
    const gitHub = new PlayedGitHub({
      plan: one('free' as const, 'pro' as const),
      ...(isThere === 'no' ? {} : { repository }),
      actions: one<Record<string, unknown>>(
        { enabled: false },
        { enabled: true, allowed_actions: 'all' },
        { enabled: true, allowed_actions: 'selected', sha_pinning_required: false },
      ),
      ruleSets: one<{ id: number }[]>(
        [],
        [
          {
            id: 5,
            name: 'Main branch',
            enforcement: 'disabled',
            rules: [{ type: 'creation' }],
          } as { id: number },
        ],
      ),
    });
    const origin = one('none', 'none', 'same', 'other');
    if (origin !== 'none')
      git(folder, 'remote', 'add', 'origin', origin === 'same' ? gitHub.address : emptyRemote());

    const steps = [`the file says ${wish}, there: ${isThere}, origin: ${origin}`];
    const start = async (answers: string[]) => {
      steps.push(answers.join(' ') || 'nothing');
      const about = `seed ${seed}: ${steps.join(' | ')}`;
      const [before, was] = [gitHub.changes.length, readFileSync(file, 'utf8')];
      const { code, out, err } = await gitHub.setUp(folder, ...answers);
      const all = `${about}\n${out}\n${err}`;
      const changes = gitHub.changes.slice(before);
      // 1. It ends with a clear word, and never with a surprise.
      expect(out + err, all).not.toMatch(/did not expect|undefined|\bnull\b|\[object|NaN/);
      expect(code === 0 ? err : err.replace(/[\s\S]*\n(?=Next:)/, ''), all).toMatch(
        code === 0 ? /^$/ : /^Next:/,
      );
      // 2. Without a yes and without "file", nothing changes on GitHub. Without "github", no file does.
      if (!answers.includes('yes') && !answers.includes('file')) expect(changes, all).toEqual([]);
      if (!answers.includes('github')) expect(readFileSync(file, 'utf8'), all).toBe(was);
      // 3. The file stays usable, and nothing empty is written or sent.
      expect(JSON.stringify([readSettings(folder), ...changes]), all).not.toContain('null');
      for (const { path, body } of changes) {
        // 4. Nothing becomes public, nothing costs money, and only this one repository is touched.
        expect(body.private ?? true, all).toBe(true);
        expect(body.visibility ?? 'private', all).toBe('private');
        expect(path, all).toMatch(/^(?:user\/repos|repos\/octocat\/openspec-autobuild(?:\/.+)?)$/);
        if (body.security_and_analysis) expect(gitHub.state.repository?.private, all).toBe(false);
      }
      // 5. Another "origin" is said before any question, and nothing happens then.
      if (origin === 'other' || (origin === 'same' && isThere === 'no')) {
        expect({ code, changes }, all).toEqual({ code: 1, changes: [] });
        expect(out, all).not.toContain('Type ');
      }
      return out;
    };
    await start([]);
    await start(Array.from({ length: 25 }, () => one('yes', 'no', 'file', 'github', '')));
    // 6. After "file" for everything both are the same, and there is nothing left to ask.
    await start(Array.from({ length: 30 }, () => 'file'));
    expect(await start(Array.from({ length: 30 }, () => 'file')), steps.join(' | ')).not.toContain(
      'different:',
    );
  },
);
