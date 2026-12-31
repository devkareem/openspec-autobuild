/**
 * The variables of the terminal with a key, a token or a password for any agent. They are in one list,
 * because a session gets all variables, and can print the key of another agent as well as its own.
 */
const NAMES = new Set([
  // Claude Code
  ...['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'ANTHROPIC_IDENTITY_TOKEN'],
  ...['ANTHROPIC_AWS_API_KEY', 'ANTHROPIC_FOUNDRY_API_KEY', 'ANTHROPIC_FOUNDRY_AUTH_TOKEN'],
  ...['ANTHROPIC_CUSTOM_HEADERS', 'CLAUDE_CODE_OAUTH_TOKEN', 'CLAUDE_CODE_OAUTH_REFRESH_TOKEN'],
  ...['CLAUDE_CODE_CLIENT_KEY_PASSPHRASE', 'MCP_CLIENT_SECRET'],
  // Codex
  ...['CODEX_API_KEY', 'OPENAI_API_KEY', 'CODEX_ACCESS_TOKEN', 'OPENAI_IDENTITY_TOKEN'],
  ...['CODEX_CONNECTORS_TOKEN', 'CODEX_GITHUB_PERSONAL_ACCESS_TOKEN'],
  ...['CODEX_GUARDIAN_DECISIONS_API_KEY', 'CODEX_EXEC_SERVER_NOISE_AUTH_TOKEN'],
  ...['AZURE_OPENAI_API_KEY', 'AZURE_CLIENT_SECRET'],
  // The clouds that both can use
  ...['AWS_BEARER_TOKEN_BEDROCK', 'AWS_SECRET_ACCESS_KEY', 'AWS_SESSION_TOKEN'],
]);

/** The values of these variables. They are kept only to replace them, in case a session prints them. */
export const secretsIn = (env: NodeJS.ProcessEnv): Record<string, string> =>
  Object.fromEntries(
    Object.entries(env).flatMap(([name, value]) =>
      // On Windows, big and small letters are the same.
      value && NAMES.has(name.toUpperCase()) ? [[name, value]] : [],
    ),
  );

/** A part of a secret with several lines is only looked for when it is not an ordinary word. */
const SHORTEST_LINE = 8;

const forPattern = (text: string) => text.replace(/[\\^$.*+?()[\]{}|/-]/g, '\\$&');
const inHex = (number: number, digits: number) =>
  number
    .toString(16)
    .padStart(digits, '0')
    .replace(/[a-f]/g, (digit) => `[${digit}${digit.toUpperCase()}]`);

/** JSON has short names for these signs. */
const SHORT_NAMES: Record<string, string> = {
  '\n': 'n',
  '\r': 'r',
  '\t': 't',
  '\b': 'b',
  '\f': 'f',
};
/** HTML has names for these. */
const HTML_NAMES: Record<string, string> = {
  ...{ '&': '&amp;', '<': '&lt;', '>': '&gt;' },
  ...{ '"': '&quot;', "'": '&apos;' },
};

/**
 * How a quote is written inside of the same quotes: in Bash as '\'' or '"'"', and doubled in PowerShell, in
 * SQL and in tables.
 */
const [SINGLE, DOUBLE, SOME] = ["(?:'|%27)", '(?:"|%22)', String.raw`(?:\\|%5[cC])`];
const IN_QUOTES: Record<string, string[]> = {
  "'": [
    `${SINGLE}${SOME}{1,16}${SINGLE}${SINGLE}`,
    `${SINGLE}${SOME}{0,16}${DOUBLE}${SINGLE}${SOME}{0,16}${DOUBLE}${SINGLE}`,
    SINGLE + SINGLE,
  ],
  '"': [`${DOUBLE}${SOME}{0,16}${DOUBLE}`],
};

/** Backslashes, also in a link. Each JSON around another one doubles them, and shells use them too. */
const BACKSLASH = SOME;

/**
 * Every way in which programs commonly write one sign: as it is, in JSON also inside of JSON, in a link,
 * and in HTML. Each sign can be written in its own way, because JSON leaves open which ones it escapes.
 */
function waysToWrite(sign: string): string {
  // Nobody writes ordinary letters and numbers in another way.
  if (/[A-Za-z0-9]/.test(sign)) return sign;
  const units = Array.from({ length: sign.length }, (_, i) => sign.charCodeAt(i));
  const point = sign.codePointAt(0) ?? 0;
  const some = `${BACKSLASH}{1,16}`;
  if (sign === '\\') return `(?:${some}u005[cC]|${some}|&#0*92;|&#[xX]0*5[cC];)`;
  const named = [
    ...(SHORT_NAMES[sign] ? [some + SHORT_NAMES[sign]] : []),
    ...(sign === '\n' ? [`${some}r${some}n`] : []),
    units.map((unit) => `${some}u${inHex(unit, 4)}`).join(''),
  ];
  const plain = [
    // Longer ways come before those that they begin with.
    ...(IN_QUOTES[sign] ?? []),
    ...(sign === '\n' ? [String.raw`\r\n`, '%0[dD]%0[aA]'] : []),
    ...(sign === ' ' ? [String.raw`\+`] : []),
    Array.from(Buffer.from(sign), (byte) => `%${inHex(byte, 2)}`).join(''),
    ...(HTML_NAMES[sign] ? [HTML_NAMES[sign]] : []),
    // Letters of other scripts, when a program took each byte for a letter.
    ...(point > 0x7f ? [forPattern(Buffer.from(sign).toString('latin1'))] : []),
    `&#0*${point};`,
    `&#[xX]0*${inHex(point, 1)};`,
    // The last one, because it can be the beginning of another way, such as of %25.
    forPattern(sign),
  ];
  return `(?:${named.join('|')}|${BACKSLASH}{0,16}(?:${plain.join('|')}))`;
}

/** The value, and each long line of it, because programs often show line by line. */
function piecesOf(value: string): string[] {
  const text = value.replaceAll('\r\n', '\n');
  const lines = text.split('\n').map((line) => line.trim());
  const long = lines.length > 1 ? lines.filter((line) => line.length >= SHORTEST_LINE) : [];
  return [text, text.trim(), ...long];
}

/** One text to look for. */
interface Piece {
  place: string;
  pattern: string;
  /** Its longest part that everybody writes in the same way. Without it, the piece cannot be in a text. */
  sure: string;
}

const longest = (texts: readonly string[]) =>
  texts.reduce((found, text) => (text.length > found.length ? text : found), '');

/**
 * Replaces the values that nobody may see by their names. Clean a text before anything else is done with
 * it: half of a value cannot be found, and neither can one whose signs were changed.
 */
export class Secrets {
  readonly #pieces: Piece[];
  readonly #places: string;
  readonly #patterns = new Map<string, RegExp>();

  constructor(values: Readonly<Record<string, string>>) {
    const names = new Map<string, string>();
    for (const [name, value] of Object.entries(values))
      if (value.trim())
        for (const piece of piecesOf(value)) if (!names.has(piece)) names.set(piece, name);
    // The longest first, because one secret can be the beginning of another.
    this.#pieces = [...names]
      .sort(([a], [b]) => b.length - a.length)
      .map(([piece, name]) => ({
        place: `[secret ${name}]`,
        pattern: `(${Array.from(piece, waysToWrite).join('')})`,
        sure: longest(piece.split(/[^A-Za-z0-9]+/)),
      }));
    this.#places = [...new Set(this.#pieces.map(({ place }) => forPattern(place)))].join('|');
  }

  clean(text: string): string {
    const pieces = this.#pieces.filter(({ sure }) => text.includes(sure));
    if (pieces.length === 0) return text;
    return text.replace(this.#patternOf(pieces), (found: string, ...groups: unknown[]) => {
      const which = groups.slice(0, pieces.length).findIndex((group) => group !== undefined);
      return pieces[which]?.place ?? found;
    });
  }

  #patternOf(pieces: readonly Piece[]): RegExp {
    const all = pieces.map(({ pattern }) => pattern).join('|');
    // What was replaced before stays, also when a value is a part of a name or of the word "secret".
    const pattern = this.#patterns.get(all) ?? new RegExp(`(?:${this.#places})|${all}`, 'g');
    this.#patterns.set(all, pattern);
    return pattern;
  }

  /**
   * The same for every text inside of a value. Its form stays, so that a program can read it: numbers,
   * and the words that are the program's own, such as the names of its parts.
   */
  cleanAll(value: unknown, own: ReadonlySet<string> = new Set()): unknown {
    if (typeof value === 'string') return own.has(value) ? value : this.clean(value);
    if (Array.isArray(value)) return value.map((entry) => this.cleanAll(entry, own));
    if (typeof value !== 'object' || value === null) return value;
    return Object.fromEntries(
      Object.entries(value).map(([key, inner]) => [
        own.has(key) ? key : this.clean(key),
        this.cleanAll(inner, own),
      ]),
    );
  }

  /**
   * The same for the content of a file. Everything else in it stays as it is, to the byte. Windows
   * PowerShell writes files with two bytes for each sign, so a value is also looked for in this form.
   */
  cleanBytes(bytes: Buffer): Buffer {
    if (this.#pieces.length === 0) return bytes;
    // Byte by byte, so that none gets lost, whatever the encoding is.
    const inNarrow = this.#cleanAs(bytes, 'latin1');
    const even = inNarrow.length - (inNarrow.length % 2);
    const [pairs, rest] = [inNarrow.subarray(0, even), inNarrow.subarray(even)];
    const little = this.#cleanAs(pairs, 'utf16le');
    // The other order of the two bytes.
    const swapped = Buffer.from(little).swap16();
    const big = this.#cleanAs(swapped, 'utf16le');
    const wide = big === swapped ? little : Buffer.from(big).swap16();
    return wide === pairs ? inNarrow : Buffer.concat([wide, rest]);
  }

  /** Gives back the same object when nothing was found. */
  #cleanAs(bytes: Buffer, encoding: 'latin1' | 'utf16le'): Buffer {
    const text = bytes.toString(encoding);
    const cleaned = this.clean(text);
    return cleaned === text ? bytes : Buffer.from(cleaned, encoding);
  }

  /** A line of a log. JSON stays JSON, and a line without a secret stays exactly as it was. */
  cleanLine(line: string): string {
    if (this.#pieces.length === 0) return line;
    let before: unknown;
    let value: unknown;
    try {
      before = JSON.parse(line);
      value = JSON.parse(line, (_, inner: unknown) => {
        if (typeof inner !== 'number') return inner;
        const cleaned = this.clean(String(inner));
        return cleaned === String(inner) ? inner : cleaned;
      });
    } catch {
      return this.clean(line);
    }
    const cleaned = JSON.stringify(this.cleanAll(value));
    return cleaned === JSON.stringify(before) ? line : cleaned;
  }
}

/** Every word in a JSON schema. An answer of that form has them because the program asked for them. */
export function wordsOf(schema: unknown): Set<string> {
  const words = new Set<string>();
  const collect = (value: unknown) => {
    if (typeof value === 'string') words.add(value);
    else if (typeof value === 'object' && value !== null)
      for (const [key, inner] of Object.entries(value)) {
        words.add(key);
        collect(inner);
      }
  };
  collect(schema);
  return words;
}
