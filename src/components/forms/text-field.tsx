import { useSelector } from "@tanstack/react-form";
import { Field, FieldError, FieldLabel } from "#/components/ui/field";
import { Input } from "#/components/ui/input";
import { useFieldContext } from "#/hooks/form-context";

type TextFieldProps = {
  label: string;
  required?: boolean;
  autoComplete?: string;
};

export function TextField({ label, required, autoComplete }: TextFieldProps) {
  const field = useFieldContext<string>();
  const value = useSelector(field.store, (state) => state.value);
  const meta = useSelector(field.store, (state) => state.meta);
  const isInvalid = !meta.isValid;

  return (
    <Field data-invalid={isInvalid}>
      <FieldLabel htmlFor={field.name}>{label}</FieldLabel>
      <Input
        className="h-11"
        id={field.name}
        name={field.name}
        value={value}
        onChange={(e) => field.handleChange(e.target.value)}
        onBlur={field.handleBlur}
        aria-invalid={isInvalid}
        aria-describedby={isInvalid ? `${field.name}-error` : undefined}
        autoComplete={autoComplete}
        required={required}
      />
      {isInvalid && (
        <FieldError id={`${field.name}-error`} errors={meta.errors} />
      )}
    </Field>
  );
}
