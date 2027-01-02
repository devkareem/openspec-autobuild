import { join } from 'node:path';
import { expect, it } from 'vitest';
import { container, dockerStandIn } from '../../test/docker.js';
import { newFolder } from '../../test/helpers.js';
import { watchContainers } from './index.js';

it('names the containers that run since the last look, and none of another folder', async () => {
  const folder = newFolder('copy');
  const now = Date.now();
  const before = container('shop-db', now);
  const { set, env } = dockerStandIn([before]);
  const left = await watchContainers(folder, env);
  expect(await left()).toEqual([]);
  const own = container('copy-db-1', now, { folder: join(folder, 'deploy') });
  const plain = container('made-up', now);
  const over = container('over', now, { state: 'exited' });
  set([before, own, plain, over, container('other-db-1', now, { folder: newFolder('other') })]);
  expect(await left()).toEqual(['copy-db-1', 'made-up']);
  // Each is named once, behind the command after which it was new.
  expect(await left()).toEqual([]);
});

it('says nothing when Docker is not there or gives no answer, and does not wait for it again', async () => {
  const { set, env, asked } = dockerStandIn(null);
  const left = await watchContainers(newFolder(), env);
  set([container('shop-db', Date.now())]);
  expect(await left()).toEqual([]);
  expect(asked()).toHaveLength(1);
  const without = await watchContainers(newFolder(), { PATH: newFolder() });
  expect(await without()).toEqual([]);
});
