// Reads files and the owner's list of private names, in every encoding that can be known for sure.
import { isUtf8 } from 'node:buffer';
import { existsSync, readFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { Problem } from '../../src/messages/index.ts';
import { formOf, general, look, lookForNames, named, plain, type Name } from './forms.ts';
import { git } from './git.ts';

/** Where the list of private names is expected. Git ignores this folder. */
export const LIST = '.autobuild/private-names.txt';

/** The two bytes at the start of UTF-16 say which half of each letter comes first. */
const hasMark = (content: Buffer) =>
  (content[0] === 0xff && content[1] === 0xfe) || (content[0] === 0xfe && content[1] === 0xff);

const swapped = (content: Buffer) =>
  Buffer.from(content.subarray(0, content.length - (content.length % 2))).swap16();

/** PowerShell on Windows writes UTF-16 by itself, and a search for plain bytes would miss it. */
function decode(content: Buffer): string {
  if (!hasMark(content)) return content.toString('utf8');
  return (content[0] === 0xff ? content : swapped(content)).toString('utf16le', 2);
}

function withLines(text: string, names: readonly Name[]): { what: string; line: number }[] {
  const all = plain(text);
  let [line, next] = [1, all.indexOf('\n')];
  return look(all, names).map(({ what, index }) => {
    for (; next !== -1 && next < index; next = all.indexOf('\n', next + 1)) line++;
    return { what, line };
  });
}

/** Everything private in a file. Not `readable` means that a person has to look at it too. */
export function lookInFile(
  content: Buffer,
  names: readonly Name[],
): { hits: { what: string; line?: number }[]; readable: boolean } {
  const text = decode(content);
  if (!text.includes('\0')) {
    const hits = withLines(text, names);
    const isSure = hasMark(content) || isUtf8(content);
    // Older programs on Windows write a letter with an accent as one byte, most often in this way.
    if (!isSure)
      for (const hit of withLines(new TextDecoder('windows-1252').decode(content), names))
        if (!hits.some(({ what, line }) => what === hit.what && line === hit.line)) hits.push(hit);
    return { readable: isSure, hits };
  }
  // A picture or a program. Its texts are read, but nobody can read here what a picture shows.
  // Inside of it, each letter can have an empty byte next to it. Other empty bytes end a text.
  const dense = text.replace(/([\x20-\x7e])\0(?=[\x20-\x7e](?:[^\x20-\x7e]|$))/g, '$1');
  const words = (dense.match(/[\x20-\x7e]{8,}/g) ?? []).join('\n');
  const found = [...named(plain(dense), names), ...general(plain(words))].map(({ what }) => what);
  // It can also be a text in UTF-16 without a mark at its start, in a script without these letters.
  for (const wide of [content, swapped(content)])
    for (const what of lookForNames(wide.toString('utf16le'), names))
      if (!found.includes(what)) found.push(what);
  return { readable: false, hits: found.map((what) => ({ what })) };
}

/**
 * The list of the owner. A second working folder of the same repository uses the one of the first.
 * Without a list nobody can say that no name is in there, so that stops everything.
 */
export function readNames(top: string): Name[] {
  const shared = git(top, ['rev-parse', '--path-format=absolute', '--git-common-dir']);
  const places = [top, ...(basename(shared) === '.git' ? [dirname(shared)] : [])];
  const file = places.map((place) => join(place, LIST)).find((path) => existsSync(path));
  if (file === undefined)
    throw new Problem(
      `The list of private names is missing, so nobody can say if one of them is in here.`,
      `Make the file ${join(top, LIST)} with one name on each line. Git ignores it. If you have no private names, leave it empty.`,
    );
  const content = readFileSync(file);
  const list = decode(content).replace(/^\ufeff/, '');
  // Older programs on Windows write one byte for each letter, and which letter it is depends on the
  // computer. A wrong guess would look for another name, and then say that nothing was found.
  if ((!hasMark(content) && !isUtf8(content)) || /[\0\ufffd]/.test(list))
    throw new Problem(
      `The list of private names in ${file} is not saved as UTF-8, so its letters cannot be read for sure.`,
      'Save it again as UTF-8, and look at each name with an accent. In an editor, choose "UTF-8" when you save it. In PowerShell, add: -Encoding utf8',
    );
  return list
    .split(/\r?\n/)
    .map((text, index) => ({ line: index + 1, text: text.trim() }))
    .filter(({ text }) => text && !text.startsWith('#'))
    .map(({ line, text }) => ({ line, form: formOf(text) }));
}
