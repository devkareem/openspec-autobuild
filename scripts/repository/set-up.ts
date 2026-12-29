// Shows the settings of the repository on GitHub, and changes one only after a yes: pnpm github
//
// It uses GitHub's own command "gh" with the sign-in that the owner made there. Only the full word
// "yes" counts as a yes. Everything can be started again at any time, because it compares first.
import { createInterface } from 'node:readline';
import { pathToFileURL } from 'node:url';
import { oneLine, Problem } from '../../src/messages/index.ts';
import { GitHub, isTree, reasonOf, textOf, treeOf, type Json, type Tree } from './gh.ts';
import { commitOf, git, MAIN, topOf, withoutSignIn } from './git.ts';
import { asLine, commitsOf, peopleOf } from './history.ts';
import { FIRST_PUSH, HOOKS, isOn, turnOn } from './hook.ts';
import { readNames } from './private-things.ts';
import {
  explain,
  listOf,
  peopleOnList,
  plural,
  privateThings,
  searchHistory,
  summary,
  WHAT_TO_DO,
} from './search.ts';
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

/** The account and the name in an address of GitHub, in one of the forms that Git takes. */
const ofGitHub = (address: string) =>
  /^(?:https:\/\/(?:[^/@]+@)?github\.com\/|(?:ssh:\/\/)?git@github\.com[:/])([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/i.exec(
    address,
  );

const originOf = (top: string) =>
  git(top, ['config', '--get', 'remote.origin.url'], { allow: [1] });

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
    const [, owner = login, name = textOf(this.#settings.name)] = ofGitHub(origin) ?? [];
    say(`Signed in to GitHub as: ${oneLine(login)}`);

    const reply = await this.#gh.ask(`repos/${owner}/${name}`);
    if (reply.status >= 300 && reply.status !== 404)
      throw new Problem(
        `GitHub did not show the repository ${owner}/${name}: ${reasonOf(reply)}`,
        'Start this script again later.',
      );
    let place: Place | undefined;
    if (reply.status === 404) {
      if (ofGitHub(origin))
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
    for (const part of PARTS) await this.#apply(place, part, await this.#differences(place, part));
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
    const present = await readPart(this.#gh, place, part, this.#settings);
    if ('not' in present) {
      if (part === 'main_branch') this.#noRule(present.not);
      return [];
    }
    const missing = part === 'main_branch' && !Object.keys(present.has).length;
    return compare(part, wantedOf(this.#settings, part), missing ? undefined : present.has);
  }

  async #compareAll(place: Place, isThere: boolean): Promise<void> {
    const parts: Part[] = isThere ? [...PARTS, 'main_branch'] : PARTS;
    const all = (await Promise.all(parts.map((part) => this.#differences(place, part)))).flat();
    // Only the owner makes a repository public, on the website.
    const wish = all.find(
      ({ part, path, file }) =>
        part === 'repository' && path[0] === 'visibility' && file !== 'private',
    );
    const differences = all.filter((one) => one !== wish);
    if (isPrivate(place)) say(`\nNot compared: security. ${ONLY_PUBLIC}`);
    if (wish)
      say(
        `\nThe file says "${show(wish.file)}", and the repository is private. This script never makes it public. You can do that on its website, under Settings.`,
      );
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

  /** Changes GitHub to what the file says, for the chosen settings of one part. */
  async #apply(place: Place, part: Part, chosen: readonly Difference[]): Promise<void> {
    if (!chosen.length) return;
    const present = await readPart(this.#gh, place, part, this.#settings);
    if ('not' in present) {
      this.#notOffered(part, present.not);
      return;
    }
    let wanted = present.has;
    for (const { path, file } of chosen)
      wanted = path.length ? put(wanted, path, file) : treeOf(file);
    const changed = chosen.map(({ path }) => path[0] ?? '');
    const refusal = await writePart(this.#gh, place, part, wanted, changed);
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
    for (const { part, path, github } of kept) {
      const place = part === 'topics' ? ['topics'] : [part, ...path];
      this.#settings = put(this.#settings, place, github);
    }
    saveSettings(this.#top, this.#settings);
    this.#changes++;
    for (const one of kept) say(`Changed in the file: ${nameOf(one)}`);
    say(`Commit ${FILE} with your next proposed change.`);
  }

  async #hook(): Promise<void> {
    if (isOn(this.#top)) return;
    say('\nThe search for private things before each push is not turned on in this copy.');
    say(
      `Turning it on sets core.hooksPath to ${HOOKS} in the Git settings of this repository, also for its other working folders.`,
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
    if (
      origin &&
      origin !== address &&
      ofGitHub(origin)?.slice(1).join('/').toLowerCase() !==
        `${place.owner}/${place.name}`.toLowerCase()
    )
      throw new Problem(
        `The remote "origin" of this copy is ${oneLine(withoutSignIn(origin))}, and not ${address}.`,
        'Give it another name, with: git remote rename origin old. Then start this script again.',
      );
    const names = readNames(top);
    const result = searchHistory(top, [commit], names);
    if (result.findings.length)
      throw new FoundPrivate(
        `Nothing was pushed, because ${privateThings(result.findings)}:\n${listOf(result.findings)}`,
      );
    say(summary(result));

    const people = peopleOf(commitsOf(top, [commit]));
    const listed = new Set(peopleOnList(people, names));
    say(
      `\n${plural(result.commits, 'commit')} will show these names and mail addresses to everybody who can see the repository:`,
    );
    for (const person of people)
      say(
        `  ${oneLine(asLine(person))}, ${person.commits} of them${listed.has(person) ? '. THIS IS ON YOUR LIST OF PRIVATE NAMES' : ''}`,
      );
    say('To show the address that GitHub gives out for this in your next commits, run:');
    say(
      `  git config user.email "${textOf(account.id)}+${textOf(account.login)}@users.noreply.github.com"`,
    );
    say(
      'Commits that exist keep their address. If that matters, say no here, and start with a new history.',
    );
    say(FREE);
    if (
      !(await this.#person.yes(
        `Send ${plural(result.commits, 'commit')} of ${MAIN} to ${address}${origin ? '' : ', and add it as the remote "origin"'}?`,
      ))
    ) {
      say('Nothing was pushed.');
      return false;
    }
    if (!origin) git(top, ['remote', 'add', 'origin', address]);
    this.#changes++;
    this.#send(commit);
    say(`Pushed: ${MAIN} is at ${address} now.`);
    return true;
  }

  #send(commit: string): void {
    try {
      git(
        this.#top,
        [
          // The sign-in of gh, for this one push only. No setting of Git changes.
          ...['-c', 'credential.https://github.com.helper='],
          ...['-c', 'credential.https://github.com.helper=!gh auth git-credential'],
          ...['push', '--quiet', '--set-upstream', 'origin'],
          `refs/heads/${MAIN}:refs/heads/${MAIN}`,
        ],
        { env: { [FIRST_PUSH]: commit } },
      );
    } catch (error) {
      if (!(error instanceof Problem)) throw error;
      throw new Problem(
        error.message,
        'What was made before stays. Repair the reason, and start this script again. It goes on with the first push.',
      );
    }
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
    if (!isOn(this.#top))
      say('  - In this copy it is not turned on. Turn it on with: pnpm hook:on');
  }
}

/** Private things in the history. The list of them has several lines, so it is no simple problem. */
class FoundPrivate extends Problem {
  constructor(list: string) {
    super(list, WHAT_TO_DO);
  }
}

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
    if (error instanceof FoundPrivate) {
      console.error(`${error.message}\nNext: ${error.next}`);
      process.exitCode = 1;
    } else explain(error);
  } finally {
    person.close();
  }
}
