import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { startList, thingsOn } from './packing-list.js';

describe('Things can be removed', () => {
  it('Not needed any more', async (t) => {
    const list = await startList(t);
    for (const name of ['Socks', 'Towel', 'Map']) await list.send('/things', { name });
    await list.send('/packed', { packed: '3' });
    assert.equal((await list.page()).match(/>Remove<\/button>/g).length, 3);

    const page = await (await list.send('/remove', { id: '1' })).text();
    assert.deepEqual(thingsOn(page), [
      { name: 'Towel', packed: false },
      { name: 'Map', packed: true },
    ]);
  });

  it('Removed in another window', async (t) => {
    const list = await startList(t);
    for (const name of ['Socks', 'Towel']) await list.send('/things', { name });
    await list.send('/remove', { id: '2' });
    const answer = await list.send('/remove', { id: '2' });
    assert.equal(answer.status, 200);
    assert.deepEqual(thingsOn(await answer.text()), [{ name: 'Socks', packed: false }]);
  });
});
