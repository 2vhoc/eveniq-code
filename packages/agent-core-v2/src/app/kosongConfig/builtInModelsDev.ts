declare const __EVENIQ_CODE_BUILT_IN_CATALOG__: string | undefined;

export const BUILT_IN_MODELS_DEV_JSON: string | undefined =
  typeof __EVENIQ_CODE_BUILT_IN_CATALOG__ === 'string'
    ? __EVENIQ_CODE_BUILT_IN_CATALOG__
    : undefined;
