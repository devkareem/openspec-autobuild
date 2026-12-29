// Reads a workflow with GitHub's own parser, and works out its expressions with GitHub's own code.
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { join } from 'node:path';
import { data, Evaluator, Lexer, Parser } from '@actions/expressions';
import { parse } from 'yaml';
import { root } from '../../../test/helpers.js';

// The parser reads its rules from a JSON file and does not say so, which Node wants to know.
registerHooks({
  load: (url, context, next) =>
    next(
      url,
      /@actions\/.+\.json$/.test(url)
        ? { ...context, importAttributes: { type: 'json' } }
        : context,
    ),
});
const { convertWorkflowTemplate, NoOperationTraceWriter, parseWorkflow } =
  await import('@actions/workflow-parser');

export interface Step {
  name: string;
  id?: string;
  uses?: string;
  run?: string;
  if?: string;
  with?: Record<string, unknown>;
  env?: Record<string, string>;
  [key: string]: unknown;
}

export interface Job {
  name: string;
  'runs-on'?: string;
  uses?: string;
  with?: Record<string, string>;
  needs?: string;
  if?: string;
  strategy?: { 'fail-fast': boolean; matrix: Record<string, string> };
  outputs?: Record<string, string>;
  steps?: Step[];
  [key: string]: unknown;
}

export interface Workflow {
  name: string;
  on: Record<string, unknown>;
  permissions: Record<string, string>;
  env?: Record<string, string>;
  defaults?: { run: { shell: string } };
  jobs: Record<string, Job>;
}

export const textOf = (name: string) => readFileSync(join(root, '.github/workflows', name), 'utf8');

/** What GitHub's parser says against a workflow. */
export async function mistakesOf(name: string, content = textOf(name)): Promise<string[]> {
  const { context, value } = parseWorkflow({ name, content }, new NoOperationTraceWriter());
  if (value) await convertWorkflowTemplate(context, value);
  return context.errors.getErrors().map(({ message }) => message);
}

export const read = (name: string) => parse(textOf(name)) as Workflow;

type Plain = string | number | boolean | null | { [key: string]: Plain };

function asData(value: Plain): data.ExpressionData {
  if (value === null) return new data.Null();
  if (typeof value === 'string') return new data.StringData(value);
  if (typeof value === 'number') return new data.NumberData(value);
  if (typeof value === 'boolean') return new data.BooleanData(value);
  return new data.Dictionary(
    ...Object.entries(value).map(([key, one]) => ({ key, value: asData(one) })),
  );
}

/** Works out "${{ ... }}" the way GitHub does. `failed` says if an earlier step of the job failed. */
export function evaluate(text: string, about: Record<string, Plain>, failed = false): string {
  const said = (value: boolean) => ({
    name: '',
    minArgs: 0,
    maxArgs: 0,
    call: () => new data.BooleanData(value),
  });
  const functions = Object.entries({
    failure: failed,
    success: !failed,
    cancelled: false,
    always: true,
  }).map(([name, value]) => ({ ...said(value), name }));
  return text.replace(/\$\{\{(.+?)\}\}/gs, (_, expression: string) => {
    const { tokens } = new Lexer(expression.trim()).lex();
    const tree = new Parser(tokens, Object.keys(about), functions).parse();
    const context = asData(about) as data.Dictionary;
    const result = new Evaluator(
      tree,
      context,
      new Map(functions.map((one) => [one.name, one])),
    ).evaluate();
    return result.coerceString();
  });
}
