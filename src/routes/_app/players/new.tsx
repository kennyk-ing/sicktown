import {
  createFileRoute,
  Link,
  redirect,
  useHydrated,
  useRouter,
} from "@tanstack/react-router";
import { cn } from "cn";
import { useState } from "react";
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

type CreatePlayerResult = Awaited<ReturnType<typeof playersApi.createPlayer>>;
type EmailConflict = Extract<CreatePlayerResult, { status: "email-in-use" }>;

export const Route = createFileRoute("/_app/players/new")({
  beforeLoad: ({ context }) => {
    if (context.user.role !== "admin") {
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
  const [emailConflict, setEmailConflict] = useState<EmailConflict | null>(
    null,
  );

  const defaultValues: CreatePlayerInput = {
    firstName: "",
    lastName: "",
    email: "",
  };

  const form = useAppForm({
    defaultValues,
    validators: {
      onSubmit: createPlayerSchema,
    },
    onSubmit: async ({ value }) => {
      setSubmitError(null);
      setEmailConflict(null);

      let result: CreatePlayerResult;

      try {
        result = await playersApi.createPlayer({ data: value });
      } catch (error) {
        console.error(error);
        setSubmitError("Unable to create player. Please try again.");
        return;
      }

      if (result.status === "email-in-use") {
        setEmailConflict(result);
        return;
      }

      switch (result.accountStatus) {
        case "not-requested":
          toast.add({
            type: "success",
            title: "Player created",
          });
          break;

        case "created":
          toast.add({
            type: "success",
            title: "Player and user account created",
          });
          break;

        case "email-in-use":
          toast.add({
            type: "warning",
            title: "Player created",
            description: "The email address is already in use.",
          });
          break;

        default:
          toast.add({
            type: "warning",
            title: "Player created",
            description: "Account provisioning could not be completed.",
          });
          break;
      }

      await router.invalidate();

      if (
        result.accountStatus === "not-requested" ||
        result.accountStatus === "created"
      ) {
        await router.navigate({ to: "/players" });
      } else {
        await router.navigate({
          to: "/players/$playerId",
          params: { playerId: result.player.id },
        });
      }
    },
  });

  return (
    <div className="flex w-full max-w-lg flex-col gap-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Add player</h1>
        <p className="text-sm text-muted-foreground">
          Create a player with an optional user account.
        </p>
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

              <section className="space-y-4 border-t pt-4">
                <div className="space-y-1">
                  <h2 className="font-medium">User account (optional)</h2>
                  <p className="text-sm text-muted-foreground">
                    Leave the email address blank to create a player without a
                    user account. Password setup is not yet available.
                  </p>
                </div>

                <FieldGroup>
                  <form.AppField
                    name="email"
                    listeners={{
                      onChange: () => setEmailConflict(null),
                    }}
                  >
                    {(field) => (
                      <field.TextField
                        label="Email address"
                        type="email"
                        autoComplete="off"
                        serverError={
                          emailConflict ? (
                            <div className="space-y-1">
                              <p>
                                This email address is already associated with a
                                user account.
                              </p>

                              {emailConflict.existingPlayer ? (
                                <p>
                                  Associated player:{" "}
                                  <Link
                                    to="/players/$playerId"
                                    params={{
                                      playerId: emailConflict.existingPlayer.id,
                                    }}
                                    className="font-medium underline underline-offset-4"
                                  >
                                    {emailConflict.existingPlayer.firstName}{" "}
                                    {emailConflict.existingPlayer.lastName}
                                  </Link>{" "}
                                  (
                                  {emailConflict.existingPlayer.isActive
                                    ? "Active"
                                    : "Inactive"}
                                  )
                                </p>
                              ) : (
                                <p>
                                  The existing account is not associated with a
                                  player.
                                </p>
                              )}
                            </div>
                          ) : undefined
                        }
                      />
                    )}
                  </form.AppField>
                </FieldGroup>
              </section>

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
