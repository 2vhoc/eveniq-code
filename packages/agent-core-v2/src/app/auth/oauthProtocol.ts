import { z } from 'zod';

import { isoDateTimeSchema } from '#/_base/utils/isoDateTime';

export const oauthFlowStatusEnum = z.enum([
  'pending',
  'authenticated',
  'denied',
  'expired',
  'cancelled',
]);
export type OAuthFlowStatus = z.infer<typeof oauthFlowStatusEnum>;

export const oauthFlowStartPendingSchema = z.object({
  flow_id: z.string().min(1),
  provider: z.string().min(1),
  status: z.literal('pending'),
  verification_uri: z.string().url(),
  verification_uri_complete: z.string().url(),
  user_code: z.string().min(1),
  expires_in: z.number().int().positive(),
  interval: z.number().int().positive(),
  expires_at: isoDateTimeSchema,
});
export type OAuthFlowStartPending = z.infer<typeof oauthFlowStartPendingSchema>;

export const oauthFlowStartAuthenticatedSchema = z.object({
  flow_id: z.string().min(1),
  provider: z.string().min(1),
  status: z.literal('authenticated'),
});
export type OAuthFlowStartAuthenticated = z.infer<typeof oauthFlowStartAuthenticatedSchema>;

export const oauthFlowStartSchema = z.discriminatedUnion('status', [
  oauthFlowStartPendingSchema,
  oauthFlowStartAuthenticatedSchema,
]);
export type OAuthFlowStart = z.infer<typeof oauthFlowStartSchema>;

export const oauthFlowSnapshotSchema = z.object({
  flow_id: z.string().min(1),
  provider: z.string().min(1),
  status: oauthFlowStatusEnum,
  verification_uri: z.string().url(),
  verification_uri_complete: z.string().url(),
  user_code: z.string().min(1),
  expires_in: z.number().int().positive(),
  expires_at: isoDateTimeSchema,
  interval: z.number().int().positive(),
  resolved_at: isoDateTimeSchema.optional(),
  error_message: z.string().optional(),
});
export type OAuthFlowSnapshot = z.infer<typeof oauthFlowSnapshotSchema>;

export const oauthLoginCancelResponseSchema = z.object({
  cancelled: z.boolean(),
  status: oauthFlowStatusEnum,
});
export type OAuthLoginCancelResponse = z.infer<typeof oauthLoginCancelResponseSchema>;

export const oauthLogoutResponseSchema = z.object({
  logged_out: z.literal(true),
  provider: z.string().min(1),
});
export type OAuthLogoutResponse = z.infer<typeof oauthLogoutResponseSchema>;

export const oauthRegionResultSchema = z.object({
  region: z.literal('global'),
});
export type OAuthRegionResult = z.infer<typeof oauthRegionResultSchema>;

const providerRefreshChangeSchema = z.object({
  provider_id: z.string().min(1),
  provider_name: z.string().min(1),
  added: z.number().int().min(0),
  removed: z.number().int().min(0),
});

const providerRefreshFailureSchema = z.object({
  provider: z.string().min(1),
  reason: z.string().min(1),
});

const retiredDefaultSchema = z.object({
  from: z.string().min(1),
  to: z.string().min(1),
  from_display_name: z.string().min(1),
});

export const refreshOAuthProviderModelsResponseSchema = z.object({
  changed: z.array(providerRefreshChangeSchema),
  unchanged: z.array(z.string().min(1)),
  failed: z.array(providerRefreshFailureSchema),
  retired_default: retiredDefaultSchema.optional(),
});
export type RefreshOAuthProviderModelsResponse = z.infer<
  typeof refreshOAuthProviderModelsResponseSchema
>;

export const oauthWorkspaceTargetSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('personal') }),
  z.object({ kind: z.literal('business'), business_id: z.string().min(1) }),
]);
export type OAuthWorkspaceTarget = z.infer<typeof oauthWorkspaceTargetSchema>;

export const oauthManagedWorkspaceSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('personal'),
    name: z.string(),
    current: z.boolean(),
    switchable: z.boolean(),
  }),
  z.object({
    kind: z.literal('business'),
    business_id: z.string(),
    name: z.string(),
    status: z.string(),
    current: z.boolean(),
    disabled: z.boolean(),
    switchable: z.boolean(),
    nickname: z.string().optional(),
    roles: z.array(z.string()),
  }),
]);
export type OAuthManagedWorkspace = z.infer<typeof oauthManagedWorkspaceSchema>;

export const oauthManagedWorkspacesResultSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('ok'), workspaces: z.array(oauthManagedWorkspaceSchema) }),
  z.object({ kind: z.literal('error'), message: z.string() }),
]);
export type OAuthManagedWorkspacesResult = z.infer<typeof oauthManagedWorkspacesResultSchema>;

export const oauthWorkspaceSwitchResponseSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('ok'), switched: z.boolean() }),
  z.object({ kind: z.literal('error'), message: z.string() }),
]);
export type OAuthWorkspaceSwitchResponse = z.infer<typeof oauthWorkspaceSwitchResponseSchema>;
