import { describe, expect, it } from 'vitest';
import { behind, markIn, scriptsIn } from './erases.js';

describe('marks commands that are known to erase data', () => {
  it.each([
    ['npx prisma migrate reset --force', 'reset'],
    ['prisma db push --force-reset', 'reset'],
    ['npx prisma db push --accept-data-loss', '--accept-data-loss'],
    ['supabase db reset && vitest run', 'reset'],
    ['bin/rails db:drop db:create', 'drop'],
    ['bin/rails db:setup', 'db:setup'],
    ['php artisan migrate:fresh --seed', 'migrate:fresh'],
    ['dropdb shop_test', 'dropdb'],
    ['psql -c "TRUNCATE meals"', 'truncate'],
    ['mongosh --eval "db.dropDatabase()"', 'drop'],
    ['redis-cli FLUSHALL', 'flushall'],
    ['docker compose down --remove-orphans -v', 'down --remove-orphans -v'],
    ['docker-compose down --volumes', 'down --volumes'],
    ['docker compose down -vt 1', 'down -vt'],
    ['docker compose rm -sfv', 'compose rm -sfv'],
    ['psql -c "DELETE FROM meals"', 'DELETE FROM'],
    ['sequelize db:migrate:undo:all', 'migrate:undo'],
    ['pg_restore --clean -d shop shop.dump', 'pg_restore --clean'],
    ['docker volume rm shop_data', 'volume rm'],
    ['docker system prune -f', 'prune'],
    ['node scripts/resetDatabase.js', 'reset'],
  ])('%s', (command, mark) => {
    expect(markIn([command])).toEqual({ mark, text: command });
  });

  it.each([
    'npm run lint',
    'vitest run',
    'docker compose down',
    'docker compose up -d && npm test -- -v',
    'docker compose down -t 1 && vitest -v',
    'pg_restore -Fc -d shop_test shop.dump',
    'git diff --stat from delete',
    'eslint . --cache',
    'pytest tests/test_presets.py',
    'cargo test',
    'npm ci',
  ])('and not %s', (command) => {
    expect(markIn([command])).toBeUndefined();
  });
});

describe('looks at every script behind a command', () => {
  const scripts = {
    test: 'npm run db && vitest run',
    pretest: 'node prepare.js',
    db: 'prisma migrate reset --force',
    postinstall: 'husky',
    check: 'run-p lint types',
    lint: 'eslint .',
    types: 'tsc',
    again: 'npm run again',
  };
  it.each([
    ['npm test', ['npm test', 'node prepare.js', scripts.test, scripts.db]],
    ...['npm t', 'npm tst', 'npm run-script test'].map((command): [string, string[]] => [
      command,
      [command, 'node prepare.js', scripts.test, scripts.db],
    ]),
    ['npm it', ['npm it', 'husky', 'node prepare.js', scripts.test, scripts.db]],
    ['pnpm run --silent db', ['pnpm run --silent db', scripts.db]],
    ['cd . && yarn check', ['cd . && yarn check', scripts.check, scripts.lint, scripts.types]],
    ['npm ci', ['npm ci', 'husky']],
    ['yarn', ['yarn', 'husky']],
    [
      'npx concurrently "npm:lint" npm:types',
      ['npx concurrently "npm:lint" npm:types', 'eslint .', 'tsc'],
    ],
    ['node --run lint', ['node --run lint', 'eslint .']],
    ['npm run again', ['npm run again']],
    ['pytest test', ['pytest test']],
    ['npm run constructor', ['npm run constructor']],
  ])('%s', (command, all) => {
    expect(behind(command, scripts)).toEqual(all);
  });

  it.each([undefined, '', 'no JSON', '[]', 'null', '{"scripts": null}', '{"scripts": {"a": 1}}'])(
    'and finds none in %j',
    (text) => {
      expect(scriptsIn(text)).toEqual({});
    },
  );
});
