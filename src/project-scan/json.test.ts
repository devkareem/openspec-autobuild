import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { newFolder, put, sample, start } from '../../test/helpers.js';
import type { Reason, Scan, ScannedChange } from './index.js';

/** A project with all four states, and with a change that has several reasons. */
function everything(): string {
  const folder = sample('three-changes');
  const changes = join(folder, 'openspec/changes');
  put(join(changes, 'add-songs/proposal.md'), '## Why\n\nMusic.\n');
  put(join(changes, 'add-broken/.openspec.yaml'), 'schema: [\n');
  return folder;
}

/** Reads the list for people back into the form of the JSON. */
function readBack(text: string): Omit<Scan, 'version'> {
  const [head = '', list = ''] = text.trimEnd().split('\n\n');
  const [, project = '', version = '', from = ''] =
    /^Project: (.+)\nOpenSpec: (.+), from this (.+)$/.exec(head) ?? [];
  const changes: Omit<ScannedChange, 'state'>[] = [];
  const reasons: Reason[] = [];
  for (const line of list.split('\n').slice(1)) {
    const next = /^ {4}Next: (.+)$/.exec(line)?.[1];
    if (line.startsWith('  - ')) {
      reasons.push({ message: line.slice(4), next: '' });
      changes.at(-1)?.reasons.push(...reasons.slice(-1));
    } else if (next) {
      for (const reason of reasons.splice(0)) reason.next = next;
    } else if (line.startsWith('    ')) {
      for (const reason of reasons.slice(-1)) reason.message += `\n${line.slice(4)}`;
    } else {
      const [, name = '', state = '', finished, planned] =
        /^(.+?) {2,}(\S.*?) {2,}(\d+) of (\d+) tasks?$/.exec(line) ?? [];
      const tasks = { finished: Number(finished), planned: Number(planned) };
      changes.push({ name, state, tasks, reasons: [] } as Omit<ScannedChange, 'state'>);
    }
  }
  return { project, openspec: { version, from }, changes } as Omit<Scan, 'version'>;
}

describe('The answer can be read by programs', () => {
  it('JSON for an agent', async () => {
    const { code, out, err } = await start(everything(), ['scan', '--json']);
    expect({ code, err }).toEqual({ code: 0, err: '' });
    const answer = JSON.parse(out) as Scan;
    expect(answer.version).toBe(1);
    expect(answer.changes.map((c) => [c.name, c.state, c.reasons.length > 0])).toEqual([
      ['add-broken', 'not ready', true],
      ['add-farewell', 'started', false],
      ['add-greeting', 'ready', false],
      ['add-songs', 'not ready', true],
      ['add-weather', 'built but not proven', true],
    ]);
    for (const { message, next } of answer.changes.flatMap((c) => c.reasons)) {
      expect(message).toMatch(/\S/);
      expect(next).toMatch(/\S/);
    }
  });

  it('has the same content as the list for people', async () => {
    const folder = everything();
    const [json, text] = await Promise.all([
      start(folder, ['scan', '--json']),
      start(folder, ['scan']),
    ]);
    const { version, ...content } = JSON.parse(json.out) as Scan;
    expect(version).toBe(1);
    // The list leaves out empty lines inside a message.
    for (const reason of content.changes.flatMap((c) => c.reasons))
      reason.message = reason.message.replace(/\n(\s*\n)+/g, '\n').trimEnd();
    expect(readBack(text.out)).toEqual(content);
  });

  it('gives JSON also when the project cannot be scanned', async () => {
    const folder = newFolder('nothing here');
    put(join(folder, 'package.json'), '{}');
    const { code, out, err } = await start(folder, ['scan', '--json']);
    expect({ code, err }).toEqual({ code: 1, err: '' });
    const answer = JSON.parse(out) as { version: number; error: Reason };
    expect(answer.version).toBe(1);
    expect(answer.error.message).toContain('OpenSpec was not found');
    expect(answer.error.next).toContain('npm install');
    rmSync(folder, { recursive: true });
  });
});
