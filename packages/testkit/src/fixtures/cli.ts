import { pathToFileURL } from 'node:url';

import { TestkitError } from '#/errors';
import { testEnv } from '#/fixtures/env';
import { osHomeEnv, type TestHome } from '#/fixtures/home';
import type { FetchStub } from '#/fixtures/network';
import type { NodeCommand } from '#/fixtures/process';
import { repoPath } from '#/fixtures/repo';

export const EVENIQ_SERVICE_URL = 'http://eveniq-services.example.test';

export const CLI_BUILD_ENV = 'TESTKIT_CLI_BUILD';

export type EveniqCliBuild = 'source' | 'dist';

export function eveniqServiceStubs(): FetchStub[] {
  return ['client_configs', 'resource_configs'].map((name) => ({ method: 'POST', url: `${EVENIQ_SERVICE_URL}/${name}`, status: 404 }));
}

export function eveniqCliBuild(value: string | undefined = process.env[CLI_BUILD_ENV]): EveniqCliBuild {
  if (value === undefined || value === '' || value === 'source') return 'source';
  if (value === 'dist') return 'dist';
  throw new TestkitError(`${CLI_BUILD_ENV} must be "source" or "dist", got ${JSON.stringify(value)}`);
}

export function eveniqCliCommand(build: EveniqCliBuild = eveniqCliBuild()): NodeCommand {
  if (build === 'dist') return { entry: repoPath('apps', 'eveniq-code', 'dist', 'main.mjs') };
  return {
    entry: repoPath('apps', 'eveniq-code', 'src', 'main.ts'),
    imports: [import.meta.resolve('tsx'), pathToFileURL(repoPath('build', 'register-raw-text-loader.mjs')).href],
    env: {
      TSX_TSCONFIG_PATH: repoPath('apps', 'eveniq-code', 'tsconfig.dev.json'),
      EVENIQ_CODE_DEV_SERVER: '1',
    },
  };
}

export function eveniqCliEnv(home: TestHome, set: Readonly<Record<string, string | undefined>> = {}): Record<string, string> {
  return testEnv({
    set: {
      ...osHomeEnv(home.home),
      EVENIQ_HOME: home.dataDir,
      EVENIQ_CODE_BASE_URL: EVENIQ_SERVICE_URL,
      EVENIQ_CODE_NO_AUTO_UPDATE: '1',
      EVENIQ_CODE_TRUST_WORKSPACE: '1',
      ...set,
    },
  });
}
