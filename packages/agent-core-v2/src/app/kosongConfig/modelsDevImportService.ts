import { reconcileProviderCredentialUpdate } from '@eveniq/auth/provider-credential';
import { LifecycleScope } from '#/app/scopes';
import { ScopeActivation, registerScopedService } from '#/_base/di/scope';
import { Error2 } from '#/_base/errors/errors';
import { IAgentIdentity } from '#/app/agentIdentity/agentIdentity';
import { IConfigService } from '#/app/config/config';
import { type ModelsSection } from '#/provider-catalog/model/model';
import { type ProviderConfig, type ProvidersSection } from '#/provider-catalog/provider/provider';
import { modelsDevProviderModels, resolveModelsDevImport } from './modelsDev';

import {
  DEFAULT_MODEL_SECTION,
  MODELS_SECTION,
  PROVIDERS_SECTION,
} from './configSection';
import { ModelsDevImportErrors } from './errors';
import { IKosongConfigService } from './kosongConfig';
import {
  IModelsDevImportService,
  PROVIDER_ID_PATTERN,
  type ImportCustomRegistryOptions,
  type ImportCustomRegistryResult,
  type ImportModelsDevProviderOptions,
  type ImportModelsDevProviderResult,
  type ModelsDevProviderItem,
} from './modelsDevImport';
import {
  getModelsDevCatalog,
  modelsDevEntry,
  modelsDevModelToRecord,
  toModelsDevProviderItem,
} from './modelsDevUpstream';
import { IProviderCatalogService } from '#/provider-catalog/providerCatalogService';

const codes = ModelsDevImportErrors.codes;

export class ModelsDevImportService implements IModelsDevImportService {
  declare readonly _serviceBrand: undefined;

  private writeChain: Promise<unknown> = Promise.resolve();

  constructor(
    @IConfigService private readonly config: IConfigService,
    @IKosongConfigService private readonly kosongConfig: IKosongConfigService,
    @IProviderCatalogService private readonly modelCatalog: IProviderCatalogService,
    @IAgentIdentity private readonly identity: IAgentIdentity,
  ) {}

  private async outboundUserAgent(): Promise<string> {
    return (await this.identity.resolved()).outboundUserAgent;
  }

  async listModelsDevProviders(): Promise<ModelsDevProviderItem[]> {
    const catalog = await getModelsDevCatalog(await this.outboundUserAgent());
    return Object.entries(catalog).map(([id, entry]) => toModelsDevProviderItem(id, entry));
  }

  async getModelsDevProvider(catalogId: string): Promise<ModelsDevProviderItem> {
    const catalog = await getModelsDevCatalog(await this.outboundUserAgent());
    const entry = modelsDevEntry(catalog, catalogId);
    if (entry === undefined) {
      throw new Error2(
        codes.CATALOG_ENTRY_NOT_FOUND,
        `catalog entry ${catalogId} does not exist`,
      );
    }
    return toModelsDevProviderItem(catalogId, entry);
  }

  importModelsDevProvider(
    options: ImportModelsDevProviderOptions,
  ): Promise<ImportModelsDevProviderResult> {
    return this.enqueueWrite(() => this.doImportModelsDevProvider(options));
  }

  importCustomRegistry(
    options: ImportCustomRegistryOptions,
  ): Promise<ImportCustomRegistryResult> {
    return this.enqueueWrite(() => this.doImportCustomRegistry(options));
  }

  private enqueueWrite<T>(task: () => Promise<T>): Promise<T> {
    const run = this.writeChain.then(task, task);
    this.writeChain = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  private async readyConfig(): Promise<IConfigService> {
    await this.config.ready;
    await this.kosongConfig.ready;
    return this.config;
  }

  private async doImportModelsDevProvider(
    options: ImportModelsDevProviderOptions,
  ): Promise<ImportModelsDevProviderResult> {
    const { catalogId } = options;
    const catalog = await getModelsDevCatalog(await this.outboundUserAgent());
    const entry = modelsDevEntry(catalog, catalogId);
    if (entry === undefined) {
      throw new Error2(
        codes.CATALOG_ENTRY_NOT_FOUND,
        `catalog entry ${catalogId} does not exist`,
      );
    }

    const resolution = resolveModelsDevImport(entry, options.baseUrl);
    if (resolution.kind === 'invalid') {
      throw new Error2(
        codes.CATALOG_IMPORT_INVALID,
        `catalog entry ${catalogId} cannot be imported: ${resolution.reason}`,
      );
    }
    if (resolution.kind === 'needs-base-url') {
      throw new Error2(
        codes.CATALOG_IMPORT_INVALID,
        `catalog entry ${catalogId} requires a base_url`,
      );
    }

    const models = modelsDevProviderModels(entry);
    if (models.length === 0) {
      throw new Error2(
        codes.CATALOG_IMPORT_INVALID,
        `catalog entry ${catalogId} has no importable models`,
      );
    }

    const targetId = options.id ?? catalogId;
    if (!PROVIDER_ID_PATTERN.test(targetId)) {
      throw new Error2(
        codes.CATALOG_IMPORT_INVALID,
        `catalog entry id ${targetId} cannot be used as a provider id`,
      );
    }

    const config = await this.readyConfig();
    const providers = config.inspect<ProvidersSection>(PROVIDERS_SECTION).userValue ?? {};
    const existing = providers[targetId];
    if (existing?.oauth !== undefined) {
      throw new Error2(
        codes.PROVIDER_OAUTH_MANAGED,
        `provider ${targetId} is managed by OAuth login; use POST /oauth/logout instead`,
      );
    }

    const existingRecords = config.inspect<ModelsSection>(MODELS_SECTION).userValue ?? {};
    const occupied = models
      .map((model) => `${targetId}/${model.id}`)
      .filter((aliasId) => existingRecords[aliasId] !== undefined && existingRecords[aliasId].provider !== targetId);
    if (occupied.length > 0) {
      throw new Error2(
        codes.CATALOG_IMPORT_INVALID,
        `model alias key already owned by another provider: ${occupied.join(', ')}`,
      );
    }

    const provider: ProviderConfig = { type: resolution.wire };
    const displayName = options.displayName ?? existing?.displayName;
    provider.displayName = displayName === '' ? undefined : displayName;
    provider.baseUrl = resolution.baseUrl;
    const credential = reconcileProviderCredentialUpdate(
      existing ?? {},
      { apiKey: options.apiKey },
      targetId,
    );
    if (!credential.ok) {
      throw new Error2(codes.CATALOG_IMPORT_INVALID, credential.message);
    }
    provider.apiKey = credential.apiKey;
    provider.apiKeyEnv = credential.apiKeyEnv;
    await config.replace(PROVIDERS_SECTION, { ...providers, [targetId]: provider });

    const records = config.inspect<ModelsSection>(MODELS_SECTION).userValue ?? {};
    const withoutTarget = Object.fromEntries(
      Object.entries(records).filter(([, record]) => record.provider !== targetId),
    );
    await config.replace(MODELS_SECTION, withoutTarget);
    const nextModels = { ...withoutTarget };
    for (const model of models) {
      nextModels[`${targetId}/${model.id}`] = modelsDevModelToRecord(targetId, model);
    }
    await config.replace(MODELS_SECTION, nextModels);

    const firstModel = models[0];
    if (firstModel !== undefined) {
      await seedDefaultModelWhenUnset(config, `${targetId}/${firstModel.id}`);
    }

    const imported = await this.modelCatalog.getProvider(targetId);
    return { provider: imported, modelsImported: models.length };
  }

  private async doImportCustomRegistry(
    options: ImportCustomRegistryOptions,
  ): Promise<ImportCustomRegistryResult> {
    throw new Error2(
      codes.REGISTRY_IMPORT_INVALID,
      `custom registry import is disabled in Eveniq Code (${options.url})`,
      { details: { phase: 'disabled' } },
    );
  }
}

async function seedDefaultModelWhenUnset(config: IConfigService, alias: string): Promise<void> {
  const current = config.inspect<string>(DEFAULT_MODEL_SECTION).userValue;
  if (current !== undefined && current.trim() !== '') return;
  await config.replace(DEFAULT_MODEL_SECTION, alias);
}

registerScopedService(
  LifecycleScope.App,
  IModelsDevImportService,
  ModelsDevImportService,
  ScopeActivation.OnScopeCreated,
  'kosongConfig',
);
