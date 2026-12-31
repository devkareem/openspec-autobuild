import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { startList } from './packing-list.js';

describe('The page says how much is packed', () => {
  it('Some are packed', async (t) => {
    const list = await startList(t);
    for (const name of ['Socks', 'Towel', 'Map']) await list.send('/things', { name });
    await list.send('/packed', { packed: '2' });
    assert.match(await list.page(), /1 of 3 packed/);
  });

  it('Everything is packed', async (t) => {
    const list = await startList(t);
    await list.send('/things', { name: 'Socks' });
    await list.send('/packed', { packed: '1' });
    assert.match(await list.page(), /Everything is packed/);
  });

  it('Nothing to count', async (t) => {
    const list = await startList(t);
    assert.doesNotMatch(await list.page(), /\d of \d|Everything is packed/);
  });
});
