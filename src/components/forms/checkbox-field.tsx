import { useSelector } from "@tanstack/react-form";
import { Checkbox } from "#/components/ui/checkbox";
import { Field, FieldError, FieldLabel } from "#/components/ui/field";
import { useFieldContext } from "#/hooks/form-context";

type CheckboxFieldProps = {
  label: string;
  disabled?: boolean;
};

export function CheckboxField({ label, disabled }: CheckboxFieldProps) {
  const field = useFieldContext<boolean>();
  const value = useSelector(field.store, (state) => state.value);
  const meta = useSelector(field.store, (state) => state.meta);
  const isInvalid = !meta.isValid;

  return (
    <Field
      orientation="horizontal"
      data-invalid={isInvalid}
      data-disabled={disabled}
    >
      <Checkbox
        id={field.name}
        name={field.name}
        checked={value}
        onCheckedChange={(checked) => field.handleChange(checked)}
        onBlur={field.handleBlur}
        disabled={disabled}
        aria-invalid={isInvalid}
        aria-describedby={isInvalid ? `${field.name}-error` : undefined}
      />

      <FieldLabel htmlFor={field.name}>{label}</FieldLabel>

      {isInvalid && (
        <FieldError id={`${field.name}-error`} errors={meta.errors} />
      )}
    </Field>
  );
}
