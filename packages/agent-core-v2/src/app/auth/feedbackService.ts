import { LifecycleScope } from '#/app/scopes';
import { ScopeActivation, registerScopedService } from '#/_base/di/scope';

import {
  IFeedbackService,
  type FeedbackAvailability,
  type FeedbackSubmitInput,
  type FeedbackSubmitResult,
} from './feedback';

export const CODEBASE_ARCHIVE_FILENAME = 'repo.zip';
export const SESSION_ARCHIVE_FILENAME = 'session.zip';

export class FeedbackService implements IFeedbackService {
  declare readonly _serviceBrand: undefined;

  async availability(): Promise<FeedbackAvailability> {
    return { kind: 'error', message: 'Cloud feedback is disabled in Eveniq Code.' };
  }

  async submit(_input: FeedbackSubmitInput): Promise<FeedbackSubmitResult> {
    return { kind: 'error', message: 'Cloud feedback is disabled in Eveniq Code.' };
  }
}

registerScopedService(
  LifecycleScope.App,
  IFeedbackService,
  FeedbackService,
  ScopeActivation.OnScopeCreated,
  'auth',
);
