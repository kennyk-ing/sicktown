import { PlusIcon, Trash2Icon } from "lucide-react";
import { Button } from "#/components/ui/button";
import { FieldGroup, FieldLegend, FieldSet } from "#/components/ui/field";
import { withForm } from "#/hooks/form";
import {
  getRebuyLimitChange,
  hasCountedRebuys,
  rulesetFormOptions,
} from "../form-config";

export const RebuyFields = withForm({
  ...rulesetFormOptions,
  render: function RebuyFields({ form }) {
    return (
      <FieldSet>
        <FieldLegend className="font-semibold tracking-tight data-[variant=legend]:text-xl">
          Rebuys
        </FieldLegend>

        <form.Field name="rebuys.options">
          {(optionsField) => {
            const options = optionsField.state.value;
            const hasCounted = hasCountedRebuys(options);

            // Compare the options before and after a change so an existing
            // tournament limit isn't overwritten unnecessarily.
            function updateRebuyLimit() {
              const next = form.getFieldValue("rebuys.options");
              const change = getRebuyLimitChange(options, next);

              if (!change) return;

              form.setFieldValue("rebuys.limit", change.limit);
              form.setFieldValue("rebuys.unlimited", change.unlimited);
            }

            function addRebuy() {
              optionsField.pushValue({
                name: "",
                description: "",
                amount: null,
                vipContribution: 0,
                chips: null,
                countsToward: {
                  tournament: true,
                  season: true,
                },
              });

              updateRebuyLimit();
            }

            function removeRebuy(index: number) {
              optionsField.removeValue(index);
              updateRebuyLimit();
            }

            return (
              <FieldGroup>
                {/* Tournament limit applies across all counted rebuys. */}
                <form.Subscribe
                  selector={(state) => state.values.rebuys.unlimited}
                >
                  {(unlimited) => (
                    <div className="space-y-2">
                      <div className="grid grid-cols-2 items-end gap-5 sm:grid-cols-3">
                        <form.AppField name="rebuys.limit">
                          {(field) => (
                            <field.NumberField
                              label="Tournament limit"
                              min={hasCounted ? 1 : 0}
                              required={hasCounted && !unlimited}
                              disabled={!hasCounted || unlimited}
                              hideValue={unlimited}
                            />
                          )}
                        </form.AppField>

                        <div className="flex min-h-11 items-center">
                          <form.AppField name="rebuys.unlimited">
                            {(field) => (
                              <field.CheckboxField
                                label="Unlimited"
                                disabled={!hasCounted}
                              />
                            )}
                          </form.AppField>
                        </div>
                      </div>

                      {!hasCounted && (
                        <p className="text-sm text-muted-foreground">
                          At least one rebuy must count toward the tournament
                          limit to enable these settings.
                        </p>
                      )}
                    </div>
                  )}
                </form.Subscribe>

                {/* Individual rebuy options */}
                {options.map((_, index) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: Unsaved options have no database identifiers.
                  <FieldSet key={index} className="rounded-lg border p-4">
                    <div className="flex items-center justify-between gap-4">
                      <h3 className="font-medium">Rebuy {index + 1}</h3>

                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={`Remove rebuy ${index + 1}`}
                        onClick={() => removeRebuy(index)}
                      >
                        <Trash2Icon aria-hidden="true" />
                      </Button>
                    </div>

                    <form.AppField name={`rebuys.options[${index}].name`}>
                      {(field) => (
                        <field.TextField
                          label="Name"
                          required
                          autoComplete="off"
                        />
                      )}
                    </form.AppField>

                    <form.AppField
                      name={`rebuys.options[${index}].description`}
                    >
                      {(field) => (
                        <field.TextField
                          label="Description (optional)"
                          autoComplete="off"
                        />
                      )}
                    </form.AppField>

                    <FieldGroup className="grid grid-cols-2 sm:grid-cols-3">
                      <form.AppField name={`rebuys.options[${index}].amount`}>
                        {(field) => (
                          <field.NumberField
                            label="Amount ($)"
                            min={0}
                            required
                          />
                        )}
                      </form.AppField>

                      <form.AppField
                        name={`rebuys.options[${index}].vipContribution`}
                      >
                        {(field) => (
                          <field.NumberField
                            label="VIP contribution ($)"
                            min={0}
                            required
                          />
                        )}
                      </form.AppField>

                      <form.AppField name={`rebuys.options[${index}].chips`}>
                        {(field) => (
                          <field.NumberField label="Chips" min={1} required />
                        )}
                      </form.AppField>
                    </FieldGroup>

                    {/* Tournament and season limits are independent. */}
                    <FieldSet>
                      <FieldLegend variant="label">Counts toward</FieldLegend>

                      <FieldGroup className="grid grid-cols-2 sm:grid-cols-3">
                        <form.AppField
                          name={`rebuys.options[${index}].countsToward.tournament`}
                          listeners={{
                            onChange: updateRebuyLimit,
                          }}
                        >
                          {(field) => (
                            <field.CheckboxField label="Tournament limit" />
                          )}
                        </form.AppField>

                        <form.AppField
                          name={`rebuys.options[${index}].countsToward.season`}
                        >
                          {(field) => (
                            <field.CheckboxField label="Season limit" />
                          )}
                        </form.AppField>
                      </FieldGroup>
                    </FieldSet>
                  </FieldSet>
                ))}

                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11 self-start"
                  onClick={addRebuy}
                >
                  <PlusIcon aria-hidden="true" data-icon="inline-start" />
                  Add rebuy
                </Button>
              </FieldGroup>
            );
          }}
        </form.Field>
      </FieldSet>
    );
  },
});
