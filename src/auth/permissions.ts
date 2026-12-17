import {
  createAccessControl,
  type RoleAuthorizeRequest,
} from "better-auth/plugins/access";
import { defaultStatements } from "better-auth/plugins/admin/access";
import { type Roles, toBetterAuthRoles } from "./roles";

const statements = {
  ...defaultStatements,
  player: ["create", "update"],
  account: ["viewStatus", "viewEmail"],
} as const;

export const ac = createAccessControl(statements);

const directorPermissions = {
  player: ["create"],
  account: ["viewStatus"],
  user: ["create"],
} as const;

const adminPermissions = {
  player: ["create", "update"],
  account: ["viewStatus", "viewEmail"],
  user: ["create", "ban"],
} as const;

export const roles = {
  user: ac.newRole({}),
  scorekeeper: ac.newRole({}),
  tournamentDirector: ac.newRole(directorPermissions),
  leagueAdmin: ac.newRole(adminPermissions),
  admin: ac.newRole(adminPermissions),
};

export type Permission = RoleAuthorizeRequest<typeof statements>;

export function hasPermission(
  assignedRoles: Roles,
  permission: Permission,
): boolean {
  return toBetterAuthRoles(assignedRoles).some(
    (role) => roles[role].authorize(permission).success,
  );
}
