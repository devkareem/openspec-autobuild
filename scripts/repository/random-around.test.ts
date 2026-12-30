import { describe } from 'vitest';
import { AROUND_THEM, playEach } from './testing/play.js';

// See testing/play.ts for the rules, and for how to repeat a failed sequence.
describe('whatever happens before a push of tags, names, and what others did', () => {
  playEach(AROUND_THEM);
});
