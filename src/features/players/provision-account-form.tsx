import { useHydrated, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { Button } from "#/components/ui/button";
import { FieldGroup } from "#/components/ui/field";
import { Spinner } from "#/components/ui/spinner";
import { toast } from "#/components/ui/toast";
import { useAppForm } from "#/hooks/form";
import * as playersApi from "./api";
import { provisionPlayerAccountSchema } from "./schemas";

type ProvisionAccountFormProps = {
  playerId: string;
};

export function ProvisionAccountForm({ playerId }: ProvisionAccountFormProps) {
  const hydrated = useHydrated();
  const router = useRouter();

  const [submitError, setSubmitError] = useState<string | null>(null);

  const form = useAppForm({
    defaultValues: {
      playerId,
      email: "",
    },
    validators: {
      onSubmit: provisionPlayerAccountSchema,
    },
    onSubmit: async ({ value }) => {
      setSubmitError(null);

      try {
        const result = await playersApi.provisionPlayerAccount({
          data: value,
        });

        switch (result.status) {
          case "created":
            break;
          case "player-not-found":
            setSubmitError("This player no longer exists.");
            return;
          case "already-linked":
            setSubmitError("This player already has a user account.");
            return;
          case "email-in-use":
            setSubmitError("An account already uses this email address.");
            return;
          case "link-failed":
            setSubmitError(
              "Unable to associate the account. Refresh the page and try again.",
            );
            return;
        }
      } catch (error) {
        console.error(error);
        setSubmitError("Unable to create account. Please try again.");
        return;
      }

      toast.add({
        type: "success",
        title: "User account created",
      });

      await router.invalidate();
    },
  });

  return (
    <form
      method="post"
      noValidate
      className="border-t pt-4"
      onSubmit={(e) => {
        e.preventDefault();
        form.handleSubmit();
      }}
    >
      <fieldset disabled={!hydrated} className="flex flex-col gap-4">
        <div className="space-y-1">
          <h3 className="font-medium">Create user account</h3>
          <p className="text-sm text-muted-foreground">
            Creates an account for this player. Password setup and email
            invitations are not yet available.
          </p>
        </div>

        <FieldGroup>
          <form.AppField name="email">
            {(field) => (
              <field.TextField
                label="Email address"
                type="email"
                autoComplete="off"
                required
              />
            )}
          </form.AppField>
        </FieldGroup>

        {submitError && (
          <p role="alert" className="text-destructive">
            {submitError}
          </p>
        )}

        <div className="flex flex-col sm:flex-row sm:justify-end">
          <form.Subscribe selector={(state) => state.isSubmitting}>
            {(isSubmitting) => (
              <Button
                type="submit"
                disabled={isSubmitting}
                className="min-h-11 px-4"
              >
                {isSubmitting && (
                  <Spinner aria-hidden="true" data-icon="inline-start" />
                )}
                {isSubmitting ? "Creating..." : "Create account"}
              </Button>
            )}
          </form.Subscribe>
        </div>
      </fieldset>
    </form>
  );
}
