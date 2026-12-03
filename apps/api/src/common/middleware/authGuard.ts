import type { UserRole } from "@kart/shared";
import type { FastifyRequest } from "fastify";
import { jwtVerify } from "jose";
import { AppError } from "../errors/AppError.js";
import { env } from "../../config/env.js";

export interface RequestAuthUser {
  id: string;
  email: string;
  role: UserRole;
}

declare module "fastify" {
  interface FastifyRequest {
    authUser?: RequestAuthUser;
  }
}

const accessSecretKey = new TextEncoder().encode(env.JWT_ACCESS_SECRET);

export async function verifyJwt(req: FastifyRequest): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    throw AppError.unauthorized("Missing or invalid Authorization header");
  }

  const token = authHeader.slice("Bearer ".length).trim();
  if (!token) {
    throw AppError.unauthorized("Empty Bearer token");
  }

  try {
    const { payload } = await jwtVerify(token, accessSecretKey);
    if (
      typeof payload.sub !== "string" ||
      typeof payload.email !== "string" ||
      typeof payload.role !== "string"
    ) {
      throw AppError.unauthorized("Invalid token claims");
    }

    req.authUser = {
      id: payload.sub,
      email: payload.email,
      role: payload.role as UserRole,
    };
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw AppError.unauthorized("Access token is invalid or expired");
  }
}

export function requireRole(...allowedRoles: UserRole[]) {
  return async (req: FastifyRequest): Promise<void> => {
    await verifyJwt(req);
    if (!req.authUser || !allowedRoles.includes(req.authUser.role)) {
      throw AppError.forbidden(`Requires one of roles: ${allowedRoles.join(", ")}`);
    }
  };
}
