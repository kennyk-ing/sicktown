import { PlusIcon, Trash2Icon } from "lucide-react";
import { Button } from "#/components/ui/button";
import { FieldGroup, FieldLegend, FieldSet } from "#/components/ui/field";
import { withForm } from "#/hooks/form";
import { purchaseOptionDefaults, rulesetFormOptions } from "../form-config";
import { PurchaseOptionFields } from "./purchase-option-fields";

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
                // biome-ignore lint/suspicious/noArrayIndexKey: Unsaved options have no database identifiers.
                <FieldSet key={index} className="rounded-lg border p-4">
                  <div className="flex items-center justify-between gap-4">
                    <h3 className="font-medium">Add-on {index + 1}</h3>

                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Remove add-on ${index + 1}`}
                      onClick={() => field.removeValue(index)}
                    >
                      <Trash2Icon aria-hidden="true" />
                    </Button>
                  </div>

                  <PurchaseOptionFields
                    form={form}
                    fields={`addOns[${index}]`}
                  />
                </FieldSet>
              ))}

              <Button
                type="button"
                variant="outline"
                className="min-h-11 self-start"
                onClick={() => field.pushValue({ ...purchaseOptionDefaults })}
              >
                <PlusIcon aria-hidden="true" data-icon="inline-start" />
                Create add-on
              </Button>
            </FieldGroup>
          )}
        </form.Field>
      </FieldSet>
    );
  },
});
