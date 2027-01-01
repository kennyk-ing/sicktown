import { useSelector } from "@tanstack/react-form";
import type { ReactNode } from "react";
import { Field, FieldError, FieldLabel } from "#/components/ui/field";
import { Input } from "#/components/ui/input";
import { useFieldContext } from "#/hooks/form-context";

type TextFieldProps = {
  label: string;
  required?: boolean;
  autoComplete?: string;
  type?: "text" | "email" | "password" | "date" | "time";
  serverError?: ReactNode;
};

export function TextField({
  label,
  required,
  autoComplete,
  type = "text",
  serverError,
}: TextFieldProps) {
  const field = useFieldContext<string>();
  const value = useSelector(field.store, (state) => state.value);
  const meta = useSelector(field.store, (state) => state.meta);
  const isInvalid = !meta.isValid || Boolean(serverError);

  return (
    <Field data-invalid={isInvalid}>
      <FieldLabel htmlFor={field.name} required={required}>
        {label}
      </FieldLabel>
      <Input
        type={type}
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
        <FieldError id={`${field.name}-error`} errors={meta.errors}>
          {meta.isValid ? serverError : undefined}
        </FieldError>
      )}
    </Field>
  );
}
