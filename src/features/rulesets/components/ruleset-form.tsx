import { Link, useHydrated } from "@tanstack/react-router";
import { cn } from "cn";
import { Button, buttonVariants } from "#/components/ui/button";
import { FieldGroup, FieldLegend, FieldSet } from "#/components/ui/field";
import { Spinner } from "#/components/ui/spinner";
import { withForm } from "#/hooks/form";
import { rulesetFormOptions } from "../form-config";
import { BonusFields } from "./bonus-fields";
import { PayoutFields } from "./payout-fields";
import { AddOnFields, RebuyFields } from "./purchase-fields";

export const RulesetForm = withForm({
  ...rulesetFormOptions,
  props: {
    takenName: "",
    submitError: "",
  },
  render: function RulesetForm({ form, takenName, submitError }) {
    const hydrated = useHydrated();

    return (
      <form
        id="ruleset-form"
        method="post"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          form.handleSubmit();
        }}
      >
        <form.Subscribe selector={(state) => state.isSubmitting}>
          {(isSubmitting) => (
            <fieldset
              disabled={!hydrated || isSubmitting}
              className="flex min-w-0 flex-col gap-8"
            >
              {/* General information */}
              <p className="text-sm text-muted-foreground">
                <span aria-hidden="true" className="text-destructive">
                  *
                </span>{" "}
                Required field
              </p>
              <FieldGroup>
                <form.AppField name="name">
                  {(field) => (
                    <field.TextField
                      label="Name"
                      required
                      autoComplete="off"
                      serverError={
                        takenName &&
                        field.state.value.trim().toLowerCase() ===
                          takenName.toLowerCase()
                          ? "A ruleset with this name already exists"
                          : undefined
                      }
                    />
                  )}
                </form.AppField>
                <form.AppField name="description">
                  {(field) => (
                    <field.TextField
                      label="Description (optional)"
                      autoComplete="off"
                    />
                  )}
                </form.AppField>
              </FieldGroup>

              {/* Player limits */}
              <FieldSet>
                <FieldLegend className="font-semibold tracking-tight data-[variant=legend]:text-xl">
                  Player limits
                </FieldLegend>

                <FieldGroup className="grid grid-cols-2 sm:grid-cols-3">
                  <form.AppField name="playerLimits.min">
                    {(field) => (
                      <field.NumberField
                        label="Minimum players"
                        min={2}
                        required
                      />
                    )}
                  </form.AppField>

                  <form.AppField name="playerLimits.cap">
                    {(field) => (
                      <field.NumberField
                        label="Player capacity"
                        min={2}
                        required
                      />
                    )}
                  </form.AppField>

                  <form.AppField name="playerLimits.waitlist">
                    {(field) => (
                      <field.NumberField
                        label="Waitlist capacity"
                        min={0}
                        required
                      />
                    )}
                  </form.AppField>
                </FieldGroup>
              </FieldSet>

              {/* Buy-in */}
              <FieldSet>
                <FieldLegend className="font-semibold tracking-tight data-[variant=legend]:text-xl">
                  Buy-in
                </FieldLegend>

                <FieldGroup className="grid grid-cols-2 sm:grid-cols-3">
                  <form.AppField name="buyIn.amount">
                    {(field) => (
                      <field.NumberField label="Amount ($)" min={0} required />
                    )}
                  </form.AppField>

                  <form.AppField name="buyIn.vipContribution">
                    {(field) => (
                      <field.NumberField
                        label="VIP contribution ($)"
                        min={0}
                        required
                      />
                    )}
                  </form.AppField>

                  <form.AppField name="buyIn.chips">
                    {(field) => (
                      <field.NumberField
                        label="Starting chips"
                        min={1}
                        required
                      />
                    )}
                  </form.AppField>
                </FieldGroup>
              </FieldSet>

              <RebuyFields form={form} />
              <AddOnFields form={form} />
              <BonusFields form={form} />
              <PayoutFields form={form} />
              {/* Submission feedback */}
              {submitError && (
                <p role="alert" className="text-destructive">
                  {submitError}
                </p>
              )}

              {/* Form actions */}
              <div className="flex flex-col gap-2 border-t pt-4 sm:flex-row sm:justify-end">
                <Link
                  to="/rulesets"
                  disabled={isSubmitting}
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
                  {isSubmitting ? "Creating..." : "Create ruleset"}
                </Button>
              </div>
            </fieldset>
          )}
        </form.Subscribe>
      </form>
    );
  },
});
