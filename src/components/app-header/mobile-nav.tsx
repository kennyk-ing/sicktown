import { Popover } from "@base-ui/react/popover";
import { Link, useHydrated } from "@tanstack/react-router";
import { LogOutIcon, MenuIcon, XIcon } from "lucide-react";
import { type RefObject, useEffect, useState } from "react";
import { Button } from "#/components/ui/button";
import { Spinner } from "#/components/ui/spinner";
import { ThemeToggle } from "../theme/theme-toggle";
import { navItems } from "./nav-items";

type MobileNavProps = {
  anchor: RefObject<HTMLElement | null>;
  user: {
    name: string;
    email: string;
    canAccessLeague: boolean;
  };
  isSigningOut: boolean;
  onSignOut: () => void;
};

export function MobileNav({
  anchor,
  user,
  isSigningOut,
  onSignOut,
}: MobileNavProps) {
  const hydrated = useHydrated();
  const [open, setOpen] = useState(false);

  // Close the mobile navigation when crossing the desktop breakpoint
  // to prevent the popover from remaining open after its trigger is hidden.
  useEffect(() => {
    // Match Tailwind's md breakpoint (768px).
    const media = window.matchMedia("(min-width: 48rem)");

    // Close the mobile menu when switching to desktop.
    function handleChange(event: MediaQueryListEvent) {
      if (event.matches) {
        setOpen(false);
      }
    }

    // Listen for changes across the breakpoint.
    media.addEventListener("change", handleChange);

    // Remove the listener when the component unmounts.
    return () => {
      media.removeEventListener("change", handleChange);
    };
  }, []);

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger
        disabled={!hydrated}
        render={
          <Button variant="ghost" size="icon" className="size-11 md:hidden" />
        }
        aria-label={open ? "Close navigation" : "Open navigation"}
      >
        {open ? <XIcon /> : <MenuIcon />}
      </Popover.Trigger>

      <Popover.Portal>
        <Popover.Backdrop className="fixed inset-0 z-30 bg-black/20 transition-opacity duration-200 data-starting-style:opacity-0 data-ending-style:opacity-0 motion-reduce:transition-none" />

        <Popover.Positioner
          anchor={anchor}
          side="bottom"
          sideOffset={0}
          collisionPadding={0}
          className="z-40"
          collisionAvoidance={{
            side: "none",
            align: "none",
            fallbackAxisSide: "none",
          }}
        >
          <Popover.Popup
            aria-label="Navigation"
            className="w-(--anchor-width) border-b bg-background text-foreground shadow-lg transition-[translate,opacity] duration-200 ease-out data-starting-style:opacity-0 data-ending-style:opacity-0 motion-safe:data-starting-style:-translate-y-8 motion-safe:data-ending-style:-translate-y-8 motion-reduce:transition-none max-h-(--available-height) overflow-y-auto overscroll-contain"
          >
            {user.canAccessLeague && (
              <nav
                aria-label="Main navigation"
                className="flex flex-col gap-1 px-4 py-3 sm:px-6"
              >
                {navItems.map(({ label, ...options }) => (
                  <Link
                    key={options.to}
                    {...options}
                    onClick={() => setOpen(false)}
                    className="flex min-h-11 items-center rounded-md px-3 font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-2 focus-visible:outline-ring data-[status=active]:bg-accent data-[status=active]:text-accent-foreground"
                  >
                    {label}
                  </Link>
                ))}
              </nav>
            )}

            <div className="flex flex-col gap-1 border-t px-4 py-3 sm:px-6">
              <div className="min-w-0 px-3 py-2">
                <p className="truncate font-medium">{user.name}</p>
                <p className="truncate text-sm text-muted-foreground">
                  {user.email}
                </p>
              </div>

              <ThemeToggle showLabel />

              <Button
                type="button"
                variant="ghost"
                className="min-h-11 w-full justify-start gap-3 px-3"
                disabled={isSigningOut}
                onClick={onSignOut}
              >
                {isSigningOut ? (
                  <Spinner className="size-5" aria-hidden="true" />
                ) : (
                  <LogOutIcon className="size-5" aria-hidden="true" />
                )}
                {isSigningOut ? "Signing out..." : "Sign out"}
              </Button>
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
