import { Problem } from '../messages/index.js';
import { findOnPath, whyItFailed, run } from '../programs/index.js';

const WHY = 'a build works on a copy made with Git and gives you the result as a branch';

/** A build needs a repository with a commit. This only asks Git and changes nothing. */
export async function needRepository(project: string): Promise<void> {
  const git = findOnPath('git');
  if (git === undefined)
    throw new Problem(
      `Git was not found on this computer, and it is needed because ${WHY}.`,
      'Install Git from https://git-scm.com, and scan again.',
    );
  const answer = await run(git, ['rev-parse', '--verify', '--quiet', 'HEAD'], {
    cwd: project,
    env: { ...process.env, LC_ALL: 'C' },
  });
  if (answer.code === 0) return;
  if (answer.code === 1)
    throw new Problem(
      `The Git repository of ${project} has no commit yet, and one is needed because ${WHY}.`,
      'Make the first commit with your files, and scan again.',
    );
  if (answer.err.includes('not a git repository'))
    throw new Problem(
      `The project in ${project} is not in a Git repository, and one is needed because ${WHY}.`,
      'Run "git init" in that folder, make the first commit with your files, and scan again.',
    );
  throw new Problem(
    `Git cannot read the repository of ${project}: ${whyItFailed(answer).replace(/^fatal: /, '')}`,
    'Run "git status" in that folder. Git says there how to repair it.',
  );
}
