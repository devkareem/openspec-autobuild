/** Something that stops the program: what happened in one plain sentence, and what to do next. */
export class Problem extends Error {
  override readonly name = 'Problem';
  readonly next: string;

  constructor(message: string, next: string) {
    super(message);
    this.next = next;
  }
}

/** The same for an error that nobody has thought of. */
export const asProblem = (error: unknown): Problem =>
  error instanceof Problem
    ? error
    : new Problem(
        `Something went wrong that this program did not expect: ${error instanceof Error ? error.message : String(error)}`,
        'Try again. If it stays, report it with this message and what you did.',
      );

/**
 * One line that is safe to show. Names of folders and texts of other programs could hold codes that
 * change the terminal, or a line break that looks like a line of this program.
 */
export const oneLine = (text: string) =>
  // eslint-disable-next-line no-control-regex
  text.replace(/\s*\n\s*/g, ' ').replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, '\ufffd');

/** Not more than some of them, because a sentence has to stay a sentence. */
export const some = (names: readonly string[]) =>
  names.length > 10
    ? `${names.slice(0, 9).join(', ')} and ${names.length - 9} more`
    : names.join(', ');
