import { execFileSync } from 'node:child_process';
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

/**
 * Runs once before all tests. It compiles the program, because the tests start it like a person does,
 * and makes one place for all sample projects, away from the settings of the person.
 */
export default function build(): () => void {
  execFileSync(process.execPath, ['node_modules/typescript/bin/tsc', '-p', 'tsconfig.build.json'], {
    cwd: resolve(import.meta.dirname, '..'),
    stdio: 'inherit',
  });
  const place = mkdtempSync(join(realpathSync.native(tmpdir()), 'openspec-autobuild-test-'));
  Object.assign(process.env, {
    AUTOBUILD_TEST_FOLDER: place,
    XDG_CONFIG_HOME: join(place, 'config'),
    XDG_DATA_HOME: join(place, 'data'),
    // Tests also start OpenSpec directly, and nothing about them is sent anywhere.
    OPENSPEC_TELEMETRY: '0',
    GIT_CONFIG_GLOBAL: join(place, 'gitconfig'),
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_CEILING_DIRECTORIES: place,
  });
  return () => {
    rmSync(place, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  };
}
