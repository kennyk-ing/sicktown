import { useHydrated } from "@tanstack/react-router";
import { LogOutIcon, UserRoundIcon } from "lucide-react";
import { Button } from "#/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "#/components/ui/dropdown-menu";

type AccountMenuProps = {
  name: string;
  email: string;
  isSigningOut: boolean;
  onSignOut: () => void;
};

export function AccountMenu({
  name,
  email,
  isSigningOut,
  onSignOut,
}: AccountMenuProps) {
  const hydrated = useHydrated();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        disabled={!hydrated || isSigningOut}
        render={<Button variant="ghost" size="icon" className="size-11" />}
        aria-label="Account menu"
      >
        <UserRoundIcon className="size-5" aria-hidden="true" />
      </DropdownMenuTrigger>

      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuGroup>
          <DropdownMenuLabel>
            <div className="flex flex-col gap-1">
              <span className="truncate font-medium">{name}</span>
              <span className="truncate text-xs text-muted-foreground">
                {email}
              </span>
            </div>
          </DropdownMenuLabel>
        </DropdownMenuGroup>

        <DropdownMenuSeparator />

        <DropdownMenuItem disabled={isSigningOut} onClick={onSignOut}>
          <LogOutIcon aria-hidden="true" />
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
