import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { Pool } from "pg";

export type PermissionAction = "view" | "create" | "edit" | "approve" | "export";
export interface AuthContext {
  userId: string;
  companyId: string;
  companyUserId: string;
  roleId: string;
  roleCode: string;
}
declare global {
  namespace Express { interface Request { auth?: AuthContext } }
}

const secret = process.env.JWT_SECRET;
if (!secret || secret.length < 32) {
  throw new Error("JWT_SECRET must be configured with at least 32 characters");
}

export function authenticate(_pool: Pool) {
  return (req: Request, res: Response, next: NextFunction) => {
    const header = req.header("authorization");
    const token = header?.startsWith("Bearer ") ? header.slice(7) : "";
    if (!token) return res.status(401).json({ success: false, error: { code: "AUTH_REQUIRED", message: "Sign in required" } });
    try {
      const payload = jwt.verify(token, secret) as jwt.JwtPayload;
      if (typeof payload.sub !== "string" || typeof payload.companyId !== "string" ||
          typeof payload.companyUserId !== "string" || typeof payload.roleId !== "string" ||
          typeof payload.roleCode !== "string") throw new Error("Invalid token claims");
      req.auth = {
        userId: payload.sub, companyId: payload.companyId,
        companyUserId: payload.companyUserId, roleId: payload.roleId,
        roleCode: payload.roleCode
      };
      next();
    } catch {
      return res.status(401).json({ success: false, error: { code: "INVALID_TOKEN", message: "Session expired or invalid. Please sign in again." } });
    }
  };
}

export function issueToken(auth: AuthContext) {
  return jwt.sign({
    companyId: auth.companyId, companyUserId: auth.companyUserId,
    roleId: auth.roleId, roleCode: auth.roleCode
  }, secret!, { subject: auth.userId, expiresIn: "8h", issuer: "ab-erp-v2" });
}

export function requirePermission(pool: Pool, moduleCode: string, action: PermissionAction) {
  const column = ({ view: "can_view", create: "can_create", edit: "can_edit", approve: "can_approve", export: "can_export" } as const)[action];
  return async (req: Request, res: Response, next: NextFunction) => {
    if (!req.auth) return res.status(401).json({ success: false, error: { code: "AUTH_REQUIRED", message: "Sign in required" } });
    if (req.auth.roleCode === "company_admin") return next();
    try {
      const result = await pool.query(
        `SELECT p.${column} AS allowed
         FROM role_module_permissions p
         JOIN modules m ON m.id = p.module_id
         WHERE p.role_id = $1 AND m.module_code = $2`,
        [req.auth.roleId, moduleCode]
      );
      if (result.rows[0]?.allowed === true) return next();
      return res.status(403).json({ success: false, error: { code: "PERMISSION_DENIED", message: "You do not have permission for this action" } });
    } catch {
      return res.status(500).json({ success: false, error: { code: "PERMISSION_CHECK_FAILED", message: "Unable to verify permission" } });
    }
  };
}
