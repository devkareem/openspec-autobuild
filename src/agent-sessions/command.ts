// Runs a command of the project, such as its tests. No agent has a part in it. But like a session, it can hang, leave
// programs behind, print secrets, or go on when this program ends. So it is followed and ended in the same way.
import { randomUUID } from 'node:crypto';
import { mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { stripVTControlCharacters } from 'node:util';
import { Problem } from '../messages/index.js';
import { realClock, SECOND, type Clock } from './clock.js';
import { alone, Interrupted } from './interrupted.js';
import { startProgram } from './program.js';
import { allPrograms } from './programs.js';
import { Growing } from './shown.js';
import { withoutOuterSession } from './terminal.js';

export interface CommandSettings {
  /** As a person types it in a terminal. The shell of this system reads it: cmd on Windows, and sh elsewhere. */
  command: string;
  folder: string;
  /** All variables that it gets. */
  env: NodeJS.ProcessEnv;
  /** How long it may take, in milliseconds. */
  longest: number;
  /**
   * For its log, and for what the next start has to know if this program ends meanwhile. It is outside of the
   * project, and only one command at a time runs for it.
   */
  place: string;
  /** The name of its log in there. An older one with this name is replaced. */
  log: string;
  /**
   * Takes out of each line what may not be shown or written down. Only the caller knows what the command got, so
   * nothing is hidden without this. It gets the line as a person reads it, because a color could stand in the middle of
   * a secret. Signs that are no UTF-8 are lost there already.
   */
  hide: (line: string) => string;
  /** Stops it. */
  signal?: AbortSignal;
  /** For the time limit. */
  clock?: Clock;
  /** How many letters its log can have. What comes after that is only in the last lines. */
  longestLog?: number;
}

export interface Ran {
  /** It passed only when it ended by itself and with code 0. */
  outcome: 'passed' | 'failed' | 'too long' | 'stopped';
  /** The code that it ended with. Null when it had none. */
  code: number | null;
  /** In milliseconds. */
  took: number;
  /** The last lines that it printed. */
  end: string[];
  /** The file with all of them. */
  log: string;
  /** Programs that went on after its end. They were stopped then. */
  left: string[];
}

/** So many of its last lines are given back. */
const LINES = 30;
/** One that prints without an end must not fill the disk or the memory. Ordinary tests print far less. */
const LONGEST_LOG = 50 * 1024 ** 2;
const LONGEST_IN_MEMORY = 1024 ** 2;
const LONGEST_LINE = 300;
/** Timers of Node cannot wait longer. That is more than 24 days. */
const LONGEST_TIMER = 2 ** 31 - 1;

/**
 * Starts the command that it gets to read, and ends like that one. What a shell starts at once can lose its parent
 * before the system was asked to remember what belongs to it. This one waits for its task, as an agent does.
 * Errors go the same way as everything else, because on a way of their own they could arrive before older lines.
 */
const STARTER = `
let command = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (text) => { command += text; });
process.stdin.on('end', () => {
  const how = { shell: true, stdio: ['ignore', 1, 1], windowsHide: true };
  const child = require('node:child_process').spawn(command, how);
  const fail = (text) => { console.error(text); process.exitCode = 1; };
  child.on('error', (error) => fail('It could not be started: ' + error.message));
  child.on('exit', (code, signal) => {
    if (code === null) fail('The system or another program ended it (' + signal + ').');
    else process.exitCode = code;
  });
});`;

/**
 * A line as a person reads it, without colors. Some programs on Windows write two bytes for each sign, and then there is
 * an empty one behind each letter. Nobody sees it, but with it, nobody would find a secret.
 */
const readable = (line: string) => stripVTControlCharacters(line.replaceAll('\0', ''));

/** What a person sees of a line. Progress is often written over and over on the same one. */
const shown = (line: string) => {
  const text = line.trimEnd().split('\r').at(-1) ?? '';
  return text.length > LONGEST_LINE ? `${text.slice(0, LONGEST_LINE - 1)}…` : text;
};

/** An older log is replaced. When somebody has it open, Windows keeps it, and the new one gets another name. */
function nameFor(place: string, log: string): string {
  try {
    rmSync(join(place, log), { force: true });
    return log;
  } catch {
    return log.replace(/(\.\w+)?$/, (end) => `-${randomUUID().slice(0, 4)}${end}`);
  }
}

/**
 * Runs it to its end, and ends everything that it has started, and nothing else. What an interrupted one has left
 * running here is ended before. A `Problem` says why nobody knows how it went.
 */
export async function runCommand(settings: CommandSettings): Promise<Ran> {
  const { command, folder, longest, place, log, hide, signal, clock = realClock } = settings;
  const { longestLog: most = LONGEST_LOG } = settings;
  const env = withoutOuterSession(settings.env);
  mkdirSync(place, { recursive: true, mode: 0o700 });
  const busy = new Problem(
    'Another program runs the commands of this project now.',
    'Wait until it is done, and try again.',
  );
  return alone(place, busy, async (store) => {
    const interrupted = new Interrupted(store);
    await interrupted.tidyUp();
    // The first look takes a second or two on Windows, and that is not the time of the command.
    await allPrograms();
    const names = [nameFor(place, log)];
    const file = new Growing(place, names);
    const end: string[] = [];
    let notWritten: unknown;
    let length = 0;
    const write = (line: string) => {
      if (notWritten !== undefined || length > most) return;
      length += line.length + 1;
      try {
        file.add(length > most ? '… The log ends here, because it is too long.\n' : `${line}\n`);
      } catch (error) {
        notWritten = error;
        void program.stop('Its log could not be written.');
      }
    };
    const limit = new AbortController();
    const started = Date.now();
    const program = startProgram(
      {
        ...{ file: process.execPath, args: ['-e', STARTER], env, folder, input: command },
        longestLine: LONGEST_IN_MEMORY,
      },
      randomUUID(),
      (line) => {
        const clean = hide(readable(line));
        end.push(shown(clean));
        if (end.length > LINES) end.shift();
        write(clean);
      },
    );
    const over = new AbortController();
    const isOver = () => over.signal.aborted;
    const stop = () => void program.stop('Somebody stopped it.');
    signal?.addEventListener('abort', stop);
    if (signal?.aborted) stop();
    void clock.sleep(Math.min(longest, LONGEST_TIMER), over.signal).then(() => {
      if (isOver()) return;
      limit.abort();
      void program.stop('It took too long.');
    });
    /** Writes down what belongs to it, often at first, because most programs are started then. */
    const follow = async () => {
      for (let pause = SECOND / 4; !isOver(); pause = Math.min(pause * 2, 5 * SECOND)) {
        interrupted.runs(program.traces);
        await realClock.sleep(pause, over.signal);
        // It can fail when the computer is very busy. The next look makes up for it.
        if (!isOver()) await program.look().catch(() => undefined);
      }
    };
    const following = follow().catch((error: unknown) => {
      notWritten ??= error;
      void program.stop('What belongs to it could not be written down.');
    });
    try {
      const { code, errors, stopped, left, unsure } = await program.ended;
      const took = Date.now() - started;
      over.abort();
      await following;
      if (unsure !== undefined) {
        interrupted.leaves(program.traces);
        throw new Problem(
          `This command is over, but programs that it had started can still be running: ${command}. ${unsure}`,
          'End them yourself, or restart the computer. Then try again.',
        );
      }
      interrupted.ended();
      if (notWritten !== undefined)
        throw new Problem(
          `The log of a command in ${place} cannot be written: ${notWritten instanceof Error ? notWritten.message : 'nobody knows why'}`,
          'Make sure that there is room on the disk, and that this program may write into that folder. Then try again.',
        );
      const byItself = code === 0 ? 'passed' : 'failed';
      const byUs = limit.signal.aborted ? 'too long' : 'stopped';
      const outcome = stopped === undefined ? byItself : byUs;
      while (end.at(-1) === '') end.pop();
      return {
        ...{ outcome, code, took, left: left.map(hide) },
        // Without a line of its own, this says why it could not even be started.
        end: end.length ? end : errors.split('\n').filter(Boolean).map(readable).map(hide),
        log: join(place, names.at(-1) ?? log),
      };
    } finally {
      over.abort();
      signal?.removeEventListener('abort', stop);
      file.close();
      await following;
    }
  });
}
