// Projects with changes that build on each other, and an agent that says what they need.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createAgent } from '../src/agent-sessions/adapter.js';
export { createAgent };
import { findOnPath } from '../src/programs/index.js';
import { claude, claudeStandIn } from './claude-code.js';
import {
  commitAll,
  installOpenSpec,
  newFolder,
  put,
  start,
  versions,
  withShell,
} from './helpers.js';
import {
  receivedIn,
  scriptedAdapter,
  writeScript,
  type ScriptedCall,
} from './scripted-agent/index.js';
import type { Play } from './scripted-agent/play.js';

/** What matters about a change for its place. A requirement is named as "capability: name". */
export interface SampleChange {
  adds?: string[];
  modifies?: string[];
  removes?: string[];
  /** From the first one to the second one. */
  renames?: [string, string][];
  created?: string;
  /** Without it, nobody can build this change. */
  tasks?: string | null;
}

const split = (requirement: string) => {
  const [spec = '', name = ''] = requirement.split(': ');
  return { spec, name };
};

const described = (name: string) => `### Requirement: ${name}
The program SHALL do this: ${name}.

#### Scenario: ${name} works
- **WHEN** a person wants this: ${name}
- **THEN** it happens
`;

/** Writes the files of one change, as a person has planned it. Without a requirement, it adds one of its own. */
export function putChange(folder: string, change: string, about: SampleChange = {}): void {
  const { modifies = [], removes = [], renames = [], created, tasks } = about;
  const rest = [...modifies, ...removes, ...renames];
  const adds = about.adds ?? (rest.length ? [] : [`${change}: Do ${change}`]);
  const place = join(folder, 'openspec/changes', change);
  const texts = new Map<string, string>();
  const add = (spec: string, title: string, text: string) => {
    texts.set(spec, `${texts.get(spec) ?? ''}## ${title} Requirements\n\n${text}\n`);
  };
  for (const [title, all] of Object.entries({ ADDED: adds, MODIFIED: modifies }))
    for (const { spec, name } of all.map(split)) add(spec, title, described(name));
  for (const { spec, name } of removes.map(split))
    add(
      spec,
      'REMOVED',
      `### Requirement: ${name}\n**Reason**: Nobody uses it.\n**Migration**: None.\n`,
    );
  for (const [from, to] of renames) {
    const { spec, name } = split(from);
    const lines = [
      `- FROM: \`### Requirement: ${name}\``,
      `- TO: \`### Requirement: ${split(to).name}\``,
    ];
    add(spec, 'RENAMED', `${lines.join('\n')}\n`);
  }
  for (const [spec, text] of texts) put(join(place, 'specs', spec, 'spec.md'), text);
  put(
    join(place, 'proposal.md'),
    `## Why\n\nPeople want ${change}.\n\n## What Changes\n\n- ${change}\n`,
  );
  put(join(place, 'design.md'), `## Context\n\nThis is about ${change}.\n`);
  if (tasks !== null) put(join(place, 'tasks.md'), tasks ?? '## 1. Work\n\n- [ ] 1.1 Do it\n');
  if (created) put(join(place, '.openspec.yaml'), `schema: spec-driven\ncreated: ${created}\n`);
}

/** A project with these changes, its own OpenSpec and one commit. */
export function planned(
  changes: Record<string, SampleChange>,
  { folder = newFolder(), openspec = versions.tested } = {},
): string {
  put(join(folder, 'openspec/config.yaml'), 'schema: spec-driven\n');
  for (const [name, about] of Object.entries(changes)) putChange(folder, name, about);
  put(join(folder, '.gitignore'), 'node_modules/\n');
  installOpenSpec(folder, openspec);
  commitAll(folder);
  return folder;
}

/** What a session answers: for each change, what it needs and why. */
export const answer = (needs: Record<string, Record<string, string>>) => ({
  changes: Object.entries(needs).map(([name, those]) => ({
    name,
    needs: Object.entries(those).map(([change, why]) => ({ change, why })),
  })),
});

// What a plan leaves outside of the project goes into folders of the test, and not to the person who runs it.
const [home, temporary] = [newFolder('home'), newFolder('temporary')];
// Without this folder, PowerShell writes its own notes into the current one, which is the repository.
mkdirSync(join(home, 'AppData', 'Local'), { recursive: true });
Object.assign(process.env, { HOME: home, USERPROFILE: home });
Object.assign(process.env, { TEMP: temporary, TMP: temporary, TMPDIR: temporary });

/** What a session says about one check. */
export interface SampleCheck {
  name: string;
  command: string;
  from?: string;
  proves?: string;
  tests?: boolean;
  prepares?: boolean;
  beside?: string[];
  erases?: string | null;
}

/** What a session answers that has looked for the checks. */
export const checksAnswer = (...checks: SampleCheck[]) => ({
  checks: checks.map((check) => ({
    ...{ from: '.gitignore', proves: `What ${check.name} proves.`, tests: check.name === 'tests' },
    ...{ prepares: false, beside: [], erases: null, ...check },
  })),
});

const answers = (all: object[], cost = 0.25) =>
  all.map((data, i) => [
    ...claude.init(),
    ...claude.result({ structured_output: data, total_cost_usd: cost * (i + 1) }),
  ]);

/** A computer on which Claude Code gives these answers, one for each call. */
export const computer = (...all: object[]) => computerWith(answers(all));

/** A computer on which Claude Code finds these checks. What the changes need is not asked for one change. */
export const computerWithChecks = (...all: object[]) => computerWith([], answers(all, 0.1));

/** A computer on which Claude Code does this. Without calls for them, it finds no checks. */
export function computerWith(calls: Play[][], checks = answers([checksAnswer()])) {
  const stand = claudeStandIn({ calls, checks });
  const { programs, received, receivedForChecks, folder: script } = stand;
  // The real Git, because a batch file cannot stand for it here. The stand-in is found before anything else.
  const path = withShell([programs, dirname(findOnPath('git') ?? '')]);
  return {
    ...{ received, receivedForChecks, path, script },
    /** Starts the compiled program in a folder, as a person does in a terminal. */
    run: (folder: string, ...args: string[]) => start(folder, args, path),
  };
}

/** An agent that plays these calls, for tests that do not need the whole program. */
export const scripted = (...calls: ScriptedCall[]) =>
  scriptedWith(calls, [[{ end: { data: checksAnswer() } }]]);

/** The same, with other calls for when it has to find the checks of a project. */
export function scriptedWith(calls: ScriptedCall[], checks: ScriptedCall[]) {
  const script = newFolder('script');
  writeScript(script, calls, checks);
  return {
    script,
    agent: createAgent(scriptedAdapter(script)),
    received: () => receivedIn(script),
    receivedForChecks: () => receivedIn(join(script, 'checks')),
  };
}

export const planFile = (folder: string) => join(folder, 'openspec/autobuild.yaml');
export const planIn = (folder: string) => readFileSync(planFile(folder), 'utf8');

/** What a person does in an editor. The text has to be there exactly once. */
export function editPlan(folder: string, from: string, to: string): void {
  const text = planIn(folder);
  if (text.split(from).length !== 2) throw new Error(`This is not there once: ${from}\n${text}`);
  writeFileSync(
    planFile(folder),
    text.replace(from, () => to),
  );
}

/** The code that a person sees on the screen. */
export const codeIn = (out: string) => /openspec-autobuild approve (\w+)/.exec(out)?.[1] ?? 'none';
