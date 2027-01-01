import { Link, useHydrated, useRouter } from "@tanstack/react-router";
import { ChevronDownIcon } from "lucide-react";
import { useRef, useState } from "react";
import { ConfirmDialog } from "#/components/confirm-dialog";
import { Button } from "#/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLinkItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "#/components/ui/dropdown-menu";
import { Spinner } from "#/components/ui/spinner";
import { toast } from "#/components/ui/toast";
import * as rulesetsApi from "../api";

type RulesetActionsProps = {
  rulesetId: string;
  name: string;
  version: number;
  locked: boolean;
  retired: boolean;
};

export function RulesetActions({
  rulesetId,
  name,
  version,
  locked,
  retired,
}: RulesetActionsProps) {
  const router = useRouter();
  const hydrated = useHydrated();
  const trigger = useRef<HTMLButtonElement>(null);

  const [dialog, setDialog] = useState<"retire" | "delete" | null>(null);
  const [isRestoring, setIsRestoring] = useState(false);

  async function setRetired(retired: boolean) {
    const result = await rulesetsApi.setRulesetRetired({
      data: {
        id: rulesetId,
        retired,
      },
    });

    if (result.status === "not-found") {
      return {
        success: false,
        error: "This ruleset no longer exists.",
      } as const;
    }

    if (result.status === "assigned") {
      return {
        success: false,
        error:
          "This ruleset is assigned to a draft, scheduled or postponed tournament. Remove or replace the assignment before retiring it.",
      } as const;
    }

    // Refresh the displayed status even if another administrator
    // has already completed the requested action.
    await router.invalidate({ sync: true });

    return { success: true } as const;
  }

  async function handleRestore() {
    setIsRestoring(true);

    try {
      const result = await setRetired(false);

      if (!result.success) {
        toast.add({
          type: "error",
          title: result.error,
        });

        return;
      }

      toast.add({
        type: "success",
        title: "Ruleset restored",
      });
    } catch (error) {
      console.error(error);

      toast.add({
        type: "error",
        title: "Unable to restore ruleset. Please try again.",
      });
    } finally {
      setIsRestoring(false);
    }
  }

  async function handleDelete() {
    const result = await rulesetsApi.deleteRuleset({
      data: {
        id: rulesetId,
        version,
      },
    });

    switch (result.status) {
      case "not-found":
        return {
          success: false,
          error: "This ruleset no longer exists.",
        } as const;

      case "locked":
        return {
          success: false,
          error: "This ruleset has been locked and cannot be deleted.",
        } as const;

      case "stale":
        return {
          success: false,
          error:
            "This ruleset has changed since you opened it. Cancel and reload the page to review the latest configuration before deleting it.",
        } as const;

      case "assigned":
        return {
          success: false,
          error:
            "This ruleset is still referenced by a tournament, including possibly a cancelled tournament. Remove the assignment before deleting it.",
        } as const;

      case "deleted":
        // Leave the deleted ruleset's detail page before refreshing route data.
        await router.navigate({
          to: "/rulesets",
          replace: true,
        });

        await router.invalidate({ sync: true });

        return { success: true } as const;
    }
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          ref={trigger}
          disabled={!hydrated || isRestoring}
          render={<Button variant="outline" className="min-h-11 px-4" />}
        >
          {isRestoring ? (
            <>
              <Spinner aria-hidden="true" data-icon="inline-start" />
              Restoring...
            </>
          ) : (
            <>
              Actions
              <ChevronDownIcon aria-hidden="true" data-icon="inline-end" />
            </>
          )}
        </DropdownMenuTrigger>

        <DropdownMenuContent
          align="end"
          className="w-48"
          finalFocus={dialog === null ? undefined : false}
        >
          {!locked && !retired && (
            <DropdownMenuLinkItem
              className="min-h-11"
              closeOnClick
              render={
                <Link to="/rulesets/$rulesetId/edit" params={{ rulesetId }} />
              }
            >
              Edit ruleset
            </DropdownMenuLinkItem>
          )}

          <DropdownMenuLinkItem
            className="min-h-11"
            closeOnClick
            render={
              <Link to="/rulesets/new" search={{ duplicateFrom: rulesetId }} />
            }
          >
            Duplicate ruleset
          </DropdownMenuLinkItem>

          {retired ? (
            <DropdownMenuItem className="min-h-11" onClick={handleRestore}>
              Restore ruleset
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem
              className="min-h-11"
              onClick={() => setDialog("retire")}
            >
              Retire ruleset
            </DropdownMenuItem>
          )}

          {!locked && (
            <>
              <DropdownMenuSeparator />

              <DropdownMenuItem
                className="min-h-11"
                variant="destructive"
                onClick={() => setDialog("delete")}
              >
                Delete ruleset
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      <ConfirmDialog
        control={{
          open: dialog === "retire",
          onOpenChange: (open) => setDialog(open ? "retire" : null),
          finalFocus: trigger,
        }}
        action="Retire ruleset"
        description={`"${name}" will no longer be available for new tournaments or seasons. You can still view, duplicate or restore it at any time.`}
        pendingLabel="Retiring..."
        successMessage="Ruleset retired"
        onConfirm={() => setRetired(true)}
      />

      <ConfirmDialog
        control={{
          open: dialog === "delete",
          onOpenChange: (open) => setDialog(open ? "delete" : null),
          finalFocus: trigger,
        }}
        action="Delete ruleset"
        description={`"${name}" and all of its rebuys, add-ons, bonuses and payout tiers will be permanently deleted. This action cannot be undone.`}
        pendingLabel="Deleting..."
        successMessage="Ruleset deleted"
        destructive
        onConfirm={handleDelete}
      />
    </>
  );
}
