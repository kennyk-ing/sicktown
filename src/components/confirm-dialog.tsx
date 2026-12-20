import { useHydrated } from "@tanstack/react-router";
import { type ReactNode, useState } from "react";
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
  children?: ReactNode;
  onConfirm: (data: FormData) => Promise<ConfirmResult>;
};

export function ConfirmDialog({
  action,
  description,
  pendingLabel,
  successMessage,
  destructive = false,
  children,
  onConfirm,
}: ConfirmDialogProps) {
  const hydrated = useHydrated();

  const [open, setOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  async function handleConfirm(data: FormData) {
    setIsSubmitting(true);
    setSubmitError(null);

    try {
      const result = await onConfirm(data);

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
        <form
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            void handleConfirm(new FormData(event.currentTarget));
          }}
        >
          <AlertDialogHeader>
            <AlertDialogTitle>{action}?</AlertDialogTitle>
            <AlertDialogDescription>{description}</AlertDialogDescription>
          </AlertDialogHeader>

          {children}

          {submitError && (
            <p role="alert" className="text-sm text-destructive">
              {submitError}
            </p>
          )}

          <AlertDialogFooter>
            <AlertDialogCancel type="button" disabled={isSubmitting}>
              Cancel
            </AlertDialogCancel>

            <Button
              type="submit"
              variant={destructive ? "destructive" : "default"}
              disabled={isSubmitting}
            >
              {isSubmitting && (
                <Spinner aria-hidden="true" data-icon="inline-start" />
              )}

              {isSubmitting ? pendingLabel : action}
            </Button>
          </AlertDialogFooter>
        </form>
      </AlertDialogContent>{" "}
    </AlertDialog>
  );
}
