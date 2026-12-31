// Which programs belong to a session.
//
// Windows remembers only the number of a parent, and gives numbers out again when a program ends. So a
// stranger can look like a child. Here a program counts as a child only when that is certain:
// it is not older than its parent, and the parent still had its number when the child was started.

export interface Program {
  pid: number;
  parent: number;
  /** When it was started. The unit depends on the system, so compare it only with other programs. */
  started: number;
  name: string;
  /** It carries the mark that the session gave to everything it starts. */
  marked?: boolean;
}

export interface Member extends Program {
  /** Before this time it was certainly running, so its number was its own. */
  seen: number;
}

/**
 * The first program of a session. We hold on to it from its start until we end ourselves, and so long
 * nobody else can get its number. So whatever has this parent and was started in that time is its child.
 */
export interface First {
  pid: number;
  /** It was started between these two times. */
  startedAfter: number;
  startedBefore: number;
  /** The last time that is certain. */
  heldUntil: number;
}

export const isSame = (a: Program, b: Program) => a.pid === b.pid && a.started === b.started;

export class Family {
  readonly #root: number | undefined;
  readonly #orphansKeepParent: boolean;
  readonly #members: Member[];

  /**
   * Begins with the number of the first program, or with the members that were known before. On Windows, a
   * program keeps the number of its parent after the parent has ended. Elsewhere it gets a new parent, so
   * there the number of a parent that is gone never names it.
   */
  constructor(
    from: number | readonly Member[],
    { orphansKeepParent }: { orphansKeepParent: boolean },
  ) {
    this.#root = typeof from === 'number' ? from : undefined;
    this.#members = typeof from === 'number' ? [] : from.map((member) => ({ ...member }));
    this.#orphansKeepParent = orphansKeepParent;
  }

  get members(): readonly Member[] {
    return this.#members;
  }

  /**
   * Learns from a list of all programs. `asked` is the time just before the list was made, in the unit of
   * `started`. The number of the first program is only certain while we hold on to it, so say if we do.
   */
  learn(list: readonly Program[], asked: number, rootIsOurs: boolean): void {
    const add = (program: Program) => {
      if (program.pid === process.pid || this.#members.some((m) => isSame(m, program))) return;
      this.#members.push({ ...program, seen: asked });
    };
    const root = list.find(({ pid }) => pid === this.#root);
    if (root && rootIsOurs) add(root);
    for (const program of list) if (program.marked) add(program);
    // The list grows while this goes through it, so children of children are found too.
    for (const member of this.#members) {
      const running = list.some((program) => isSame(program, member));
      if (running) member.seen = Math.max(member.seen, asked);
      if (!running && !this.#orphansKeepParent) continue;
      for (const program of list)
        if (
          program.parent === member.pid &&
          program.started >= member.started &&
          (running || program.started < member.seen)
        )
          add(program);
    }
  }

  /** Learns from a list that was made after we ended, from what is certain about the first program. */
  learnFrom(first: First, list: readonly Program[], asked: number): void {
    const { pid, startedAfter, startedBefore, heldUntil } = first;
    for (const program of list) {
      const { started } = program;
      const isFirst = program.pid === pid && started >= startedAfter && started <= startedBefore;
      const isChild = program.parent === pid && started >= startedAfter && started < heldUntil;
      const isKnown = this.#members.some((member) => isSame(member, program));
      if ((isFirst || isChild) && !isKnown && program.pid !== process.pid)
        this.#members.push({ ...program, seen: asked });
    }
  }

  /** The programs of the session that are in the list. */
  running(list: readonly Program[]): Program[] {
    return list.filter((program) => this.#members.some((member) => isSame(member, program)));
  }

  /** We ended it at this time, given in whole units. What was started in the same one is still its child. */
  endedAt(program: Program, time: number): void {
    const member = this.#members.find((m) => isSame(m, program));
    if (member) member.seen = Math.max(member.seen, time + 1);
  }
}
