import { useId } from "react";
import { type Role, roleDetails, roleSchema } from "#/auth/roles";
import { Label } from "#/components/ui/label";
import { RadioGroup, RadioGroupItem } from "#/components/ui/radio-group";

type RoleSelectorProps = {
  value: Role;
  onChange: (role: Role) => void;
  disabled?: boolean;
};

export function RoleSelector({ value, onChange, disabled }: RoleSelectorProps) {
  const id = useId();

  return (
    <RadioGroup
      aria-label="Account role"
      value={value}
      onValueChange={(value) => onChange(roleSchema.parse(value))}
      disabled={disabled}
      className="gap-3"
    >
      {roleSchema.options.map((role) => (
        <Label
          key={role}
          className="cursor-pointer items-start gap-3 rounded-lg border p-3 has-checked:border-primary"
        >
          <RadioGroupItem
            value={role}
            className="mt-0.5"
            aria-labelledby={`${id}-${role}-label`}
            aria-describedby={`${id}-${role}-description`}
          />

          <span className="grid gap-1">
            <span id={`${id}-${role}-label`} className="font-medium">
              {roleDetails[role].label}
            </span>

            <span
              id={`${id}-${role}-description`}
              className="text-sm leading-normal font-normal text-muted-foreground"
            >
              {roleDetails[role].description}
            </span>
          </span>
        </Label>
      ))}
    </RadioGroup>
  );
}
