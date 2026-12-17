import { useHydrated } from "@tanstack/react-router";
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

type ConfirmResult = { success: true } | { success: false; error: string };

type ConfirmDialogProps = {
  action: string;
  description: string;
  pendingLabel: string;
  successMessage: string;
  destructive?: boolean;
  onConfirm: () => Promise<ConfirmResult>;
};

export function ConfirmDialog({
  action,
  description,
  pendingLabel,
  successMessage,
  destructive = false,
  onConfirm,
}: ConfirmDialogProps) {
  const hydrated = useHydrated();

  const [open, setOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  async function handleConfirm() {
    setIsSubmitting(true);
    setSubmitError(null);

    try {
      const result = await onConfirm();

      if (!result.success) {
        setSubmitError(result.error);
        return;
      }

      setOpen(false);

      toast.add({
        type: "success",
        title: successMessage,
      });
    } catch (error) {
      console.error(error);
      setSubmitError("Unable to complete this action. Please try again.");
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
            variant={destructive ? "destructive" : "outline"}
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
          <AlertDialogDescription>{description}</AlertDialogDescription>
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
            variant={destructive ? "destructive" : "default"}
            disabled={isSubmitting}
            onClick={handleConfirm}
          >
            {isSubmitting && (
              <Spinner aria-hidden="true" data-icon="inline-start" />
            )}

            {isSubmitting ? pendingLabel : action}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
