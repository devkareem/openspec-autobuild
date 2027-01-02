import { expect, it } from 'vitest';
import { secretsIn, withoutOuterSession } from './terminal.js';

const valuesOf = (names: readonly string[], value = 'made-up') =>
  Object.fromEntries(names.map((name) => [name, `${value} ${name}`]));

it('A secret is known by its name, whichever agent or program it belongs to', () => {
  const secrets = valuesOf([
    // These stand in Claude Code 2.1.358.
    ...['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'ANTHROPIC_IDENTITY_TOKEN'],
    ...['ANTHROPIC_FOUNDRY_API_KEY', 'ANTHROPIC_FOUNDRY_AUTH_TOKEN', 'ANTHROPIC_AWS_API_KEY'],
    ...['ANTHROPIC_CUSTOM_HEADERS', 'ANTHROPIC_ENVIRONMENT_KEY', 'ANTHROPIC_WORK_SECRET'],
    ...['CLAUDE_CODE_OAUTH_TOKEN', 'CLAUDE_CODE_OAUTH_REFRESH_TOKEN', 'MCP_CLIENT_SECRET'],
    ...['CLAUDE_CODE_CLIENT_KEY_PASSPHRASE', 'CLAUDE_CODE_MESSAGING_TOKEN'],
    ...['CLAUDE_CODE_SESSION_ACCESS_TOKEN', 'CLAUDE_CODE_SESSION_IDENTITY_TOKEN'],
    ...['CLAUDE_TRUSTED_DEVICE_TOKEN', 'CLAUDE_BRIDGE_OAUTH_TOKEN'],
    // These stand in Codex 0.180.0.
    ...['CODEX_API_KEY', 'OPENAI_API_KEY', 'CODEX_ACCESS_TOKEN', 'CODEX_CONNECTORS_TOKEN'],
    ...['CODEX_GITHUB_PERSONAL_ACCESS_TOKEN', 'CODEX_GUARDIAN_DECISIONS_API_KEY'],
    ...['CODEX_EXEC_SERVER_NOISE_AUTH_TOKEN', 'OPENAI_IDENTITY_TOKEN', 'AZURE_CLIENT_SECRET'],
    ...['AZURE_OPENAI_API_KEY', 'AWS_BEARER_TOKEN_BEDROCK', 'AWS_SECRET_ACCESS_KEY'],
    ...['AWS_SESSION_TOKEN', 'AWS_SECURITY_TOKEN'],
    // And these of nobody in particular.
    ...[
      'LATER_AGENT_TOKEN',
      'PGPASSWORD',
      'my_api_key',
      ...['DB_PASS', 'DBPASS', 'PASS', 'SHOP_DB_PWD', 'DBPWD', 'MYSQL_PASSWD'],
      'npm_config_//registry.example.com/:_authToken',
    ],
  ]);
  const others = {
    ...valuesOf([
      'CLAUDE_CODE_MAX_OUTPUT_TOKENS',
      'AWS_ACCESS_KEY_ID',
      'OPENAI_IDENTITY_TOKEN_FILE',
    ]),
    ...valuesOf(['CLAUDE_CONFIG_DIR', 'CODEX_HOME', 'PATH', 'SSH_AUTH_SOCK', 'KEYBOARD']),
    // Where the terminal stands, and a word that only ends like one.
    ...valuesOf(['PWD', 'OLDPWD', 'COMPASS']),
    // Without this, each 1 and each "true" in a log would become unreadable.
    ...{ USE_API_KEY: '1', KEEP_TOKEN: 'true', SEND_HEADERS: 'off', EMPTY_SECRET: '' },
  };
  expect(secretsIn({ ...secrets, ...others })).toEqual(secrets);
});

it('What an agent gives to its own programs goes to no session, and everything else does', () => {
  const outer = [
    ...['CLAUDECODE', 'AI_AGENT', 'CLAUDE_PID', 'CLAUDE_EFFORT', 'CLAUDE_CODE_SESSION_ID'],
    ...['CLAUDE_CODE_MESSAGING_TOKEN', 'CLAUDE_CODE_CHILD_SESSION', 'CLAUDE_CODE_ENTRYPOINT'],
    ...['CODEX_CI', 'CODEX_THREAD_ID', 'CODEX_SESSION_ID', 'CODEX_SANDBOX', 'CODEX_VERSION'],
  ];
  const own = [
    ...['ANTHROPIC_API_KEY', 'CLAUDE_CONFIG_DIR', 'CLAUDE_CODE_USE_BEDROCK', 'CODEX_HOME'],
    ...['CLAUDE_CODE_OAUTH_TOKEN', 'CODEX_API_KEY', 'PATH', 'MY_CLAUDECODE'],
  ];
  expect(withoutOuterSession(valuesOf([...outer, ...own]))).toEqual(valuesOf(own));
});
