// A program of its own that follows one step of a run and then ends without a word, as after a crash:
//   follower.ts <folder of the script> <folder of the run> <the step as JSON> [without a group]
// Without a group, it is as on a Windows that does not let the program make one.
// It uses the compiled program, because Node cannot start the sources of src/agent-sessions by itself.
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import type { Step } from '../src/agent-sessions/run.ts';
import { scriptedAdapter } from './scripted-agent/index.ts';
import { waitFor } from './scripted-agent/play.ts';

const [script = '', folder = '', step = '', without] = process.argv.slice(2);
const compiled = (name: string) =>
  pathToFileURL(join(import.meta.dirname, '../dist/agent-sessions', name)).href;
const { Run } = (await import(compiled('run.js'))) as typeof import('../src/agent-sessions/run.ts');
const { createAgent } = (await import(
  compiled('adapter.js')
)) as typeof import('../src/agent-sessions/adapter.ts');

const { ProgramTree } = (await import(
  compiled('programs.js')
)) as typeof import('../src/agent-sessions/programs.ts');
if (without) ProgramTree.prototype.follow = () => Promise.resolve(true);

const run = new Run({
  agent: createAgent(scriptedAdapter(script)),
  folder,
  clock: {
    now: () => Date.now(),
    // It looks more often than usual, so that the test does not have to wait.
    sleep: async (ms, signal) => {
      await sleep(ms / 50, undefined, signal ? { signal } : {}).catch(() => undefined);
    },
  },
});
void run.step(JSON.parse(step) as Step);
await waitFor(script, 'the program ends');
process.kill(process.pid, 'SIGKILL');
