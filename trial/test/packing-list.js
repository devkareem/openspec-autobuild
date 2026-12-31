import { createApp } from '../src/app.js';

/** A list with a server of its own for one test. It ends together with the test. */
export async function startList(t) {
  const app = createApp();
  await new Promise((resolve) => app.listen(0, '127.0.0.1', resolve));
  t.after(() => {
    app.close();
    app.closeAllConnections();
  });
  const address = `http://127.0.0.1:${app.address().port}`;
  return {
    /** Sends a form and gives back the answer. The page that follows is loaded too. */
    send: (path, fields) =>
      fetch(address + path, { method: 'POST', body: new URLSearchParams(fields) }),
    page: async () => (await fetch(address)).text(),
  };
}

/** What the list on a page has: the text of each thing, and if it is packed. */
export const thingsOn = (page) =>
  [...page.matchAll(/<li>[^]*?<input type="checkbox"([^>]*)>([^<]*)/g)].map(([, about, name]) => ({
    name: name.trim(),
    packed: about.includes('checked'),
  }));
