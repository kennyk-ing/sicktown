import {
  createAccessControl,
  type RoleAuthorizeRequest,
} from "better-auth/plugins/access";
import { defaultStatements } from "better-auth/plugins/admin/access";
import type { Role } from "./roles";

const statements = {
  ...defaultStatements,
  player: ["create", "update", "ban"],
  account: ["view"],
  ruleset: ["manage"],
  tournament: ["manage", "postpone"],
} as const;

export const ac = createAccessControl(statements);

const user = ac.newRole({});

const admin = ac.newRole({
  player: ["create", "update", "ban"],
  account: ["view"],
  user: ["set-role"],
  session: ["revoke"],
  ruleset: ["manage"],
  tournament: ["manage", "postpone"],
});

export const roles = {
  user,
  admin,
};

export type Permission = RoleAuthorizeRequest<typeof statements>;

export function hasPermission(role: Role, permission: Permission): boolean {
  return roles[role].authorize(permission).success;
}
