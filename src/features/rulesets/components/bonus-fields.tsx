import { PlusIcon, Trash2Icon } from "lucide-react";
import { Button } from "#/components/ui/button";
import { FieldGroup, FieldLegend, FieldSet } from "#/components/ui/field";
import { withForm } from "#/hooks/form";
import { rulesetFormOptions } from "../form-config";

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
                // biome-ignore lint/suspicious/noArrayIndexKey: Unsaved options have no database identifiers.
                <FieldSet key={index} className="rounded-lg border p-4">
                  <div className="flex items-center justify-between gap-4">
                    <h3 className="font-medium">Bonus {index + 1}</h3>

                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Remove bonus ${index + 1}`}
                      onClick={() => field.removeValue(index)}
                    >
                      <Trash2Icon aria-hidden="true" />
                    </Button>
                  </div>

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
                </FieldSet>
              ))}

              <Button
                type="button"
                variant="outline"
                className="min-h-11 self-start"
                onClick={() => field.pushValue({ name: "", chips: null })}
              >
                <PlusIcon aria-hidden="true" data-icon="inline-start" />
                Create bonus
              </Button>
            </FieldGroup>
          )}
        </form.Field>
      </FieldSet>
    );
  },
});
