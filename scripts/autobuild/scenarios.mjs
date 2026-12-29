// Finds spec scenarios without a test. Usage: pnpm autobuild:scenarios <change>
// A scenario counts as tested when one test file holds the names of its requirement and of the scenario.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { cannotTestHere } from './config.mjs';

const walk = (dir) => {
  try {
    return readdirSync(dir).flatMap((name) => {
      const path = join(dir, name);
      if (['node_modules', 'dist', 'coverage'].includes(name)) return [];
      if (path === join('scripts', 'autobuild')) return [];
      return statSync(path).isDirectory() ? walk(path) : [path];
    });
  } catch {
    return [];
  }
};

/** Quotes inside a test title may be escaped. */
const plain = (text) => text.replace(/\\(['"`])/g, '$1').replaceAll("''", "'");

export const isTest = (path) => /\.(test|spec)\.[cm]?[jt]s$/.test(path);

/** Every scenario of a change as "requirement > scenario", and those without a test. */
export function untested(change) {
  const tests = ['src', 'test', 'tests', 'scripts', '.github']
    .flatMap(walk)
    .filter(isTest)
    .map((p) => plain(readFileSync(p, 'utf8')));
  const all = [];
  const missing = [];
  const specs = walk(join('openspec/changes', change, 'specs')).filter((p) =>
    p.endsWith('spec.md'),
  );
  for (const path of specs) {
    let requirement = '';
    for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
      if (line.startsWith('### Requirement: ')) requirement = line.slice(17).trim();
      if (!line.startsWith('#### Scenario: ')) continue;
      const scenario = line.slice(15).trim();
      const name = `${requirement} > ${scenario}`;
      all.push(name);
      if (cannotTestHere[change]?.includes(name)) continue;
      if (!tests.some((t) => t.includes(requirement) && t.includes(scenario))) missing.push(name);
    }
  }
  return { all, total: all.length, missing };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const change = process.argv[2];
  if (!change) {
    console.error('Name a change, such as: pnpm autobuild:scenarios add-project-scan');
    process.exit(2);
  }
  const { total, missing } = untested(change);
  console.log(`${change}: ${total - missing.length} of ${total} scenarios have a test`);
  for (const name of missing) console.log(`  no test: ${name}`);
  process.exitCode = missing.length || !total ? 1 : 0;
}
