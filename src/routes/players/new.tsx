import { useForm } from "@tanstack/react-form";
import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { Button } from "#/components/ui/button";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "#/components/ui/field";
import { Input } from "#/components/ui/input";
import * as playersApi from "#/features/players/api";
import { createPlayerSchema } from "#/features/players/schemas";

export const Route = createFileRoute("/players/new")({
  component: RouteComponent,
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

      await router.invalidate();
      await router.navigate({ to: "/players" });
    },
  });

  return (
    <>
      <h1>Create Player</h1>

      <form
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
                    id={field.name}
                    name={field.name}
                    value={field.state.value}
                    onChange={(e) => field.handleChange(e.target.value)}
                    onBlur={field.handleBlur}
                    aria-invalid={isInvalid}
                  />
                  {isInvalid && <FieldError errors={field.state.meta.errors} />}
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
                    id={field.name}
                    name={field.name}
                    value={field.state.value}
                    onChange={(e) => field.handleChange(e.target.value)}
                    onBlur={field.handleBlur}
                    aria-invalid={isInvalid}
                  />
                  {isInvalid && <FieldError errors={field.state.meta.errors} />}
                </Field>
              );
            }}
          </form.Field>

          {submitError && (
            <p role="alert" className="text-destructive">
              {submitError}
            </p>
          )}

          <Link to="/players">Cancel</Link>
          <form.Subscribe selector={(state) => state.isSubmitting}>
            {(isSubmitting) => (
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting ? "Creating..." : "Create Player"}
              </Button>
            )}
          </form.Subscribe>
        </FieldGroup>
      </form>
    </>
  );
}
