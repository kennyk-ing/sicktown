import { getRequestHeaders } from "@tanstack/react-start/server";
import { auth } from "./auth.server";
import { roleSchema } from "./roles";

export async function getCurrentSession() {
  const result = await auth.api.getSession({
    headers: getRequestHeaders(),
  });

  if (!result) {
    return { status: "unauthenticated" } as const;
  }

  const { user, session } = result;
  const role = roleSchema.safeParse(user.role);

  if (user.banned || !role.success) {
    return { status: "forbidden" } as const;
  }

  return {
    status: "authenticated",
    user: { ...user, role: role.data },
    session,
  } as const;
}
