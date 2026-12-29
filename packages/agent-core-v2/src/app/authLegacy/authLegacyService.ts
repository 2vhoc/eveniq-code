import type { AuthSummary } from './authLegacy';
import { LifecycleScope } from '#/app/scopes';
import { ScopeActivation, registerScopedService } from '#/_base/di/scope';
import { IConfigService } from '#/app/config/config';
import {
  DEFAULT_MODEL_SECTION,
  DEFAULT_PROVIDER_SECTION,
  MODELS_SECTION,
  PROVIDERS_SECTION,
} from '#/app/kosongConfig/configSection';
import { resolveModelForReady } from '#/provider-catalog/model/model-auth';
import type { ModelRecord } from '#/provider-catalog/model/model';
import type { ProviderConfig } from '#/provider-catalog/provider/provider';

import { IAuthLegacyService } from './authLegacy';

export class AuthLegacyService implements IAuthLegacyService {
  declare readonly _serviceBrand: undefined;

  constructor(@IConfigService private readonly config: IConfigService) {}

  async get(): Promise<AuthSummary> {
    await this.config.ready;

    const snapshot = this.config.getAll();
    const providers = (snapshot[PROVIDERS_SECTION] ?? {}) as Readonly<
      Record<string, ProviderConfig>
    >;
    const models = (snapshot[MODELS_SECTION] ?? {}) as Readonly<Record<string, ModelRecord>>;
    const defaultModel = snapshot[DEFAULT_MODEL_SECTION] as string | undefined;
    const defaultProvider = snapshot[DEFAULT_PROVIDER_SECTION] as string | undefined;
    const providers_count = Object.keys(providers).length;
    const models_ready = resolveModelForReady(
      defaultModel,
      models,
      providers,
      defaultProvider,
    ).resolved;

    return { models_ready, providers_count, managed_provider: null };
  }
}

registerScopedService(
  LifecycleScope.App,
  IAuthLegacyService,
  AuthLegacyService,
  ScopeActivation.OnScopeCreated,
  'authLegacy',
);
