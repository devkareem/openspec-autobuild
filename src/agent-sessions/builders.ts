// All agents that can build. docs/add-a-builder.md says how to add one.
import { asProblem } from '../messages/index.js';
import { claudeCode } from './claude-code.js';
import { codex } from './codex.js';
import type { Agent, Payer, Ready } from './contract.js';

export const builders = (settings: { env?: NodeJS.ProcessEnv; pays?: Payer } = {}): Agent[] => [
  claudeCode(settings),
  codex(settings),
];

/** What the check before use found out about one agent. */
export type BuilderState =
  ({ ready: true } & Ready) | { ready: false; name: string; message: string; next: string };

/** Checks each one on its own. Whatever is wrong with one of them, the others can still be used. */
export const checkEach = (agents: readonly Agent[], folder: string): Promise<BuilderState[]> =>
  Promise.all(
    agents.map(async (agent): Promise<BuilderState> => {
      try {
        return { ready: true, ...(await agent.check(folder)) };
      } catch (error) {
        const { message, next } = asProblem(error);
        return { ready: false, name: agent.name, message, next };
      }
    }),
  );
