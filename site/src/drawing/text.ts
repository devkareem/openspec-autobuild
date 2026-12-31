// How wide a text is on a picture. It is measured in the font that the website brings along, so a label has
// the right size before any browser has seen it.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { create, type Font } from 'fontkitten';

const FILE =
  '@fontsource/atkinson-hyperlegible-next/files/atkinson-hyperlegible-next-latin-600-normal.woff2';

let font: Font | undefined;

function open(): Font {
  const opened = create(readFileSync(createRequire(import.meta.url).resolve(FILE)));
  if (opened.isCollection) throw new Error(`${FILE} holds more than one font.`);
  return opened;
}

/** The width in the same unit as the size of the letters. */
export function widthOf(text: string, size: number): number {
  font ??= open();
  const letters = font
    .glyphsForString(text)
    .reduce((sum, { advanceWidth }) => sum + advanceWidth, 0);
  return (letters / font.unitsPerEm) * size;
}
