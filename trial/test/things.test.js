import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { startList, thingsOn } from './packing-list.js';

describe('Things can be added', () => {
  it('A new thing', async (t) => {
    const list = await startList(t);
    await list.send('/things', { name: 'Socks' });
    assert.deepEqual(thingsOn(await list.page()), [{ name: 'Socks', packed: false }]);
  });

  it('No name', async (t) => {
    const list = await startList(t);
    const answer = await list.send('/things', { name: '   ' });
    assert.equal(answer.status, 400);
    assert.match(await answer.text(), /Write what you want to pack/);
    assert.match(await list.page(), /Nothing is on the list yet/);
  });

  it('Signs of HTML', async (t) => {
    const list = await startList(t);
    await list.send('/things', { name: '<b>Rope</b> & "hooks"' });
    const [thing] = thingsOn(await list.page());
    assert.equal(thing.name, '&lt;b&gt;Rope&lt;/b&gt; &amp; &quot;hooks&quot;');
  });
});
