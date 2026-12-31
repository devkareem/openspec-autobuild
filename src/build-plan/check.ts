// Finds what stands against itself in the order of a plan, and says how a person can repair it.
import { Problem } from '../messages/index.js';
import { AGAIN, PLAN } from './field.js';
import type { Plan } from './file.js';
import { circleIn, type Needs } from './order.js';

/**
 * Only the person can say what is wrong in these cases, so nothing is decided for them. `changes` are those
 * that are not finished, because a need of a finished one is met.
 */
export function checkOrder(all: Plan, changes: readonly string[], fromSpecs: Needs): void {
  const isLeft = (name: string) => changes.includes(name);
  const plan = {
    order: all.order
      .filter(({ name }) => isLeft(name))
      .map((one) => ({ ...one, needs: one.needs.filter(({ change }) => isLeft(change)) })),
  };
  const names = plan.order.map(({ name }) => name);
  const isFixed = (name: string, need: string) =>
    (fromSpecs.get(name) ?? []).some(({ change }) => change === need);
  const needIn = (name: string, change: string) =>
    plan.order.find((one) => one.name === name)?.needs.find((need) => need.change === change);

  const circle = circleIn(names, new Map(plan.order.map(({ name, needs }) => [name, needs])));
  if (circle) {
    const links = circle.map((name, i) => {
      const change = circle[(i + 1) % circle.length] ?? '';
      return { name, change, ...needIn(name, change), isFixed: isFixed(name, change) };
    });
    const lines = links.filter((link) => !link.isFixed).map(({ line }) => `line ${line ?? '?'}`);
    const drop =
      lines.length === 0
        ? 'All of this follows from the specs. Change the specs of one of them'
        : `Decide which of these needs is wrong, and take ${lines.join(' or ')} out of ${PLAN}`;
    throw new Problem(
      `These changes need each other in a circle, so none of them can be the first: ${links.map(({ name, change, why = '' }) => `"${name}" needs "${change}" (${why})`).join(', and ')}.`,
      `${drop}. Then ${AGAIN}.`,
    );
  }
  for (const [i, { name, line, needs }] of plan.order.entries())
    for (const { change, why, line: at } of needs) {
      if (names.indexOf(change) < i) continue;
      throw new Problem(
        `Line ${line} of ${PLAN}: "${name}" stands before "${change}", and needs it: ${why}`,
        isFixed(name, change)
          ? `Move "${name}" behind "${change}". The specs of both say so. Then ${AGAIN}.`
          : `Move "${name}" behind "${change}", or take the need in line ${at} out. Then ${AGAIN}.`,
      );
    }
}
