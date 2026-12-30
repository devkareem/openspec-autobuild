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

interface Member extends Program {
  /** Before this time it was certainly running, so its number was its own. */
  seen: number;
}

const same = (a: Program, b: Program) => a.pid === b.pid && a.started === b.started;

export class Family {
  readonly #root: number;
  readonly #orphansKeepParent: boolean;
  readonly #members: Member[] = [];

  /**
   * On Windows, a program keeps the number of its parent after the parent has ended. Elsewhere it gets a
   * new parent, so there the number of a parent that is gone never names it.
   */
  constructor(root: number, { orphansKeepParent }: { orphansKeepParent: boolean }) {
    this.#root = root;
    this.#orphansKeepParent = orphansKeepParent;
  }

  /**
   * Learns from a list of all programs. `asked` is the time just before the list was made, in the unit of
   * `started`. The number of the first program is only certain while we hold on to it, so say if we do.
   */
  learn(list: readonly Program[], asked: number, rootIsOurs: boolean): void {
    const add = (program: Program) => {
      if (program.pid === process.pid || this.#members.some((m) => same(m, program))) return;
      this.#members.push({ ...program, seen: asked });
    };
    const root = list.find(({ pid }) => pid === this.#root);
    if (root && rootIsOurs) add(root);
    for (const program of list) if (program.marked) add(program);
    // The list grows while this goes through it, so children of children are found too.
    for (const member of this.#members) {
      const running = list.some((program) => same(program, member));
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

  /** The programs of the session that are in the list. */
  running(list: readonly Program[]): Program[] {
    return list.filter((program) => this.#members.some((member) => same(member, program)));
  }

  /** We ended it at this time, given in whole units. What was started in the same one is still its child. */
  endedAt(program: Program, time: number): void {
    const member = this.#members.find((m) => same(m, program));
    if (member) member.seen = Math.max(member.seen, time + 1);
  }
}
