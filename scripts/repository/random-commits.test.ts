import { describe } from 'vitest';
import { IN_COMMITS, playEach } from './testing/play.js';

// See testing/play.ts for the rules, and for how to repeat a failed sequence.
describe('whatever happens before a push of commits', () => {
  playEach(IN_COMMITS);
});
