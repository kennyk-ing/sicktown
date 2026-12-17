import {
  createFileRoute,
  Link,
  notFound,
  redirect,
  useHydrated,
  useRouter,
} from "@tanstack/react-router";
import { cn } from "cn";
import { useState } from "react";
import { hasPermission } from "#/auth/permissions";
import { Button, buttonVariants } from "#/components/ui/button";
import { Checkbox } from "#/components/ui/checkbox";
import { Field, FieldGroup, FieldLabel } from "#/components/ui/field";
import { Spinner } from "#/components/ui/spinner";
import { toast } from "#/components/ui/toast";
import * as playersApi from "#/features/players/api";
import { updatePlayerSchema } from "#/features/players/schemas";
import { useAppForm } from "#/hooks/form";
import { idSchema } from "#/lib/validation";

export const Route = createFileRoute("/_app/players/$playerId/edit")({
  beforeLoad: ({ context }) => {
    if (!hasPermission(context.user.roles, { player: ["update"] })) {
      throw redirect({
        to: "/access-denied",
        replace: true,
      });
    }
  },
  loader: async ({ params }) => {
    const parsedId = idSchema.safeParse(params.playerId);

    if (!parsedId.success) {
      throw notFound();
    }

    const player = await playersApi.findPlayerById({
      data: parsedId.data,
    });

    if (!player) {
      throw notFound();
    }

    return player;
  },
  component: RouteComponent,
  head: () => ({
    meta: [{ title: "Edit player | Sicktown Poker" }],
  }),
});

function RouteComponent() {
  const hydrated = useHydrated();
  const router = useRouter();

  const [submitError, setSubmitError] = useState<string | null>(null);

  const player = Route.useLoaderData();

  const form = useAppForm({
    defaultValues: {
      id: player.id,
      firstName: player.firstName,
      lastName: player.lastName,
      isActive: player.isActive,
    },
    validators: {
      onSubmit: updatePlayerSchema,
    },
    onSubmit: async ({ value }) => {
      setSubmitError(null);

      try {
        const updatedPlayer = await playersApi.updatePlayer({
          data: value,
        });

        if (!updatedPlayer) {
          setSubmitError("This player does not exist.");
          return;
        }
      } catch (error) {
        console.error(error);
        setSubmitError("Unable to update player. Please try again.");
        return;
      }

      toast.add({
        type: "success",
        title: "Player updated",
      });

      await router.invalidate();
      await router.navigate({
        to: "/players/$playerId",
        params: { playerId: player.id },
      });
    },
  });

  return (
    <div className="flex w-full max-w-lg flex-col gap-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Edit Player</h1>
        <p className="text-sm text-muted-foreground">
          Update player information.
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
            <form.Field name="isActive">
              {(field) => (
                <Field orientation="horizontal" className="min-h-11">
                  <Checkbox
                    id={field.name}
                    name={field.name}
                    checked={field.state.value}
                    onCheckedChange={(checked) => field.handleChange(checked)}
                    onBlur={field.handleBlur}
                    disabled={!hydrated}
                  />
                  <FieldLabel htmlFor={field.name}>Active member</FieldLabel>
                </Field>
              )}
            </form.Field>
          </FieldGroup>

          {submitError && (
            <p role="alert" className="text-destructive">
              {submitError}
            </p>
          )}

          <div className="flex flex-col gap-2 border-t pt-4 sm:flex-row sm:justify-end">
            <Link
              to="/players/$playerId"
              params={{ playerId: player.id }}
              className={cn(
                buttonVariants({
                  variant: "outline",
                  className: "min-h-11 px-4",
                }),
              )}
            >
              Cancel
            </Link>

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
                  {isSubmitting ? "Saving..." : "Save changes"}
                </Button>
              )}
            </form.Subscribe>
          </div>
        </fieldset>
      </form>
    </div>
  );
}
