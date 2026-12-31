import { escape } from './html.js';

/** What the list says about a thing. */
export const label = ({ name, amount }) => escape(amount > 1 ? `${amount} × ${name}` : name);
