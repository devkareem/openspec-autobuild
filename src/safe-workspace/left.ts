// Containers go on when the command has ended that started them, because they belong to Docker and not to it. So the
// person is told which ones are new. Nothing here ends one, because it can also be from somebody else.
import { isInside } from './copy.js';
import { Docker } from './docker.js';

/**
 * Notes which containers run now. Each call of the answer then names those that run since the last look, apart from
 * those that Docker Compose has from another folder. Without an answer of Docker nobody can tell, and it is not asked
 * again.
 */
export async function watchContainers(
  folder: string,
  env: NodeJS.ProcessEnv,
): Promise<() => Promise<string[]>> {
  const docker = new Docker(env);
  let known = await docker.all();
  return async () => {
    const before = known;
    if (!before) return [];
    known = await docker.all();
    const fresh = [...(known?.keys() ?? [])].filter((id) => !before.has(id));
    return (await docker.about(fresh))
      .filter((one) => one.isUp && (one.folder === undefined || isInside(folder, one.folder)))
      .map(({ name }) => name);
  };
}
