// How a plan reads for a person, who should be able to judge it in two minutes.
import { oneLine, some } from '../messages/index.js';
import type { Reason } from '../project-scan/index.js';
import { questionLines } from '../safe-workspace/index.js';
import { inWords } from './approval.js';
import type { ShownChange, ShownPlan } from './plan.js';
import type { Left } from './try.js';

const many = (count: number, word: string) => (count === 1 ? `1 ${word}` : `${count} ${word}s`);

const needLines = ({ needs }: ShownChange) =>
  needs.map(({ change, why }) => `     needs ${change}: ${why}`);

const STATES: Record<ShownChange['state'], string> = {
  ready: '',
  'not ready': '',
  started: ' (started already)',
  'built but not proven': ' (built already, and still to be checked)',
};

function reasonLines(reasons: readonly Reason[]): string[] {
  return reasons.flatMap(({ message, next }, i) => [
    ...message
      .split('\n')
      .filter((line) => line.trim())
      .map((line) => `     ${line}`),
    // The same step for several reasons is said once, after the last of them.
    ...(reasons[i + 1]?.next === next ? [] : [`     Next: ${next}`]),
  ]);
}

type Check = ShownPlan['checks'][number];

/** How it went when it was tried once, before anything was built. */
function triedAs({ seconds, failed, repairFirst }: Check): string {
  if (seconds === undefined) return 'NOT TRIED';
  if (failed === undefined) return `took ${many(seconds, 'second')}`;
  const later = repairFirst ? '. The run repairs it before the first change' : '';
  return `FAILED after ${many(seconds, 'second')}: ${failed.replace(/\.$/, '')}${later}`;
}

const checkLine = (check: Check) => {
  const { name, command, minutes, prepares, erasesData, beside } = check;
  const more = [
    ...(prepares ? ['prepares the others'] : []),
    `at most ${many(minutes, 'minute')}`,
    ...(beside.length ? [`can run beside ${beside.join(' and ')}`] : []),
    ...(erasesData ? ['ERASES DATA'] : []),
    triedAs(check),
  ];
  return [`  ${name}: ${command} (${more.join(', ')})`];
};

function checkLines({ checks, notProven, questions }: ShownPlan): string[] {
  const used = checks.filter(({ leaveOut }) => !leaveOut);
  const isOpen = ({ name }: Check) => questions.some(({ check }) => check === name);
  const erasing = used.filter((one) => one.erasesData && one.mayErase && !isOpen(one));
  return [
    used.length ? 'Checks:' : 'Checks: none.',
    ...used.flatMap(checkLine),
    ...erasing.map(
      ({ name, erases = '' }) =>
        `You allowed "${name}" in every run, although it erases data: ${erases}`,
    ),
    ...notProven,
  ];
}

/** What "clean" says about the copies in which checks were tried. */
export const leftAsText = ({ removed, kept }: Left): string[] => [
  ...(removed.length
    ? [
        `A try of checks was interrupted, and its copy was still there, with the files that the plan passes on. It is removed: ${removed.join(', ')}`,
      ]
    : []),
  ...(kept.length
    ? [
        `This copy of an interrupted try cannot be removed now: ${kept.join(', ')}. It has the files that the plan passes on. Close what you have open there, and clean up again, or delete it yourself.`,
      ]
    : []),
];

/** So many lines are enough to see what went wrong. The file has all of them. */
const LINES = 15;

const questionsAsText = ({ questions }: ShownPlan): string[] =>
  questions.length === 0
    ? []
    : [
        '',
        `${many(questions.length, 'question')} about the checks. Write your answer into openspec/autobuild.yaml at the check, and start "openspec-autobuild plan" again:`,
        ...questions.flatMap(({ check, command, message, next, output = [], log }) => [
          check === undefined ? '  -' : `  ${check}: ${command ?? ''}`,
          `     ${message}`,
          ...output.slice(-LINES).map((line) => `       | ${line}`),
          ...(log === undefined ? [] : [`     Everything that it printed is in ${log}`]),
          `     Next: ${next}`,
        ]),
      ];

const placeOf = ({ name, from, line }: ShownPlan['secretsUnclear'][number]) =>
  `${name} in ${from}${line === undefined ? '' : ` (line ${line})`}`;

function limitLines(plan: ShownPlan): string[] {
  const { limits, protection, files, values, secrets, secretsUnclear: unclear } = plan;
  const { secretsNotFound: gone } = plan;
  // Each name is in one of three lists. What is unclear in one place is not called hidden because of another one.
  const isClear = (name: string) =>
    !gone.includes(name) && !unclear.some((one) => one.name === name);
  const found = secrets.filter(isClear);
  const { hours, dollars, silent_minutes, check_rounds, reviews } = limits;
  const all = [
    hours === undefined ? 'no limit for the time' : many(hours, 'hour'),
    dollars === undefined ? 'no limit for the cost' : many(dollars, 'dollar'),
    ...(reviews === undefined ? [] : [`${many(reviews, 'review')} for a change`]),
    ...(check_rounds === undefined ? [] : [`${many(check_rounds, 'round')} for failed checks`]),
    ...(silent_minutes === undefined
      ? []
      : [`${many(silent_minutes, 'minute')} without a sign of life`]),
  ];
  return [
    `Limits: ${all.join(', ')}`,
    `Protection: ${protection ?? 'not chosen yet'}`,
    ...(files.length ? [`Ignored files that a run gets: ${files.join(', ')}`] : []),
    ...(values.length ? [`Variables that a run gets: ${values.join(', ')}`] : []),
    ...(found.length ? [`Variables that are never shown: ${found.join(', ')}`] : []),
    ...(unclear.length
      ? [
          `Nobody can tell for certain what the value is in these places. Only what stands right behind the name is hidden, so look there yourself: ${some(unclear.map(placeOf))}`,
          '  It is certain when it is written as NAME=value without spaces, or as NAME="value". When only the name of something else stands there, write that one under "secrets" too.',
        ]
      : []),
    ...(gone.length
      ? [
          `No value was found for these names under "secrets", so nothing is hidden for them: ${gone.join(', ')}`,
          '  Are they right? Each one has to be a variable of this terminal, or stand in a file under "files" with its value.',
        ]
      : []),
    ...questionLines(plan.notPassedOn),
  ];
}

function approvalLines({ approval, order, questions }: ShownPlan): string[] {
  const { state, approved = '', different = [], code } = approval;
  if (state === 'valid' && questions.length === 0)
    return [`Approved at ${inWords(approved)}, and nothing has changed since.`];
  const why =
    state === 'missing'
      ? ['Nobody has approved this plan yet.']
      : state === 'valid'
        ? [`You approved this plan at ${inWords(approved)}, but there is a new question now.`]
        : [
            `This plan needs a new approval. You approved it at ${inWords(approved)}, and this has changed since:`,
            ...different.map((file) => `  ${file}`),
          ];
  return code === undefined
    ? [
        ...why,
        questions.length && order.length
          ? 'You can approve it when the questions about the checks are answered.'
          : 'Nothing can be built now, so there is nothing to approve.',
      ]
    : [
        ...why,
        `If you agree with ${order.length === 1 ? 'it' : 'all of it'}, approve it with: openspec-autobuild approve ${code}`,
        'If not, change the file and look at it again with: openspec-autobuild plan',
      ];
}

/** The same content as the JSON, for people. */
export function planAsText(plan: ShownPlan): string {
  const { project, file, builder, order, apart, finished, answers } = plan;
  return [
    `Project: ${project}`,
    `Plan: ${file}`,
    `Builder: ${builder}`,
    '',
    ...(order.length
      ? [`${many(order.length, 'change')}, built in this order:`]
      : ['No change can be built now.']),
    ...order.flatMap((one, i) => [
      `${String(i + 1).padStart(3)}. ${one.change}${STATES[one.state]}`,
      ...needLines(one),
    ]),
    ...(apart.length ? ['', 'Not built:'] : []),
    ...apart.flatMap((one) => [
      `  -  ${one.change}`,
      ...needLines(one),
      ...reasonLines(one.reasons),
    ]),
    ...(finished.length ? ['', `Finished already: ${finished.join(', ')}`] : []),
    '',
    ...checkLines(plan),
    ...limitLines(plan),
    ...(answers.length ? ['Answers:'] : []),
    ...answers.map(({ question, answer }) => `  ${question} ${answer}`),
    ...questionsAsText(plan),
    '',
    ...approvalLines(plan),
  ]
    .map((line) => oneLine(line).trimEnd())
    .join('\n');
}
