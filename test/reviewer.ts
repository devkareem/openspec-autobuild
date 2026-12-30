// A session that may only read and does something else, and what is true about a folder afterward.
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, readlinkSync } from 'node:fs';
import { join, toNamespacedPath } from 'node:path';
import type { Agent, Session } from '../src/agent-sessions/contract.js';
import { Run, type RunSettings, type StepResult } from '../src/agent-sessions/run.js';
import { newFolder } from './helpers.js';

type Act = (folder: string) => void | Promise<void>;

/** An agent whose session does this in its folder. It needs no program, so many of them take little time. */
export function acting(act: Act): Agent {
  const open = (folder: string): Session => ({
    id: 'session-1',
    traces: { system: '', mark: '', programs: [] },
    result: Promise.resolve()
      .then(() => act(folder))
      .then(() => ({ ok: true, text: 'All is well.', data: undefined, cost: 1 })),
    look: () => Promise.resolve(),
    stop: () => Promise.resolve(),
  });
  return {
    name: 'Acting agent',
    secrets: {},
    check: () => Promise.reject(new Error('Nobody checks this one.')),
    start: ({ folder }) => open(folder),
    continue: (_, { folder }) => open(folder),
  };
}

export interface Review {
  result: StepResult;
  /** What the result names as changed and put back, in order. */
  setAside: string[];
  /** The folder of the run. */
  place: string;
  /** What is kept of a changed file. */
  kept: (name: string) => string;
  /** The record for people. */
  text: string;
}

/** Lets a session that may only read do this in a project, in a new run. */
export async function review(
  project: string,
  act: Act,
  settings: Partial<RunSettings> = {},
): Promise<Review> {
  const place = settings.folder ?? join(newFolder('run'), 'sessions');
  const run = new Run({ agent: acting(act), ...settings, folder: place });
  const step = { purpose: 'review', prompt: 'Review it.', folder: project, readOnly: true };
  const result = await run.step(step);
  return {
    ...{ result, place, setAside: result.setAside.toSorted() },
    kept: (name) => readFileSync(join(place, '001-review-set-aside-1', name), 'utf8'),
    text: readFileSync(join(place, 'sessions.txt'), 'utf8'),
  };
}

const windows = process.platform === 'win32';

/**
 * Everything in a folder, read in the simplest way and without the program: names with each byte as one
 * letter, rights, and content. Links are not followed. The store of Git is left out, because it only grows.
 */
export function truthOf(folder: string): Map<string, string> {
  const found = new Map<string, string>();
  const root = Buffer.from(toNamespacedPath(folder));
  const at = (path: string) =>
    Buffer.concat([
      root,
      Buffer.from(windows ? '\\' : '/'),
      Buffer.from(windows ? path.replaceAll('/', '\\') : path, 'latin1'),
    ]);
  const look = (path: string) => {
    const full = path ? at(path) : root;
    const about = lstatSync(full);
    const mode = (about.mode & 0o7777).toString(8);
    if (about.isSymbolicLink())
      found.set(path, `link to ${readlinkSync(full, { encoding: 'buffer' }).toString('latin1')}`);
    else if (about.isFile()) found.set(path, `file ${mode} ${readFileSync(full, 'latin1')}`);
    else if (about.isDirectory()) {
      if (path) found.set(path, `folder ${mode}`);
      if (/\.git(\/modules\/[^/]+)?\/objects$/.test(path)) return;
      for (const name of readdirSync(full, { encoding: 'buffer' }))
        look(`${path && `${path}/`}${name.toString('latin1')}`);
    } else found.set(path, 'something else');
  };
  look('');
  return found;
}

/** A new folder next to the projects, with files that no session and no program may touch. */
export function elsewhere(): string {
  const folder = newFolder('elsewhere');
  mkdirSync(join(folder, 'sub'));
  return folder;
}

export const isThere = (folder: string, ...names: string[]) =>
  names.every((name) => existsSync(join(folder, name)));
