import { describe, expect, it, vi } from 'vitest';

import { AuthCredentialEnvMissingError, AuthProvisioningRequiredError } from '#/app/auth/auth';
import { AuthSummaryService, OAuthService } from '#/app/auth/authService';
import { AuthLegacyService } from '#/app/authLegacy/authLegacyService';
import { IConfigService } from '#/app/config/config';
import { RegionService } from '#/app/region/regionService';
import type { ModelRecord } from '#/provider-catalog/model/model';
import type { ProviderConfig } from '#/provider-catalog/provider/provider';
import { IProviderCatalogService } from '#/provider-catalog/providerCatalogService';
import { stubLog } from '../../_base/log/stubs';

describe('BYOK auth & region services', () => {
  it('always resolves region to global', async () => {
    const regionService = new RegionService();
    expect(regionService.current()).toEqual({ region: 'global', source: 'default' });
    await expect(regionService.getRegionAsync()).resolves.toBe('global');
  });

  it('stubs managed OAuth cleanly as unauthenticated', async () => {
    const oauth = new OAuthService();
    expect(oauth.getRegion()).toBe('global');
    await expect(oauth.getRegionAsync()).resolves.toBe('global');
    await expect(oauth.status()).resolves.toEqual({ loggedIn: false, provider: undefined });
    await expect(oauth.logout('default')).resolves.toEqual({ logged_out: true, provider: 'default' });
    await expect(oauth.startLogin()).rejects.toThrow(/disabled/i);
  });

  it('AuthSummaryService validates BYOK providers and throws when unconfigured', async () => {
    let providers: Record<string, ProviderConfig> = {};
    let models: Record<string, ModelRecord> = {};
    let defaultModel: string | undefined;

    const providerService = {
      listProviderConfigs: () => providers,
      listModelRecords: () => models,
      getProviderConfig: (id: string) => providers[id],
      getDefaultModelId: () => defaultModel,
      getDefaultProviderId: () => undefined,
    } as unknown as IProviderCatalogService;

    const config = {
      reload: vi.fn(async () => undefined),
    } as unknown as IConfigService;

    const summary = new AuthSummaryService(providerService, config, new OAuthService(), stubLog());
    await expect(summary.ensureReady()).rejects.toBeInstanceOf(AuthProvisioningRequiredError);

    providers = {
      openai: { type: 'openai', apiKey: 'sk-test' },
    };
    models = {
      'openai/gpt-4o': { provider: 'openai', model: 'gpt-4o', maxContextSize: 128000 },
    };
    defaultModel = 'openai/gpt-4o';
    await expect(summary.ensureReady()).resolves.toBeUndefined();

    providers = {
      openai: { type: 'openai', apiKeyEnv: 'EVENIQ_MISSING_TEST_KEY' },
    };
    await expect(summary.ensureReady()).rejects.toBeInstanceOf(AuthCredentialEnvMissingError);
  });

  it('AuthLegacyService reports BYOK model readiness', async () => {
    let providers: Record<string, ProviderConfig> = {
      anthropic: { type: 'anthropic', apiKey: 'sk-ant-test' },
    };
    let models: Record<string, ModelRecord> = {
      'anthropic/claude-sonnet': { provider: 'anthropic', model: 'claude-sonnet', maxContextSize: 200000 },
    };
    const svc = new AuthLegacyService({
      ready: Promise.resolve(),
      getAll: () => ({
        providers,
        models,
        defaultModel: 'anthropic/claude-sonnet',
        defaultProvider: 'anthropic',
      }),
    } as unknown as IConfigService);

    await expect(svc.get()).resolves.toEqual({
      models_ready: true,
      providers_count: 1,
      managed_provider: null,
    });
  });
});
