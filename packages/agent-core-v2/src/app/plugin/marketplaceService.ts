import { ScopeActivation, registerScopedService } from '#/_base/di/scope';
import { createDecorator, type ServiceIdentifier } from '#/_base/di/instantiation';
import { IBootstrapService } from '#/app/bootstrap/bootstrap';
import { LifecycleScope } from '#/app/scopes';
import { Error2, PluginErrors } from '#/errors';

import { PluginAvailabilityStore, pluginAvailabilitySourceKey } from './availability';
import {
  EVENIQ_CODE_PLUGIN_MARKETPLACE_URL_ENV,
  marketplaceEntryInstallableOnHost,
  parsePluginMarketplace,
  pluginClientForIdentity,
  readPluginMarketplace,
  type PluginMarketplace,
} from './marketplace';
import { resolveInstallSource } from './source';
import type { PluginOrigin } from './types';

const MARKETPLACE_FETCH_TIMEOUT_MS = 10_000;

export interface MarketplacePluginInstall {
  readonly source: string;
  readonly version?: string;
  readonly sha256sum?: string;
  readonly catalogId: string;
  readonly marketplaceSource?: string;
  readonly origin: Extract<PluginOrigin, 'marketplace'>;
  readonly expectedPluginId: string;
  readonly fetchImpl: typeof fetch;
}

export interface IPluginMarketplaceService {
  readonly _serviceBrand: undefined;
  listMarketplace(): Promise<PluginMarketplace>;
  isDefaultMarketplace(): Promise<boolean>;
  resolveInstall(
    marketplaceId: string,
    expectedVersion?: string,
    expectedSha256?: string,
    marketplaceSource?: string,
  ): Promise<MarketplacePluginInstall>;
}

export const IPluginMarketplaceService: ServiceIdentifier<IPluginMarketplaceService> =
  createDecorator<IPluginMarketplaceService>('pluginMarketplaceService');

export class PluginMarketplaceService implements IPluginMarketplaceService {
  declare readonly _serviceBrand: undefined;
  private readonly availability: PluginAvailabilityStore;

  constructor(
    @IBootstrapService private readonly bootstrap: IBootstrapService,
    availability?: PluginAvailabilityStore,
  ) {
    this.availability = availability ?? new PluginAvailabilityStore(bootstrap.homeDir);
  }

  async listMarketplace(): Promise<PluginMarketplace> {
    const source = this.bootstrap.getEnv(EVENIQ_CODE_PLUGIN_MARKETPLACE_URL_ENV)?.trim();
    if (!source) {
      return { source: '', plugins: [] };
    }
    const read = await readPluginMarketplace({
      source,
      workDir: this.bootstrap.cwd,
      fetchImpl: (input, init) =>
        fetch(input, {
          ...init,
          signal: init?.signal ?? AbortSignal.timeout(MARKETPLACE_FETCH_TIMEOUT_MS),
        }),
    });
    const marketplace = parsePluginMarketplace(read.raw, read.location);
    await this.availability.update(marketplace);
    return marketplace;
  }

  async isDefaultMarketplace(): Promise<boolean> {
    return false;
  }

  async resolveInstall(
    marketplaceId: string,
    expectedVersion?: string,
    expectedSha256?: string,
    marketplaceSource?: string,
  ): Promise<MarketplacePluginInstall> {
    const source = marketplaceSource ?? this.bootstrap.getEnv(EVENIQ_CODE_PLUGIN_MARKETPLACE_URL_ENV)?.trim();
    if (!source) {
      throw new Error2(
        PluginErrors.codes.PLUGIN_MARKETPLACE_NOT_FOUND,
        `Plugin "${marketplaceId}" was not found: no plugin marketplace is configured.`,
        { details: { id: marketplaceId } },
      );
    }
    const read = await readPluginMarketplace({
      source,
      workDir: this.bootstrap.cwd,
      fetchImpl: (input, init) =>
        fetch(input, {
          ...init,
          signal: init?.signal ?? AbortSignal.timeout(MARKETPLACE_FETCH_TIMEOUT_MS),
        }),
    });
    const marketplace = parsePluginMarketplace(read.raw, read.location);
    await this.availability.update(marketplace);
    const entry = marketplace.plugins.find((item) => item.id === marketplaceId);
    if (entry === undefined) {
      throw new Error2(
        PluginErrors.codes.PLUGIN_MARKETPLACE_NOT_FOUND,
        `Plugin "${marketplaceId}" was not found in the marketplace.`,
        { details: { id: marketplaceId } },
      );
    }
    if (expectedVersion !== undefined && entry.version !== expectedVersion) {
      throw new Error2(
        PluginErrors.codes.PLUGIN_MARKETPLACE_CONFLICT,
        `Plugin "${marketplaceId}" has version "${entry.version ?? 'unknown'}", expected "${expectedVersion}".`,
      );
    }
    if (expectedSha256 !== undefined && entry.sha256sum !== expectedSha256) {
      throw new Error2(
        PluginErrors.codes.PLUGIN_MARKETPLACE_CONFLICT,
        `Plugin "${marketplaceId}" checksum did not match expected sha256.`,
      );
    }
    const client = pluginClientForIdentity(this.bootstrap.clientIdentity.platform);
    if (!marketplaceEntryInstallableOnHost(entry, client, this.bootstrap.platform)) {
      throw new Error2(
        PluginErrors.codes.PLUGIN_HOST_UNSUPPORTED,
        `Plugin "${marketplaceId}" is not supported on ${client} (${this.bootstrap.platform}).`,
      );
    }
    const sourceKind = resolveInstallSource(entry.source).kind;
    return {
      source: entry.source,
      version: entry.version,
      sha256sum: sourceKind === 'zip-url' ? entry.sha256sum : undefined,
      catalogId: entry.id,
      marketplaceSource: pluginAvailabilitySourceKey(marketplace.source),
      origin: 'marketplace',
      expectedPluginId: entry.id,
      fetchImpl: fetch,
    };
  }
}

registerScopedService(
  LifecycleScope.App,
  IPluginMarketplaceService,
  PluginMarketplaceService,
  ScopeActivation.OnScopeCreated,
  'plugin',
);
