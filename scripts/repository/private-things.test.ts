// Made-up keys, folders and addresses are put together from pieces. So no file looks as if it holds a
// real one, and the search does not stop at its own tests.
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { git, newFolder, put } from '../../test/helpers.js';
import { look } from './forms.ts';
import { lookInFile, readNames } from './private-things.ts';
import { listed } from './testing/project.js';

describe('the list of names', () => {
  it('from a list that Windows wrote, and never guessed', () => {
    const text = 'Café Größe\r\n';
    for (const fine of [text, `\ufeff${text}`, Buffer.from(`\ufeff${text}`, 'utf16le')])
      expect(look('Café Größe', listed(fine))).toHaveLength(1);
    for (const unsure of [
      Buffer.from(text, 'latin1'),
      Buffer.from(text, 'utf16le'),
      'Caf\ufffd Gr\ufffd\ufffde\n',
    ])
      expect(() => listed(unsure)).toThrow(/is not saved as UTF-8/);
  });

  it('without its comments and empty lines, which still count', () => {
    const names = listed('# made up\n\n  Blue Heron  \n');
    expect(look('# made up', names)).toEqual([]);
    expect(look('Blue Heron', names)).toEqual([
      { what: 'the name in line 3 of your list', line: 1 },
    ]);
  });
});

describe('files of every kind are read', () => {
  const folder = newFolder();
  git(folder, 'init', '--quiet');
  put(join(folder, '.autobuild/private-names.txt'), 'Blue Heron\n');
  const names = readNames(folder);
  const text = 'one\ntwo\nfor Blue Heron\n';
  const what = 'the name in line 1 of your list';

  it('with the line of each finding', () => {
    expect(lookInFile(Buffer.from(`${text}${text}`), names)).toEqual({
      readable: true,
      hits: [
        { what, line: 3 },
        { what, line: 6 },
      ],
    });
  });

  it('also UTF-16, as PowerShell writes it', () => {
    const little = Buffer.from(`\ufeff${text}`, 'utf16le');
    expect(lookInFile(little, names)).toEqual({ readable: true, hits: [{ what, line: 3 }] });
    const big = Buffer.from(little).swap16();
    expect(lookInFile(big, names)).toEqual({ readable: true, hits: [{ what, line: 3 }] });
  });

  it('also with letters as older programs on Windows write them', () => {
    const list = newFolder();
    git(list, 'init', '--quiet');
    put(join(list, '.autobuild/private-names.txt'), 'Café Größe\nСиняя Цапля\n');
    const old = Buffer.from('one\nfor Café Größe\n', 'latin1');
    const accents = readNames(list);
    // Which letters these bytes mean depends on the computer, so a person has to look at the file too.
    expect(lookInFile(old, accents)).toEqual({
      readable: false,
      hits: [{ what: 'the name in line 1 of your list', line: 2 }],
    });
    // One letter in the old way does not hide the rest of the file.
    const both = Buffer.concat([Buffer.from('für Café Größe\n'), Buffer.from('Größe\n', 'latin1')]);
    expect(lookInFile(both, accents).hits).toEqual([
      { what: 'the name in line 1 of your list', line: 1 },
    ]);
    // What only the old way shows is added, also in a line with something else, and nothing counts twice.
    const mixed = Buffer.concat([
      Buffer.from('für Café Größe\nfür Синяя Цапля '),
      Buffer.from('Café Größe\nþ ÿ Café Größe', 'latin1'),
    ]);
    expect(lookInFile(mixed, accents).hits).toEqual([
      { what: 'the name in line 1 of your list', line: 1 },
      { what: 'the name in line 2 of your list', line: 2 },
      { what: 'the name in line 1 of your list', line: 2 },
      { what: 'the name in line 1 of your list', line: 3 },
    ]);
    // Such letters at the start are not the mark of UTF-16.
    for (const start of ['ÿ', 'þ', 'ÿÿ', 'þþ', 'aþ', 'aÿ'])
      expect(lookInFile(Buffer.from(`${start} Café Größe`, 'latin1'), accents)).toEqual({
        readable: false,
        hits: [{ what: 'the name in line 1 of your list', line: 1 }],
      });
    // UTF-16 without a mark, in letters that are not those of English.
    const wide = Buffer.from('для Синяя Цапля\n', 'utf16le');
    for (const content of [wide, Buffer.from(wide).swap16()])
      expect(lookInFile(content, accents).hits).toEqual([
        { what: 'the name in line 2 of your list' },
      ]);
  });

  it('also the texts inside of a picture, which nobody can search otherwise', () => {
    const mail = ['maria', 'blue-sky.com'].join('@');
    const picture = Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 13]),
      Buffer.from(`Author\0Blue Heron\0Mail\0${mail}\0`),
      Buffer.from('Blue Heron', 'utf16le'),
    ]);
    const { readable, hits } = lookInFile(picture, names);
    expect(readable).toBe(false);
    expect(hits).toEqual([{ what }, { what: 'a mail address (m…)' }]);
  });

  // A pattern that begins anew at each letter needs four times as long for twice the text, and hours for
  // these. So this does not look at the clock: with such a pattern it does not end.
  it.each([
    'aB3',
    '&amp;',
    '&',
    '\\u00',
    '\\303',
    '\\x4',
    'key',
    'password=',
    'password="',
    'password\\"',
    'pass ',
    'pass,"',
    'pw-',
    'key;',
    '&rsquo;',
    '&a',
    '<a ',
    'xn--',
    '=?a?q?',
    '=?a?q?b?= ',
    '=C3',
    '=\n',
    'basic ',
    ['..', 'home', 'a'].join('/'),
    'a.b-c+',
    'a@',
    'a@b.',
    'eyJ-',
    'token=',
    'aB3_',
    '/home',
    '[0;',
    'eyJa.',
    'sk-',
    'a://b:',
    '/',
    '\\',
    '%2F',
    'xoxb',
    ' ',
    // The title has only the number. GitHub searches the output of a failed run too, and would find the piece there.
  ])('and a long line of piece %# is no problem', (piece) => {
    expect(lookInFile(Buffer.from(piece.repeat(300_000)), names).readable).toBe(true);
  });
});
