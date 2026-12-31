import { label } from './label.js';

export const row = (thing) => `
          <li>
            <label>
              <input type="checkbox" name="packed" value="${thing.id}"${thing.packed ? ' checked' : ''}>
              ${label(thing)}
            </label>
          </li>`;
