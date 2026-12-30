// Says before a push what the push would say.
//
//   pnpm search:private                     the commits of this branch, and the files as they are now
//   pnpm search:private --general           the same without the list of private names, as on GitHub
//   pnpm search:private --since <commit>    what is new since that commit, after a push to the main branch
//   pnpm search:private --folder <folder>   only the files in a folder, without the list
import { lstatSync, readdirSync, readFileSync, readlinkSync } from 'node:fs';
import { join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { Problem } from '../../src/messages/index.ts';
import { hide, type Name } from './forms.ts';
import { commitOf, git, MAIN, topOf } from './git.ts';
import {
  asNext,
  explain,
  Findings,
  judge,
  listOf,
  nextFor,
  STAYS,
  summary,
  wereFound,
  type Verdict,
} from './judge.ts';
import { readNames } from './private-things.ts';

const NOTHING: Verdict = {
  findings: [],
  writers: [],
  visible: [],
  commits: 0,
  files: 0,
  unreadable: [],
};

/** Files as they are now. A link counts with the path that it holds. */
function searchFiles(top: string, paths: readonly string[], names: readonly Name[]): Verdict {
  const found = new Findings();
  const unreadable = new Set<string>();
  let files = 0;
  for (const path of paths) {
    const about = lstatSync(join(top, path), { throwIfNoEntry: false });
    if (!about) continue;
    const link = about.isSymbolicLink();
    const content = link
      ? Buffer.from(readlinkSync(join(top, path)))
      : about.isFile()
        ? readFileSync(join(top, path))
        : undefined;
    if (content) files++;
    if (!found.file('file', path, content, names)) unreadable.add(hide(path, names));
  }
  return { ...NOTHING, findings: found.list, files, unreadable: [...unreadable] };
}

function searchFolder(folder: string): Verdict {
  if (!lstatSync(folder, { throwIfNoEntry: false })?.isDirectory())
    throw new Problem(
      `There is no folder ${folder}, so nothing was searched.`,
      'Look at its name.',
    );
  const paths = readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => !entry.isDirectory())
    .map((entry) => relative(folder, join(entry.parentPath, entry.name)).replaceAll('\\', '/'));
  return searchFiles(folder, paths, []);
}

/**
 * The commits of this branch that are new. By itself, that is what the main branch of the project does not
 * have, as this copy saw it last. After a push to that branch, only GitHub knows what was there before.
 */
function searchBranch(top: string, names: readonly Name[], since: string | undefined) {
  const paths = git(top, ['ls-files', '-z', '--cached', '--others', '--exclude-standard']);
  const now = searchFiles(top, [...new Set(paths.split('\0').filter(Boolean))], names);
  const head = commitOf(top, 'HEAD');
  const published = commitOf(top, `refs/remotes/origin/${MAIN}`);
  const name = git(top, ['symbolic-ref', '--quiet', 'HEAD'], { allow: [1] });
  const past = head
    ? judge(top, [{ name, id: head }], names, since ? commitOf(top, since) : published)
    : NOTHING;
  // The same place in a commit says more than the file as it is now.
  const known = new Set([...past.findings, ...past.visible].map(({ what, where }) => what + where));
  return {
    verdict: {
      ...past,
      findings: [
        ...past.findings,
        ...now.findings.filter(({ what, where }) => !known.has(what + where)),
      ],
      files: Math.max(now.files, past.files),
      unreadable: [...new Set([...past.unreadable, ...now.unreadable])],
    },
    published,
  };
}

function read(args: string[]) {
  try {
    return parseArgs({
      args,
      options: {
        general: { type: 'boolean' },
        folder: { type: 'string' },
        since: { type: 'string' },
      },
    }).values;
  } catch (error) {
    // Node adds advice for programmers after the first sentence.
    const [message = ''] = (error as Error).message.split('. ');
    throw new Problem(
      `${message.replace(/\.$/, '')}.`,
      'Use no option, or --general, or --folder with the name of a folder.',
    );
  }
}

function fail(found: string, next: readonly string[]): void {
  console.error(`${found}\n${asNext(next)}`);
  process.exitCode = 1;
}

function main({ general, folder, since }: ReturnType<typeof read>): void {
  if (folder !== undefined) {
    const verdict = searchFolder(folder);
    if (!verdict.findings.length) console.log(summary(verdict));
    else
      fail(wereFound(verdict.findings), [
        'Do not pass these files on. On GitHub they are not kept as a download then, and the log of the check still shows what failed.',
      ]);
    return;
  }
  const top = topOf(process.cwd());
  const { verdict, published } = searchBranch(top, general ? [] : readNames(top), since);
  // Before the first push of all, the script for it shows who wrote the commits, and asks.
  const own = [...(published ? verdict.writers : []), ...verdict.findings];
  if (own.length) {
    fail(wereFound(own), since ? [STAYS] : nextFor(own));
    return;
  }
  console.log(summary(verdict));
  if (verdict.writers.length)
    console.log(
      `Somebody on your list wrote commits:\n${listOf(verdict.writers)}\nThe script for the first push shows all of them, and asks: pnpm github`,
    );
  if (general) console.log('Private names were not searched. Only their owner has the list.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  try {
    main(read(process.argv.slice(2)));
  } catch (error) {
    explain(error);
  }
