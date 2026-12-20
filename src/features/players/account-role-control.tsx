import { useHydrated, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import type { Role } from "#/auth/roles";
import { Button } from "#/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "#/components/ui/dialog";
import { Spinner } from "#/components/ui/spinner";
import { toast } from "#/components/ui/toast";
import * as playersApi from "./api";
import { RoleSelector } from "./role-selector";

type AccountRoleControlProps = {
  playerId: string;
  currentRole: Role;
  isSelf: boolean;
};

export function AccountRoleControl({
  playerId,
  currentRole,
  isSelf,
}: AccountRoleControlProps) {
  const router = useRouter();
  const hydrated = useHydrated();

  const [open, setOpen] = useState(false);
  const [expectedRole, setExpectedRole] = useState(currentRole);
  const [selectedRole, setSelectedRole] = useState(currentRole);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const roleChanged = selectedRole !== expectedRole;
  const promotingAdmin = roleChanged && selectedRole === "admin";
  const demotingAdmin = roleChanged && expectedRole === "admin";

  function handleOpenChange(nextOpen: boolean) {
    if (isSubmitting) {
      return;
    }

    if (nextOpen) {
      // Remember the role shown when the dialog opened. A background
      // refresh must not change which role the administrator expects.
      setExpectedRole(currentRole);
      setSelectedRole(currentRole);
      setSubmitError(null);
    }

    setOpen(nextOpen);
  }

  async function handleSubmit() {
    setIsSubmitting(true);
    setSubmitError(null);

    try {
      const result = await playersApi.changePlayerAccountRole({
        data: {
          playerId,
          expectedRole,
          newRole: selectedRole,
        },
      });

      switch (result.status) {
        case "account-not-found":
          setSubmitError("This account was not found.");
          return;

        case "last-active-admin":
          setSubmitError(
            "Assign another administrator before removing the last active administrator.",
          );
          return;

        case "role-changed":
          setOpen(false);
          toast.add({
            type: "error",
            title: "Role change canceled",
            description:
              "This account's role has changed. Review its current role and try again.",
          });
          break;

        case "updated":
          setOpen(false);
          toast.add({
            type: "success",
            title: "Role updated",
          });
          break;
      }
    } catch (error) {
      console.error(error);
      setSubmitError("Unable to change the role. Please try again.");
      return;
    } finally {
      setIsSubmitting(false);
    }

    // Refresh the account details and authenticated user. Changing
    // our own role revokes our session and triggers the login redirect.
    await router.invalidate();
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger
        render={
          <Button
            variant="outline"
            disabled={!hydrated || isSubmitting}
            className="min-h-11 px-4"
          />
        }
      >
        Change role
      </DialogTrigger>

      <DialogContent
        className="max-h-[90dvh] overflow-y-auto sm:max-w-md"
        showCloseButton={!isSubmitting}
      >
        <DialogHeader>
          <DialogTitle>Change role</DialogTitle>
          <DialogDescription>
            Changing this account's role will sign the user out of all active
            sessions.
          </DialogDescription>
        </DialogHeader>

        <RoleSelector
          value={selectedRole}
          onChange={setSelectedRole}
          disabled={isSubmitting}
        />

        {promotingAdmin && (
          <p className="text-sm font-medium">
            This user will gain full administrative access, including the
            ability to manage other administrators.
          </p>
        )}

        {demotingAdmin && (
          <p className="text-sm font-medium text-destructive">
            {isSelf
              ? "You will lose administrative access and be signed out immediately."
              : "This user will lose administrative access."}
          </p>
        )}

        {submitError && (
          <p role="alert" className="text-sm text-destructive">
            {submitError}
          </p>
        )}

        <DialogFooter>
          <DialogClose
            disabled={isSubmitting}
            render={<Button variant="outline" />}
          >
            Cancel
          </DialogClose>

          <Button
            variant={demotingAdmin ? "destructive" : "default"}
            disabled={!roleChanged || isSubmitting}
            onClick={handleSubmit}
          >
            {isSubmitting && (
              <Spinner aria-hidden="true" data-icon="inline-start" />
            )}

            {isSubmitting ? "Changing..." : "Change role"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
