import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  git,
  gitFolder,
  newFolder,
  photograph,
  programFolder,
  put,
  sample,
  start,
  startOf,
  versions,
} from '../../test/helpers.js';

describe('A scan changes nothing', () => {
  it.each(Object.entries(versions))('Scan with unsaved work (%s OpenSpec)', async (_, openspec) => {
    const folder = sample('three-changes', { openspec });
    put(join(folder, 'staged.txt'), 'staged\n');
    git(folder, 'add', 'staged.txt');
    put(join(folder, 'staged.txt'), 'staged, and changed again\n');
    put(join(folder, 'openspec/config.yaml'), 'schema: spec-driven\n# not committed\n');
    put(join(folder, 'new.txt'), 'new\n');

    const before = photograph(folder);
    // Two at the same time, because then they could also get in each other's way.
    const answers = await Promise.all([start(folder, ['scan']), start(folder, ['scan', '--json'])]);
    for (const answer of answers) expect(answer).toMatchObject({ code: 0, err: '' });
    expect(photograph(folder)).toEqual(before);

    expect(git(folder, 'status', '--porcelain').split('\n').sort()).toEqual(
      ['', ' M openspec/config.yaml', '?? new.txt', 'AM staged.txt'].sort(),
    );
  });

  it('leaves the settings of OpenSpec alone, and lets it send nothing', async () => {
    const folder = sample('three-changes', { openspec: '' });
    const settings = newFolder('settings');
    put(join(settings, 'openspec/config.json'), '{"telemetry":{"noticeSeen":true}}');
    put(join(settings, 'openspec/projects.json'), '{"projects":[]}');
    // With these settings, OpenSpec would write an id into the file and send it. The scan has to say no.
    const openspec = programFolder(
      'openspec',
      `if (process.env.OPENSPEC_TELEMETRY !== '0' || !process.env.OPENSPEC_NO_UPDATE_CHECK)
        throw new Error('This would be sent.');
      await import(${JSON.stringify(startOf(versions.tested))});\n`,
    );
    const before = photograph(settings);
    const answer = await start(folder, ['scan'], [openspec, gitFolder()], {
      XDG_CONFIG_HOME: settings,
      XDG_DATA_HOME: settings,
      OPENSPEC_TELEMETRY: '1',
    });
    expect(answer).toMatchObject({ code: 0, err: '' });
    expect(photograph(settings)).toEqual(before);
  });

  it('leaves a running program of the project alone', async () => {
    const folder = sample('three-changes');
    const program = spawn(
      process.execPath,
      ['-e', 'process.on("message", () => process.exit(7))'],
      {
        cwd: folder,
        stdio: ['ignore', 'ignore', 'inherit', 'ipc'],
      },
    );
    await once(program, 'spawn');
    expect(await start(folder, ['scan'])).toMatchObject({ code: 0 });
    expect(program.exitCode ?? program.signalCode).toBeNull();
    // It ends only by its own answer, so it was still there.
    program.send('end');
    expect(await once(program, 'exit')).toEqual([7, null]);
  });
});
