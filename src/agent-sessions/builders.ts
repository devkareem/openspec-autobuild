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

async function stateOf(agent: Agent, folder: string): Promise<BuilderState> {
  try {
    return { ready: true, ...(await agent.check(folder)) };
  } catch (error) {
    const { message, next } = asProblem(error);
    return { ready: false, name: agent.name, message, next };
  }
}

/**
 * Checks each one on its own. Whatever is wrong with one of them, the others can still be used. `onState`
 * gets each state as soon as it is known, because one that hangs takes minutes.
 */
export const checkEach = (
  agents: readonly Agent[],
  folder: string,
  onState?: (state: BuilderState) => void,
): Promise<BuilderState[]> =>
  Promise.all(
    agents.map(async (agent) => {
      const state = await stateOf(agent, folder);
      onState?.(state);
      return state;
    }),
  );
