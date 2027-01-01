import { Badge } from "#/components/ui/badge";
import type { TournamentStatus as Status } from "#/db/schema";
import { tournamentStatusLabels } from "../presentation";

type TournamentStatusProps = {
  status: Status;
};

const variants = {
  draft: "secondary",
  scheduled: "default",
  postponed: "outline",
  cancelled: "destructive",
} as const satisfies Record<Status, string>;

export function TournamentStatus({ status }: TournamentStatusProps) {
  return (
    <Badge variant={variants[status]}>{tournamentStatusLabels[status]}</Badge>
  );
}
