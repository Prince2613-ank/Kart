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

export const PasswordLoginRequestSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address"),
  password: z.string().min(6, "Password must be at least 6 characters").max(128),
  deviceId: z.string().trim().max(128).optional(),
  altchaPayload: z.string().min(8).optional(),
});
export type PasswordLoginRequest = z.infer<typeof PasswordLoginRequestSchema>;

export const PasswordRegisterRequestSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address"),
  password: z.string().min(8, "Password must be at least 8 characters").max(128),
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(80),
  deviceId: z.string().trim().max(128).optional(),
});
export type PasswordRegisterRequest = z.infer<typeof PasswordRegisterRequestSchema>;

export const SetPasswordRequestSchema = z.object({
  currentPassword: z.string().min(6).max(128).optional(),
  newPassword: z.string().min(8, "New password must be at least 8 characters").max(128),
});
export type SetPasswordRequest = z.infer<typeof SetPasswordRequestSchema>;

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
