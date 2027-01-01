import { formOptions, revalidateLogic } from "@tanstack/react-form";
import { z } from "zod";
import { fromScheduleFields, toScheduleFields } from "./schedule-input";
import { type CreateTournamentInput, createTournamentSchema } from "./schemas";

const formFields = z.strictObject({
  name: z.string(),
  description: z.string(),
  date: z.union([z.literal(""), z.iso.date()]),
  time: z.union([z.literal(""), z.iso.time({ precision: -1 })]),
  rulesetId: z.string(),
});

// Form inputs use empty strings. The service uses null for unset values.
export type TournamentFormValues = z.input<typeof formFields>;

export function toTournamentFormValues(
  tournament: CreateTournamentInput,
): TournamentFormValues {
  return {
    name: tournament.name ?? "",
    description: tournament.description ?? "",
    ...toScheduleFields(tournament.scheduledAt),
    rulesetId: tournament.rulesetId ?? "",
  };
}

export function createTournamentFormSchema(
  originalSchedule: Date | null = null,
  published = false,
) {
  const original = toScheduleFields(originalSchedule);

  return (
    formFields
      .superRefine((values, ctx) => {
        if (!published) return;

        const required = {
          date: "Enter a tournament date",
          time: "Enter a start time",
          rulesetId: "Select a ruleset",
        } as const;

        for (const field of ["date", "time", "rulesetId"] as const) {
          if (!values[field]) {
            ctx.addIssue({
              code: "custom",
              path: [field],
              message: required[field],
            });
          }
        }
      })
      .transform<z.input<typeof createTournamentSchema>>(
        ({ date, time, rulesetId, ...values }, ctx) => {
          let scheduledAt: Date | null = null;

          if (date && !time) {
            ctx.addIssue({
              code: "custom",
              message: "Enter a start time or clear the date",
              path: ["time"],
            });

            return z.NEVER;
          }

          if (time && !date) {
            ctx.addIssue({
              code: "custom",
              message: "Enter a date or clear the start time",
              path: ["date"],
            });

            return z.NEVER;
          }

          if (date && time) {
            // Preserve the original instant when editing unrelated fields.
            // This also protects existing schedules during a repeated hour.
            if (date === original.date && time === original.time) {
              scheduledAt = originalSchedule;
            } else {
              try {
                scheduledAt = fromScheduleFields(date, time);
              } catch (error) {
                if (!(error instanceof RangeError)) {
                  throw error;
                }

                ctx.addIssue({
                  code: "custom",
                  message:
                    "Choose another time. This time is skipped or repeated during a daylight saving change.",
                  path: ["time"],
                });

                return z.NEVER;
              }
            }
          }

          return {
            ...values,
            scheduledAt,
            rulesetId: rulesetId || null,
          };
        },
      )
      // Reuse the server's validation and normalization rules.
      .pipe(createTournamentSchema)
  );
}

export const tournamentFormSchema = createTournamentFormSchema();

const defaultValues: TournamentFormValues = {
  name: "",
  description: "",
  date: "",
  time: "",
  rulesetId: "",
};

export const tournamentFormOptions = formOptions({
  defaultValues,
  validationLogic: revalidateLogic(),
  validators: {
    onDynamic: tournamentFormSchema,
  },
});
