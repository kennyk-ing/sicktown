import { Link } from "@tanstack/react-router";
import { useRef } from "react";
import { ThemeToggle } from "../theme/theme-toggle";
import { DesktopNav } from "./desktop-nav";
import { MobileNav } from "./mobile-nav";

export function AppHeader() {
  const headerRef = useRef<HTMLElement>(null);

  return (
    <header ref={headerRef} className="relative z-50 border-b bg-background">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <Link to="/" className="text-lg font-semibold tracking-tight">
          Sicktown
        </Link>

        <div className="flex items-center gap-2">
          <DesktopNav />
          <ThemeToggle />
          <MobileNav anchor={headerRef} />
        </div>
      </div>
    </header>
  );
}
