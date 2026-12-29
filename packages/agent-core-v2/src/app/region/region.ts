import { createDecorator, type ServiceIdentifier } from '#/_base/di/instantiation';

export type EveniqRegion = 'global';

export interface EveniqRegionResolution {
  readonly region: EveniqRegion;
  readonly source: 'default';
}

export interface IRegionService {
  readonly _serviceBrand: undefined;

  current(): EveniqRegionResolution;
  getRegionAsync(): Promise<EveniqRegion>;
}

export const IRegionService: ServiceIdentifier<IRegionService> =
  createDecorator<IRegionService>('regionService');
