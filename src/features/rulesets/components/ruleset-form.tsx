import { useHydrated } from "@tanstack/react-router";
import { FieldGroup, FieldLegend, FieldSet } from "#/components/ui/field";
import { withForm } from "#/hooks/form";
import { rulesetFormOptions } from "../form-config";
import { BonusFields } from "./bonus-fields";
import { PayoutFields } from "./payout-fields";
import { AddOnFields, RebuyFields } from "./purchase-fields";

export const RulesetForm = withForm({
  ...rulesetFormOptions,
  render: function RulesetForm({ form }) {
    const hydrated = useHydrated();

    return (
      <form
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
              <FieldGroup>
                <form.AppField name="name">
                  {(field) => (
                    <field.TextField label="Name" required autoComplete="off" />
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
            </fieldset>
          )}
        </form.Subscribe>
      </form>
    );
  },
});
