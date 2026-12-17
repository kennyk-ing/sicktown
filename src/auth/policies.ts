import { hasPermission } from "./permissions";
import type { Roles } from "./roles";

export type Account = {
  id: string;
  roles: Roles;
};

function canManageAccount(actor: Account, target: Account): boolean {
  if (actor.id === target.id) {
    return false;
  }

  if (target.roles.siteAdmin || target.roles.leagueRole === "leagueAdmin") {
    return actor.roles.siteAdmin;
  }

  return true;
}

export function canSuspendAccount(actor: Account, target: Account): boolean {
  return (
    hasPermission(actor.roles, { user: ["ban"] }) &&
    canManageAccount(actor, target)
  );
}

export function canRevokeSessions(actor: Account, target: Account): boolean {
  return (
    hasPermission(actor.roles, { session: ["revoke"] }) &&
    canManageAccount(actor, target)
  );
}
