// How a plan reads for a person, who should be able to judge it in two minutes.
import { oneLine } from '../messages/index.js';
import type { Reason } from '../project-scan/index.js';
import { questionLines } from '../safe-workspace/index.js';
import { inWords } from './approval.js';
import type { ShownChange, ShownPlan } from './plan.js';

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

const checkLines = ({ checks }: ShownPlan) =>
  checks.length === 0
    ? ['Checks: none. Without one, such as your tests, nothing proves that the work is right.']
    : [
        'Checks:',
        ...checks.map(({ name, command, minutes, seconds, erasesData, beside }) => {
          const more = [
            `at most ${many(minutes, 'minute')}`,
            ...(seconds === undefined ? [] : [`took ${many(seconds, 'second')}`]),
            ...(erasesData ? ['ERASES DATA'] : []),
            ...(beside.length ? [`can run beside ${beside.join(' and ')}`] : []),
          ];
          return `  ${name}: ${command} (${more.join(', ')})`;
        }),
      ];

function limitLines(plan: ShownPlan): string[] {
  const { limits, protection, files, values, secrets } = plan;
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
    ...(secrets.length ? [`Variables that are never shown: ${secrets.join(', ')}`] : []),
    ...questionLines(plan.notPassedOn),
  ];
}

function approvalLines({ approval, order }: ShownPlan): string[] {
  const { state, approved = '', different = [], code } = approval;
  if (state === 'valid')
    return [`Approved at ${inWords(approved)}, and nothing has changed since.`];
  const why =
    state === 'missing'
      ? ['Nobody has approved this plan yet.']
      : [
          `This plan needs a new approval. You approved it at ${inWords(approved)}, and this has changed since:`,
          ...different.map((file) => `  ${file}`),
        ];
  return code === undefined
    ? [...why, 'Nothing can be built now, so there is nothing to approve.']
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
    '',
    ...approvalLines(plan),
  ]
    .map((line) => oneLine(line).trimEnd())
    .join('\n');
}
