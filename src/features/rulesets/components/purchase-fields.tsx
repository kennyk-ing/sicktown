import { FieldGroup, FieldLegend, FieldSet } from "#/components/ui/field";
import { withFieldGroup, withForm } from "#/hooks/form";
import {
  getRebuyLimitChange,
  hasCountedRebuys,
  purchaseOptionDefaults,
  rulesetFormOptions,
} from "../form-config";
import { CreateOptionButton, OptionCard } from "./option-fields";

// Shared purchase fields

const PurchaseOptionFields = withFieldGroup({
  defaultValues: purchaseOptionDefaults,
  render: function PurchaseOptionFields({ group }) {
    return (
      <>
        <group.AppField name="name">
          {(field) => (
            <field.TextField label="Name" required autoComplete="off" />
          )}
        </group.AppField>

        <group.AppField name="description">
          {(field) => (
            <field.TextField
              label="Description (optional)"
              autoComplete="off"
            />
          )}
        </group.AppField>

        <FieldGroup className="grid grid-cols-2 sm:grid-cols-3">
          <group.AppField name="amount">
            {(field) => (
              <field.NumberField label="Amount ($)" min={0} required />
            )}
          </group.AppField>

          <group.AppField name="vipContribution">
            {(field) => (
              <field.NumberField
                label="VIP contribution ($)"
                min={0}
                required
              />
            )}
          </group.AppField>

          <group.AppField name="chips">
            {(field) => <field.NumberField label="Chips" min={1} required />}
          </group.AppField>
        </FieldGroup>
      </>
    );
  },
});

// Rebuys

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
                ...purchaseOptionDefaults,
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
                  <OptionCard
                    // biome-ignore lint/suspicious/noArrayIndexKey: Unsaved options have no database identifiers.
                    key={index}
                    title={`Rebuy ${index + 1}`}
                    onRemove={() => removeRebuy(index)}
                  >
                    <PurchaseOptionFields
                      form={form}
                      fields={`rebuys.options[${index}]`}
                    />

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
                  </OptionCard>
                ))}

                <CreateOptionButton label="Create rebuy" onClick={addRebuy} />
              </FieldGroup>
            );
          }}
        </form.Field>
      </FieldSet>
    );
  },
});

// Add-ons

export const AddOnFields = withForm({
  ...rulesetFormOptions,
  render: function AddOnFields({ form }) {
    return (
      <FieldSet>
        <FieldLegend className="font-semibold tracking-tight data-[variant=legend]:text-xl">
          Add-ons
        </FieldLegend>

        <form.Field name="addOns" mode="array">
          {(field) => (
            <FieldGroup>
              {field.state.value.map((_, index) => (
                <OptionCard
                  // biome-ignore lint/suspicious/noArrayIndexKey: Unsaved options have no database identifiers.
                  key={index}
                  title={`Add-on ${index + 1}`}
                  onRemove={() => field.removeValue(index)}
                >
                  <PurchaseOptionFields
                    form={form}
                    fields={`addOns[${index}]`}
                  />
                </OptionCard>
              ))}

              <CreateOptionButton
                label="Create add-on"
                onClick={() => field.pushValue({ ...purchaseOptionDefaults })}
              />
            </FieldGroup>
          )}
        </form.Field>
      </FieldSet>
    );
  },
});
