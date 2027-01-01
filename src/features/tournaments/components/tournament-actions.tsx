import { Link, useHydrated, useRouter } from "@tanstack/react-router";
import { ChevronDownIcon } from "lucide-react";
import { type RefObject, useRef, useState } from "react";
import { hasPermission } from "#/auth/permissions";
import type { Role } from "#/auth/roles";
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
import { Textarea } from "#/components/ui/textarea";
import type { TournamentStatus } from "#/db/schema";
import * as tournamentsApi from "../api";
import {
  canDeleteTournament,
  canEditTournament,
  getNextTournamentStatus,
} from "../lifecycle";
import { ScheduleDialog } from "./schedule-dialog";

type TournamentActionsProps = {
  id: string;
  name: string;
  status: TournamentStatus;
  version: number;
  scheduledAt: Date | null;
  hasRuleset: boolean;
  role: Role;
  heading: RefObject<HTMLHeadingElement | null>;
};

type Dialog = "publish" | "reschedule" | "postpone" | "cancel" | "delete";

function ReasonField({ id }: { id: string }) {
  return (
    <div className="grid gap-2">
      <label htmlFor={id} className="text-sm font-medium">
        Reason (optional)
      </label>

      <Textarea
        id={id}
        name="reason"
        rows={3}
        maxLength={500}
        aria-describedby={`${id}-description`}
      />

      <p id={`${id}-description`} className="text-sm text-muted-foreground">
        Players will be able to see this reason.
      </p>
    </div>
  );
}

export function TournamentActions({
  id,
  name,
  status,
  version,
  scheduledAt,
  hasRuleset,
  role,
  heading,
}: TournamentActionsProps) {
  const router = useRouter();
  const hydrated = useHydrated();
  const trigger = useRef<HTMLButtonElement>(null);

  const [dialog, setDialog] = useState<Dialog | null>(null);

  const canManage = hasPermission(role, { tournament: ["manage"] });

  const canPublish =
    canManage && getNextTournamentStatus(status, "publish") !== null;
  const canReschedule =
    canManage && getNextTournamentStatus(status, "reschedule") !== null;
  const canEdit = canManage && canEditTournament(status);
  const canDelete = canManage && canDeleteTournament(status);

  const canPostpone =
    hasPermission(role, { tournament: ["postpone"] }) &&
    getNextTournamentStatus(status, "postpone") !== null;

  const canCancel =
    canManage && getNextTournamentStatus(status, "cancel") !== null;

  if (!canManage && !canPostpone) {
    return null;
  }

  async function handleTransition(
    action: "postpone" | "cancel",
    formData: FormData,
  ) {
    const reason = formData.get("reason");

    const fields = {
      id,
      version,
      reason: typeof reason === "string" ? reason : null,
    };

    // Each endpoint enforces its own permission on the server.
    const result =
      action === "postpone"
        ? await tournamentsApi.postponeTournament({
            data: { ...fields, action },
          })
        : await tournamentsApi.cancelTournament({
            data: { ...fields, action },
          });

    switch (result.status) {
      case "not-found":
        return {
          success: false,
          error: "This tournament no longer exists.",
        } as const;

      case "stale":
      case "invalid-status":
        return {
          success: false,
          error:
            "This tournament has changed. Cancel and reload the page to review its current status.",
        } as const;

      case "ruleset-not-found":
      case "ruleset-retired":
      case "ruleset-ineligible":
      case "incomplete":
        return {
          success: false,
          error:
            "This tournament has an incomplete or unavailable configuration. Contact an administrator.",
        } as const;

      case "transitioned":
        await router.invalidate({ sync: true });

        // A director loses their only available action after postponement.
        if (!canManage) {
          heading.current?.focus();
        }

        return { success: true } as const;

      default:
        // The shared lifecycle service also returns scheduling results
        // for publication and rescheduling.
        return {
          success: false,
          error: "Unable to update this tournament. Please try again.",
        } as const;
    }
  }

  async function handleDelete() {
    const result = await tournamentsApi.deleteTournament({
      data: { id, version },
    });

    switch (result.status) {
      case "not-found":
        return {
          success: false,
          error: "This tournament no longer exists.",
        } as const;

      case "stale":
        return {
          success: false,
          error:
            "This tournament has changed. Cancel and reload the page before deleting it.",
        } as const;

      case "invalid-status":
        return {
          success: false,
          error: "Only draft and cancelled tournaments can be deleted.",
        } as const;

      case "deleted":
        // Leave the deleted tournament's detail page before refreshing loaders.
        await router.navigate({
          to: "/tournaments",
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
          disabled={!hydrated}
          render={
            <Button variant="outline" className="min-h-11 px-4 sm:ml-auto" />
          }
        >
          Actions
          <ChevronDownIcon aria-hidden="true" data-icon="inline-end" />
        </DropdownMenuTrigger>

        <DropdownMenuContent
          align="end"
          className="w-56"
          finalFocus={dialog === null ? undefined : false}
        >
          {canEdit && (
            <DropdownMenuLinkItem
              className="min-h-11"
              closeOnClick
              render={
                <Link
                  to="/tournaments/$tournamentId/edit"
                  params={{ tournamentId: id }}
                />
              }
            >
              Edit tournament
            </DropdownMenuLinkItem>
          )}

          {canPublish && (
            <DropdownMenuItem
              className="min-h-11"
              onClick={() => setDialog("publish")}
            >
              Publish tournament
            </DropdownMenuItem>
          )}

          {canReschedule && (
            <DropdownMenuItem
              className="min-h-11"
              onClick={() => setDialog("reschedule")}
            >
              Reschedule tournament
            </DropdownMenuItem>
          )}

          {canPostpone && (
            <DropdownMenuItem
              className="min-h-11"
              onClick={() => setDialog("postpone")}
            >
              Postpone tournament
            </DropdownMenuItem>
          )}

          {(canEdit || canPostpone) && (canCancel || canDelete) && (
            <DropdownMenuSeparator />
          )}

          {canCancel && (
            <DropdownMenuItem
              className="min-h-11"
              variant="destructive"
              onClick={() => setDialog("cancel")}
            >
              Cancel tournament
            </DropdownMenuItem>
          )}

          {canDelete && (
            <DropdownMenuItem
              className="min-h-11"
              variant="destructive"
              onClick={() => setDialog("delete")}
            >
              Delete tournament
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      <ScheduleDialog
        id={id}
        name={name}
        version={version}
        scheduledAt={scheduledAt}
        hasRuleset={hasRuleset}
        action={dialog === "reschedule" ? "reschedule" : "publish"}
        open={dialog === "publish" || dialog === "reschedule"}
        onClose={() => setDialog(null)}
        finalFocus={trigger}
      />

      <ConfirmDialog
        control={{
          open: dialog === "postpone",
          onOpenChange: (open) => setDialog(open ? "postpone" : null),
          finalFocus: trigger,
        }}
        action="Postpone tournament"
        description={`"${name}" will be marked as postponed until a new date and time are scheduled.`}
        pendingLabel="Postponing..."
        successMessage="Tournament postponed"
        onConfirm={(data) => handleTransition("postpone", data)}
      >
        <ReasonField id="postpone-reason" />
      </ConfirmDialog>

      <ConfirmDialog
        control={{
          open: dialog === "cancel",
          onOpenChange: (open) => setDialog(open ? "cancel" : null),
          finalFocus: trigger,
        }}
        action="Cancel tournament"
        description={`"${name}" will be permanently cancelled. Players will still be able to view its details and history. This action cannot be undone.`}
        pendingLabel="Cancelling..."
        successMessage="Tournament cancelled"
        destructive
        onConfirm={(data) => handleTransition("cancel", data)}
      >
        <ReasonField id="cancel-reason" />
      </ConfirmDialog>

      <ConfirmDialog
        control={{
          open: dialog === "delete",
          onOpenChange: (open) => setDialog(open ? "delete" : null),
          finalFocus: trigger,
        }}
        action="Delete tournament"
        description={
          status === "cancelled"
            ? `"${name}" and its entire change history will be permanently deleted. This action cannot be undone.`
            : `"${name}" will be permanently deleted. This action cannot be undone.`
        }
        pendingLabel="Deleting..."
        successMessage="Tournament deleted"
        destructive
        onConfirm={handleDelete}
      />
    </>
  );
}
