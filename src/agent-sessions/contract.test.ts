import { claude, claudeStandIn, recording } from '../../test/claude-code.js';
import { itKeepsTheContract, type Scene } from '../../test/agent-contract.js';
import { codexComplaint, codexPlays, codexRecording, codexStandIn } from '../../test/codex.js';
import { newFolder } from '../../test/helpers.js';
import {
  receivedIn,
  scriptedAdapter,
  writeScript,
  type ScriptedCall,
} from '../../test/scripted-agent/index.js';
import type { Play } from '../../test/scripted-agent/play.js';
import { createAgent } from './adapter.js';
import { claudeCode } from './claude-code.js';
import { codex } from './codex.js';

const scripted = ({ first = [], says, uses, waits, then = [], end }: Scene): ScriptedCall => [
  ...first,
  ...(waits ? [{ waits: 'the service is busy', ms: 500 }] : []),
  ...(says === undefined ? [] : [{ say: says }]),
  ...(uses ? [{ use: uses.name, about: uses.about }] : []),
  ...then,
  ...(end ? [{ end: 'failure' in end ? { reason: 'So it is.', ...end } : end }] : []),
];

itKeepsTheContract('The scripted agent', (scenes) => {
  const folder = newFolder('script');
  writeScript(folder, scenes.map(scripted));
  return {
    agent: createAgent(scriptedAdapter(folder)),
    folder,
    received: () => receivedIn(folder),
  };
});

const failures = {
  limit: recording('too-many-requests', 1),
  'no money': recording('no-credit', 1),
  'lost session': recording('unknown-session', 1),
  refused: recording('not-signed-in', 1),
};

function endOf(end: Scene['end']): Play[] {
  if (!end) return [];
  if ('failure' in end)
    return end.until === undefined
      ? failures[end.failure]
      : [
          ...claude.limit({ status: 'rejected', resetsAt: end.until / 1000 }),
          ...claude.fails('rate_limit', "You've hit your session limit · resets 3:00pm"),
        ];
  const { text, cost, data } = end;
  return claude.result({ result: text, total_cost_usd: cost, structured_output: data });
}

itKeepsTheContract('Claude Code', (scenes) => {
  const stand = claudeStandIn({
    calls: scenes.map(({ first = [], says, uses, waits, then = [], end }) => [
      ...first,
      ...claude.init(),
      ...(waits ? claude.retries('overloaded') : []),
      ...(says === undefined ? [] : claude.says(says)),
      ...(uses ? claude.uses(uses.name, { command: uses.about }) : []),
      ...then,
      ...endOf(end),
    ]),
  });
  return { agent: claudeCode({ env: stand.env }), ...stand };
});

const codexFailures = {
  limit: codexRecording('usage-limit-no-time', 1),
  'no money': codexRecording('out-of-credits', 1),
  'lost session': codexComplaint('unknown-session'),
  refused: codexComplaint('not-signed-in'),
};

function endOfCodex(end: Scene['end']): Play[] {
  if (!end) return [];
  if ('failure' in end)
    return end.until === undefined ? codexFailures[end.failure] : codexPlays.limit(end.until);
  return codexPlays.ends(end.data === undefined ? end.text : JSON.stringify(end.data));
}

itKeepsTheContract(
  'Codex',
  (scenes) => {
    const stand = codexStandIn({
      calls: scenes.map(({ first = [], says, uses, waits, then = [], end }) => [
        ...first,
        ...codexPlays.begins(),
        ...(waits ? codexPlays.reconnects() : []),
        ...(says === undefined ? [] : codexPlays.says(says)),
        ...(uses ? codexPlays.runs(uses.about) : []),
        ...then,
        ...endOfCodex(end),
      ]),
    });
    return { agent: codex({ env: stand.env }), ...stand };
  },
  { cost: false, wait: false },
);
