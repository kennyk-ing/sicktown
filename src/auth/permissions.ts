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

const scorekeeper = ac.newRole({
  ...user.statements,
});

const tournamentDirector = ac.newRole({
  ...scorekeeper.statements,
  player: ["create"],
  tournament: ["postpone"],
});

const admin = ac.newRole({
  ...tournamentDirector.statements,
  player: [...tournamentDirector.statements.player, "update", "ban"],
  account: ["view"],
  user: ["ban", "set-role"],
  session: ["revoke"],
  ruleset: ["manage"],
  tournament: [...tournamentDirector.statements.tournament, "manage"],
});

export const roles = {
  user,
  scorekeeper,
  tournamentDirector,
  admin,
};

export type Permission = RoleAuthorizeRequest<typeof statements>;

export function hasPermission(role: Role, permission: Permission): boolean {
  return roles[role].authorize(permission).success;
}
