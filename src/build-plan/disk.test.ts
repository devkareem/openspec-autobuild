import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { newFolder, put } from '../../test/helpers.js';
import { planFile, planIn } from '../../test/planned.js';
import { checkPlanCanBeSaved, filesIn, savePlan, textOfPlan } from './disk.js';

const windows = process.platform === 'win32';
const TEXT = '# Für die Küche: zuerst prüfen\nversion: 1\n';

function withPlan(content: string | Buffer = TEXT): string {
  const folder = newFolder();
  mkdirSync(join(folder, 'openspec'));
  writeFileSync(planFile(folder), content);
  return folder;
}

it('finds every file as OpenSpec sees it, also behind links, and nothing of other programs', () => {
  const [folder, other] = [newFolder(), newFolder('elsewhere')];
  for (const name of ['a.md', '.openspec.yaml', 'specs/é & 計/spec.md', '.DS_Store', '.a.md.swp'])
    put(join(folder, name), 'x');
  put(join(other, 'spec.md'), 'x');
  // Everybody may make this kind of link on Windows. Other systems do not look at the last word.
  symlinkSync(other, join(folder, 'specs/linked'), 'junction');
  symlinkSync(folder, join(other, 'back'), 'junction');
  symlinkSync(join(other, 'nothing'), join(folder, 'specs/lost'), 'junction');
  expect(filesIn(folder)).toEqual([
    ...['.openspec.yaml', 'a.md', 'specs/linked/spec.md', 'specs/é & 計/spec.md'],
  ]);
  expect(filesIn(folder, (path) => path === 'specs')).toEqual(['.openspec.yaml', 'a.md']);
  expect(filesIn(join(folder, 'nowhere'))).toEqual([]);
});

describe('refuses a plan in another encoding, before a letter of it is lost', () => {
  it.each<[string, Buffer]>([
    ['ANSI, as Set-Content of older versions of PowerShell writes it', Buffer.from(TEXT, 'latin1')],
    ['UTF-16 with its mark', Buffer.from(`\ufeff${TEXT}`, 'utf16le')],
  ])('%s', (_, bytes) => {
    const folder = withPlan(bytes);
    expect(() => textOfPlan(folder)).toThrow('is not saved as UTF-8, so it cannot be read.');
    expect(readFileSync(planFile(folder)).equals(bytes)).toBe(true);
  });

  it('and reads UTF-8 to the letter, also with a mark at its beginning', () => {
    expect(textOfPlan(withPlan())).toBe(TEXT);
    expect(textOfPlan(withPlan(`\ufeff${TEXT}`))).toBe(`\ufeff${TEXT}`);
    expect(textOfPlan(newFolder())).toBeUndefined();
  });
});

describe('writes the whole plan or nothing', () => {
  it('and leaves the old one when the new one cannot be written', () => {
    const folder = withPlan();
    // The same place where a full disk stops it: before the old file is touched.
    mkdirSync(`${planFile(folder)}.new`);
    expect(() => {
      savePlan(folder, 'version: 2\n');
    }).toThrow(/autobuild\.yaml cannot be written: /);
    expect(planIn(folder)).toBe(TEXT);
  });

  it('and says before a session that a file may only be read', () => {
    const folder = withPlan();
    checkPlanCanBeSaved(folder);
    chmodSync(planFile(folder), 0o444);
    expect(() => {
      checkPlanCanBeSaved(folder);
    }).toThrow(/autobuild\.yaml cannot be written: /);
    expect(() => {
      savePlan(folder, 'version: 2\n');
    }).toThrow();
    expect(planIn(folder)).toBe(TEXT);
    chmodSync(planFile(folder), 0o644);
  });

  it('and leaves nothing else behind', () => {
    const folder = withPlan();
    chmodSync(planFile(folder), 0o640);
    savePlan(folder, `${TEXT}builder: Codex\n`);
    expect(planIn(folder)).toBe(`${TEXT}builder: Codex\n`);
    expect(existsSync(`${planFile(folder)}.new`)).toBe(false);
    if (windows) return;
    // Windows has other rights, and only with special ones it makes a link to a file.
    expect(statSync(planFile(folder)).mode & 0o777).toBe(0o640);
    // Most systems take the right of a group to write away from every new file.
    chmodSync(planFile(folder), 0o664);
    savePlan(folder, TEXT);
    expect(statSync(planFile(folder)).mode & 0o777).toBe(0o664);
    const linked = newFolder();
    mkdirSync(join(linked, 'openspec'));
    symlinkSync(planFile(folder), planFile(linked));
    savePlan(linked, TEXT);
    expect(lstatSync(planFile(linked)).isSymbolicLink()).toBe(true);
    expect(planIn(folder)).toBe(TEXT);
  });
});
