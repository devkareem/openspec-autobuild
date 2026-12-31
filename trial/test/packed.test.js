import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { startList, thingsOn } from './packing-list.js';

describe('Packed things have a tick', () => {
  it('Several ticks', async (t) => {
    const list = await startList(t);
    for (const name of ['Socks', 'Towel', 'Map']) await list.send('/things', { name });
    await list.send('/packed', [
      ['packed', '1'],
      ['packed', '3'],
    ]);
    assert.deepEqual(
      thingsOn(await list.page()).map((thing) => thing.packed),
      [true, false, true],
    );
  });

  it('Unpacked again', async (t) => {
    const list = await startList(t);
    await list.send('/things', { name: 'Socks' });
    await list.send('/packed', { packed: '1' });
    await list.send('/packed', {});
    assert.deepEqual(thingsOn(await list.page()), [{ name: 'Socks', packed: false }]);
  });
});
