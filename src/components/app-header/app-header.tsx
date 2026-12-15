import { Link, useRouter } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { authClient } from "#/auth/client";
import { toast } from "#/components/ui/toast";
import { ThemeToggle } from "../theme/theme-toggle";
import { AccountMenu } from "./account-menu";
import { DesktopNav } from "./desktop-nav";
import { MobileNav } from "./mobile-nav";

type AppHeaderProps = {
  user: {
    name: string;
    email: string;
    canAccessLeague: boolean;
  } | null;
};

export function AppHeader({ user }: AppHeaderProps) {
  const headerRef = useRef<HTMLElement>(null);
  const router = useRouter();
  const [isSigningOut, setIsSigningOut] = useState(false);

  async function handleSignOut() {
    setIsSigningOut(true);

    try {
      const { error } = await authClient.signOut();

      if (error) {
        throw error;
      }

      await router.invalidate();
    } catch {
      toast.add({
        type: "error",
        title: "Unable to complete sign out. Please try again.",
      });
    } finally {
      setIsSigningOut(false);
    }
  }

  return (
    <header ref={headerRef} className="relative z-50 border-b bg-background">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <Link
          to={user ? (user.canAccessLeague ? "/" : "/access-denied") : "/login"}
          className="text-lg font-semibold tracking-tight"
        >
          Sicktown Poker
        </Link>

        <div className="flex items-center gap-2">
          {user ? (
            <>
              {user.canAccessLeague && <DesktopNav />}

              <div className="hidden items-center gap-2 md:flex">
                <ThemeToggle />
                <AccountMenu
                  name={user.name}
                  email={user.email}
                  isSigningOut={isSigningOut}
                  onSignOut={() => void handleSignOut()}
                />
              </div>

              <MobileNav
                anchor={headerRef}
                user={user}
                isSigningOut={isSigningOut}
                onSignOut={() => void handleSignOut()}
              />
            </>
          ) : (
            <ThemeToggle />
          )}
        </div>
      </div>
    </header>
  );
}
