import { linkOptions, useRouteContext } from "@tanstack/react-router";

const navItems = linkOptions([
  {
    to: "/",
    label: "Home",
    activeOptions: { exact: true },
  },
  {
    to: "/players",
    label: "Players",
  },
]);

const adminNavItems = linkOptions([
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

  return role === "admin" ? [...navItems, ...adminNavItems] : navItems;
}
