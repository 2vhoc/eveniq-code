import { Disposable } from '#/_base/di/lifecycle';
import { ScopeActivation, registerScopedService } from '#/_base/di/scope';
import { LifecycleScope } from '#/app/scopes';

import {
  IBusinessSystemPromptService,
  type BusinessSystemPromptRefreshReason,
} from './businessSystemPrompt';

export class BusinessSystemPromptService extends Disposable implements IBusinessSystemPromptService {
  declare readonly _serviceBrand: undefined;
  readonly startupReady: Promise<void> = Promise.resolve();

  async captureForNewSession(): Promise<string | undefined> {
    return undefined;
  }

  refreshInBackground(_reason: BusinessSystemPromptRefreshReason): void {}

  clear(): void {}
}

registerScopedService(
  LifecycleScope.App,
  IBusinessSystemPromptService,
  BusinessSystemPromptService,
  ScopeActivation.OnScopeCreated,
  'businessSystemPrompt',
);
