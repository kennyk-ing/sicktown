import {
  createAccessControl,
  type RoleAuthorizeRequest,
} from "better-auth/plugins/access";
import { defaultStatements } from "better-auth/plugins/admin/access";
import { type Roles, toBetterAuthRoles } from "./roles";

const statements = {
  ...defaultStatements,
  player: ["create", "update"],
  account: ["view"],
} as const;

export const ac = createAccessControl(statements);

const directorPermissions = {
  player: ["create"],
} as const;

const accountPermissions = {
  account: ["view"],
  user: ["ban"],
  session: ["revoke"],
} as const;

const leagueAdminPermissions = {
  ...accountPermissions,
  player: ["create", "update"],
} as const;

export const roles = {
  user: ac.newRole({}),
  scorekeeper: ac.newRole({}),
  tournamentDirector: ac.newRole(directorPermissions),
  leagueAdmin: ac.newRole(leagueAdminPermissions),
  admin: ac.newRole(accountPermissions),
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
