/** Something that stops the program: what happened in one plain sentence, and what to do next. */
export class Problem extends Error {
  override readonly name = 'Problem';
  readonly next: string;

  constructor(message: string, next: string) {
    super(message);
    this.next = next;
  }
}

/**
 * One line that is safe to show. Names of folders and texts of other programs could hold codes that
 * change the terminal, or a line break that looks like a line of this program.
 */
export const oneLine = (text: string) =>
  // eslint-disable-next-line no-control-regex
  text.replace(/\s*\n\s*/g, ' ').replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, '\ufffd');
