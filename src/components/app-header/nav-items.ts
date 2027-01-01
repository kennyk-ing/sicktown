import { linkOptions, useRouteContext } from "@tanstack/react-router";
import { hasPermission } from "#/auth/permissions";

const navItems = linkOptions([
  {
    to: "/",
    label: "Home",
    activeOptions: { exact: true },
  },
  {
    to: "/tournaments",
    label: "Tournaments",
  },
  {
    to: "/players",
    label: "Players",
  },
]);

const rulesetNavItems = linkOptions([
  {
    to: "/rulesets",
    label: "Rulesets",
  },
]);

export function useNavItems() {
  const role = useRouteContext({
    from: "__root__",
    select: (context) => context.user?.role,
  });

  if (role && hasPermission(role, { ruleset: ["manage"] })) {
    return [...navItems, ...rulesetNavItems];
  }

  return navItems;
}
