import { useRouter } from "@tanstack/react-router";
import { type RefObject, useState } from "react";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "#/components/ui/alert-dialog";
import { Button } from "#/components/ui/button";
import { Input } from "#/components/ui/input";
import { Textarea } from "#/components/ui/textarea";
import { toast } from "#/components/ui/toast";
import { formatLeagueDateTime } from "#/lib/league-time";
import { publishTournament, rescheduleTournament } from "../api";
import { fromScheduleFields, toScheduleFields } from "../schedule-input";

type ScheduleDialogProps = {
  id: string;
  version: number;
  name: string;
  scheduledAt: Date | null;
  hasRuleset: boolean;
  action: "publish" | "reschedule";
  open: boolean;
  onClose: () => void;
  finalFocus: RefObject<HTMLButtonElement | null>;
};

type ScheduleReview = {
  scheduledAt: Date;
  inPast: boolean;
  sameDay: boolean;
};

export function ScheduleDialog({
  id,
  version,
  name,
  scheduledAt,
  hasRuleset,
  action,
  open,
  onClose,
  finalFocus,
}: ScheduleDialogProps) {
  const router = useRouter();

  const [review, setReview] = useState<ScheduleReview | null>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  const publishing = action === "publish";
  const title = publishing ? "Publish tournament" : "Reschedule tournament";
  const previous = toScheduleFields(scheduledAt);
  const incomplete = !scheduledAt || !hasRuleset;

  function clearReview() {
    setReview(null);
    setError("");
  }

  function close() {
    clearReview();
    onClose();
  }

  async function submit(data: FormData) {
    if (pending || !scheduledAt || !hasRuleset) return;

    let proposed = scheduledAt;

    if (!publishing) {
      const date = String(data.get("date") ?? "");
      const time = String(data.get("time") ?? "");

      if (date === previous.date && time === previous.time) {
        setError("Choose a different date or start time.");
        return;
      }

      try {
        proposed = fromScheduleFields(date, time);
      } catch (error) {
        if (!(error instanceof RangeError)) throw error;

        setError(
          "Choose another time. This time is skipped or repeated during a daylight saving change.",
        );

        return;
      }
    }

    const reason = data.get("reason");

    const fields = {
      id,
      version,
      reason: typeof reason === "string" ? reason : null,
      ...(review ? { confirmedSchedule: review } : {}),
    };

    setPending(true);
    setError("");

    try {
      const result = publishing
        ? await publishTournament({
            data: { ...fields, action: "publish" },
          })
        : await rescheduleTournament({
            data: {
              ...fields,
              action: "reschedule",
              scheduledAt: proposed,
            },
          });

      switch (result.status) {
        case "confirmation-required":
          // Keep the exact instant that produced these warnings.
          setReview({ scheduledAt: proposed, ...result.warnings });
          return;

        case "schedule-unchanged":
          setError("Choose a different date or start time.");
          return;

        case "not-found":
          setError("This tournament no longer exists.");
          return;

        case "stale":
        case "invalid-status":
          setError(
            "This tournament has changed. Close this dialog and reload the page.",
          );
          return;

        case "incomplete":
          setError("Edit the tournament to add a schedule and ruleset.");
          return;

        case "ruleset-not-found":
        case "ruleset-retired":
        case "ruleset-ineligible":
          setError(
            "Edit the tournament to select an available standalone ruleset.",
          );
          return;

        case "transitioned":
          break;

        default:
          throw new Error("Unexpected scheduling result");
      }
    } catch (error) {
      console.error(error);

      setError(
        "Unable to verify the result. Reload the page before trying again.",
      );

      return;
    } finally {
      setPending(false);
    }

    close();

    toast.add({
      type: "success",
      title: publishing ? "Tournament published" : "Tournament rescheduled",
    });

    // A refresh failure does not undo a successful database transaction.
    try {
      await router.invalidate({ sync: true });
    } catch (error) {
      console.error(error);

      toast.add({
        type: "error",
        title: "Saved. Reload the page to see the updated schedule.",
      });
    }
  }

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !pending) close();
      }}
    >
      <AlertDialogContent
        finalFocus={finalFocus}
        className="max-h-[90dvh] overflow-y-auto"
      >
        <form
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            void submit(new FormData(event.currentTarget));
          }}
        >
          <AlertDialogHeader>
            <AlertDialogTitle>{title}</AlertDialogTitle>

            <AlertDialogDescription>
              {incomplete
                ? `Edit "${name}" to add ${
                    !scheduledAt && !hasRuleset
                      ? "a schedule and a ruleset"
                      : !scheduledAt
                        ? "a schedule"
                        : "a ruleset"
                  } before publishing.`
                : publishing
                  ? `Players will see "${name}" scheduled for ${formatLeagueDateTime(scheduledAt)}.`
                  : `Choose a new date and start time for "${name}".`}
            </AlertDialogDescription>
          </AlertDialogHeader>

          {!incomplete && (
            <fieldset disabled={pending} className="grid min-w-0 gap-4">
              {!publishing && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <label
                    htmlFor="schedule-date"
                    className="grid min-w-0 gap-2 text-sm font-medium"
                  >
                    Date
                    <Input
                      type="date"
                      id="schedule-date"
                      name="date"
                      required
                      onChange={clearReview}
                      defaultValue={previous.date}
                    />
                  </label>

                  <label
                    htmlFor="schedule-time"
                    className="grid min-w-0 gap-2 text-sm font-medium"
                  >
                    Start time
                    <Input
                      type="time"
                      id="schedule-time"
                      name="time"
                      required
                      onChange={clearReview}
                      defaultValue={previous.time}
                    />
                  </label>
                </div>
              )}

              <label
                htmlFor="schedule-reason"
                className="grid gap-2 text-sm font-medium"
              >
                Reason (optional)
                <Textarea
                  id="schedule-reason"
                  name="reason"
                  rows={3}
                  maxLength={500}
                  aria-describedby="schedule-reason-help"
                />
              </label>

              <p
                id="schedule-reason-help"
                className="text-sm text-muted-foreground"
              >
                Players will be able to see this reason.
              </p>
            </fieldset>
          )}

          {review && (
            <div
              role="alert"
              className="grid gap-2 rounded-lg border border-destructive p-3 text-sm"
            >
              <p>{formatLeagueDateTime(review.scheduledAt)}</p>

              {review.inPast && <p>The proposed start time is in the past.</p>}

              {review.sameDay && (
                <p>Another tournament is scheduled on the same day.</p>
              )}
            </div>
          )}

          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}

          <AlertDialogFooter>
            <AlertDialogCancel type="button" disabled={pending}>
              {incomplete ? "Close" : "Cancel"}
            </AlertDialogCancel>

            {!incomplete && (
              <Button type="submit" disabled={pending}>
                {pending
                  ? "Saving..."
                  : review
                    ? publishing
                      ? "Publish anyway"
                      : "Reschedule anyway"
                    : title}
              </Button>
            )}
          </AlertDialogFooter>
        </form>
      </AlertDialogContent>
    </AlertDialog>
  );
}
