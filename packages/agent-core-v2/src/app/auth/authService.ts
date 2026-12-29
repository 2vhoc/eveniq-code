import { LifecycleScope } from '#/app/scopes';
import { Disposable } from '#/_base/di/lifecycle';
import { Emitter, type Event } from '#/_base/event';
import { ScopeActivation, registerScopedService } from '#/_base/di/scope';
import { ILogService } from '#/_base/log/log';
import { IConfigService } from '#/app/config/config';
import type { EveniqRegion } from '#/app/region/region';
import {
  effectiveModelConfig,
  nonEmpty,
  providerNameFromFlatModel,
  resolveModelAuthMaterial,
  resolveModelForReady,
  type ModelReadyFailureReason,
} from '#/provider-catalog/model/model-auth';
import type { ModelRecord } from '#/provider-catalog/model/model';
import type { OAuthRef } from '#/provider-catalog/provider/provider';
import { IProviderCatalogService } from '#/provider-catalog/providerCatalogService';

import {
  AuthCredentialEnvMissingError,
  AuthModelNotResolvedError,
  AuthProvisioningRequiredError,
  AuthTokenMissingError,
  IAuthSummaryService,
  IOAuthService,
  type AuthStatus,
  type BearerTokenProvider,
  type OAuthIdentityChange,
  type OAuthLoginOptions,
} from './auth';
import type {
  OAuthFlowSnapshot,
  OAuthFlowStart,
  OAuthLoginCancelResponse,
  OAuthLogoutResponse,
  OAuthManagedWorkspacesResult,
  OAuthWorkspaceSwitchResponse,
  OAuthWorkspaceTarget,
  RefreshOAuthProviderModelsResponse,
} from './oauthProtocol';

export class OAuthService extends Disposable implements IOAuthService {
  declare readonly _serviceBrand: undefined;

  private readonly onDidChangeIdentityEmitter = this._register(
    new Emitter<OAuthIdentityChange>(),
  );
  readonly onDidChangeIdentity: Event<OAuthIdentityChange> =
    this.onDidChangeIdentityEmitter.event;

  notifyIdentityChanged(change: OAuthIdentityChange): void {
    this.onDidChangeIdentityEmitter.fire(change);
  }

  async startLogin(_provider?: string, _options?: OAuthLoginOptions): Promise<OAuthFlowStart> {
    throw new Error('Managed OAuth login is disabled in Eveniq Code.');
  }

  getFlow(_provider?: string): OAuthFlowSnapshot | undefined {
    return undefined;
  }

  async cancelLogin(_provider?: string): Promise<OAuthLoginCancelResponse> {
    return { cancelled: false, status: 'cancelled' };
  }

  async logout(provider = 'default'): Promise<OAuthLogoutResponse> {
    return { logged_out: true, provider };
  }

  async status(provider?: string): Promise<AuthStatus> {
    return { loggedIn: false, provider };
  }

  async refreshOAuthProviderModels(): Promise<RefreshOAuthProviderModelsResponse> {
    return { changed: [], unchanged: [], failed: [] };
  }

  async listManagedWorkspaces(): Promise<OAuthManagedWorkspacesResult> {
    return { kind: 'error', message: 'Managed workspaces are not available.' };
  }

  async switchManagedWorkspace(_target: OAuthWorkspaceTarget): Promise<OAuthWorkspaceSwitchResponse> {
    return { kind: 'error', message: 'Managed workspaces are not available.' };
  }

  resolveTokenProvider(_provider: string, _oauthRef?: OAuthRef): BearerTokenProvider | undefined {
    return undefined;
  }

  async getCachedAccessToken(_provider: string, _oauthRef?: OAuthRef): Promise<string | undefined> {
    return undefined;
  }

  getRegion(): EveniqRegion {
    return 'global';
  }

  async getRegionAsync(): Promise<EveniqRegion> {
    return 'global';
  }
}

export class AuthSummaryService implements IAuthSummaryService {
  declare readonly _serviceBrand: undefined;

  constructor(
    @IProviderCatalogService private readonly providerService: IProviderCatalogService,
    @IConfigService private readonly config: IConfigService,
    @IOAuthService private readonly oauth: IOAuthService,
    @ILogService private readonly log: ILogService,
  ) {}

  async summarize(): Promise<readonly AuthStatus[]> {
    const providers = this.providerService.listProviderConfigs();
    this.log.info('auth summarize: enter', {
      total: Object.keys(providers).length,
    });
    return [];
  }

  async ensureReady(modelOverride?: string): Promise<void> {
    await this.config.reload();
    const providers = this.providerService.listProviderConfigs();
    const models = this.providerService.listModelRecords();
    const modelId = modelOverride ?? this.providerService.getDefaultModelId();
    const configured = modelId === undefined || modelId === '' ? undefined : models[modelId];
    if (Object.keys(providers).length === 0 && !isProviderlessModel(configured)) {
      throw new AuthProvisioningRequiredError();
    }
    const resolution = resolveModelForReady(
      modelId,
      models,
      providers,
      this.providerService.getDefaultProviderId(),
    );
    if (!resolution.resolved) {
      throw unresolvedModelError(modelId, resolution.reason, configured);
    }

    const model = effectiveModelConfig(configured as ModelRecord);
    const providerId = model.providerId ?? model.provider ?? this.providerService.getDefaultProviderId();
    const provider =
      providerId === undefined ? undefined : this.providerService.getProviderConfig(providerId);
    const providerName = (providerId ?? providerNameFromFlatModel(model)) as string;

    const auth = resolveModelAuthMaterial({
      modelId: modelId as string,
      model,
      provider,
      providerName,
    });
    if (auth.apiKey !== undefined) return;
    if (auth.aws !== undefined) return;
    if (auth.apiKeyEnv !== undefined) {
      if (nonEmpty(process.env[auth.apiKeyEnv]) !== undefined) return;
      throw new AuthCredentialEnvMissingError(providerName, auth.apiKeyEnv);
    }
    if (auth.oauth !== undefined) {
      const providerKey = auth.oauthProviderKey ?? providerName;
      const token = await this.oauth.getCachedAccessToken(providerKey, auth.oauth);
      if (nonEmpty(token) !== undefined) return;
      throw new AuthTokenMissingError(providerKey);
    }
    if (provider?.type === 'vertexai') return;
    throw new AuthTokenMissingError(providerName);
  }
}

function unresolvedModelError(
  modelId: string | undefined,
  reason: ModelReadyFailureReason,
  configured: ModelRecord | undefined,
): AuthModelNotResolvedError {
  if (reason === 'no-default') {
    return new AuthModelNotResolvedError(undefined);
  }
  if (reason === 'provider-missing' && configured !== undefined) {
    const model = effectiveModelConfig(configured);
    return new AuthModelNotResolvedError(modelId, model.providerId ?? model.provider);
  }
  return new AuthModelNotResolvedError(modelId);
}

function isProviderlessModel(model: ModelRecord | undefined): boolean {
  if (model === undefined) return false;
  const effective = effectiveModelConfig(model);
  return (
    effective.providerId === undefined &&
    effective.provider === undefined &&
    providerNameFromFlatModel(effective) !== undefined
  );
}

registerScopedService(LifecycleScope.App, IOAuthService, OAuthService, ScopeActivation.OnScopeCreated, 'auth');
registerScopedService(
  LifecycleScope.App,
  IAuthSummaryService,
  AuthSummaryService,
  ScopeActivation.OnScopeCreated,
  'auth',
);
