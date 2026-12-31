// How the state and the sessions of a run read for a person.
import { oneLine } from '../messages/index.js';
import type { Ready } from './contract.js';
import type { RunRecord, SessionRecord, State } from './records.js';

const two = (number: number) => String(number).padStart(2, '0');

/** In the time of this computer, such as 14:05:09. */
export const clockTime = (date: Date) =>
  [date.getHours(), date.getMinutes(), date.getSeconds()].map(two).join(':');

const dayAndTime = (text: string) => {
  const date = new Date(text);
  const day = [date.getFullYear(), two(date.getMonth() + 1), two(date.getDate())].join('-');
  return `${day} ${clockTime(date).slice(0, 5)}`;
};

/** One line that is not longer than this. */
export function short(text: string, most: number): string {
  const line = oneLine(text).trim();
  return line.length > most ? `${line.slice(0, most - 1)}…` : line;
}

/** The first line with words, short enough to read in passing. */
export const firstLine = (text: string) =>
  short(text.split('\n').find((part) => part.trim()) ?? '', 160);

/** So that another sentence can follow. */
export const sentence = (text: string) => (/[.!?…]$/.test(text) ? text : `${text}.`);

export const minutes = (ms: number) => {
  const count = Math.round(ms / 60_000);
  if (count === 0) return 'less than a minute';
  return count === 1 ? '1 minute' : `${count} minutes`;
};

export const inHours = (count: number) => (count === 1 ? '1 hour' : `${count} hours`);

export const dollars = (amount: number) =>
  amount > 0 && amount < 0.01 ? 'less than 0.01 dollars' : `${amount.toFixed(2)} dollars`;

/** What a run is doing, in one or a few lines. */
export function stateAsText(state: State): string {
  switch (state.is) {
    case 'resting':
      return 'No session is running.';
    case 'working':
      return `Working since ${dayAndTime(state.since)}: ${oneLine(state.purpose)}`;
    case 'waiting': {
      const again =
        state.until === undefined ? '' : ` It tries again at ${dayAndTime(state.until)}.`;
      return `Waiting since ${dayAndTime(state.since)}: ${sentence(oneLine(state.reason))}${again} It goes on by itself.`;
    }
    case 'paused':
      return [
        `Paused since ${dayAndTime(state.since)}: ${oneLine(state.purpose)}`,
        'Needs you:',
        `  - ${oneLine(state.needsYou.message)}`,
        `    Next: ${oneLine(state.needsYou.next)}`,
      ].join('\n');
  }
}

const costOf = ({ cost, costIsIncomplete }: SessionRecord) => {
  if (cost === undefined) return 'no cost reported';
  return `${dollars(cost)} reported${costIsIncomplete ? ', and more that nobody knows' : ''}`;
};

/** Not more than some of them, because a project can have hundreds. */
const some = (names: readonly string[]) =>
  names.length > 12
    ? `${names.slice(0, 10).join(', ')}, and ${names.length - 10} more`
    : names.join(', ');

function describe(session: SessionRecord): string[] {
  const { number, agent, parts, logs, steps, setAside = [], onlyRead } = session;
  const purposes = [...new Set(parts.map(({ purpose }) => purpose))];
  const from = parts[0] ? dayAndTime(parts[0].started) : '';
  const ended = parts.at(-1)?.ended;
  return [
    `${number}. ${purposes.join(', then ')}`,
    `   ${agent}, ${from} to ${ended === undefined ? 'an unknown time' : dayAndTime(ended)}, ${costOf(session)}`,
    ...parts.flatMap(({ outcome, reason, ended: at, left = [] }) => [
      ...(outcome === undefined || outcome === 'done'
        ? []
        : [`   Ended early${at === undefined ? '' : ` at ${dayAndTime(at)}`}: ${reason ?? ''}`]),
      ...(left.length
        ? [`   It left these programs running, and they were stopped: ${some(left)}`]
        : []),
    ]),
    ...setAside.map(
      ({ what, folder, isOpen }) =>
        `   It may only read, and changed: ${some(what)}. ${isOpen ? 'Not all of this could be put back yet' : 'This was put back'}. Its versions are in ${folder}`,
    ),
    ...(onlyRead?.stays.length
      ? [
          `   This changed too and stays as it is, because nobody has a copy of it, such as when Git ignores it: ${some(onlyRead.stays)}`,
        ]
      : []),
    ...(onlyRead?.notLookedInto.length
      ? [
          `   Nobody could look for changes in these, because Git ignores the folder, a link leads there, or the file could not be read: ${some(onlyRead.notLookedInto)}`,
        ]
      : []),
    `   Full log: ${logs.join(', ')}`,
    `   Each step: ${steps.join(', ')}`,
  ];
}

/** Every session with its purpose, times, cost and log. */
export function sessionsAsText({ state, sessions, program }: RunRecord): string {
  const total = sessions.reduce((sum, { cost }) => sum + (cost ?? 0), 0);
  return [
    ...stateAsText(state).split('\n'),
    ...(program === undefined
      ? []
      : [`The program with the number ${program} works on this run now.`]),
    `The agents reported ${dollars(total)} so far. That is their own estimate and not a bill.`,
    ...sessions.flatMap((session) => ['', ...describe(session)]),
  ]
    .map((line) => (line === '' ? '' : `${/^ */.exec(line)?.[0] ?? ''}${oneLine(line).trim()}`))
    .join('\n');
}

export const readyAsText = ({ name, version, pays, cost }: Ready) =>
  [
    `${name} ${version} is ready.`,
    'One tiny session showed that it is signed in, continues a session, and gives a structured answer.',
    pays,
    ...(cost === undefined
      ? []
      : [`This session: ${dollars(cost)} reported. That is its own estimate and not a bill.`]),
  ].join('\n');
