import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { Pool } from "pg";

export type PermissionAction = "view" | "create" | "edit" | "approve" | "export" | "delete";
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

const jwtSecret = process.env.JWT_SECRET ?? "";
if (jwtSecret.length < 32) {
  throw new Error("JWT_SECRET must be configured with at least 32 characters");
}

export function authenticate(_pool: Pool) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const header = req.header("authorization");
    const token = header?.startsWith("Bearer ") ? header.slice(7) : "";
    if (!token) return res.status(401).json({ success: false, error: { code: "AUTH_REQUIRED", message: "Sign in required" } });
    try {
      const payload = jwt.verify(token, jwtSecret) as jwt.JwtPayload;
      if (typeof payload.sub !== "string" || typeof payload.companyId !== "string" ||
          typeof payload.companyUserId !== "string" || typeof payload.roleId !== "string" ||
          typeof payload.roleCode !== "string") throw new Error("Invalid token claims");
      const active = await _pool.query(
        `SELECT r.role_code
         FROM app_users u
         JOIN company_users cu ON cu.user_id=u.id
         JOIN companies c ON c.id=cu.company_id
         JOIN roles r ON r.id=cu.role_id AND r.company_id=cu.company_id
         WHERE u.id=$1 AND cu.id=$2 AND cu.company_id=$3 AND r.id=$4
           AND u.status='active' AND cu.status='active'`,
        [payload.sub, payload.companyUserId, payload.companyId, payload.roleId]
      );
      if (!active.rowCount) return res.status(401).json({ success: false, error: { code: "MEMBERSHIP_INACTIVE", message: "Company access is no longer active" } });
      const currentRoleCode = active.rows[0].role_code;
      if (typeof currentRoleCode !== "string" || currentRoleCode !== payload.roleCode) {
        return res.status(401).json({ success: false, error: { code: "ROLE_CHANGED", message: "Your company role changed. Please sign in again." } });
      }
      req.auth = {
        userId: payload.sub, companyId: payload.companyId,
        companyUserId: payload.companyUserId, roleId: payload.roleId,
        roleCode: currentRoleCode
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
  }, jwtSecret, { subject: auth.userId, expiresIn: "8h", issuer: "ab-erp-v2" });
}

export function requirePermission(pool: Pool, moduleCode: string, action: PermissionAction) {
  const column = ({ view: "can_view", create: "can_create", edit: "can_edit", approve: "can_approve", export: "can_export", delete: "can_delete" } as const)[action];
  return async (req: Request, res: Response, next: NextFunction) => {
    if (!req.auth) return res.status(401).json({ success: false, error: { code: "AUTH_REQUIRED", message: "Sign in required" } });
    if (moduleCode === "user_management" && req.auth.roleCode !== "company_admin") {
      return res.status(403).json({ success: false, error: { code: "ADMIN_ONLY", message: "User management is restricted to company administrators" } });
    }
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
