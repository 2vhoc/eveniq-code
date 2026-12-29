import type { IConfigService } from '#/app/config/config';
import {
  DEFAULT_MODEL_SECTION,
  DEFAULT_PROVIDER_SECTION,
  MODELS_SECTION,
  PROVIDERS_SECTION,
  THINKING_SECTION,
} from '#/app/kosongConfig/configSection';
import type { ModelRecord } from '#/provider-catalog/model/model';
import type { ProviderConfig } from '#/provider-catalog/provider/provider';

import { SERVICES_SECTION, type ServicesConfig } from './configSection';

export interface ManagedConfigShape {
  providers?: Record<string, ProviderConfig>;
  models?: Record<string, ModelRecord>;
  services?: ServicesConfig;
  defaultModel?: string;
  thinking?: { enabled?: boolean };
  defaultProvider?: string;
}

export const MANAGED_CONFIG_SECTIONS = [
  DEFAULT_MODEL_SECTION,
  DEFAULT_PROVIDER_SECTION,
  PROVIDERS_SECTION,
  MODELS_SECTION,
  THINKING_SECTION,
  SERVICES_SECTION,
] as const;

export function readUserManagedConfigShape(config: IConfigService): ManagedConfigShape {
  const providers =
    config.inspect<Record<string, ProviderConfig>>(PROVIDERS_SECTION).userValue ?? {};
  const models = config.inspect<Record<string, ModelRecord>>(MODELS_SECTION).userValue ?? {};
  const services = config.inspect<ManagedConfigShape['services']>(SERVICES_SECTION).userValue;
  const defaultModel = config.inspect<string>(DEFAULT_MODEL_SECTION).userValue;
  const thinking = config.inspect<ManagedConfigShape['thinking']>(THINKING_SECTION).userValue;
  const defaultProvider = config.inspect<string>(DEFAULT_PROVIDER_SECTION).userValue;
  return {
    providers: { ...providers },
    models: { ...models },
    services: services === undefined ? undefined : { ...services },
    defaultModel,
    thinking: thinking === undefined ? undefined : { ...thinking },
    defaultProvider,
  };
}
