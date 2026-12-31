import { addForm } from './add-form.js';
import { escape } from './html.js';
import { progress } from './progress.js';
import { row } from './row.js';

const list = (things) => `
      <form class="list" method="post" action="/packed">
        <header>
          <h2>To pack</h2>
          <button>Save</button>
        </header>
        <p>${progress(things)}</p>
        <ul>${things.map(row).join('')}
        </ul>
      </form>`;

export const page = (things, message) => `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Packing list</title>
    <link rel="stylesheet" href="/style.css">
  </head>
  <body>
    <main>
      <h1>Packing list</h1>${addForm()}
      ${message ? `<p role="alert">${escape(message)}</p>` : ''}
      ${things.length ? list(things) : '<p>Nothing is on the list yet.</p>'}
    </main>
  </body>
</html>
`;
