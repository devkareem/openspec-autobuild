import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { root } from '../../test/helpers.js';
import { read as readWorkflow } from './testing/workflow.js';

const read = (path: string) => readFileSync(join(root, path), 'utf8');
const { version, scripts } = JSON.parse(read('package.json')) as {
  version: string;
  scripts: Record<string, string>;
};

interface Field {
  type: string;
  id?: string;
  attributes: {
    value?: string;
    label?: string;
    description?: string;
    options?: (string | { label: string; required?: boolean })[];
  };
  validations?: { required?: boolean };
}
const form = (name: string) =>
  parse(read(`.github/ISSUE_TEMPLATE/${name}.yml`)) as {
    name: string;
    description: string;
    body: Field[];
  };
const FORMS = ['problem', 'idea', 'trial-build'];

describe('A visitor finds the way', () => {
  it('Before the first release', () => {
    // When the first version comes out, this fails, and the first lines have to be written anew.
    expect(version).toBe('0.0.0');
    const lines = read('README.md').split('\n');
    const first = lines.find((line) => line && !line.startsWith('#')) ?? '';
    expect(first).toMatch(
      /^\*\*This is a plan and its first piece, and nothing is released yet\.\*\*/,
    );
    // What it does, and how to start, are on the first screen too.
    expect(first).toContain('build, test and review your planned OpenSpec changes');
    const screen = lines.slice(0, 20).join('\n');
    expect(screen).toContain('pnpm install\npnpm build\n');
    expect(screen).toContain('/dist/cli/index.js scan\n');
  });

  it('Reporting a problem', () => {
    const { body } = form('problem');
    const required = body.filter(({ validations }) => validations?.required).map(({ id }) => id);
    expect(required).toEqual([
      'happened',
      'version',
      'openspec',
      'node',
      'system',
      'system-version',
      'builder',
    ]);
    const options = (id: string) => body.find((field) => field.id === id)?.attributes.options;
    expect(options('system')).toEqual(['Windows', 'Windows, inside of WSL', 'macOS', 'Linux']);
    expect(options('builder')).toEqual(expect.arrayContaining(['Claude Code', 'Codex']));
    // Who chooses another builder finds a field for its name.
    expect(options('builder')).toContain('Another one, named below');
    const next = body[body.findIndex(({ id }) => id === 'builder') + 1];
    expect(next?.attributes.label).toBe('Name and version of the builder');
    // The reminder stands before the first field, and has to be confirmed at the end.
    expect(body[0]?.attributes.value).toMatch(
      /Before you paste anything:.+logs and pictures.+Remove them first/s,
    );
    expect(body.at(-1)).toMatchObject({
      type: 'checkboxes',
      attributes: {
        options: [
          { label: expect.stringContaining('also from pictures') as string, required: true },
        ],
      },
    });
  });

  it('A security problem', () => {
    // In front of all fields of the public form, on the front page before the forms, and on its own page.
    const [first] = form('problem').body;
    expect(first?.type).toBe('markdown');
    expect(first?.attributes.value).toMatch(
      /^\*\*Can somebody do harm with it\?\*\* Then do not write it here/,
    );
    // The words of GitHub, from its page about private reports, read on 2026-12-29.
    expect(first?.attributes.value).toContain('open the tab "Security and quality"');
    expect(first?.attributes.value).toContain('choose "Report a vulnerability"');
    const front = read('README.md');
    expect(front.indexOf('SECURITY.md')).toBeGreaterThan(0);
    expect(front.indexOf('SECURITY.md')).toBeLessThan(front.indexOf('choose a form'));
    expect(read('SECURITY.md')).toMatch(
      /1\. Open the tab "Security and quality" .+\n2\. Choose "Report a vulnerability"/,
    );
    // The button is only there when this setting is on.
    const { security } = JSON.parse(read('.github/repository.json')) as {
      security: Record<string, string>;
    };
    expect(security.private_vulnerability_reporting).toBe('enabled');
  });

  it('has forms that GitHub can read, and no empty report', () => {
    expect(parse(read('.github/ISSUE_TEMPLATE/config.yml'))).toEqual({
      blank_issues_enabled: false,
    });
    for (const name of FORMS) {
      const { name: title, description, body } = form(name);
      expect(title.length).toBeGreaterThan(3);
      expect(description.length).toBeGreaterThan(0);
      const fields = body.filter(({ type }) => type !== 'markdown');
      for (const { type, attributes } of body) {
        expect(['markdown', 'input', 'textarea', 'dropdown', 'checkboxes']).toContain(type);
        expect(type === 'markdown' ? attributes.value : attributes.label).toBeTruthy();
      }
      for (const values of [
        fields.map(({ id }) => id),
        fields.map(({ attributes }) => attributes.label),
      ])
        expect(new Set(values).size).toBe(fields.length);
      expect(fields.map(({ id }) => id)).toEqual(
        fields.map(() => expect.stringMatching(/^[\w-]+$/) as string),
      );
    }
  });

  it('names only commands, files and steps that exist', () => {
    for (const page of ['README.md', 'CONTRIBUTING.md', 'SECURITY.md', 'CLAUDE.md']) {
      const text = read(page);
      for (const [, name = ''] of text.matchAll(/\bpnpm (?!install\b)([a-z][\w:-]*)/g))
        expect(scripts, `${page}: pnpm ${name}`).toHaveProperty(name);
      for (const [, path = ''] of text.matchAll(/\]\((?!https?:)([^)#]+)\)/g))
        expect(existsSync(join(root, path)), `${page}: ${path}`).toBe(true);
    }
    // The same for the messages of the scripts and for the workflows.
    const folders = ['scripts/repository', '.github/workflows', '.github/ISSUE_TEMPLATE'];
    const texts = folders.flatMap((folder) =>
      readdirSync(join(root, folder))
        .filter((name) => /\.(?:ts|yml)$/.test(name) && !name.endsWith('.test.ts'))
        .map((name) => read(`${folder}/${name}`)),
    );
    const named = texts.flatMap((text) => [
      ...text.matchAll(/\bpnpm (github|check|[a-z]+[:-][\w:-]+)/g),
    ]);
    expect(named.length).toBeGreaterThan(10);
    for (const [, name = ''] of named) expect(scripts, `pnpm ${name}`).toHaveProperty(name);
    // What a person runs before a proposed change is what GitHub runs.
    const checks =
      readWorkflow('checks.yml')
        .jobs.check?.steps?.map(({ run = '' }) => run)
        .join('\n') ?? '';
    const [, own = ''] =
      /Run what GitHub will run too:\s+```bash\n([\s\S]+?)```/.exec(read('CONTRIBUTING.md')) ?? [];
    const commands = own
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
    expect(commands).toEqual(['pnpm format:check', 'pnpm check', 'pnpm specs']);
    for (const command of commands) expect(checks).toContain(command);
  });
});
