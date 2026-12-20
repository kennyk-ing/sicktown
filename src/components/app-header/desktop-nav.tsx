import { Link } from "@tanstack/react-router";
import { useNavItems } from "./nav-items";

export function DesktopNav() {
  const navItems = useNavItems();

  return (
    <nav
      aria-label="Main navigation"
      className="hidden items-center gap-1 md:flex"
    >
      {navItems.map(({ label, ...options }) => (
        <Link
          key={options.to}
          {...options}
          className="rounded-md px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-2 focus-visible:outline-ring data-[status=active]:bg-accent data-[status=active]:text-accent-foreground"
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}
