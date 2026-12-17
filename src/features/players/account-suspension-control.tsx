import { useHydrated, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "#/components/ui/alert-dialog";
import { Button } from "#/components/ui/button";
import { Spinner } from "#/components/ui/spinner";
import { toast } from "#/components/ui/toast";
import * as playersApi from "./api";

type AccountSuspensionControlProps = {
  playerId: string;
  suspended: boolean;
};

export function AccountSuspensionControl({
  playerId,
  suspended,
}: AccountSuspensionControlProps) {
  const hydrated = useHydrated();
  const router = useRouter();

  const [open, setOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const action = suspended ? "Reinstate account" : "Suspend account";

  async function handleConfirm() {
    setIsSubmitting(true);
    setSubmitError(null);

    try {
      const result = await playersApi.setPlayerAccountSuspended({
        data: {
          playerId,
          suspended: !suspended,
        },
      });

      switch (result.status) {
        case "account-not-found":
          setSubmitError("This player no longer has a user account.");
          return;

        case "protected-account":
          setSubmitError("This account cannot be managed here.");
          return;

        case "last-active-admin":
          setSubmitError(
            "This account is the last active administrator for one of its roles. Assign another administrator before suspending it.",
          );
          return;

        case "updated":
          break;
      }

      setOpen(false);

      toast.add({
        type: "success",
        title: suspended ? "Account reinstated" : "Account suspended",
      });

      await router.invalidate();
    } catch (error) {
      console.error(error);
      setSubmitError("Unable to update account. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <AlertDialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (isSubmitting) {
          return;
        }

        setSubmitError(null);
        setOpen(nextOpen);
      }}
    >
      <AlertDialogTrigger
        render={
          <Button
            variant={suspended ? "outline" : "destructive"}
            disabled={!hydrated || isSubmitting}
            className="min-h-11 px-4"
          />
        }
      >
        {action}
      </AlertDialogTrigger>

      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{action}?</AlertDialogTitle>

          <AlertDialogDescription>
            {suspended
              ? "This user will be able to sign in again. Previous sessions will not be restored."
              : "This user will be signed out of all active sessions and prevented from signing in until their account is reinstated. Their player record and tournament history will be preserved."}
          </AlertDialogDescription>
        </AlertDialogHeader>

        {submitError && (
          <p role="alert" className="text-sm text-destructive">
            {submitError}
          </p>
        )}

        <AlertDialogFooter>
          <AlertDialogCancel disabled={isSubmitting}>Cancel</AlertDialogCancel>

          <Button
            type="button"
            variant={suspended ? "default" : "destructive"}
            disabled={isSubmitting}
            onClick={handleConfirm}
          >
            {isSubmitting && (
              <Spinner aria-hidden="true" data-icon="inline-start" />
            )}

            {isSubmitting
              ? suspended
                ? "Reinstating..."
                : "Suspending..."
              : action}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
