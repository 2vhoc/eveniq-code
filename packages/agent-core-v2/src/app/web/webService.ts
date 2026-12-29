import { LifecycleScope } from '#/app/scopes';
import { ScopeActivation, registerScopedService } from '#/_base/di/scope';

import { LocalFetchURLProvider } from './providers/local-fetch-url';
import type { UrlFetcher } from './tools/fetch-url-types';
import { IWebFetchService } from './web';

export class WebFetchService implements IWebFetchService {
  declare readonly _serviceBrand: undefined;
  private readonly localFetcher: UrlFetcher;

  constructor() {
    this.localFetcher = this.createLocalFetcher();
  }

  protected createLocalFetcher(): UrlFetcher {
    return new LocalFetchURLProvider();
  }

  getUrlFetcher(): UrlFetcher {
    return this.localFetcher;
  }
}

registerScopedService(
  LifecycleScope.App,
  IWebFetchService,
  WebFetchService,
  ScopeActivation.OnScopeCreated,
  'web',
);
