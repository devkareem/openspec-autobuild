// Builds one change: a session builds it, this script checks it, and new sessions review it until no
// serious problem is left. Then it is brought together with what others finished, archived and committed.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { git, openTasks } from './checks.mjs';
import { HOME, limits } from './config.mjs';
import { makeCopy, removeCopy } from './copy.mjs';
import * as ask from './prompts.mjs';
import { inTurn, turnFile } from './queue.mjs';
import { readOr, section, time } from './report.mjs';
import { untested } from './scenarios.mjs';

export const STOP = join(HOME, 'STOP');
export const TRAILER = 'Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>';
const MINUTE = 60_000;

/** The change cannot be finished within the limits. Its work is kept. */
export class Stuck extends Error {}
/** Reviews still find serious problems. More of the same did not help, so the owner decides. */
export class Enough extends Stuck {}
/** Somebody asked to stop, or something needs a look first. */
export class Stopped extends Error {}

export const pause = (ms) => new Promise((r) => setTimeout(r, ms));
export const stamp = (at = Date.now()) => new Date(at).toLocaleString('sv').slice(0, 16);

/** Waits, but not longer than until somebody asks to stop. */
export async function restUntil(ms) {
  for (const end = Date.now() + ms; Date.now() < end && !existsSync(STOP);)
    await pause(Math.min(10_000, end - Date.now()));
}

/** Until the usage window resets when the service named the time, otherwise 20 minutes. */
export function waitFor(kind, window, now = Date.now()) {
  const left = (window?.resetsAt ?? 0) * 1000 - now;
  if (kind !== 'limit' || window?.status !== 'rejected' || left <= 0) return 20 * MINUTE;
  // The window of five hours resets at that minute. A longer one may be lifted earlier, so look each hour.
  return left <= 5.1 * 60 * MINUTE ? left + MINUTE : 60 * MINUTE;
}

const list = (problems) =>
  problems
    .map(
      (p) =>
        `- ${p.id} ${p.severity}: ${p.title}\n  Where: ${p.where}\n  How to see it: ${p.howToSeeIt}`,
    )
    .join('\n');

/** How long the sessions and checks of a change have worked, without waiting for the usage limit. */
export const worked = (s) => Object.values(s?.spent ?? {}).reduce((sum, ms) => sum + ms, 0);
const spend = (s, what, ms) => {
  s.spent ??= {};
  s.spent[what] = (s.spent[what] ?? 0) + ms;
};

const contains = (commit) => git('merge-base', commit, 'HEAD') === commit;

/** With nobody else, there is nothing to wait for and nothing to bring in. */
export const nobodyElse = { take: async () => '', give: () => {} };

/**
 * What can be done with one change in the current folder, on the given branch.
 * `turn.take` waits until no other change is being brought into the result, and names its newest commit.
 */
export function worker({
  state,
  save,
  say,
  branch,
  session,
  runChecks,
  archive,
  wait,
  turn = nobodyElse,
  copy = { make: makeCopy, remove: removeCopy },
}) {
  let current = '';
  const doing = (title) => {
    state.step = { change: current, title, since: Date.now() };
    save();
  };
  const stopIfAsked = () => {
    if (existsSync(STOP)) throw new Stopped('Stopped, as asked.');
  };
  const merging = () => existsSync(git('rev-parse', '--git-path', 'MERGE_HEAD'));
  const commit = (message, empty = false) => {
    git('add', '-A');
    if (!empty && !merging() && !git('diff', '--cached', '--name-only')) return;
    git('commit', '--quiet', ...(empty ? ['--allow-empty'] : []), '-m', message, '-m', TRAILER);
  };

  /** One step of a change. Continues after limits and crashes. */
  async function talk(
    name,
    s,
    title,
    prompt,
    { fresh = false, resume, anew = prompt, shown = title, ...options } = {},
  ) {
    let id = fresh ? resume : s.session;
    let next = prompt;
    let busy = 0;
    let worked = 0;
    for (let failures = 0; ;) {
      stopIfAsked();
      s.talks = (s.talks ?? 0) + 1;
      const log = join(HOME, 'logs', `${name}-${String(s.talks).padStart(2, '0')}-${title}.jsonl`);
      say(`session: ${title}${id ? ' (goes on)' : ''}`);
      doing(shown);
      const started = Date.now();
      const r = await session({
        ...options,
        prompt: next,
        resume: id,
        name: `autobuild ${name}: ${title}`,
        log,
        say,
      });
      // A continued session reports its cost with everything before it, so only its last number counts.
      if (r.cost !== null) {
        s.costs ??= {};
        if (id && id !== r.sessionId) delete s.costs[id];
        s.costs[r.sessionId] = r.cost;
      }
      id = r.sessionId;
      worked += Date.now() - started;
      if (!fresh) {
        s.session = id;
        spend(s, title === 'build' ? 'building' : 'repairs', Date.now() - started);
      }
      state.needs = '';
      save();
      if (git('rev-parse', '--abbrev-ref', 'HEAD') !== branch)
        throw new Error(
          `The session "${title}" of ${name} left the branch ${branch}. Look at it before you go on.`,
        );
      if (r.ok && (!options.schema || r.data)) return { ...r, worked };

      const why = (r.why || 'no usable answer').slice(0, 300);
      if (r.kind === 'owner')
        state.needs = `Claude Code cannot work: ${why} Sign in again with "claude" in a terminal. The build tries again every 20 minutes.`;
      if (r.kind === 'limit' || r.kind === 'owner' || (r.kind === 'busy' && busy++ < 72)) {
        const ms = waitFor(r.kind, r.window);
        say(`waits until ${stamp(Date.now() + ms)}: ${why}`);
        doing(`waits until ${stamp(Date.now() + ms)}, then goes on with ${shown}`);
        await wait(ms);
      } else {
        // A long session that broke did some work, so this is a new problem and not the same one again.
        failures = Date.now() - started > 20 * MINUTE ? 1 : failures + 1;
        say(`session ended early: ${why}`);
        if (failures >= 4)
          throw new Stuck(
            `The session "${title}" ended early ${failures} times in a row. The last reason: ${why}`,
          );
        // When continuing did not help twice, the session itself may be the problem.
        if (r.kind === 'lost' || failures === 3) id = undefined;
        await wait([1, 5, 20][failures - 1] * MINUTE);
      }
      next = id
        ? `${ask.goOn}\n\nThe last instruction was:\n\n${prompt}`
        : fresh
          ? anew
          : `${prompt}\n\n${ask.goOn}`;
    }
  }

  /** Checks and sends failures back until all pass. `what` is null for the last look at everything. */
  async function checksUntilGood(what, name, s) {
    let before = '';
    for (let round = 0; ; round++) {
      stopIfAsked();
      doing('checks');
      const started = Date.now();
      let waited = 0;
      const { report, notChecked } = await runChecks(what, s.base, {
        say,
        inTurn: (work) =>
          inTurn(turnFile(), work, { say, stopIfAsked, waited: (ms) => (waited = ms) }),
      });
      spend(s, 'checks', Date.now() - started - waited);
      s.notChecked = notChecked;
      if (!report) return;
      if (round >= limits.fixRounds)
        throw new Stuck(
          `These checks still fail after ${round} rounds of fixing:\n\n${report.slice(0, 3000)}`,
        );
      git('add', '-A');
      const now = git('write-tree');
      if (now === before)
        throw new Stuck(
          `These checks fail again, and the last session changed nothing:\n\n${report.slice(0, 3000)}`,
        );
      before = now;
      await talk(name, s, `fix-checks-${round + 1}`, ask.fixChecks(name, report));
    }
  }

  /** What a reviewer left behind is kept as a file and does not get into the work. */
  function setAside(name, s) {
    if (!git('status', '--porcelain')) return;
    git('add', '-A');
    const file = join(HOME, `left-by-review-${name}-${s.reviews + 1}.patch`);
    writeFileSync(file, `${git('diff', '--cached', '--binary')}\n`);
    git('reset', '--hard', '--quiet');
    say(`a reviewer changed files. They were put back, and are kept in ${file}`);
  }

  /** Removes the copy of a reviewer. One that something still uses stays, and the log names it. */
  async function removeOld(s, folder) {
    if (!(await copy.remove(folder))) say(`could not remove the copy ${folder}`);
    s.copies = s.copies.filter((f) => f !== folder);
    save();
  }

  /** One reviewer in a copy of its own. Asked once more when the answer leaves something out. */
  async function askOne(name, s, look, known) {
    const title = `review-${s.reviews + 1}${look ? `-${look}` : ''}`;
    // Only the first of several reviewers looks at the earlier problems and at every scenario.
    const complete = !look || look === 'promises';
    const earlier = complete ? known : [];
    const untried = (s.notChecked ?? []).map((n) => `\n- Not checked before this review: ${n}`).join('');
    const asked = look
      ? ask.review(name, look, list(earlier), s.base)
      : ask.reviewRepairs(name, list(earlier), s.base, s.looked);
    const task = asked + untried;
    const { folder, why } = await copy.make(`${name}-${title}`);
    (s.copies ??= []).push(folder);
    save();
    if (why) say(`the copy for ${title} has no packages: ${why.slice(-300)}`);
    try {
      const options = {
        ...{ fresh: true, readOnly: true, schema: ask.reviewSchema, anew: task, cwd: folder },
        shown: `review-${s.reviews + 1}${look ? ', three at the same time' : ''}`,
      };
      let r = await talk(name, s, title, task, options);
      let { worked } = r;
      const missing = [
        ...(look === 'promises' ? untested(name).all : []).filter(
          (full) => !r.data.scenarios.some((x) => x.scenario.includes(full.split(' > ')[1])),
        ),
        ...earlier.filter((p) => !r.data.earlier.some((e) => e.id === p.id)).map((p) => p.id),
      ];
      if (missing.length) {
        say(`${title} leaves out ${missing.length} scenarios or earlier problems, so it is asked again`);
        const more = ask.reviewRest(missing.map((m) => `- ${m}`).join('\n'));
        r = await talk(name, s, `${title}-rest`, more, { ...options, resume: r.sessionId });
        worked += r.worked;
      }
      return { ...r.data, worked };
    } finally {
      await removeOld(s, folder);
    }
  }

  /**
   * The first review of a try is done by several sessions at the same time, each with a part of its own.
   * Later ones look at the repairs only, because everything else was seen before.
   */
  async function review(name, s) {
    const known = s.problems.filter((p) => p.state !== 'fixed');
    const looks = s.reviews ? [''] : Object.keys(ask.looks);
    s.reviewing = true;
    // What one has answered stays when the run ends before the others are done, unless the work changed.
    const of = git('rev-parse', 'HEAD');
    if (s.answers?.of !== of) s.answers = { of, by: {} };
    const { by } = s.answers;
    save();
    const all = await Promise.allSettled(
      looks.map(async (look) => {
        by[look] ??= await askOne(name, s, look, known);
        save();
      }),
    );
    setAside(name, s);
    const failed = all.find((r) => r.status === 'rejected');
    if (failed) throw failed.reason;
    const answers = looks.map((look) => ({ look, ...by[look] }));
    s.reviewing = false;
    s.reviews += 1;
    s.looked = of;
    spend(s, 'reviews', Math.max(...answers.map((a) => a.worked)));
    s.live = answers
      .map((a) => (a.look ? `Review of the ${ask.partOf[a.look]}: ${a.whatIRan}` : a.whatIRan))
      .join('\n\n');
    for (const p of known) {
      const answer = answers[0].earlier.find((e) => e.id === p.id);
      if (answer) p.state = answer.fixed ? 'fixed' : 'open';
    }
    for (const p of answers.flatMap((a) => a.problems)) {
      // Without steps to see it, a problem is only a note.
      const severity = p.howToSeeIt.trim() ? p.severity : 'could';
      s.problems.push({
        ...p,
        severity,
        id: `P${s.problems.length + 1}`,
        review: s.reviews,
        state: 'open',
      });
    }
    delete s.answers;
    const open = s.problems.filter((p) => p.state === 'open');
    const must = open.filter((p) => p.severity === 'must');
    if (must.length) s.serious += 1;
    say(`review ${s.reviews}: ${must.length} must, ${open.length - must.length} smaller`);
    save();
    return { open, must };
  }

  /** The files in which Git could not bring both sides together. The merge stays open for a session. */
  function merge(from, message) {
    try {
      git('merge', '--no-ff', '-m', message, '-m', TRAILER, from);
      return [];
    } catch (error) {
      if (!merging()) throw error;
      return git('diff', '--name-only', '--diff-filter=U').split('\n').filter(Boolean);
    }
  }

  /** Brings the work of the first try back. Returns the files in which it does not fit. */
  function takeBack(name, s) {
    const files = merge(s.kept, `${name}: go on with the saved work`);
    say(
      files.length
        ? `the work kept on ${s.kept} has to be brought together with newer work in: ${files.join(', ')}`
        : `goes on with the work kept on ${s.kept}`,
    );
    return files;
  }

  /** Waits for the turn of this change. Then nobody else changes the result until it is finished. */
  async function myTurn() {
    let newest;
    let failed;
    turn.take().then(
      (commit) => (newest = commit),
      (error) => (failed = error),
    );
    for (let waited = 0; newest === undefined; waited++) {
      if (failed) throw failed;
      if (waited === 20) doing('waits until another change is brought in');
      stopIfAsked();
      await pause(Math.min(50 * (waited + 1), 2000));
    }
    return newest;
  }

  /**
   * Takes in what others finished in the meantime. Returns true when the change fits as it is.
   * Files that Git cannot bring together go to a session, and its work is checked and reviewed again.
   */
  async function bringTogether(name, s, newest) {
    if (!s.join) {
      if (!newest || contains(newest)) return true;
      s.join = { newest };
      save();
    }
    if (!s.join.files) {
      // It can have ended in the middle, so the merge may be there already.
      const there = merging() || contains(s.join.newest);
      s.join.files = there
        ? git('diff', '--name-only', '--diff-filter=U').split('\n').filter(Boolean)
        : merge(s.join.newest, `${name}: take in what was finished in the meantime`);
      // From here on, only what differs from the others is the work of this change.
      s.base = s.join.newest;
      save();
      const { files } = s.join;
      say(
        files.length
          ? `has to be brought together with newer work in: ${files.join(', ')}`
          : 'took in what was finished in the meantime, and Git found no conflict',
      );
    }
    const { files } = s.join;
    if (files.length) {
      // This can take long, and another change that is ready does not have to wait for it.
      turn.give();
      await talk(name, s, 'bring-together', ask.bringTogether(name, files, s.base));
      s.reviewed = false;
      // Seen from the last review, the work of the other change would look like a repair.
      delete s.looked;
    }
    await checksUntilGood(name, name, s);
    commit(`${name}: brought together with newer work`);
    delete s.join;
    save();
    return !files.length;
  }

  /** Reviews and repairs, until a review finds no serious problem. Smaller ones stay on the list. */
  async function reviewUntilGood(name, s) {
    while (!s.reviewed) {
      await checksUntilGood(name, name, s);
      commit(`${name}: ${s.reviews ? `fix after review ${s.reviews}` : 'build'}`);
      const { open, must } = await review(name, s);
      if (!must.length) {
        s.reviewed = true;
        save();
        return;
      }
      if (s.serious >= limits.reviews || worked(s) >= limits.hours * 60 * MINUTE)
        throw new Enough(
          `After ${s.reviews} reviews and ${time(worked(s))} of work, serious problems are still there:\n\n${list(must)}`,
        );
      let prompt = ask.fixProblems(name, list(open), s.serious >= limits.stepBackFrom);
      if (s.serious >= limits.newSessionAfter && !s.renewed) {
        say(`${s.serious} reviews found serious problems, so a new session takes over`);
        const solved = list(s.problems.filter((p) => p.state !== 'open'));
        prompt = ask.takeOver(name, list(open), solved, s.base);
        s.renewed = s.reviews;
        delete s.session;
      }
      await talk(name, s, `fix-review-${s.reviews}`, prompt);
      open.forEach((p) => (p.state = 'worked'));
      save();
    }
  }

  async function build(name) {
    current = name;
    const s = (state.changes[name] ??= {});
    const dir = `openspec/changes/${name}`;
    if (!s.base) {
      commit(`${name}: start`, true);
      Object.assign(s, { base: git('rev-parse', 'HEAD'), reviews: 0, serious: 0 });
      s.started ??= Date.now();
      s.problems ??= [];
    }
    s.status = 'building';
    delete s.ended;
    save();
    if (!existsSync(dir)) {
      // It ended after the archive was committed, so only the word is missing that it is finished.
      if (!git('status', '--porcelain')) return finish(name, s);
      // Or before that. Archiving can be done again, and the work itself was committed.
      git('add', '-A');
      git('reset', '--hard', '--quiet');
    }

    // Stopped in the middle of a review. The work was committed before, so what is left is not part of it.
    if (s.reviewing) setAside(name, s);
    s.reviewing = false;
    for (const folder of s.copies ?? []) await removeOld(s, folder);

    if (s.kept && !s.back) {
      s.back = { conflicts: takeBack(name, s) };
      save();
    }
    if (s.back && !s.back.done) {
      const problems = list(s.problems.filter((p) => p.state !== 'fixed'));
      const { conflicts } = s.back;
      const { why, base } = s;
      await talk(name, s, 'go-on', ask.goOnWithStuck(name, { why, problems, conflicts, base }));
      s.problems.filter((p) => p.state === 'open').forEach((p) => (p.state = 'worked'));
      s.back.done = true;
      save();
    } else if (openTasks(name).left.length) {
      const prompt = ask.implement(name);
      const next = s.session ? `${ask.goOn}\n\nThe task was:\n\n${prompt}` : prompt;
      await talk(name, s, 'build', next);
    }

    if (s.join) await bringTogether(name, s);
    do {
      await reviewUntilGood(name, s);
      if (openTasks(name).owners.length) return waitForOwner(name, s);
    } while (!(await bringTogether(name, s, await myTurn())) || openTasks(name).owners.length);

    const evidence = readOr(`${dir}/evidence.md`);
    const tasks = readFileSync(`${dir}/tasks.md`, 'utf8');
    Object.assign(s, {
      different: section(evidence, 'Different from the plan'),
      decisions: section(evidence, 'Decisions'),
      forYou: [section(evidence, 'Needs the owner'), section(tasks, 'Workflow follow-up')]
        .filter(Boolean)
        .join('\n'),
      summary: section(readFileSync(`${dir}/proposal.md`, 'utf8'), 'What Changes'),
    });
    save();
    await archive(name);
    commit(`${name}: done`);
    finish(name, s);
  }

  /** Everything else is done and reviewed. What the owner adds is checked and reviewed afterward. */
  function waitForOwner(name, s) {
    const dir = `openspec/changes/${name}`;
    const { owners } = openTasks(name);
    const why = `Everything else is built, checked and reviewed. These tasks need you:\n${owners.join('\n')}\n\n${section(readOr(`${dir}/evidence.md`), 'Needs the owner')}\n\nWhen a task is done, write under "Checked live" in evidence.md what you saw, and then tick it in ${resolve(dir, 'tasks.md')}. A build that is running goes on with it by itself. Otherwise, "pnpm autobuild:start" does.`;
    Object.assign(s, { status: 'owner', why, reviewed: false, ended: Date.now() });
    save();
    say(`waits for the owner, after ${s.reviews} reviews: ${owners.join(' ').slice(0, 300)}`);
  }

  function finish(name, s) {
    Object.assign(s, { status: 'done', ended: Date.now() });
    save();
    const small = s.problems.filter((p) => p.state === 'open').length;
    say(
      `finished in ${time(s.ended - s.started)} after ${s.reviews} reviews${small ? `, with ${small} small problems on the list` : ''}`,
    );
  }

  /** Keeps unfinished work on its own branch, and goes back to where the change began. */
  function putAside(name, error) {
    const why = error.message;
    turn.give();
    const s = state.changes[name];
    const kept = `stuck/${name}-${Date.now().toString(36)}`;
    git('switch', '--quiet', '-c', kept);
    commit(`${name}: stuck`, true);
    git('switch', '--quiet', '-C', branch, s.base);
    const { reviews, started, problems, costs, talks, spent } = s;
    // A session that broke gets a second try by itself. After too many reviews, only the owner starts one.
    const tries = error instanceof Enough ? limits.tries : (s.tries ?? 0) + 1;
    state.changes[name] = {
      ...{ status: 'stuck', why, kept, tries, reviews, started, problems, costs, talks, spent },
      ended: Date.now(),
    };
    save();
    say(`STUCK, kept on ${kept}: ${why.slice(0, 300)}`);
  }

  /** After the last change: all checks once more on the result, because archiving changed files too. */
  async function lastLook() {
    current = 'last-look';
    const last = (state.last ??= {});
    if (last.passed === git('rev-parse', 'HEAD^{tree}')) return;
    last.base = git('rev-parse', 'HEAD');
    await checksUntilGood(null, 'last-look', last);
    commit('Repair what the last checks found');
    last.passed = git('rev-parse', 'HEAD^{tree}');
    save();
  }

  return { build, putAside, lastLook, stopIfAsked };
}
