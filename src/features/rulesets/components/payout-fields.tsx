import { NumberField } from "@base-ui/react/number-field";
import { cn } from "cn";
import { MinusIcon, PlusIcon } from "lucide-react";
import { useState } from "react";
import { buttonVariants } from "#/components/ui/button";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "#/components/ui/field";
import { Input } from "#/components/ui/input";
import { withForm } from "#/hooks/form";
import { rulesetFormOptions } from "../form-config";
import { CreateOptionButton, OptionCard } from "./option-fields";

// Paid places

type PaidPlacesProps = {
  id: string;
  count: number;
  minimumPlayers: number | null;
  onCommit: (count: number) => void;
};

function PaidPlaces({ id, count, minimumPlayers, onCommit }: PaidPlacesProps) {
  // Undefined uses the committed count. Null represents an empty input.
  const [draft, setDraft] = useState<number | null>();

  // Each paid place must receive at least one basis point.
  const maximum = Math.min(minimumPlayers ?? 10_000, 10_000);
  const value = draft === undefined ? count : draft;

  function validateCount(value: number | null) {
    if (value === null) return null;

    if (!Number.isInteger(value) || value < 1) {
      return "Enter a positive whole number";
    }

    if (value > maximum) {
      return `Paid places cannot exceed ${maximum}`;
    }

    return null;
  }

  const error = validateCount(value);

  function commitCount(value: number | null) {
    setDraft(undefined);

    if (value === null || validateCount(value) || value === count) {
      return;
    }

    onCommit(value);
  }

  const buttonClassName = cn(
    buttonVariants({
      variant: "outline",
      size: "icon",
    }),
    "size-11 data-disabled:pointer-events-none data-disabled:opacity-50",
  );

  return (
    <Field data-invalid={Boolean(error)}>
      <FieldLabel htmlFor={id}>Paid places</FieldLabel>

      <NumberField.Root
        id={id}
        value={value}
        min={1}
        max={maximum}
        step={1}
        smallStep={1}
        largeStep={1}
        allowOutOfRange
        onValueChange={setDraft}
        onValueCommitted={commitCount}
      >
        <NumberField.Group className="flex items-center">
          <NumberField.Decrement
            aria-label="Decrease paid places"
            className={cn(buttonClassName, "rounded-r-none")}
          >
            <MinusIcon aria-hidden="true" />
          </NumberField.Decrement>

          <NumberField.Input
            render={
              <Input className="h-11 min-w-0 rounded-none border-x-0 text-center tabular-nums" />
            }
            inputMode="numeric"
            autoComplete="off"
            onFocus={(event) => event.currentTarget.select()}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                event.currentTarget.blur();
              }
            }}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? `${id}-error` : undefined}
          />

          <NumberField.Increment
            aria-label="Increase paid places"
            className={cn(buttonClassName, "rounded-l-none")}
          >
            <PlusIcon aria-hidden="true" />
          </NumberField.Increment>
        </NumberField.Group>
      </NumberField.Root>

      {error && <FieldError id={`${id}-error`}>{error}</FieldError>}
    </Field>
  );
}

// Running payout total

type PayoutTotalProps = {
  percentages: (number | null)[];
};

function PayoutTotal({ percentages }: PayoutTotalProps) {
  // Sum integer basis points to avoid floating-point rounding errors.
  const total = percentages.reduce<number>(
    (sum, percentage) => sum + Math.round((percentage ?? 0) * 100),
    0,
  );

  const remaining = 10_000 - total;

  return (
    <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm tabular-nums">
      <span className="font-medium">Total: {total / 100}%</span>

      {remaining > 0 && (
        <span className="text-muted-foreground">
          {remaining / 100}% remaining
        </span>
      )}

      {remaining < 0 && (
        <span className="text-destructive">
          {Math.abs(remaining) / 100}% over
        </span>
      )}
    </div>
  );
}

// Payout tiers

export const PayoutFields = withForm({
  ...rulesetFormOptions,
  render: function PayoutFields({ form }) {
    return (
      <FieldSet>
        <FieldLegend className="font-semibold tracking-tight data-[variant=legend]:text-xl">
          Payouts
        </FieldLegend>

        <form.Field name="payoutTiers" mode="array">
          {(tiers) => (
            <FieldGroup>
              {tiers.state.value.map((_, tierIndex) => (
                <OptionCard
                  // biome-ignore lint/suspicious/noArrayIndexKey: Unsaved tiers have no database identifiers.
                  key={tierIndex}
                  title={`Payout tier ${tierIndex + 1}`}
                  onRemove={() => tiers.removeValue(tierIndex)}
                >
                  <form.Field name={`payoutTiers[${tierIndex}].percentages`}>
                    {(places) => (
                      <FieldGroup>
                        <FieldGroup className="grid grid-cols-2 sm:grid-cols-3">
                          {/* The first tier always follows minimum attendance. */}
                          {tierIndex === 0 ? (
                            <form.Subscribe
                              selector={(state) =>
                                state.values.playerLimits.min
                              }
                            >
                              {(minimumPlayers) => (
                                <Field>
                                  <FieldLabel htmlFor="first-tier-minimum">
                                    Minimum players
                                  </FieldLabel>
                                  <Input
                                    id="first-tier-minimum"
                                    className="h-11"
                                    value={minimumPlayers ?? ""}
                                    readOnly
                                  />
                                </Field>
                              )}
                            </form.Subscribe>
                          ) : (
                            <form.AppField
                              name={`payoutTiers[${tierIndex}].minPlayers`}
                            >
                              {(field) => (
                                <field.NumberField
                                  label="Minimum players"
                                  min={2}
                                  required
                                />
                              )}
                            </form.AppField>
                          )}

                          {/* The array length determines the paid places. */}
                          <form.Subscribe
                            selector={(state) =>
                              tierIndex === 0
                                ? state.values.playerLimits.min
                                : (state.values.payoutTiers[tierIndex]
                                    ?.minPlayers ?? null)
                            }
                          >
                            {(minimumPlayers) => (
                              <PaidPlaces
                                id={`paid-places-${tierIndex}`}
                                count={places.state.value.length}
                                minimumPlayers={minimumPlayers}
                                onCommit={(count) => {
                                  const current = places.state.value;

                                  places.handleChange(
                                    Array.from(
                                      { length: count },
                                      (_, index) => current[index] ?? null,
                                    ),
                                  );
                                }}
                              />
                            )}
                          </form.Subscribe>
                        </FieldGroup>

                        {/* Finishing positions are determined by array order. */}
                        <FieldGroup className="grid grid-cols-2 sm:grid-cols-4">
                          {places.state.value.map((_, placeIndex) => (
                            <form.AppField
                              // biome-ignore lint/suspicious/noArrayIndexKey: Each position represents a finishing place.
                              key={placeIndex}
                              name={`payoutTiers[${tierIndex}].percentages[${placeIndex}]`}
                            >
                              {(field) => (
                                <field.NumberField
                                  label={`Place ${placeIndex + 1} (%)`}
                                  min={0.01}
                                  max={100}
                                  step={0.01}
                                  inputMode="decimal"
                                  required
                                />
                              )}
                            </form.AppField>
                          ))}
                        </FieldGroup>

                        <PayoutTotal percentages={places.state.value} />
                        <FieldError
                          tabIndex={-1}
                          errors={places.state.meta.errors}
                        />
                      </FieldGroup>
                    )}
                  </form.Field>
                </OptionCard>
              ))}

              <FieldError tabIndex={-1} errors={tiers.state.meta.errors} />
              <CreateOptionButton
                label="Create payout tier"
                onClick={() =>
                  tiers.pushValue({
                    minPlayers: null,
                    percentages: [100],
                  })
                }
              />
            </FieldGroup>
          )}
        </form.Field>
      </FieldSet>
    );
  },
});
