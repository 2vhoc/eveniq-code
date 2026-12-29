export {
  DeviceCodeExpiredError,
  DeviceCodeTimeoutError,
  OAuthAccessDeniedError,
  OAuthConnectionError,
  OAuthError,
  OAuthUnauthorizedError,
  OAuthWorkspaceSwitchError,
  RetryableRefreshError,
} from './errors';
export type { OAuthWorkspaceSwitchErrorOptions } from './errors';

export type {
  DeviceAuthorization,
  DeviceHeaders,
  OAuthFlowConfig,
  OAuthStorageBackend,
  TokenInfo,
  TokenInfoWire,
} from './types';
export { tokenFromWire, tokenToWire } from './types';

export type { TokenStorage } from './storage';
export { FileTokenStorage } from './storage';

export {
  assertEveniqHostIdentity,
  createEveniqDefaultHeaders,
  createEveniqDeviceHeaders,
  createEveniqDeviceId,
  createEveniqUserAgent,
  EVENIQ_CODE_CUSTOM_HEADERS_ENV,
  parseEveniqCodeCustomHeaders,
  readEveniqDeviceId,
  replaceUserAgentProduct,
} from './identity';
export type {
  CreateEveniqDeviceIdOptions,
  EveniqHostIdentity,
  EveniqIdentityOptions,
} from './identity';

export {
  apiKeyEnvMissingMessage,
  credentialConflictMessage,
  declaredProviderCredential,
  reconcileProviderCredentialUpdate,
} from './provider-credential';
export type {
  DeclaredProviderCredential,
  ProviderCredentialReconciliation,
  ProviderCredentialUpdate,
  ProviderCredentialView,
} from './provider-credential';

export { extractApiErrorCode, extractApiErrorMessage, readApiErrorDetails, readApiErrorMessage } from './api-error';
export type { ApiErrorDetails } from './api-error';

export type { OAuthTokenTransactionOptions } from './oauth-token-transaction';
export { OAuthTokenTransaction } from './oauth-token-transaction';
