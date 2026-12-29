import { PERSISTENCE_MINIDB_READMODEL_ENV } from '@eveniq/agent-core-v2/persistence/configSection';

export const PRODUCT_DEFAULT_READ_MODEL: Readonly<Record<string, undefined>> = {
  [PERSISTENCE_MINIDB_READMODEL_ENV]: undefined,
};
