export interface RatingModelRoute {
  readonly modelId: string | undefined;
  readonly baseUrl: string | undefined;
}

export function kfcModelIdOf(_route: RatingModelRoute): string | undefined {
  return undefined;
}
