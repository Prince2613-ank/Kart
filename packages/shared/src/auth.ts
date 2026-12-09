import { z } from "zod";

export const OAuthScopeSchema = z.enum([
  "catalog:read",
  "catalog:write",
  "orders:read",
  "orders:fulfill",
]);
export type OAuthScope = z.infer<typeof OAuthScopeSchema>;

export const ActiveSessionDtoSchema = z.object({
  id: z.string().uuid(),
  deviceId: z.string(),
  deviceLabel: z.string(),
  ipAddress: z.string().nullable(),
  lastSeenAt: z.string(),
  createdAt: z.string(),
  isCurrent: z.boolean(),
});
export type ActiveSessionDto = z.infer<typeof ActiveSessionDtoSchema>;

export const PasskeyDtoSchema = z.object({
  id: z.string().uuid(),
  credentialId: z.string(),
  friendlyName: z.string(),
  deviceType: z.string(),
  backedUp: z.boolean(),
  createdAt: z.string(),
  lastUsedAt: z.string().nullable(),
});
export type PasskeyDto = z.infer<typeof PasskeyDtoSchema>;

export const PasskeyLoginOptionsRequestSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address").optional(),
});
export type PasskeyLoginOptionsRequest = z.infer<typeof PasskeyLoginOptionsRequestSchema>;

export const VerifyPasskeyRegistrationSchema = z.object({
  friendlyName: z.string().trim().min(1).max(120).optional(),
  response: z.record(z.unknown()),
});
export type VerifyPasskeyRegistrationRequest = z.infer<typeof VerifyPasskeyRegistrationSchema>;

export const VerifyPasskeyLoginSchema = z.object({
  challengeId: z.string().min(8),
  response: z.record(z.unknown()),
  deviceId: z.string().trim().max(128).optional(),
});
export type VerifyPasskeyLoginRequest = z.infer<typeof VerifyPasskeyLoginSchema>;

export const OAuthClientDtoSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  clientId: z.string(),
  scopes: z.array(OAuthScopeSchema),
  isActive: z.boolean(),
  lastUsedAt: z.string().nullable(),
  createdAt: z.string(),
});
export type OAuthClientDto = z.infer<typeof OAuthClientDtoSchema>;

export const CreateOAuthClientRequestSchema = z.object({
  name: z.string().trim().min(2).max(120),
  scopes: z.array(OAuthScopeSchema).min(1),
});
export type CreateOAuthClientRequest = z.infer<typeof CreateOAuthClientRequestSchema>;

export const CreateOAuthClientResponseSchema = OAuthClientDtoSchema.extend({
  clientSecret: z.string(),
});
export type CreateOAuthClientResponse = z.infer<typeof CreateOAuthClientResponseSchema>;

export const OAuthTokenRequestSchema = z.object({
  grant_type: z.literal("client_credentials"),
  client_id: z.string().min(4),
  client_secret: z.string().min(8),
  scope: z.string().optional(),
});
export type OAuthTokenRequest = z.infer<typeof OAuthTokenRequestSchema>;

export const OAuthTokenResponseSchema = z.object({
  access_token: z.string(),
  token_type: z.literal("Bearer"),
  expires_in: z.number().int(),
  scope: z.string(),
});
export type OAuthTokenResponse = z.infer<typeof OAuthTokenResponseSchema>;
