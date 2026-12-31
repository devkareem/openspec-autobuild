// Every word and number of the scenes. Most of the program does not exist yet, so the names of the changes
// and all numbers are made up, and the pages say so. add-website takes them from a recorded run later.
import type { Words } from './format.ts';

/** Shown next to the numbers of every step. */
export const EXAMPLE = 'Example numbers, not a result';

/** Shown at each step of a scene without numbers. */
export const MADE_UP = 'A made-up example, not a result';

/** What a step says when the program cannot do yet what it shows, and when it can. */
export const PLANNED = 'Planned. The program cannot do this yet.';
export const BUILT = 'Built. The program can do this today.';

/** The names of the counters. Each step has a number for each. */
export const counters = {
  finished: 'Changes finished',
  reviews: 'Reviews',
  found: 'Problems found',
  repairs: 'Repairs',
} as const;

/** The words in the pictures. */
export const labels = {
  person: 'You',
  project: 'Your project',
  changes: '4 planned changes',
  ready: 'All ready',
  question: 'All questions',
  answers: 'Your answers',
  plan: 'Your plan',
  approved: 'Approved by you',
  recipes: 'add-recipes',
  groceries: 'add-groceries',
  photos: 'add-photos',
  sharing: 'add-sharing',
  copy: 'The copy',
  builder: 'Session',
  types: 'Types',
  tests: 'Tests',
  failed: 'Tests: failed',
  reviewer: 'Reviewer: cannot edit',
  running: 'Running project',
  branch: 'Your branch',
  dashboard: 'Dashboard',
  // The short scenes.
  again: 'Still a problem',
  stuck: 'add-photos: stuck',
  kept: 'add-photos: kept',
  shelf: 'A branch of its own',
  search: 'add-search',
  waitsForPhotos: 'add-sharing: waits',
  secondTry: 'The second try',
  newSession: 'A new session',
  limit: 'Session: limit reached',
  half: 'add-recipes: half done',
  clock: 'Until the limit ends',
  runWaits: 'Dashboard: the run waits',
  sameSession: 'The same session',
  files: 'Your files',
  branches: 'Your branches',
  others: 'Your other projects',
  noAddress: 'No address to push to',
  internet: 'The internet',
  stopped: 'It stopped',
  paused: 'The run is paused',
  told: 'You are told',
  strength: 'How strong it is',
} as const;

/** The words on the buttons of a scene. */
export const controls = {
  back: 'Back',
  next: 'Next',
  replay: 'Replay',
  pause: 'Pause',
  goOn: 'Go on',
  keys: 'With keys, after a click into the scene: ← back, → next, R replay, P pause.',
} as const;

const main: Words = {
  title: 'A whole run, from your plan to your branch',
  steps: [
    {
      id: 'project',
      title: 'Your project',
      text: [
        'You have planned some changes with OpenSpec.',
        'They lie in your project, and nobody has built them yet.',
      ],
      changed: 'This is the start: four changes are planned.',
      shows: [{ capability: 'project-scan', requirement: 'Unfinished changes are listed' }],
      numbers: { finished: 0, reviews: 0, found: 0, repairs: 0 },
    },
    {
      id: 'scan',
      title: 'Scan',
      text: [
        'The program looks at every change that is left.',
        'It says which ones can be built, and what is missing in the others.',
        'It changes nothing.',
      ],
      changed: 'You know that all four changes are ready.',
      shows: [
        { capability: 'project-scan', requirement: 'Readiness is explained' },
        { capability: 'project-scan', requirement: 'A scan changes nothing' },
      ],
      numbers: { finished: 0, reviews: 0, found: 0, repairs: 0 },
    },
    {
      id: 'questions',
      title: 'Questions first',
      text: [
        'All changes are read before the start.',
        'Everything that can be foreseen is asked at once, such as open decisions, accounts and keys.',
        'Each question comes with a recommended answer.',
      ],
      changed: 'Your answers are back, so the run can go on without you.',
      shows: [
        { capability: 'questions-first', requirement: 'All changes are read for questions' },
        { capability: 'questions-first', requirement: 'Each question can be answered fast' },
      ],
      numbers: { finished: 0, reviews: 0, found: 0, repairs: 0 },
    },
    {
      id: 'plan',
      title: 'Your plan',
      text: [
        'The changes line up, and each one comes after those that it needs.',
        'You can move them, and set the checks and the limits.',
        'Nothing starts before you approve the plan.',
      ],
      changed: 'The plan has your mark. Now you can go away.',
      shows: [
        { capability: 'build-plan', requirement: 'Only an approved plan is run' },
        { capability: 'build-plan', requirement: 'Each change has its place and reason' },
        { capability: 'build-plan', requirement: 'The plan belongs to the person' },
      ],
      numbers: { finished: 0, reviews: 0, found: 0, repairs: 0 },
    },
    {
      id: 'copy',
      title: 'A copy to work in',
      text: [
        'The run gets its own copy of the project, outside of your folder.',
        'Your files, your branch and your settings stay as they are.',
      ],
      changed: 'There are two projects now, and the run works only on the copy.',
      shows: [{ capability: 'safe-workspace', requirement: 'The run has its own copy' }],
      numbers: { finished: 0, reviews: 0, found: 0, repairs: 0 },
    },
    {
      id: 'build',
      title: 'Build',
      text: [
        'A session of your coding agent takes the first change into the copy and builds it.',
        'Each change gets a session of its own.',
      ],
      changed: 'The first change is being built. The other three wait for their turn.',
      shows: [{ capability: 'build-loop', requirement: 'Changes are built in order' }],
      numbers: { finished: 0, reviews: 0, found: 0, repairs: 0 },
    },
    {
      id: 'checks',
      title: 'The program checks',
      text: [
        'The session says that it is done, but that does not count, and the program runs every check itself.',
        'One test fails, so its gate stays closed.',
        'The change goes back to the session, together with what the test said.',
      ],
      changed: 'The change needs a repair, and the counter for repairs goes up.',
      shows: [
        { capability: 'build-loop', requirement: 'Failed checks go back' },
        { capability: 'build-loop', requirement: 'The program runs the checks itself' },
      ],
      numbers: { finished: 0, reviews: 0, found: 0, repairs: 1 },
    },
    {
      id: 'review',
      title: 'Somebody else reviews',
      text: [
        'All checks pass now, and another session tries to prove the change wrong.',
        'It did not build the change, it uses the running project, and it cannot reach the files.',
        'It finds a problem and sends it back.',
      ],
      changed: 'One review, one problem found, and one more repair.',
      shows: [
        { capability: 'review-loop', requirement: 'The reviewer did not build it' },
        { capability: 'review-loop', requirement: 'Serious problems are reviewed again' },
        { capability: 'live-testing', requirement: 'Web pages are used in a real browser' },
      ],
      numbers: { finished: 0, reviews: 1, found: 1, repairs: 2 },
    },
    {
      id: 'finished',
      title: 'Finished, with pictures',
      text: [
        'A second review finds nothing serious, so the change is finished.',
        'It moves onto a branch in your project, and its picture appears on the dashboard.',
      ],
      changed: 'The first of four changes is finished.',
      shows: [
        { capability: 'safe-workspace', requirement: 'Results come back as a branch' },
        { capability: 'review-loop', requirement: 'Serious problems are reviewed again' },
        { capability: 'live-testing', requirement: 'Chosen pictures show the result' },
        { capability: 'progress-dashboard', requirement: 'Pictures are on the first screen' },
      ],
      numbers: { finished: 1, reviews: 2, found: 1, repairs: 2 },
    },
    {
      id: 'back',
      title: 'You are back',
      text: [
        'The dashboard shows what is built, what is proven and what needs you.',
        'You look at the branch and merge it when you like it.',
        'The program never pushes or publishes anything.',
      ],
      changed: 'All four changes are on your branch, and one thing is left for you to do.',
      shows: [
        { capability: 'progress-dashboard', requirement: 'The state is clear at a glance' },
        { capability: 'progress-dashboard', requirement: 'What needs the person is in one place' },
        { capability: 'run-report', requirement: 'Claims and proofs are kept apart' },
        { capability: 'safe-workspace', requirement: 'Results come back as a branch' },
        { capability: 'safe-workspace', requirement: 'Nothing leaves the computer' },
      ],
      numbers: { finished: 4, reviews: 7, found: 5, repairs: 9 },
    },
  ],
};

// The three short scenes. What they show is in short.ts.

const stuck: Words = {
  title: 'When a change gets stuck',
  steps: [
    {
      id: 'stuck',
      title: 'It does not get finished',
      text: [
        'Review after review still finds serious problems.',
        'The limit in your plan is reached, so the program stops trying for now.',
      ],
      changed: 'One change is stuck.',
      shows: [
        { capability: 'review-loop', requirement: 'A stuck change does not stop the others' },
      ],
    },
    {
      id: 'shelf',
      title: 'Its work is kept',
      text: [
        'Everything that was built for this change goes onto a shelf, which is a branch of its own.',
        'The copy goes back to the last good state.',
      ],
      changed: 'Nothing is lost, and nothing half done is in the way.',
      shows: [
        { capability: 'review-loop', requirement: 'A stuck change does not stop the others' },
      ],
    },
    {
      id: 'others',
      title: 'The others go on',
      text: [
        'Every change that does not need the stuck one is built.',
        'A change that needs it waits, and says what it waits for.',
      ],
      changed: 'The run goes on without you and without the stuck change.',
      shows: [
        { capability: 'review-loop', requirement: 'A stuck change does not stop the others' },
      ],
    },
    {
      id: 'again',
      title: 'A new session tries again',
      text: [
        'It takes the work from the shelf, with every problem that is known, and goes on from there.',
        'When it works out, the changes that waited are built too.',
        'When it does not, the work stays on the shelf, and you decide.',
      ],
      changed: 'The change gets a second try with fresh eyes.',
      shows: [{ capability: 'review-loop', requirement: 'A second try goes on with the work' }],
    },
  ],
};

const waiting: Words = {
  title: 'When the agent has to wait',
  steps: [
    {
      id: 'limit',
      title: 'The limit is reached',
      text: [
        'Your coding agent may work only so much in a few hours.',
        'The session has used that up in the middle of a change.',
      ],
      changed: 'The session stops, and its work is kept.',
      shows: [{ capability: 'agent-sessions', requirement: 'A usage limit is waited out' }],
    },
    {
      id: 'clock',
      title: 'The run waits',
      text: [
        'This is not a failure, and nobody has to do anything.',
        'The dashboard says that the run waits, and that it goes on by itself.',
      ],
      changed: 'Nothing moves but the clock.',
      shows: [{ capability: 'progress-dashboard', requirement: 'The state is clear at a glance' }],
    },
    {
      id: 'on',
      title: 'The same session goes on',
      text: [
        'When the limit ends, the program continues the session that was stopped.',
        'It still knows what it was doing.',
      ],
      changed: 'The run goes on where it was.',
      shows: [{ capability: 'agent-sessions', requirement: 'A usage limit is waited out' }],
    },
  ],
};

const outside: Words = {
  title: 'What stays outside',
  steps: [
    {
      id: 'inside',
      title: 'Inside and outside',
      text: [
        'The session works inside of the wall, in its own copy.',
        'Your files, your branches and the containers of your other projects stand outside.',
      ],
      changed: 'You can see what the run may touch, and what it may not.',
      shows: [{ capability: 'safe-workspace', requirement: 'The run has its own copy' }],
    },
    {
      id: 'push',
      title: 'A push ends at the wall',
      text: [
        'A session tries to send its work to the internet.',
        'That fails, because the copy has no address to push to.',
        'You find the try in the record.',
      ],
      changed: 'Nothing has left your computer.',
      shows: [{ capability: 'safe-workspace', requirement: 'Nothing leaves the computer' }],
    },
    {
      id: 'down',
      title: 'Something outside goes down',
      text: [
        'While a session works, the program watches the containers of your other projects.',
        'One of them stops, so the run pauses.',
        'You read which one it was, when it stopped, and what the session did last.',
      ],
      changed: 'The run stands still until you have looked at it.',
      shows: [{ capability: 'safe-workspace', requirement: 'Damage to others is noticed' }],
    },
    {
      id: 'level',
      title: 'How strong the wall is',
      text: [
        'That depends on your computer and on your agent.',
        'Before the start, you see what the protection prevents and what it does not.',
        'Without a sandbox, the run starts only after a yes of its own.',
      ],
      changed: 'You decide, and you know what you decide.',
      shows: [
        { capability: 'safe-workspace', requirement: 'The protection level is shown and chosen' },
      ],
    },
  ],
};

export const words = { main, stuck, waiting, outside };
