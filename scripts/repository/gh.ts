// Talks to GitHub through its own command "gh", with the sign-in that the owner made there.
// Nothing here asks for a password or a key, and the sign-in is never read.
import { Problem } from '../../src/messages/index.ts';
import { findOnPath, run, whyItFailed } from '../../src/programs/index.ts';

export type Json = string | number | boolean | null | Json[] | { [key: string]: Json };
export type Tree = Record<string, Json>;

export interface Reply {
  status: number;
  body: Json;
}

const VERSION = '2026-03-10';
const SIGN_IN = 'Sign in with: gh auth login. Then start this script again.';

export const isTree = (value: Json | undefined): value is Tree =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export const treeOf = (value: Json | undefined): Tree => (isTree(value) ? value : {});

/** A word or a number, and an empty text for everything else. */
export const textOf = (value: Json | undefined): string =>
  typeof value === 'string' || typeof value === 'number' ? String(value) : '';

/** What GitHub says about a request that did not work. */
export function reasonOf({ status, body }: Reply): string {
  const { message, errors } = treeOf(body);
  const more = Array.isArray(errors)
    ? errors.map((one) => textOf(isTree(one) ? one.message : one))
    : [];
  const text = [textOf(message), ...more].filter(Boolean).join(' ');
  return text || `it answered with the code ${status}`;
}

export class GitHub {
  readonly #file: string;
  readonly #folder: string;

  constructor(folder: string) {
    const file = findOnPath('gh');
    if (file === undefined)
      throw new Problem(
        'GitHub\'s own command "gh" was not found on this computer.',
        `Install it from https://cli.github.com. ${SIGN_IN}`,
      );
    this.#file = file;
    this.#folder = folder;
  }

  /** Every status is an answer. Only no answer at all, or no sign-in, is a problem. */
  async ask(path: string, method = 'GET', body?: Tree): Promise<Reply> {
    const answer = await run(
      this.#file,
      [
        ...['api', '--hostname', 'github.com', '--include', '--method', method],
        ...['--header', `X-GitHub-Api-Version:${VERSION}`],
        ...(body ? ['--input', '-'] : []),
        path,
      ],
      {
        cwd: this.#folder,
        env: {
          ...process.env,
          GH_PROMPT_DISABLED: '1',
          GH_NO_UPDATE_NOTIFIER: '1',
          GH_TELEMETRY: '0',
          NO_COLOR: '1',
          CLICOLOR_FORCE: '0',
        },
        ...(body ? { input: JSON.stringify(body) } : {}),
      },
    );
    const [, code, text = ''] =
      /^HTTP\/\S+ (\d{3})[\s\S]*?\r?\n\r?\n([\s\S]*)$/.exec(answer.out) ?? [];
    if (code === '401' || (code === undefined && answer.code === 4))
      throw new Problem('Nobody is signed in to GitHub on this computer.', SIGN_IN);
    if (code === undefined)
      throw new Problem(
        `GitHub could not be asked: ${whyItFailed(answer)}`,
        'Look at your connection, and start this script again. It compares first, so it goes on where it stopped.',
      );
    return { status: Number(code), body: asJson(text) };
  }

  /** Changes something, or says why GitHub refused it. */
  async change(what: string, path: string, method: string, body?: Tree): Promise<Json> {
    const reply = await this.ask(path, method, body);
    if (reply.status >= 300) throw refused(what, reply);
    return reply.body;
  }

  async read(what: string, path: string): Promise<Json> {
    const reply = await this.ask(path);
    if (reply.status >= 300)
      throw new Problem(
        `GitHub did not show ${what}: ${reasonOf(reply)}`,
        'See if this account may change the settings of the repository, and start this script again.',
      );
    return reply.body;
  }
}

export const refused = (what: string, reply: Reply) =>
  new Problem(
    `GitHub refused to change ${what}: ${reasonOf(reply)}`,
    'What was done before stays. Repair the reason, and start this script again. It compares first, so it goes on where it stopped.',
  );

function asJson(text: string): Json {
  if (!text.trim()) return null;
  try {
    return JSON.parse(text) as Json;
  } catch {
    throw new Problem(
      'GitHub gave an answer that this script cannot read.',
      'Try again later. If it stays, update gh.',
    );
  }
}
