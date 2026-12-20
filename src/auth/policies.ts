import { hasPermission } from "./permissions";
import type { Role } from "./roles";

export type Account = {
  id: string;
  role: Role;
};

export function canSuspendAccount(actor: Account, targetId: string): boolean {
  return actor.id !== targetId && hasPermission(actor.role, { user: ["ban"] });
}

export function canRevokeSessions(actor: Account, targetId: string): boolean {
  return (
    actor.id !== targetId && hasPermission(actor.role, { session: ["revoke"] })
  );
}
