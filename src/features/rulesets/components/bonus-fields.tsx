import { FieldGroup, FieldLegend, FieldSet } from "#/components/ui/field";
import { withForm } from "#/hooks/form";
import { rulesetFormOptions } from "../form-config";
import { CreateOptionButton, OptionCard } from "./option-fields";

export const BonusFields = withForm({
  ...rulesetFormOptions,
  render: function BonusFields({ form }) {
    return (
      <FieldSet>
        <FieldLegend className="font-semibold tracking-tight data-[variant=legend]:text-xl">
          Bonuses
        </FieldLegend>

        <form.Field name="bonuses" mode="array">
          {(field) => (
            <FieldGroup>
              {field.state.value.map((_, index) => (
                <OptionCard
                  // biome-ignore lint/suspicious/noArrayIndexKey: Unsaved options have no database identifiers.
                  key={index}
                  title={`Bonus ${index + 1}`}
                  onRemove={() => field.removeValue(index)}
                >
                  <FieldGroup className="grid grid-cols-[2fr_1fr]">
                    <form.AppField name={`bonuses[${index}].name`}>
                      {(field) => (
                        <field.TextField
                          label="Name"
                          required
                          autoComplete="off"
                        />
                      )}
                    </form.AppField>

                    <form.AppField name={`bonuses[${index}].chips`}>
                      {(field) => (
                        <field.NumberField label="Chips" min={1} required />
                      )}
                    </form.AppField>
                  </FieldGroup>
                </OptionCard>
              ))}

              <CreateOptionButton
                label="Create bonus"
                onClick={() => field.pushValue({ name: "", chips: null })}
              />
            </FieldGroup>
          )}
        </form.Field>
      </FieldSet>
    );
  },
});
