import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { Problem } from '../messages/index.js';
import { findOnPath, whyItFailed, run, type Answer } from '../programs/index.js';
import { findVersion, isOlder } from './version.js';

const PACKAGE = '@fission-ai/openspec';

/** The oldest version that works, and the newest one that the tests ran with. */
export const OLDEST = '2.0.0';
export const TESTED = '2.4.2';

export interface OpenSpec {
  version: string;
  /** The copy that belongs to the project, or the one of the computer. */
  from: 'project' | 'computer';
  /** What a person types to start this copy. */
  command: string;
  run: (args: readonly string[], folder: string) => Promise<Answer>;
}

type Found = Omit<OpenSpec, 'version'> & { place: string };

/** Nothing about a project is sent anywhere, and no text for people gets between the data. */
function quiet(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    OPENSPEC_TELEMETRY: '0',
    OPENSPEC_NO_UPDATE_CHECK: '1',
    NO_COLOR: '1',
  };
  delete env.FORCE_COLOR;
  return env;
}

/** The file that starts the OpenSpec of a project, as its package names it. */
function startFile(place: string): string | undefined {
  try {
    const { bin } = JSON.parse(readFileSync(join(place, 'package.json'), 'utf8')) as {
      bin?: string | Record<string, string>;
    };
    const file = typeof bin === 'string' ? bin : bin?.openspec;
    return file && existsSync(join(place, file)) ? join(place, file) : undefined;
  } catch {
    return undefined;
  }
}

/** Looks in the folder and in those above it, the way Node itself finds packages. */
function ofProject(folder: string): Found | undefined {
  const place = join(folder, 'node_modules', PACKAGE);
  if (!existsSync(join(place, 'package.json')))
    return dirname(folder) === folder ? undefined : ofProject(dirname(folder));
  const file = startFile(place);
  if (!file)
    throw new Problem(
      `The OpenSpec of this project in ${place} is not complete.`,
      'Install the packages of the project again.',
    );
  return {
    from: 'project',
    place,
    command: 'npx openspec',
    run: (args, cwd) => run(process.execPath, [file, ...args], { cwd, env: quiet() }),
  };
}

function ofComputer(): Found | undefined {
  const file = findOnPath('openspec');
  return file === undefined
    ? undefined
    : {
        from: 'computer',
        place: file,
        command: 'openspec',
        run: (args, cwd) => run(file, args, { cwd, env: quiet() }),
      };
}

/** The OpenSpec that the project was planned with, or else the one of the computer. */
export async function findOpenSpec(folder: string): Promise<OpenSpec> {
  const found = ofProject(folder) ?? ofComputer();
  if (!found)
    throw new Problem(
      `OpenSpec was not found in this project or on this computer, and version ${OLDEST} or newer is needed.`,
      `Install it with: npm install --global ${PACKAGE}@latest`,
    );
  const { place, ...openspec } = found;
  let why: string;
  let version: string | undefined;
  try {
    const answer = await openspec.run(['--version'], folder);
    version = findVersion(answer.out);
    why = whyItFailed(answer);
  } catch (error) {
    if (error instanceof Problem) throw error;
    why = error instanceof Error ? error.message : String(error);
  }
  if (version === undefined)
    throw new Problem(
      `The OpenSpec of this ${openspec.from} in ${place} did not tell its version: ${why}`,
      `See if it works with: ${openspec.command} --version`,
    );
  if (isOlder(version, OLDEST))
    throw new Problem(
      `The OpenSpec of this ${openspec.from} in ${place} is version ${version}, and version ${OLDEST} or newer is needed.`,
      openspec.from === 'project'
        ? `Update it in the project, for example with: npm install --save-dev ${PACKAGE}@latest`
        : `Update it, for example with: npm install --global ${PACKAGE}@latest`,
    );
  return { ...openspec, version };
}
