import { label } from './label.js';

export const row = (thing) => `
          <li>
            <label>
              <input type="checkbox" name="packed" value="${thing.id}"${thing.packed ? ' checked' : ''}>
              ${label(thing)}
            </label>
            <form method="post" action="/remove">
              <input type="hidden" name="id" value="${thing.id}">
              <button>Remove</button>
            </form>
          </li>`;
