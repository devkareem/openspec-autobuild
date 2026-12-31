import { dirname, relative, resolve, sep } from 'node:path';
import js from '@eslint/js';
import { defineConfig, globalIgnores } from 'eslint/config';
import tseslint from 'typescript-eslint';

const src = resolve(import.meta.dirname, 'src');

/** The folder in src/ that a file belongs to, and the rest of its path. */
function place(file) {
  const [capability, ...rest] = relative(src, file).split(sep);
  return { capability, rest: rest.join('/') };
}

/** One folder for each capability. Others import only its index.ts. */
const ownFolder = {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      inside:
        'Import from "{{capability}}/index.js". What else is in that folder is its own matter.',
    },
  },
  create(context) {
    const check = (source) => {
      if (typeof source?.value !== 'string' || !source.value.startsWith('.')) return;
      const target = resolve(dirname(context.filename), source.value);
      const { capability, rest } = place(target);
      if (capability === '..' || capability === place(context.filename).capability) return;
      if (!/^index\.[jt]s$/.test(rest))
        context.report({ node: source, messageId: 'inside', data: { capability } });
    };
    return {
      ImportDeclaration: (node) => check(node.source),
      ExportNamedDeclaration: (node) => check(node.source),
      ExportAllDeclaration: (node) => check(node.source),
      ImportExpression: (node) => check(node.source),
      TSImportType: (node) => check(node.source),
    };
  },
};

export default defineConfig(
  globalIgnores([
    'dist/',
    'site/dist/',
    'site/.astro/',
    'coverage/',
    '.autobuild/',
    'scripts/autobuild/',
    '.agents/',
    '.claude/',
    'openspec/',
    'test/samples/',
    // Projects of their own, with files for the browser and for Node's own test tool
    'trial/',
    'test/trial-builds/',
  ]),
  js.configs.recommended,
  {
    files: ['**/*.ts'],
    extends: [tseslint.configs.strictTypeChecked, tseslint.configs.stylisticTypeChecked],
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
    },
  },
  {
    files: ['src/**/*.ts'],
    plugins: { capabilities: { rules: { 'own-folder': ownFolder } } },
    rules: { 'capabilities/own-folder': 'error' },
  },
);
