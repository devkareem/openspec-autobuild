import { mkdirSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { newFolder, put } from '../../test/helpers.js';
import { Contents, Folder, type Entry } from './tree.js';

const windows = process.platform === 'win32';
const file = (is = ''): Entry => ({ kind: 'file', mode: 0o644, is });

describe('A folder is never left', () => {
  it('whoever asks for something behind a link', () => {
    const [place, other] = [newFolder(), newFolder('other')];
    put(join(other, 'mine/x.txt'), 'mine');
    symlinkSync(other, join(place, 'link'), 'junction');
    const folder = new Folder(place);
    const contents = new Contents(join(newFolder('kept'), 'content'));
    for (const path of ['link/mine/x.txt', 'link/new.txt', 'link/mine']) {
      expect(folder.isInside(path)).toBe(false);
      expect(() => {
        folder.remove(path, file());
      }).toThrow('behind a link');
      expect(() => {
        folder.make(path, file(), contents);
      }).toThrow('behind a link');
      expect(() => {
        folder.setMode(path, 0o600);
      }).toThrow('behind a link');
    }
    expect(folder.isInside('link')).toBe(true);
    expect(readdirSync(join(other, 'mine'))).toEqual(['x.txt']);
  });

  it('and a folder with something in it does not go', () => {
    const place = newFolder();
    put(join(place, 'a/x.txt'), 'x');
    new Folder(place).remove('a', { kind: 'folder', mode: 0, is: '' });
    expect(readFileSync(join(place, 'a/x.txt'), 'utf8')).toBe('x');
  });

  it('and one with another case gets its name back, where the system takes both for the same', () => {
    const place = newFolder();
    mkdirSync(join(place, 'src'));
    writeFileSync(join(place, 'src/x'), '');
    const contents = new Contents(join(newFolder('kept'), 'content'));
    new Folder(place).make('Src', { kind: 'folder', mode: 0, is: '' }, contents);
    expect(readdirSync(place)).toEqual(
      windows || process.platform === 'darwin' ? ['Src'] : ['Src', 'src'],
    );
  });
});
