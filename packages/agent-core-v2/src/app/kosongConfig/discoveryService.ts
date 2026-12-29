import { LifecycleScope } from '#/app/scopes';
import { Disposable } from '#/_base/di/lifecycle';
import { ScopeActivation, registerScopedService } from '#/_base/di/scope';
import { Emitter, type Event } from '#/_base/event';
import { Error2 } from '#/_base/errors/errors';
import { IConfigService } from '#/app/config/config';
import { ModelCatalogErrors } from '#/provider-catalog/model/errors';
import { type ModelRecord } from '#/provider-catalog/model/model';
import { IProviderCatalogService } from '#/provider-catalog/providerCatalogService';

import { MODELS_SECTION } from './configSection';
import {
  IProviderDiscoveryService,
  type RefreshProviderModelsOptions,
  type RefreshProviderModelsResponse,
  type RetiredModel,
} from './discovery';

export class ProviderDiscoveryService extends Disposable implements IProviderDiscoveryService {
  declare readonly _serviceBrand: undefined;

  private readonly _onDidRetireModel = this._register(new Emitter<RetiredModel>());
  readonly onDidRetireModel: Event<RetiredModel> = this._onDidRetireModel.event;

  private readonly retiredModels = new Map<string, string>();

  constructor(
    @IProviderCatalogService private readonly providerService: IProviderCatalogService,
    @IConfigService private readonly config: IConfigService,
  ) {
    super();
  }

  async refreshProviderModels(
    options: RefreshProviderModelsOptions = {},
  ): Promise<RefreshProviderModelsResponse> {
    await this.config.reload();
    if (options.providerId !== undefined) {
      const provider = this.providerService.getProviderConfig(options.providerId);
      if (provider === undefined) {
        throw new Error2(
          ModelCatalogErrors.codes.PROVIDER_NOT_FOUND,
          `provider ${options.providerId} does not exist`,
        );
      }
      return { changed: [], unchanged: [options.providerId], failed: [] };
    }
    return { changed: [], unchanged: [], failed: [] };
  }

  retiredModelReplacement(alias: string): string | undefined {
    const models = this.config.get<Readonly<Record<string, ModelRecord>>>(MODELS_SECTION) ?? {};
    if (alias in models) return undefined;
    const replacement = this.retiredModels.get(alias);
    return replacement !== undefined && replacement in models ? replacement : undefined;
  }
}

registerScopedService(
  LifecycleScope.App,
  IProviderDiscoveryService,
  ProviderDiscoveryService,
  ScopeActivation.OnScopeCreated,
  'kosongConfig',
);
