// Makes the plan of a project, or brings the one that is there up to date.
import type { Agent, Clock } from '../agent-sessions/index.js';
import { findOpenSpec } from '../openspec/index.js';
import type { Reason, ScannedChange, State } from '../project-scan/index.js';
import { notPassedOn, type NotPassedOn } from '../safe-workspace/index.js';
import { approvalOf, builtIn, codeOf, differences, printsOf } from './approval.js';
import { askForNeeds, forgetAnswer } from './ask.js';
import { checkOrder } from './check.js';
import { bringChecks } from './checks.js';
import { checkPlanCanBeSaved, savePlan, textOfPlan } from './disk.js';
import { PLAN } from './field.js';
import { readPlan, type Need, type Plan } from './file.js';
import { grow } from './grow.js';
import { factsOf, look, type Look } from './look.js';
import type { Needs } from './order.js';
import { notProven, openQuestions, withMarks, type CheckQuestion } from './questions.js';
import { givenTo, type Unclear } from './values.js';

export interface PlanSettings {
  /** The folder of the project, or one below it. */
  folder: string;
  /** The agents that can do the work, the preferred one first. */
  agents: readonly Agent[];
  /** The most that each session may cost that reads something for the plan, as the agent reports it. */
  dollars: number;
  /** Gets each line that a person should see before the end. */
  onNews?: (line: string) => void;
  clock?: Clock;
}

export interface ShownChange {
  change: string;
  state: State;
  needs: Need[];
}

/** What programs get as JSON. The version goes up when a field changes its meaning or is removed. */
export interface ShownPlan extends Pick<Plan, 'builder' | 'checks' | 'limits' | 'protection'> {
  version: 1;
  project: string;
  file: string;
  /** What this look has changed in the file, and what the session said. A person has to know it. */
  news: string[];
  /** What a run builds, from first to last. */
  order: ShownChange[];
  /** What it does not build, and why. */
  apart: (ShownChange & { reasons: Reason[] })[];
  /** What is in the file and archived already. */
  finished: string[];
  files: string[];
  values: string[];
  secrets: string[];
  /** Names under "secrets" that stand nowhere or have no value, so nothing is hidden for them. */
  secretsNotFound: string[];
  /** Every place in which such a name stands, and nobody can tell its value there for certain. */
  secretsUnclear: Unclear[];
  /** What the person has to decide about the checks before they can approve the plan. */
  questions: CheckQuestion[];
  /** What nobody will know after a run, because nothing checks it. */
  notProven: string[];
  /** Ignored files and variables that are here and that a run does not get. The person decides about each. */
  notPassedOn: NotPassedOn;
  answers: Plan['answers'];
  approval: {
    state: 'missing' | 'valid' | 'outdated';
    /** When, for one that is there. */
    approved?: string;
    /** What has changed since then. */
    different?: string[];
    /** What a person says to approve the plan as it is. Missing when nothing can be built, or a question is open. */
    code?: string;
  };
}

/** The one that the plan names, or the first one that is on this computer. */
async function choose(
  agents: readonly Agent[],
  folder: string,
  name: string | undefined,
): Promise<Agent> {
  const named = agents.find((agent) => agent.name === name);
  if (named) return named;
  let first: unknown;
  for (const agent of agents)
    try {
      await agent.version(folder);
      return agent;
    } catch (error) {
      first ??= error;
    }
  throw first;
}

/**
 * Makes the plan, or adds what is new to the one that is there. A session is only asked when a change or a check is
 * new, so looking at a plan costs nothing. Undefined when nothing is left to build.
 */
export async function makePlan(settings: PlanSettings): Promise<ShownPlan | undefined> {
  const { folder, agents, dollars, onNews, clock } = settings;
  const news: string[] = [];
  const tell = (line: string) => {
    news.push(line);
    onNews?.(line);
  };
  const late = new Set<string>();
  const cameLate = (names: readonly string[]) => {
    const more = names.filter((name) => !late.has(name));
    for (const name of more) late.add(name);
    if (more.length)
      tell(
        `Not in the plan yet, because it came in the meantime: ${more.join(', ')}. Look at the plan once more to add it.`,
      );
  };
  const openspec = await findOpenSpec(folder);
  const builders = agents.map(({ name }) => name);
  let now = await look(openspec, folder, builders);
  if (now.names.length === 0) return undefined;

  const agent = await choose(agents, now.project, now.plan?.builder);
  const isNew = (name: string) => !now.plan?.order.some((one) => one.name === name);
  let proposed: Needs = new Map();
  if (now.names.length > 1 && now.names.some(isNew)) {
    checkPlanCanBeSaved(now.project);
    const { project, names: changes, finished } = now;
    proposed = await askForNeeds({
      ...{ agent, project, changes, finished, dollars, clock },
      onNews: tell,
    });
    // Minutes have passed, and the person may have edited anything.
    now = await look(openspec, folder, builders);
    cameLate(now.names.filter((name) => isNew(name) && !proposed.has(name)));
    now = { ...now, names: now.names.filter((name) => !late.has(name)) };
    if (now.names.length === 0) return undefined;
  }

  const { project, names, text: before } = now;
  const { text, news: more } = grow(before, factsOf(now, { proposed, builder: agent.name }));
  if (text !== before) savePlan(project, text);
  forgetAnswer(project);
  more.forEach(tell);
  // What a session said is in the file now, so that the person can take a line of it out.
  checkOrder(readPlan(text), names, now.fromSpecs);

  if (await bringChecks({ agent, project, dollars, clock, onNews: tell })) {
    // Now even more time has passed.
    now = await look(openspec, folder, builders);
    cameLate(now.names.filter(isNew));
  }
  const plan = readPlan(textOfPlan(project) ?? text);
  return show(now, plan, news);
}

async function show({ project, changes }: Look, plan: Plan, news: string[]): Promise<ShownPlan> {
  const built = builtIn(project, plan);
  const { builder, limits, protection, files, values, secrets, answers } = plan;
  const checks = await withMarks(project, plan);
  const questions = await openQuestions(project, plan);
  const { notFound, unclear } = givenTo(project, plan);
  const isLeft = ({ name }: { name: string }) => changes.some((one) => one.name === name);
  const shown = ({ name, needs }: Plan['order'][number]): ShownChange => ({
    change: name,
    state: changes.find((one) => one.name === name)?.state ?? 'ready',
    needs: needs.map(({ change, why }) => ({ change, why })),
  });
  return {
    ...{ version: 1, project, file: PLAN, news, builder },
    order: built.map(shown),
    apart: plan.order
      .filter((one) => isLeft(one) && !built.includes(one))
      .map((one) => ({ ...shown(one), reasons: whyApart(one, plan, changes) })),
    finished: plan.order.filter((one) => !isLeft(one)).map(({ name }) => name),
    ...{ checks, limits, ...(protection ? { protection } : {}) },
    ...{ files, values, secrets, secretsNotFound: [...notFound], secretsUnclear: [...unclear] },
    ...{ questions, notProven: notProven(checks) },
    ...{ notPassedOn: await notPassedOn(project, plan), answers },
    approval: approvalFor(project, plan, built.length > 0 && questions.length === 0),
  };
}

function whyApart(
  { name, leaveOut }: Plan['order'][number],
  { notReady }: Plan,
  changes: readonly ScannedChange[],
): Reason[] {
  if (leaveOut)
    return [
      {
        message: 'You left it out.',
        next: `To build it, take "leave_out" out of ${PLAN} at this change.`,
      },
    ];
  const scanned = changes.find((one) => one.name === name);
  if (scanned?.state === 'not ready') return scanned.reasons;
  return [
    { message: notReady[name] ?? '', next: 'It is built when nothing is left that it waits for.' },
  ];
}

function approvalFor(project: string, plan: Plan, canBeApproved: boolean): ShownPlan['approval'] {
  const now = printsOf(project, plan);
  const code = canBeApproved ? { code: codeOf(now) } : {};
  const approval = approvalOf(project);
  if (!approval) return { state: 'missing', ...code };
  const { approved, files } = approval;
  const different = differences(files, now);
  return different.length
    ? { state: 'outdated', approved, different, ...code }
    : { state: 'valid', approved, ...code };
}
