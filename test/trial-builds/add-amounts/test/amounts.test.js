import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { startList, thingsOn } from './packing-list.js';

describe('Things have an amount', () => {
  it('More than one', async (t) => {
    const list = await startList(t);
    await list.send('/things', { name: 'Socks', amount: '5' });
    await list.send('/things', { name: 'Pens', amount: '99' });
    assert.deepEqual(
      thingsOn(await list.page()).map((thing) => thing.name),
      ['5 × Socks', '99 × Pens'],
    );
  });

  it('Only one', async (t) => {
    const list = await startList(t);
    await list.send('/things', { name: 'Map', amount: '1' });
    await list.send('/things', { name: 'Towel' });
    assert.deepEqual(
      thingsOn(await list.page()).map((thing) => thing.name),
      ['Map', 'Towel'],
    );
  });

  it('Not an amount', async (t) => {
    const list = await startList(t);
    for (const amount of ['0', '100', '1.5', 'many']) {
      const answer = await list.send('/things', { name: 'Socks', amount });
      assert.equal(answer.status, 400);
      assert.match(await answer.text(), /a whole number from 1 to 99/);
    }
    assert.deepEqual(thingsOn(await list.page()), []);
  });
});

describe('The page says how much is packed', () => {
  it('Some are packed', async (t) => {
    const list = await startList(t);
    await list.send('/things', { name: 'Socks', amount: '5' });
    await list.send('/things', { name: 'Map', amount: '1' });
    await list.send('/packed', { packed: '1' });
    assert.match(await list.page(), /5 of 6 packed/);
  });
});
