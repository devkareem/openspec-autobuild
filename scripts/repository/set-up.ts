// Shows the settings of the repository on GitHub, and changes one only after a yes: pnpm github
//
// It uses GitHub's own command "gh" with the sign-in that the owner made there. Only the full word
// "yes" counts as a yes. Everything can be started again at any time, because it compares first.
import { createInterface } from 'node:readline';
import { pathToFileURL } from 'node:url';
import { oneLine, Problem } from '../../src/messages/index.ts';
import { addressesOf, isGitHub, isSame, whereIs } from './address.ts';
import { lookForNames } from './forms.ts';
import { GitHub, isTree, reasonOf, textOf, treeOf, type Json, type Tree } from './gh.ts';
import { commitOf, git, GitProblem, MAIN, topOf, withoutSignIn } from './git.ts';
import { asLine, commitsOf, peopleOf } from './history.ts';
import { FIRST_PUSH, hookState, turnOn } from './hook.ts';
import { readNames } from './private-things.ts';
import { explain, judge, nextFor, plural, summary, wereFound } from './judge.ts';
import {
  compare,
  FILE,
  isPrivate,
  ONLY_PUBLIC,
  put,
  readPart,
  readSettings,
  saveSettings,
  writePart,
  type Difference,
  type Part,
  type Place,
  type Present,
} from './settings.ts';

const say = (text = '') => {
  console.log(text);
};

/** Asks one line after another. When nobody is there to answer, every answer is empty. */
class Person {
  readonly #lines = createInterface({ input: process.stdin })[Symbol.asyncIterator]();

  async answer(question: string): Promise<string> {
    process.stdout.write(`${question} `);
    const line = await this.#lines.next();
    if (line.done || !process.stdin.isTTY) say();
    return line.done ? '' : line.value.trim().toLowerCase();
  }

  /** Only the whole word counts. An Enter too much, or a "y" from a script, is not a yes. */
  async yes(question: string): Promise<boolean> {
    return (await this.answer(`${question} Type "yes" to do it:`)) === 'yes';
  }

  close = () => {
    process.stdin.destroy();
  };
}

const show = (value: Json | undefined) =>
  value === undefined || value === null || value === ''
    ? 'nothing'
    : oneLine(typeof value === 'string' ? value : JSON.stringify(value));

/** One line for each setting, also for those inside of others. */
const linesOf = (value: Json | undefined, name = ''): string[] =>
  isTree(value) && Object.keys(value).length
    ? Object.entries(value).flatMap(([key, one]) => linesOf(one, name ? `${name}.${key}` : key))
    : [`${name}: ${show(value)}`];

/** A single value behind the text, and a whole rule below it. */
const block = (text: string, value: Json | undefined) =>
  isTree(value)
    ? [text, ...linesOf(value).map((line) => `      ${line}`)].join('\n')
    : `${text} ${show(value)}`;

const nameOf = ({ part, path }: Pick<Difference, 'part' | 'path'>) =>
  path[0] === part ? part : [part, ...path].join('.');

/** Each part as an object, also the topics, which are a list in the file. */
const wantedOf = (settings: Tree, part: Part): Tree =>
  part === 'topics' ? { topics: settings.topics ?? [] } : treeOf(settings[part]);

const originOf = (top: string) => addressesOf(top, 'origin', 'reads')[0] ?? '';

/** Where a push to "origin" really goes. The settings of Git can send it to another address. */
const targetOf = (top: string) => addressesOf(top, 'origin', 'pushes').join(' and ');

/** The same repository can have several addresses, such as one for the web and one for SSH. */
const areSame = async (top: string, one: string, other: string) =>
  isSame(await whereIs(top, one), await whereIs(top, other));

async function checkTarget(top: string, address: string): Promise<void> {
  const target = targetOf(top);
  if (await areSame(top, target, address)) return;
  throw new Problem(
    `Nothing was pushed, because Git would send it to ${oneLine(withoutSignIn(target))}, and not to ${address}.`,
    'Look for "pushurl" and "pushInsteadOf" in: git config --show-origin --get-regexp "url|remote". Then start this script again.',
  );
}

const PARTS: Part[] = ['repository', 'topics', 'actions', 'workflows', 'security'];

const WEAKER = [
  'Until then, only the hook of this project refuses a push to the main branch. That is weaker:',
  '  - It counts only on a computer where it was turned on.',
  '  - "git push --no-verify" passes by it.',
  '  - The website lets you merge a change with a failed check. Look at all three systems first.',
].join('\n');

const FREE = `
The push starts the checks on GitHub. In a private repository they use the free amount of your account.
If the account has a way to pay, GitHub charges for more. To rule that out, set a budget of 0 dollars
for Actions that stops usage, at https://github.com/settings/billing, under "Budgets and alerts".
`;

const BY_HAND =
  'This script never makes it public. You can do that on its website, under Settings.';

/** The file asks for something else than private, which only the owner does, by hand. */
const isWish = ({ part, path, file }: Difference) =>
  part === 'repository' && path[0] === 'visibility' && file !== 'private';

/** GitHub says nothing about the rest while its Actions are off. They are set with the first one. */
const unsaid = (settings: Tree, differences: readonly Difference[]): string[] => {
  const off = differences.some(
    ({ part, path, github }) => part === 'actions' && path[0] === 'enabled' && github === false,
  );
  return off ? Object.keys(treeOf(settings.actions)).filter((key) => key !== 'enabled') : [];
};

class SetUp {
  readonly #top: string;
  readonly #person: Person;
  readonly #gh: GitHub;
  #settings: Tree;
  #changes = 0;

  constructor(top: string, person: Person) {
    this.#top = top;
    this.#person = person;
    this.#settings = readSettings(top);
    this.#gh = new GitHub(top);
  }

  async start(): Promise<void> {
    const account = treeOf(await this.#gh.read('who is signed in', 'user'));
    const login = textOf(account.login);
    const origin = originOf(this.#top);
    const known = origin ? await whereIs(this.#top, origin) : undefined;
    const belongs = known !== undefined && isGitHub(known);
    const [owner = '', name = ''] = belongs
      ? known.path.split('/')
      : [login, textOf(this.#settings.name)];
    say(`Signed in to GitHub as: ${oneLine(login)}`);

    const reply = await this.#gh.ask(`repos/${owner}/${name}`);
    if (reply.status >= 300 && reply.status !== 404)
      throw new Problem(
        `GitHub did not show the repository ${owner}/${name}: ${reasonOf(reply)}`,
        'Start this script again later.',
      );
    // Everything below is about this one repository. So another "origin" stops here, before any question.
    if (origin && !belongs) {
      const address = textOf(treeOf(reply.body).clone_url);
      if (reply.status === 404 || !(await areSame(this.#top, origin, address)))
        throw new Problem(
          `The remote "origin" of this copy is ${oneLine(withoutSignIn(origin))}, and not ${owner}/${name} on GitHub.`,
          'Give it another name, with: git remote rename origin old. Then start this script again.',
        );
    }
    let place: Place | undefined;
    if (reply.status === 404) {
      if (belongs)
        throw new Problem(
          `This copy belongs to ${owner}/${name}, and the account ${login} cannot see that repository on GitHub.`,
          'Sign in with the right account, with: gh auth login. Or, if the repository is gone, run: git remote remove origin. Then start this script again.',
        );
      place = await this.#make(login, name);
    } else {
      place = placeOf(reply.body, owner, name);
      say(
        `Repository:             ${place.owner}/${place.name}, ${isPrivate(place) ? 'private' : 'PUBLIC, everybody can see it'}`,
      );
      if (treeOf(place.about.permissions).admin === false)
        throw new Problem(
          `The account ${login} may not change the settings of ${place.owner}/${place.name}.`,
          'Sign in with an account that may, with: gh auth login. Then start this script again.',
        );
    }
    if (!place) {
      say('Nothing was made, and nothing was changed.');
      return;
    }
    let isThere = await this.#mainIsThere(place);
    if (reply.status !== 404) await this.#compareAll(place, isThere);
    await this.#hook();
    const late = !isThere;
    if (late) isThere = await this.#firstPush(place, account);
    if (late || reply.status === 404) await this.#rule(place, isThere);
    say(this.#changes ? '\nDone.' : '\nNothing was changed.');
  }

  /** A new repository. It is private, whatever the file says. */
  async #make(login: string, name: string): Promise<Place | undefined> {
    say(`Repository:             ${login}/${name}, which does not exist yet`);
    say(`\nThis script would make it, private, with these settings from ${FILE}:`);
    for (const part of PARTS.filter((one) => one !== 'security'))
      for (const [key, value] of Object.entries(wantedOf(this.#settings, part)))
        if (key !== 'visibility') say(`  ${nameOf({ part, path: [key] })}: ${show(value)}`);
    const { visibility } = wantedOf(this.#settings, 'repository');
    if (visibility !== 'private')
      say(`\nThe file says "${show(visibility)}". It is made private all the same. ${BY_HAND}`);
    say(`\nThese come later. ${ONLY_PUBLIC}`);
    for (const [key, value] of Object.entries(wantedOf(this.#settings, 'security')))
      say(`  ${nameOf({ part: 'security', path: [key] })}: ${show(value)}`);
    say(
      '\nThe rule for the main branch comes after the first push. You are asked again for both.\n',
    );
    if (
      !(await this.#person.yes(`Make the private repository ${login}/${name} with these settings?`))
    )
      return;

    const options = put(wantedOf(this.#settings, 'repository'), ['visibility'], undefined);
    const made = await this.#gh.change('the list of your repositories', 'user/repos', 'POST', {
      name,
      ...options,
      private: true,
    });
    this.#changes++;
    const place = placeOf(made, login, name);
    if (!isPrivate(place))
      throw new Problem(
        `GitHub made ${place.owner}/${place.name} public, although this script asked for a private one.`,
        'Make it private on its website, under Settings. Nothing was pushed to it.',
      );
    say(`Made: ${place.owner}/${place.name}, private.`);
    // The yes was for all of these settings. A new repository begins with those of GitHub.
    for (const part of PARTS) {
      const present = await readPart(this.#gh, place, part, this.#settings);
      const differences = this.#compare(part, present).filter((one) => !isWish(one));
      await this.#apply(place, part, differences, present);
    }
    return place;
  }

  async #mainIsThere(place: Place): Promise<boolean> {
    const reply = await this.#gh.ask(`repos/${place.owner}/${place.name}/branches/${MAIN}`);
    if (reply.status === 200) return true;
    if (reply.status === 404) return false;
    throw new Problem(
      `GitHub did not show the main branch: ${reasonOf(reply)}`,
      'Start this script again later.',
    );
  }

  /** What differs in one part. What GitHub does not offer here is said and left out. */
  async #differences(place: Place, part: Part): Promise<Difference[]> {
    return this.#compare(part, await readPart(this.#gh, place, part, this.#settings));
  }

  #compare(part: Part, present: Present): Difference[] {
    if ('not' in present) {
      if (part === 'main_branch') this.#noRule(present.not);
      return [];
    }
    const missing = part === 'main_branch' && !Object.keys(present.has).length;
    const all = compare(part, wantedOf(this.#settings, part), missing ? undefined : present.has);
    return part === 'actions' ? all.filter(({ github }) => github !== undefined) : all;
  }

  async #compareAll(place: Place, isThere: boolean): Promise<void> {
    const parts: Part[] = isThere ? [...PARTS, 'main_branch'] : PARTS;
    const all = (await Promise.all(parts.map((part) => this.#differences(place, part)))).flat();
    // Only the owner makes a repository public, on the website.
    const wish = all.find(isWish);
    const differences = all.filter((one) => one !== wish);
    if (isPrivate(place)) say(`\nNot compared: security. ${ONLY_PUBLIC}`);
    if (wish)
      say(`\nThe file says "${show(wish.file)}", and the repository is private. ${BY_HAND}`);
    if (!differences.length) {
      say(`\nThe settings on GitHub are the same as in ${FILE}.`);
      if (isThere) this.#privateRule(place);
      return;
    }
    say(
      `\n${differences.length === 1 ? 'One setting is' : `${differences.length} settings are`} different:`,
    );
    for (const one of differences) {
      say(`  ${nameOf(one)}`);
      say(block('    in the file:', one.file));
      say(block('    on GitHub:  ', one.github));
    }
    const silent = unsaid(this.#settings, differences).map((key) => `actions.${key}`);
    if (silent.length)
      say(
        `\nWhile GitHub Actions is off, GitHub does not say what it has for ${silent.join(', ')}. The file counts for them when it is turned on.`,
      );
    if (differences.some(({ path, github }) => path[0] === 'visibility' && github === 'public'))
      say('\nIf you make it private again, GitHub deletes its stars and watchers for good.');
    say(
      '\nWhich one counts? Type "file" to change GitHub, "github" to change the file, or only Enter to leave both.',
    );
    const chosen: Difference[] = [];
    const kept: Difference[] = [];
    for (const one of differences) {
      const answer = await this.#person.answer(`  ${nameOf(one)}:`);
      if (answer === 'file') chosen.push(one);
      else if (answer === 'github' && one.github === undefined && one.part !== 'main_branch')
        say('    The file keeps it, because GitHub does not say what it has.');
      else if (answer === 'github' && one.path.length) kept.push(one);
      else if (answer === 'github')
        say(
          '    The file keeps it. To do without this rule, write "disabled" as its enforcement there.',
        );
    }
    for (const part of [...PARTS, 'main_branch' as const])
      await this.#apply(
        place,
        part,
        chosen.filter((one) => one.part === part),
      );
    this.#keep(kept);
    if (isThere) this.#privateRule(place);
  }

  /**
   * Changes GitHub to what the file says, for the chosen settings of one part. After a question it
   * looks again, because somebody can have changed the rest of the part in the meantime.
   */
  async #apply(
    place: Place,
    part: Part,
    chosen: readonly Difference[],
    known?: Present,
  ): Promise<void> {
    if (!chosen.length) return;
    const present = known ?? (await readPart(this.#gh, place, part, this.#settings));
    if ('not' in present) {
      this.#notOffered(part, present.not);
      return;
    }
    let wanted = present.has;
    for (const { path, file } of chosen)
      wanted = path.length ? put(wanted, path, file) : treeOf(file);
    const changed = chosen.map(({ path }) => path[0] ?? '');
    const refusal = await writePart(
      this.#gh,
      place,
      part,
      wanted,
      changed,
      wantedOf(this.#settings, part),
    );
    if (refusal) {
      this.#notOffered(part, refusal.not);
      return;
    }
    this.#changes++;
    for (const one of chosen) say(`Changed on GitHub: ${nameOf(one)}`);
  }

  #notOffered(part: Part, reason: string): void {
    if (part === 'main_branch') this.#noRule(reason);
    else say(`Not changed: ${part}. ${oneLine(reason)}`);
  }

  /** Changes the file to what GitHub has. */
  #keep(kept: readonly Difference[]): void {
    if (!kept.length) return;
    // Somebody can have changed the file while the questions were open, and that stays.
    this.#settings = readSettings(this.#top);
    for (const { part, path, file, github } of kept) {
      const place = part === 'topics' ? ['topics'] : [part, ...path];
      // GitHub has no value for an empty text.
      const value = github === null && typeof file === 'string' ? '' : github;
      this.#settings = put(this.#settings, place, value);
    }
    saveSettings(this.#top, this.#settings);
    this.#changes++;
    for (const one of kept) say(`Changed in the file: ${nameOf(one)}`);
    say(`Commit ${FILE} with your next proposed change.`);
  }

  async #hook(): Promise<void> {
    const state = hookState(this.#top);
    if (state === 'on') return;
    if (state !== 'off') {
      say(`\n${oneLine(state.message)}\n${oneLine(state.next)}`);
      return;
    }
    say('\nThe search for private things before each push is not turned on in this copy.');
    say(
      'Turning it on makes the file pre-push in the hooks of this repository, for all its working folders.',
    );
    if (!(await this.#person.yes('Turn it on?'))) return;
    turnOn(this.#top);
    this.#changes++;
    say('Turned on.');
  }

  /** Shows what others will see, and sends the main branch after a yes. Says if it is there then. */
  async #firstPush(place: Place, account: Tree): Promise<boolean> {
    const top = this.#top;
    const commit = commitOf(top, `refs/heads/${MAIN}`);
    say(`\n${place.owner}/${place.name} has no ${MAIN} branch yet. This is the first push.`);
    if (!commit) {
      say(`There is no branch ${MAIN} here either, so nothing can be pushed.`);
      return false;
    }
    const address = textOf(place.about.clone_url);
    const origin = originOf(top);
    if (origin) await checkTarget(top, address);
    const target = origin ? targetOf(top) : address;
    const names = readNames(top);
    const verdict = judge(top, [{ name: `refs/heads/${MAIN}`, id: commit }], names);
    if (verdict.findings.length)
      throw new LongProblem(
        `Nothing was pushed, because ${wereFound(verdict.findings)}`,
        `Go to the branch ${MAIN}. ${nextFor(verdict.findings).join(' ')}`,
      );
    say(summary(verdict));

    const people = peopleOf(commitsOf(top, [commit]));
    say(
      `\n${plural(verdict.commits, 'commit')} will show these names and mail addresses to everybody who can see the repository:`,
    );
    for (const person of people)
      say(
        `  ${oneLine(asLine(person))}, ${person.commits} of them${lookForNames(asLine(person), names).length ? '. THIS IS ON YOUR LIST OF PRIVATE NAMES' : ''}`,
      );
    say('To show the address that GitHub gives out for this in your next commits, run:');
    say(
      `  git config user.email "${textOf(account.id)}+${textOf(account.login)}@users.noreply.github.com"`,
    );
    say(
      'Commits that exist keep their address. If that matters, say no here, set another one, and make one new commit out of all, with: pnpm one-commit "Start"',
    );
    say(isPrivate(place) ? FREE : '');
    if (
      !(await this.#person.yes(
        `Send ${plural(verdict.commits, 'commit')} of ${MAIN} to ${oneLine(withoutSignIn(target))}${origin ? '' : ', and add it as the remote "origin"'}? It is a ${isPrivate(place) ? 'private repository.' : 'PUBLIC repository. Everybody can see it, and this cannot be undone.'}`,
      ))
    ) {
      say('Nothing was pushed.');
      return false;
    }
    await this.#isStill(place);
    if (!origin) await this.#addOrigin(address);
    this.#changes++;
    this.#send(commit);
    say(`Pushed: ${MAIN} is at ${oneLine(withoutSignIn(target))} now.`);
    if (commitOf(top, `refs/heads/${MAIN}`) !== commit)
      say(
        `${MAIN} went on here while you answered. The later commits were not searched, and were not sent.`,
      );
    return true;
  }

  /** Makes the remote. Nothing here removes one, because it could be that of somebody else by now. */
  async #addOrigin(address: string): Promise<void> {
    if (originOf(this.#top))
      throw new Problem(
        'Nothing was pushed, because a remote "origin" was made here in the meantime.',
        'See where it goes, with: git remote -v. Then start this script again. It compares first, so it goes on where it stopped.',
      );
    git(this.#top, ['remote', 'add', 'origin', address]);
    this.#changes++;
    await checkTarget(this.#top, address);
  }

  /** The yes was for what the question said. Somebody can have changed it on the website since then. */
  async #isStill(place: Place): Promise<void> {
    const now = await this.#gh.read('the repository', `repos/${place.owner}/${place.name}`);
    if (isPrivate({ ...place, about: treeOf(now) }) !== isPrivate(place))
      throw new Problem(
        `Nothing was pushed, because ${place.owner}/${place.name} was made ${isPrivate(place) ? 'public' : 'private'} in the meantime.`,
        'Look at it on GitHub, and start this script again.',
      );
  }

  /** Sends exactly the commit that was searched, shown and agreed to, also if the branch went on. */
  #send(commit: string): void {
    try {
      git(
        this.#top,
        [
          // The sign-in of gh, for this one push only. No setting of Git changes.
          ...['-c', 'credential.https://github.com.helper='],
          ...['-c', 'credential.https://github.com.helper=!gh auth git-credential'],
          ...['push', '--quiet', 'origin', `${commit}:refs/heads/${MAIN}`],
        ],
        { env: { [FIRST_PUSH]: commit } },
      );
    } catch (error) {
      if (!(error instanceof GitProblem)) throw error;
      const said = error.said
        .split('\n')
        .filter((line) => line.trim())
        .map((line) => `  ${oneLine(withoutSignIn(line.trimEnd()))}`);
      throw new LongProblem(
        `Git could not send ${MAIN}. It says:\n${said.join('\n')}`,
        'What was made before stays. Repair the reason, and start this script again. It goes on with the first push.',
      );
    }
    // Only what "git pull" and "git status" compare with. The push itself is done.
    git(this.#top, ['branch', '--quiet', `--set-upstream-to=origin/${MAIN}`, MAIN], {
      allow: [1, 128],
    });
  }

  /** The rule for the main branch, when it was not compared with the other settings. */
  async #rule(place: Place, isThere: boolean): Promise<void> {
    if (!isThere) {
      say(
        `\nThe rule for the main branch comes after the first push. Start this script again for it.`,
      );
      return;
    }
    const differences = await this.#differences(place, 'main_branch');
    if (differences.length) {
      say(`\nThe rule for the main branch is not there yet. It would be:`);
      for (const line of linesOf(wantedOf(this.#settings, 'main_branch'))) say(`  ${line}`);
      if (await this.#person.yes('Make this rule?'))
        await this.#apply(place, 'main_branch', differences);
    }
    this.#privateRule(place);
  }

  #ruleSaid = false;

  #noRule(reason: string): void {
    if (this.#ruleSaid) return;
    this.#ruleSaid = true;
    say(`\nGitHub does not protect the main branch here. It says: ${oneLine(reason)}`);
    say(WEAKER);
    this.#hookIsOff();
  }

  /** GitHub may take a rule for a private repository and not follow it. So this is not a promise. */
  #privateRule(place: Place): void {
    if (this.#ruleSaid || !isPrivate(place)) return;
    this.#ruleSaid = true;
    say(
      '\nGitHub follows a rule for the main branch of a private repository only with a paid plan, such as GitHub Pro. This script cannot see your plan.',
    );
    say(WEAKER);
    this.#hookIsOff();
  }

  #hookIsOff(): void {
    if (hookState(this.#top) !== 'on')
      say('  - In this copy it is not turned on. Turn it on with: pnpm hook:on');
  }
}

/** A problem with a list or with the words of Git. Each of its lines is safe to show already. */
class LongProblem extends Problem {}

function placeOf(body: Json, owner: string, name: string): Place {
  if (!isTree(body) || typeof body.full_name !== 'string')
    throw new Problem(
      `GitHub gave an answer about ${owner}/${name} that this script cannot read.`,
      'Try again later. If it stays, update gh.',
    );
  const [realOwner = owner, realName = name] = body.full_name.split('/');
  return { owner: realOwner, name: realName, about: body };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const person = new Person();
  try {
    await new SetUp(topOf(process.cwd()), person).start();
  } catch (error) {
    if (error instanceof LongProblem) {
      console.error(`${error.message}\nNext: ${error.next}`);
      process.exitCode = 1;
    } else explain(error);
  } finally {
    person.close();
  }
}
