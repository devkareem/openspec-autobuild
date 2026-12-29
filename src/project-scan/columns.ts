/** Letters of East Asian scripts and emoji. A terminal shows them twice as wide as others. */
const WIDE =
  /^[\p{Emoji_Presentation}\u1100-\u115f\u2e80-\u303e\u3041-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff01-\uff60\uffe0-\uffe6\u{20000}-\u{3fffd}]|\ufe0f/u;

/** What a person sees as one letter can be several characters, such as a letter and its accent. */
const letters = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

/** How many columns a text takes in a terminal. */
export const columns = (text: string) =>
  [...letters.segment(text)].reduce((sum, { segment }) => sum + (WIDE.test(segment) ? 2 : 1), 0);
