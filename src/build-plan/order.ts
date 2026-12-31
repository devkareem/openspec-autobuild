// Which change comes before which. Nothing here knows where a need comes from.
import type { Need } from './file.js';

/** What each change needs. A need of something that is not in the order, such as a finished change, is met. */
export type Needs = ReadonlyMap<string, readonly Need[]>;

/** One change, and one that has to come before it. */
type Rule = readonly [name: string, before: string];
type Rules = ReadonlyMap<string, readonly string[]>;

const rulesOf = (names: readonly string[], needs: Needs): Rule[] =>
  names.flatMap((name) => (needs.get(name) ?? []).map(({ change }) => [name, change] as const));

/** If the first one has to come after the other, also through others in between. */
function follows(rules: Rules, name: string, other: string): boolean {
  const seen = new Set([name]);
  // A set also gives the names that are added while it is gone through.
  for (const one of seen) for (const before of rules.get(one) ?? []) seen.add(before);
  return name !== other && seen.has(other);
}

/** The first of these rules count most. One that makes a circle with those before it is left out. */
function possible(rules: readonly Rule[]): Rules {
  const found = new Map<string, string[]>();
  for (const [name, before] of rules)
    if (name !== before && !follows(found, before, name))
      found.set(name, [...(found.get(name) ?? []), before]);
  return found;
}

/** If one needs the other, also through others in between. */
export const reaches = (needs: Needs, from: string, to: string): boolean =>
  follows(new Map([...needs].map(([name, all]) => [name, all.map((n) => n.change)])), from, to);

/** The changes of a circle, each of which needs the next one, and the last one the first. */
export function circleIn(names: readonly string[], needs: Needs): string[] | undefined {
  const done = new Set<string>();
  const visit = (name: string, way: string[]): string[] | undefined => {
    if (way.includes(name)) return way.slice(way.indexOf(name));
    if (done.has(name)) return undefined;
    for (const { change } of needs.get(name) ?? []) {
      const found = visit(change, [...way, name]);
      if (found) return found;
    }
    done.add(name);
    return undefined;
  };
  for (const name of names) {
    const found = visit(name, []);
    if (found) return found;
  }
  return undefined;
}

/** Always takes the first one of the list whose rules are met. */
function sorted(list: readonly string[], rules: Rules): string[] {
  const left = new Set(list);
  const isFree = (name: string) => (rules.get(name) ?? []).every((before) => !left.has(before));
  const order: string[] = [];
  for (let next = list.find(isFree); next !== undefined; next = [...left].find(isFree)) {
    left.delete(next);
    order.push(next);
  }
  return order;
}

export interface Placing {
  /** What is in the plan, in the order that a person may have made. */
  there: readonly string[];
  /** What is new, the oldest one first. */
  fresh: readonly string[];
  fromSpecs: Needs;
  /** The needs that the plan has already. */
  given: Needs;
  /** What a session says about the new ones. */
  proposed: Needs;
}

/**
 * Finds a place for each new change. What is there stays as it is. Only the specs can move it, and then it goes
 * behind the change that it needs. A new one comes last, as the youngest one, unless one that is there needs
 * it. What a session says never moves what is there. When both do not go together, the need stands in the
 * plan against the order, and the person decides.
 */
export function place({ there, fresh, fromSpecs, given, proposed }: Placing): string[] {
  const sorting = (old: readonly string[], rules: Rules) => {
    const list = [...old];
    for (const name of fresh) {
      const first = old.find((other) => follows(rules, other, name));
      list.splice(first === undefined ? list.length : list.indexOf(first), 0, name);
    }
    return sorted(list, rules);
  };
  const sure = [...rulesOf([...there, ...fresh], fromSpecs), ...rulesOf(there, given)];
  const old = sorting(there, possible(sure)).filter((name) => there.includes(name));
  const asBefore = old.slice(1).map((name, i) => [name, old[i] ?? name] as const);
  return sorting(
    old,
    possible([...sure, ...asBefore, ...rulesOf(fresh, proposed), ...rulesOf(there, proposed)]),
  );
}
