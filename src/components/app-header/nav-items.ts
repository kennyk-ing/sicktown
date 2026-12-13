import { linkOptions } from "@tanstack/react-router";

export const navItems = linkOptions([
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
