// Plays GitHub's command "gh" and the GitHub behind it, for the tests.
//
// None of this was recorded from a real account, and it was never compared with the real GitHub. The
// form of the answers comes from GitHub's documents, read on 2026-12-29:
//   https://docs.github.com/en/rest/repos/repos and .../rest/repos/rules
//   https://docs.github.com/en/rest/actions/permissions and .../rest/users/users
//   https://cli.github.com/manual/gh_api, with the output of --include from the code of gh
// The words of the refusal for a plan are not in the documents. People quote them in public questions.
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

type Values = Record<string, unknown>;

/** What this GitHub knows. It is a file, so that a test can change a setting by hand. */
export interface State {
  signedIn: boolean;
  plan: 'free' | 'pro';
  account: { login: string; id: number };
  /** A folder with an empty Git repository, which gets the pushes. */
  address: string;
  repository?: Values & { private: boolean };
  topics: string[];
  actions: Values;
  workflows: Values;
  reports: boolean;
  ruleSets: (Values & { id: number })[];
  /** May the account change the settings? It may, unless this says no. */
  admin?: boolean;
  /** A GitHub that does not do what it was asked for. */
  makesPublic?: boolean;
  /** Other answers than usual, for one request each, such as "GET user". */
  answers?: Record<string, { status: number; text: string }>;
  /** The request that is not answered, such as when the connection is lost. */
  lost?: string;
}

const folder = process.env.PLAYED_GITHUB ?? '';
const file = join(folder, 'state.json');
const state = JSON.parse(readFileSync(file, 'utf8')) as State;

const args = process.argv.slice(2);
const after = (name: string) => args[args.indexOf(name) + 1] ?? '';
const method = args.includes('--method') ? after('--method') : 'GET';
const path = args.at(-1) ?? '';
const body = args.includes('--input')
  ? (JSON.parse(readFileSync(0, 'utf8')) as Values)
  : ({} as Values);

appendFileSync(join(folder, 'calls.jsonl'), `${JSON.stringify({ method, path, body })}\n`);

const TEXTS: Record<number, string> = {
  200: 'OK',
  201: 'Created',
  204: 'No Content',
  401: 'Unauthorized',
  403: 'Forbidden',
  404: 'Not Found',
  422: 'Unprocessable Entity',
};

/** gh ends the first line with \n and the others with \r\n, and fails for every status from 400 on. */
function answer(status: number, content?: unknown): never {
  // Several questions can come at the same time, so only a change writes.
  if (method !== 'GET') writeFileSync(file, JSON.stringify(state));
  process.stdout.write(
    `HTTP/2.0 ${status} ${TEXTS[status] ?? ''}\nContent-Type: application/json; charset=utf-8\r\n\r\n${content === undefined ? '' : JSON.stringify(content)}`,
  );
  if (status < 400) process.exit(0);
  const { message } = content as { message: string };
  process.stderr.write(`gh: ${message} (HTTP ${status})\n`);
  process.exit(1);
}

const refuse = (status: number, message: string) =>
  answer(status, {
    message,
    documentation_url: 'https://docs.github.com/rest',
    status: String(status),
  });

function repository(): Values {
  const { login } = state.account;
  return {
    full_name: `${login}/${String(state.repository?.name)}`,
    clone_url: state.address,
    default_branch: 'main',
    permissions: { admin: state.admin ?? true, push: true, pull: true },
    topics: state.topics,
    ...state.repository,
    visibility: state.repository?.private ? 'private' : 'public',
  };
}

if (!state.signedIn) {
  process.stderr.write('To get started with GitHub CLI, please run:  gh auth login\n');
  process.exit(4);
}
if (args[0] !== 'api') throw new Error(`The stand-in does not know "gh ${args.join(' ')}".`);
if (state.lost === `${method} ${path}`) {
  process.stderr.write('error connecting to api.github.com\ncheck your internet connection\n');
  process.exit(1);
}
const special = state.answers?.[`${method} ${path}`];
if (special) {
  process.stdout.write(
    `HTTP/2.0 ${special.status} ${TEXTS[special.status] ?? ''}\nX: y\r\n\r\n${special.text}`,
  );
  process.exit(special.status < 400 ? 0 : 1);
}
if (path === 'user') answer(200, { ...state.account, type: 'User', site_admin: false });
if (path === 'user/repos' && method === 'POST') {
  if (state.repository) refuse(422, 'Repository creation failed.');
  // These are the settings of a new repository that nobody chose.
  state.repository = {
    description: null,
    homepage: null,
    has_issues: true,
    has_projects: true,
    has_wiki: true,
    allow_merge_commit: true,
    allow_squash_merge: true,
    allow_rebase_merge: true,
    allow_auto_merge: false,
    delete_branch_on_merge: false,
    ...body,
    private: body.private === true && !state.makesPublic,
  };
  answer(201, repository());
}

const base = `repos/${state.account.login}/${String(state.repository?.name)}`;
if (!state.repository || !`${path}/`.startsWith(`${base}/`)) refuse(404, 'Not Found');
const rest = path.slice(base.length + 1);

switch (`${method} ${rest.replace(/\d+$/, '<id>')}`) {
  case 'GET ':
    answer(200, repository());
    break;
  case 'PATCH ': {
    const { visibility, ...options } = body;
    Object.assign(state.repository as Values, options);
    if (visibility !== undefined && state.repository)
      state.repository.private = visibility === 'private';
    answer(200, repository());
    break;
  }
  case 'GET branches/main':
    if (existsSync(join(state.address, 'refs/heads/main'))) answer(200, { name: 'main' });
    refuse(404, 'Branch not found');
    break;
  case 'PUT topics':
    state.topics = body.names as string[];
    answer(200, { names: state.topics });
    break;
  case 'GET actions/permissions':
    answer(200, state.actions);
    break;
  case 'PUT actions/permissions':
    state.actions = body;
    answer(204);
    break;
  case 'GET actions/permissions/workflow':
    answer(200, state.workflows);
    break;
  case 'PUT actions/permissions/workflow':
    state.workflows = body;
    answer(204);
    break;
  case 'GET private-vulnerability-reporting':
    answer(200, { enabled: state.reports });
    break;
  case 'PUT private-vulnerability-reporting':
    state.reports = true;
    answer(204);
    break;
}

if (rest.startsWith('rulesets')) {
  if (state.plan === 'free' && state.repository?.private)
    refuse(403, 'Upgrade to GitHub Pro or make this repository public to enable this feature.');
  const id = Number(rest.split('/')[1]);
  const about = { source_type: 'Repository', source: base.slice(6) };
  if (method === 'GET' && !id)
    answer(
      200,
      state.ruleSets.map((one) => ({
        id: one.id,
        name: one.name,
        target: 'branch',
        enforcement: one.enforcement,
        ...about,
      })),
    );
  if (method === 'GET') answer(200, { ...state.ruleSets.find((one) => one.id === id), ...about });
  if (method === 'POST') {
    state.ruleSets.push({ ...body, id: 4711 });
    answer(201, { ...body, id: 4711, ...about });
  }
  if (method === 'PUT') {
    state.ruleSets = state.ruleSets.map((one) => (one.id === id ? { ...body, id } : one));
    answer(200, { ...body, id, ...about });
  }
}
throw new Error(`The stand-in does not know ${method} ${path}.`);
