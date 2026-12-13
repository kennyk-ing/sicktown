import { useForm } from "@tanstack/react-form";
import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { cn } from "cn";
import { useState } from "react";
import { Button, buttonVariants } from "#/components/ui/button";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "#/components/ui/field";
import { Input } from "#/components/ui/input";
import { Spinner } from "#/components/ui/spinner";
import { toast } from "#/components/ui/toast";
import * as playersApi from "#/features/players/api";
import { createPlayerSchema } from "#/features/players/schemas";

export const Route = createFileRoute("/players/new")({
  component: RouteComponent,
  head: () => ({
    meta: [{ title: "Add player | Sicktown Poker" }],
  }),
});

function RouteComponent() {
  const router = useRouter();

  const [submitError, setSubmitError] = useState<string | null>(null);

  const form = useForm({
    defaultValues: {
      firstName: "",
      lastName: "",
    },
    validators: {
      onSubmit: createPlayerSchema,
    },
    onSubmit: async ({ value }) => {
      setSubmitError(null);

      try {
        await playersApi.createPlayer({ data: value });
      } catch (error) {
        console.error(error);
        setSubmitError("Unable to create player. Please try again");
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
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Add player</h1>
        <p className="text-sm text-muted-foreground">All fields are required</p>
      </header>

      <form
        noValidate
        className="flex flex-col gap-6"
        onSubmit={(e) => {
          e.preventDefault();
          form.handleSubmit();
        }}
      >
        <FieldGroup>
          <form.Field name="firstName">
            {(field) => {
              const isInvalid = !field.state.meta.isValid;

              return (
                <Field data-invalid={isInvalid}>
                  <FieldLabel htmlFor={field.name}>First Name</FieldLabel>
                  <Input
                    className="h-11"
                    id={field.name}
                    name={field.name}
                    value={field.state.value}
                    onChange={(e) => field.handleChange(e.target.value)}
                    onBlur={field.handleBlur}
                    aria-invalid={isInvalid}
                    aria-describedby={
                      isInvalid ? `${field.name}-error` : undefined
                    }
                    autoComplete="off"
                    required
                  />
                  {isInvalid && (
                    <FieldError
                      id={`${field.name}-error`}
                      errors={field.state.meta.errors}
                    />
                  )}
                </Field>
              );
            }}
          </form.Field>
          <form.Field name="lastName">
            {(field) => {
              const isInvalid = !field.state.meta.isValid;

              return (
                <Field data-invalid={isInvalid}>
                  <FieldLabel htmlFor={field.name}>Last Name</FieldLabel>
                  <Input
                    className="h-11"
                    id={field.name}
                    name={field.name}
                    value={field.state.value}
                    onChange={(e) => field.handleChange(e.target.value)}
                    onBlur={field.handleBlur}
                    aria-invalid={isInvalid}
                    aria-describedby={
                      isInvalid ? `${field.name}-error` : undefined
                    }
                    autoComplete="off"
                    required
                  />
                  {isInvalid && (
                    <FieldError
                      id={`${field.name}-error`}
                      errors={field.state.meta.errors}
                    />
                  )}
                </Field>
              );
            }}
          </form.Field>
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
                {isSubmitting ? "Creating..." : "Create player"}
              </Button>
            )}
          </form.Subscribe>
        </div>
      </form>
    </div>
  );
}
