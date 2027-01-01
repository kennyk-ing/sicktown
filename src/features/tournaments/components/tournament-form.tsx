import { Link, useHydrated } from "@tanstack/react-router";
import { cn } from "cn";
import type { RefObject } from "react";
import { Button, buttonVariants } from "#/components/ui/button";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "#/components/ui/field";
import {
  NativeSelect,
  NativeSelectOption,
} from "#/components/ui/native-select";
import { Spinner } from "#/components/ui/spinner";
import { Textarea } from "#/components/ui/textarea";
import type { Tournament } from "#/db/schema";
import { withForm } from "#/hooks/form";
import { formatLeagueDateTime } from "#/lib/league-time";
import type { listEligibleRulesets } from "../api";
import { tournamentFormOptions } from "../form-config";
import { RulesetPreview } from "./ruleset-preview";

// Keep the form synchronized with the server's eligible ruleset response.
type EligibleRulesets = Awaited<ReturnType<typeof listEligibleRulesets>>;

// The editable values belong to TanStack Form. These fields determine
// which controls and actions are available while editing.
type EditingTournament = Pick<Tournament, "id" | "status" | "scheduledAt">;

function revealConflict(element: HTMLDivElement | null) {
  element?.scrollIntoView({ block: "nearest" });
}

export const TournamentForm = withForm({
  ...tournamentFormOptions,
  props: {
    tournament: null as EditingTournament | null,
    rulesets: [] as EligibleRulesets,
    submitError: "",
    stale: false,
    returnFocusRef: null as RefObject<HTMLButtonElement | null> | null,
  },
  render: function TournamentForm({
    form,
    tournament,
    rulesets,
    submitError,
    stale,
    returnFocusRef,
  }) {
    const hydrated = useHydrated();
    const editing = tournament !== null;
    const postponed = tournament?.status === "postponed";
    const published = tournament?.status === "scheduled" || postponed;

    const cancelClassName = cn(
      buttonVariants({
        variant: "outline",
        className: "min-h-11 px-4",
      }),
    );

    return (
      <form
        id="tournament-form"
        method="post"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          form.handleSubmit();
        }}
      >
        <form.Subscribe selector={(state) => state.isSubmitting}>
          {(isSubmitting) => (
            <fieldset
              disabled={!hydrated || isSubmitting}
              className="flex min-w-0 flex-col gap-8"
            >
              {/* Tournament visibility */}
              {published ? (
                <div className="space-y-2">
                  <p className="rounded-lg border bg-muted/50 p-4 text-sm">
                    Changes to this tournament will be visible to players in its
                    change history. You can review the changes before applying
                    them.
                  </p>

                  <p className="text-sm text-muted-foreground">
                    <span aria-hidden="true" className="text-destructive">
                      *
                    </span>{" "}
                    Required field
                  </p>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">
                  All fields are optional. Drafts are visible only to
                  administrators until published.
                </p>
              )}

              {/* General information */}
              <FieldGroup>
                <form.AppField name="name">
                  {(field) => (
                    <field.TextField
                      label="Tournament name"
                      autoComplete="off"
                    />
                  )}
                </form.AppField>

                <form.Field name="description">
                  {(field) => {
                    const invalid = !field.state.meta.isValid;

                    return (
                      <Field data-invalid={invalid}>
                        <FieldLabel htmlFor={field.name}>
                          Description
                        </FieldLabel>

                        <Textarea
                          id={field.name}
                          name={field.name}
                          rows={4}
                          className="min-h-24 resize-y"
                          value={field.state.value}
                          onChange={(event) =>
                            field.handleChange(event.target.value)
                          }
                          onBlur={field.handleBlur}
                          aria-invalid={invalid}
                          aria-describedby={
                            invalid ? "description-error" : undefined
                          }
                        />

                        {invalid && (
                          <FieldError
                            id="description-error"
                            errors={field.state.meta.errors}
                          />
                        )}
                      </Field>
                    );
                  }}
                </form.Field>
              </FieldGroup>

              {/* Schedule */}
              <FieldSet>
                <FieldLegend className="font-semibold tracking-tight data-[variant=legend]:text-xl">
                  Schedule
                </FieldLegend>

                {postponed ? (
                  <div className="space-y-2">
                    {tournament.scheduledAt && (
                      <p>
                        <span className="text-muted-foreground">
                          Previously scheduled for{" "}
                        </span>
                        <time dateTime={tournament.scheduledAt.toISOString()}>
                          {formatLeagueDateTime(tournament.scheduledAt)}
                        </time>
                      </p>
                    )}

                    <p className="text-sm text-muted-foreground">
                      Use the Reschedule action to set a new date and time for
                      this tournament.
                    </p>
                  </div>
                ) : (
                  <FieldGroup className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <form.AppField name="date">
                      {(field) => (
                        <field.TextField
                          label="Date"
                          type="date"
                          required={published}
                        />
                      )}
                    </form.AppField>

                    <form.AppField name="time">
                      {(field) => (
                        <field.TextField
                          label="Start time"
                          type="time"
                          required={published}
                        />
                      )}
                    </form.AppField>
                  </FieldGroup>
                )}
              </FieldSet>

              {/* Ruleset selection */}
              <form.Field name="rulesetId">
                {(field) => {
                  const invalid = !field.state.meta.isValid;

                  const selected = rulesets.find(
                    (option) => option.id === field.state.value,
                  );

                  // Preserve an existing selection if the ruleset became
                  // unavailable after the tournament was loaded.
                  const unavailable = field.state.value !== "" && !selected;

                  return (
                    <div className="space-y-4">
                      <Field data-invalid={invalid || unavailable}>
                        <FieldLabel htmlFor={field.name} required={published}>
                          Ruleset
                        </FieldLabel>

                        <NativeSelect
                          id={field.name}
                          name={field.name}
                          className="w-full [&>select]:h-11"
                          value={field.state.value}
                          onChange={(event) =>
                            field.handleChange(event.target.value)
                          }
                          onBlur={field.handleBlur}
                          required={published}
                          aria-invalid={invalid || unavailable}
                          aria-describedby={
                            invalid || unavailable
                              ? "ruleset-error"
                              : rulesets.length === 0
                                ? "ruleset-description"
                                : undefined
                          }
                        >
                          <NativeSelectOption value="" disabled={published}>
                            {published
                              ? "Select a ruleset"
                              : "No ruleset selected"}
                          </NativeSelectOption>

                          {unavailable && (
                            <NativeSelectOption
                              value={field.state.value}
                              disabled
                            >
                              Unavailable ruleset
                            </NativeSelectOption>
                          )}

                          {rulesets.map(({ id, ruleset }) => (
                            <NativeSelectOption key={id} value={id}>
                              {ruleset.name} — ${ruleset.buyIn.amount}
                            </NativeSelectOption>
                          ))}
                        </NativeSelect>

                        {rulesets.length === 0 && (
                          <FieldDescription id="ruleset-description">
                            No eligible rulesets are available. Create or
                            restore an eligible ruleset before publishing this
                            tournament.
                          </FieldDescription>
                        )}

                        {(invalid || unavailable) && (
                          <FieldError
                            id="ruleset-error"
                            errors={field.state.meta.errors}
                          >
                            {unavailable
                              ? "This ruleset is no longer available. Select another ruleset."
                              : undefined}
                          </FieldError>
                        )}
                      </Field>

                      {selected && (
                        <RulesetPreview
                          key={selected.id}
                          ruleset={selected.ruleset}
                        />
                      )}
                    </div>
                  );
                }}
              </form.Field>

              {/* Submission feedback */}
              {submitError && (
                <p role="alert" className="text-destructive">
                  {submitError}
                </p>
              )}

              {stale && (
                <div
                  ref={revealConflict}
                  className="space-y-3 rounded-lg border border-destructive p-4"
                >
                  <div role="alert" className="space-y-2">
                    <h2 className="font-semibold text-destructive">
                      This tournament has changed
                    </h2>

                    <p className="text-sm">
                      The tournament has been updated since you opened it. Your
                      changes have not been saved.
                    </p>

                    <p className="text-sm">
                      Reloading will discard your unsaved changes and load the
                      latest version.
                    </p>
                  </div>

                  <Button
                    ref={returnFocusRef}
                    type="button"
                    variant="outline"
                    onClick={() => window.location.reload()}
                  >
                    Reload tournament
                  </Button>
                </div>
              )}

              {/* Form actions */}
              <div className="flex flex-col gap-2 border-t pt-4 sm:flex-row sm:justify-end">
                {tournament ? (
                  <Link
                    to="/tournaments/$tournamentId"
                    params={{ tournamentId: tournament.id }}
                    disabled={isSubmitting}
                    className={cancelClassName}
                  >
                    Cancel
                  </Link>
                ) : (
                  <Link
                    to="/tournaments"
                    disabled={isSubmitting}
                    className={cancelClassName}
                  >
                    Cancel
                  </Link>
                )}

                <form.Subscribe selector={(state) => state.isDefaultValue}>
                  {(isDefaultValue) => (
                    <Button
                      ref={stale ? null : returnFocusRef}
                      type="submit"
                      disabled={
                        isSubmitting || stale || (editing && isDefaultValue)
                      }
                      className="min-h-11 px-4"
                    >
                      {isSubmitting && (
                        <Spinner aria-hidden="true" data-icon="inline-start" />
                      )}

                      {published
                        ? isSubmitting
                          ? "Reviewing..."
                          : "Review changes"
                        : editing
                          ? isSubmitting
                            ? "Saving..."
                            : "Save changes"
                          : isSubmitting
                            ? "Creating..."
                            : "Create draft"}
                    </Button>
                  )}
                </form.Subscribe>
              </div>
            </fieldset>
          )}
        </form.Subscribe>
      </form>
    );
  },
});
