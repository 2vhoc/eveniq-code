import { Disposable } from '#/_base/di/lifecycle';
import { ScopeActivation, registerScopedService } from '#/_base/di/scope';
import { LifecycleScope } from '#/app/scopes';

import { IRegionService, type EveniqRegion, type EveniqRegionResolution } from './region';

export class RegionService extends Disposable implements IRegionService {
  declare readonly _serviceBrand: undefined;

  current(): EveniqRegionResolution {
    return { region: 'global', source: 'default' };
  }

  async getRegionAsync(): Promise<EveniqRegion> {
    return 'global';
  }
}

registerScopedService(
  LifecycleScope.App,
  IRegionService,
  RegionService,
  ScopeActivation.OnScopeCreated,
  'region',
);
