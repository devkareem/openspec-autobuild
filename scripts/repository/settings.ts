// The settings of the repository on GitHub: the file, what GitHub has, and the differences.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Problem } from '../../src/messages/index.ts';
import {
  isTree,
  reasonOf,
  refused,
  textOf,
  treeOf,
  type GitHub,
  type Json,
  type Tree,
} from './gh.ts';

export const FILE = '.github/repository.json';

/** The parts of the file that hold settings. Everything else in it is a name. */
export type Part = 'repository' | 'topics' | 'actions' | 'workflows' | 'security' | 'main_branch';

export interface Difference {
  part: Part;
  /** The way to the setting inside of its part. */
  path: string[];
  file: Json | undefined;
  github: Json | undefined;
}

/** What is known about the repository on GitHub. `about` is GitHub's own answer. */
export interface Place {
  owner: string;
  name: string;
  about: Tree;
}

export const isPrivate = ({ about }: Place) => about.private !== false;

/** One part of the present settings, or the reason why GitHub does not offer it here. */
export type Present = { has: Tree } | { not: string };

export function readSettings(top: string): Tree {
  const file = join(top, FILE);
  let settings: unknown;
  try {
    settings = JSON.parse(readFileSync(file, 'utf8'));
  } catch (error) {
    throw new Problem(
      `The settings in ${file} cannot be read: ${error instanceof Error ? error.message : String(error)}`,
      'Repair the file, or get the last one back with: git checkout -- .github/repository.json',
    );
  }
  const tree = treeOf(settings as Json);
  const missing = ['repository', 'actions', 'workflows', 'security', 'main_branch'].find(
    (part) => !isTree(tree[part]),
  );
  if (missing || typeof tree.name !== 'string' || !/^[\w.-]+$/.test(tree.name))
    throw new Problem(
      `The settings in ${file} have no usable "${missing ?? 'name'}".`,
      'Repair the file, or get the last one back with: git checkout -- .github/repository.json',
    );
  return tree;
}

/** A plain form, so that prettier and other tools leave the file as this script writes it. */
export const saveSettings = (top: string, settings: Tree) => {
  writeFileSync(join(top, FILE), `${JSON.stringify(settings, null, 2)}\n`);
};

/** The same for GitHub: not there, off, none, and an empty text. */
const isEmpty = (value: Json | undefined): boolean =>
  value === undefined ||
  value === null ||
  value === false ||
  value === 0 ||
  value === '' ||
  (Array.isArray(value) ? !value.length : isTree(value) && Object.values(value).every(isEmpty));

/** The order of a list has no meaning in any of the settings. */
function plain(value: Json | undefined): string {
  if (Array.isArray(value)) return `[${value.map(plain).sort().join()}]`;
  if (isTree(value))
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${key}:${plain(value[key])}`)
      .join()}}`;
  return value === undefined ? '' : JSON.stringify(value);
}

export function compare(
  part: Part,
  file: Json | undefined,
  github: Json | undefined,
  path: string[] = [],
): Difference[] {
  if ((isEmpty(file) && isEmpty(github)) || plain(file) === plain(github)) return [];
  if (!isTree(file) || !isTree(github)) return [{ part, path, file, github }];
  return [...new Set([...Object.keys(file), ...Object.keys(github)])].flatMap((key) =>
    compare(part, file[key], github[key], [...path, key]),
  );
}

/** The value with one place in it changed. Without a new value, the place is removed. */
export function put(
  tree: Tree,
  [key = '', ...rest]: readonly string[],
  value: Json | undefined,
): Tree {
  const { [key]: old, ...others } = tree;
  const next = rest.length ? put(treeOf(old), rest, value) : value;
  if (next === undefined) return others;
  // The order of the file stays, so that a change of it is easy to read.
  return key in tree
    ? Object.fromEntries(
        Object.entries(tree).map(([name, one]) => [name, name === key ? next : one]),
      )
    : { ...tree, [key]: next };
}

/** Only what the file names too, and only what GitHub said something about. */
const pick = (from: Tree, like: Tree): Tree =>
  Object.fromEntries(Object.entries(from).filter(([key]) => key in like));

const at = ({ owner, name }: Place) => `repos/${owner}/${name}`;

/** A rule set has a list of rules. In the file each rule has a name, so that one can be compared. */
function fromRuleSet(set: Tree): Tree {
  const names = treeOf(treeOf(set.conditions).ref_name);
  const rules = (Array.isArray(set.rules) ? set.rules : []).filter(isTree);
  return {
    name: set.name ?? '',
    enforcement: set.enforcement ?? '',
    include: names.include ?? [],
    exclude: names.exclude ?? [],
    bypass_actors: set.bypass_actors ?? [],
    rules: Object.fromEntries(
      rules.map(({ type, parameters }) => [textOf(type), isTree(parameters) ? parameters : true]),
    ),
  };
}

function toRuleSet({ name, enforcement, include, exclude, bypass_actors, rules }: Tree): Tree {
  return {
    name: name ?? '',
    target: 'branch',
    enforcement: enforcement ?? 'active',
    bypass_actors: bypass_actors ?? [],
    conditions: { ref_name: { include: include ?? [], exclude: exclude ?? [] } },
    rules: Object.entries(treeOf(rules)).map(([type, parameters]) =>
      isTree(parameters) ? { type, parameters } : { type },
    ),
  };
}

const needsPlan = (status: number, reason: string) => status === 403 && /\bupgrade\b/i.test(reason);

export const ONLY_PUBLIC =
  'GitHub has these for free only in a public repository. After you made it public, start this script again, and it offers them.';

/** Our rule set, with the id that GitHub gave it. */
async function findRuleSet(gh: GitHub, place: Place, name: Json | undefined) {
  const reply = await gh.ask(`${at(place)}/rulesets`);
  if (needsPlan(reply.status, reasonOf(reply))) return { not: reasonOf(reply) };
  if (reply.status >= 300)
    throw new Problem(
      `GitHub did not show the rules for branches: ${reasonOf(reply)}`,
      'See if this account may change the settings of the repository, and start this script again.',
    );
  const all = (Array.isArray(reply.body) ? reply.body : []).filter(isTree);
  const ours = all.find((one) => one.source_type === 'Repository' && one.name === name);
  if (!ours) return { set: undefined, id: undefined };
  const path = `${at(place)}/rulesets/${textOf(ours.id)}`;
  return { id: ours.id, set: treeOf(await gh.read('the rule for the main branch', path)) };
}

/** What GitHub has now, in the form of the file, and only for what the file names. */
export async function readPart(
  gh: GitHub,
  place: Place,
  part: Part,
  settings: Tree,
): Promise<Present> {
  const like = treeOf(settings[part]);
  switch (part) {
    case 'repository':
      return { has: pick(place.about, like) };
    case 'topics':
      return { has: { topics: place.about.topics ?? [] } };
    case 'actions':
    case 'workflows': {
      const path = `${at(place)}/actions/permissions${part === 'actions' ? '' : '/workflow'}`;
      return { has: pick(treeOf(await gh.read('the settings for GitHub Actions', path)), like) };
    }
    case 'security': {
      // In a private repository of an organization, the search for secrets costs money.
      if (isPrivate(place)) return { not: ONLY_PUBLIC };
      const scans = treeOf(place.about.security_and_analysis);
      const reports = await gh.read(
        'the setting for private reports',
        `${at(place)}/private-vulnerability-reporting`,
      );
      return {
        has: Object.fromEntries(
          Object.keys(like).map((key) => [
            key,
            key === 'private_vulnerability_reporting'
              ? treeOf(reports).enabled === true
                ? 'enabled'
                : 'disabled'
              : (treeOf(scans[key]).status ?? 'disabled'),
          ]),
        ),
      };
    }
    case 'main_branch': {
      const found = await findRuleSet(gh, place, like.name);
      if ('not' in found) return { not: found.not };
      return { has: found.set ? fromRuleSet(found.set) : {} };
    }
  }
}

/** Changes what the owner chose, and nothing else. `wanted` is the whole part as it should be. */
export async function writePart(
  gh: GitHub,
  place: Place,
  part: Part,
  wanted: Tree,
  changed: readonly string[],
  /** What the file says about the part, for what GitHub did not say anything about. */
  rest: Tree = {},
): Promise<{ not: string } | undefined> {
  const only = Object.fromEntries(Object.entries(wanted).filter(([key]) => changed.includes(key)));
  switch (part) {
    case 'repository':
      // The owner makes a repository public by hand, and never this script.
      if (only.visibility !== undefined && only.visibility !== 'private')
        throw new Error('This script never makes a repository public.');
      // The answer says what it is now. That matters when it was made private.
      Object.assign(
        place.about,
        treeOf(await gh.change('the repository', at(place), 'PATCH', only)),
      );
      return;
    case 'topics':
      await gh.change('the topics', `${at(place)}/topics`, 'PUT', { names: wanted.topics ?? [] });
      return;
    case 'actions':
      await gh.change('GitHub Actions', `${at(place)}/actions/permissions`, 'PUT', {
        ...rest,
        ...wanted,
      });
      return;
    case 'workflows':
      await gh.change(
        'the rights of workflows',
        `${at(place)}/actions/permissions/workflow`,
        'PUT',
        wanted,
      );
      return;
    case 'security': {
      if (isPrivate(place)) return { not: ONLY_PUBLIC };
      const { private_vulnerability_reporting: reports, ...scans } = only;
      if (Object.keys(scans).length)
        await gh.change('the search for secrets', at(place), 'PATCH', {
          security_and_analysis: Object.fromEntries(
            Object.entries(scans).map(([key, status]) => [key, { status: status ?? 'disabled' }]),
          ),
        });
      if (reports !== undefined)
        await gh.change(
          'private reports',
          `${at(place)}/private-vulnerability-reporting`,
          reports === 'enabled' ? 'PUT' : 'DELETE',
        );
      return;
    }
    case 'main_branch': {
      const found = await findRuleSet(gh, place, wanted.name);
      if ('not' in found) return { not: found.not };
      const reply = await gh.ask(
        `${at(place)}/rulesets${found.id === undefined ? '' : `/${textOf(found.id)}`}`,
        found.id === undefined ? 'POST' : 'PUT',
        toRuleSet(wanted),
      );
      if (reply.status < 300) return;
      if (needsPlan(reply.status, reasonOf(reply))) return { not: reasonOf(reply) };
      throw refused('the rule for the main branch', reply);
    }
  }
}
