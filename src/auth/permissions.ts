import { createAccessControl } from "better-auth/plugins/access";
import { defaultStatements } from "better-auth/plugins/admin/access";

export const ac = createAccessControl(defaultStatements);

export const roles = {
  user: ac.newRole({}),

  admin: ac.newRole({
    user: ["create", "ban"],
  }),
};
