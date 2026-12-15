import {
  createFileRoute,
  redirect,
  useHydrated,
  useRouter,
} from "@tanstack/react-router";
import { useState } from "react";
import { authClient } from "#/auth/client";
import { signInSchema } from "#/auth/schemas";
import { Button } from "#/components/ui/button";
import { FieldGroup } from "#/components/ui/field";
import { Spinner } from "#/components/ui/spinner";
import { useAppForm } from "#/hooks/form";

export const Route = createFileRoute("/login")({
  beforeLoad: ({ context }) => {
    if (context.user) {
      throw redirect({
        to: "/",
        replace: true,
      });
    }
  },
  component: RouteComponent,
  head: () => ({
    meta: [{ title: "Sign in | Sicktown Poker" }],
  }),
});

function RouteComponent() {
  const hydrated = useHydrated();
  const router = useRouter();

  const [submitError, setSubmitError] = useState<string | null>(null);

  const form = useAppForm({
    defaultValues: {
      email: "",
      password: "",
    },
    validators: {
      onSubmit: signInSchema,
    },
    onSubmit: async ({ value }) => {
      setSubmitError(null);

      try {
        const { error } = await authClient.signIn.email(value);

        if (error) {
          setSubmitError(
            "Unable to sign in. Check your credentials and try again.",
          );
          return;
        }
      } catch {
        setSubmitError("Unable to connect. Please try again.");
        return;
      }

      await router.invalidate();
    },
  });

  return (
    <div className="mx-auto flex w-full max-w-sm flex-col gap-6 py-8 sm:py-16">
      <header className="space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight">Sign in</h1>
        <p className="text-sm text-muted-foreground">
          Sign in to your Sicktown Poker account.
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
        <fieldset disabled={!hydrated} className="flex flex-col gap-6">
          <FieldGroup>
            <form.AppField name="email">
              {(field) => (
                <field.TextField
                  label="Email"
                  type="email"
                  autoComplete="username"
                  required
                />
              )}
            </form.AppField>

            <form.AppField name="password">
              {(field) => (
                <field.TextField
                  label="Password"
                  type="password"
                  autoComplete="current-password"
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

          <form.Subscribe selector={(state) => state.isSubmitting}>
            {(isSubmitting) => (
              <Button
                type="submit"
                disabled={isSubmitting}
                className="min-h-11"
              >
                {isSubmitting && (
                  <Spinner aria-hidden="true" data-icon="inline-start" />
                )}
                {isSubmitting ? "Signing in..." : "Sign in"}
              </Button>
            )}
          </form.Subscribe>
        </fieldset>
      </form>
    </div>
  );
}
