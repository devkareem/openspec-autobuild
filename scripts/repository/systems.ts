// Shows for each system if it was checked. GitHub starts this at the end of its checks.
// Only a system that said itself that it passed is shown as passed. No answer is never a pass.
import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const SYSTEMS = ['Windows', 'macOS', 'Linux'];

/** `said` is what each system said: "started", then "passed". `result` is that of all together. */
export function table(said: Record<string, string>, result: string): { text: string; ok: boolean } {
  const rows = SYSTEMS.map((system) => {
    if (said[system] === 'passed') return [system, 'passed'];
    return [system, said[system] === 'started' ? '**failed**' : '**not checked**'];
  });
  const open = rows.filter(([, state]) => state === '**not checked**').map(([system]) => system);
  const lines = [
    '| System | Result |',
    '|---|---|',
    ...rows.map((row) => `| ${row.join(' | ')} |`),
  ];
  if (open.length)
    lines.push(
      '',
      `Nobody knows if this works on ${open.join(' and ')}. While the repository is private, a push runs on Linux only. A proposed change runs on all three. If it did not, the free amount of this month may be used up.`,
    );
  return { text: `${lines.join('\n')}\n`, ok: result === 'success' };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { SAID = '{}', RESULT = '', GITHUB_STEP_SUMMARY: page } = process.env;
  const { text, ok } = table(JSON.parse(SAID) as Record<string, string>, RESULT);
  console.log(text);
  if (page) appendFileSync(page, text);
  process.exitCode = ok ? 0 : 1;
}
