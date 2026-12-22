import { NumberField as NumberFieldPrimitive } from "@base-ui/react/number-field";
import { useSelector } from "@tanstack/react-form";
import type { ReactNode } from "react";
import { Field, FieldError, FieldLabel } from "#/components/ui/field";
import { Input } from "#/components/ui/input";
import { useFieldContext } from "#/hooks/form-context";

type NumberFieldProps = {
  label: string;
  required?: boolean;
  disabled?: boolean;
  min?: number;
  max?: number;
  step?: number;
  hideValue?: boolean;
  inputMode?: "numeric" | "decimal";
  serverError?: ReactNode;
};

export function NumberField({
  label,
  required,
  disabled,
  min,
  max,
  step = 1,
  hideValue = false,
  inputMode = "numeric",
  serverError,
}: NumberFieldProps) {
  const field = useFieldContext<number | null>();
  const value = useSelector(field.store, (state) => state.value);
  const meta = useSelector(field.store, (state) => state.meta);
  const isInvalid = !meta.isValid || Boolean(serverError);

  return (
    <Field data-invalid={isInvalid} data-disabled={disabled}>
      <FieldLabel htmlFor={field.name} required={required && !disabled}>
        {label}
      </FieldLabel>

      <NumberFieldPrimitive.Root
        id={field.name}
        name={field.name}
        value={hideValue ? null : value}
        onValueChange={(value) => field.handleChange(value)}
        required={required}
        disabled={disabled}
        min={min}
        max={max}
        step={step}
        allowOutOfRange
      >
        <NumberFieldPrimitive.Input
          render={<Input className="h-11" />}
          inputMode={inputMode}
          onFocus={(event) => event.currentTarget.select()}
          onBlur={field.handleBlur}
          aria-invalid={isInvalid}
          aria-describedby={isInvalid ? `${field.name}-error` : undefined}
          autoComplete="off"
        />
      </NumberFieldPrimitive.Root>

      {isInvalid && (
        <FieldError id={`${field.name}-error`} errors={meta.errors}>
          {meta.isValid ? serverError : undefined}
        </FieldError>
      )}
    </Field>
  );
}
