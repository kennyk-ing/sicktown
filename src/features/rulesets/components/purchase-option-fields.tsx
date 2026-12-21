import { FieldGroup } from "#/components/ui/field";
import { withFieldGroup } from "#/hooks/form";
import { purchaseOptionDefaults } from "../form-config";

export const PurchaseOptionFields = withFieldGroup({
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
