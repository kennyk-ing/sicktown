import {
  createFileRoute,
  Link,
  redirect,
  useHydrated,
  useRouter,
} from "@tanstack/react-router";
import { cn } from "cn";
import { useState } from "react";
import { hasPermission } from "#/auth/permissions";
import { Button, buttonVariants } from "#/components/ui/button";
import { FieldGroup } from "#/components/ui/field";
import { Spinner } from "#/components/ui/spinner";
import { toast } from "#/components/ui/toast";
import * as playersApi from "#/features/players/api";
import {
  type CreatePlayerInput,
  createPlayerSchema,
} from "#/features/players/schemas";
import { useAppForm } from "#/hooks/form";

export const Route = createFileRoute("/_app/players/new")({
  beforeLoad: ({ context }) => {
    if (!hasPermission(context.user.roles, { player: ["create"] })) {
      throw redirect({
        to: "/access-denied",
        replace: true,
      });
    }
  },
  component: RouteComponent,
  head: () => ({
    meta: [{ title: "Add player | Sicktown Poker" }],
  }),
});

function RouteComponent() {
  const hydrated = useHydrated();
  const router = useRouter();

  const [submitError, setSubmitError] = useState<string | null>(null);

  const defaultValues: CreatePlayerInput = {
    firstName: "",
    lastName: "",
  };

  const form = useAppForm({
    defaultValues,
    validators: {
      onSubmit: createPlayerSchema,
    },
    onSubmit: async ({ value }) => {
      setSubmitError(null);

      try {
        await playersApi.createPlayer({ data: value });
      } catch (error) {
        console.error(error);
        setSubmitError("Unable to create player. Please try again.");
        return;
      }

      toast.add({
        type: "success",
        title: "Player created",
      });

      await router.invalidate();
      await router.navigate({ to: "/players" });
    },
  });

  return (
    <div className="flex w-full max-w-lg flex-col gap-6">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Add player</h1>
      </header>

      <form
        method="post"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          form.handleSubmit();
        }}
      >
        <form.Subscribe selector={(state) => state.isSubmitting}>
          {(isSubmitting) => (
            <fieldset
              disabled={!hydrated || isSubmitting}
              className="flex flex-col gap-6"
            >
              <FieldGroup>
                <form.AppField name="firstName">
                  {(field) => (
                    <field.TextField
                      label="First Name"
                      required
                      autoComplete="off"
                    />
                  )}
                </form.AppField>

                <form.AppField name="lastName">
                  {(field) => (
                    <field.TextField
                      label="Last Name"
                      required
                      autoComplete="off"
                    />
                  )}
                </form.AppField>
              </FieldGroup>

              {submitError && (
                <p role="alert" className="text-destructive">
                  {submitError}
                </p>
              )}

              <div className="flex flex-col gap-2 border-t pt-4 sm:flex-row sm:justify-end">
                <Link
                  to="/players"
                  className={cn(
                    buttonVariants({
                      variant: "outline",
                      className: "min-h-11 px-4",
                    }),
                  )}
                >
                  Cancel
                </Link>

                <Button
                  type="submit"
                  disabled={isSubmitting}
                  className="min-h-11 px-4"
                >
                  {isSubmitting && (
                    <Spinner aria-hidden="true" data-icon="inline-start" />
                  )}
                  {isSubmitting ? "Creating..." : "Create player"}
                </Button>
              </div>
            </fieldset>
          )}
        </form.Subscribe>
      </form>
    </div>
  );
}
