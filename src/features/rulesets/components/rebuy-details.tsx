import { CheckIcon } from "lucide-react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "#/components/ui/table";
import type { RulesetInput } from "../schemas";
import { EmptyRuleSection } from "./empty-rule-section";
import {
  PurchaseCard,
  PurchaseCells,
  PurchaseHeaders,
} from "./purchase-details";

type RebuyDetailsProps = Pick<RulesetInput, "rebuyLimit" | "rebuyOptions">;

function LimitIndicator({ counts }: { counts: boolean }) {
  return (
    <>
      {counts ? (
        <CheckIcon aria-hidden="true" className="mx-auto size-4" />
      ) : (
        <span aria-hidden="true" className="text-muted-foreground">
          —
        </span>
      )}
      <span className="sr-only">{counts ? "Counts" : "Exempt"}</span>
    </>
  );
}

export function RebuyDetails({ rebuyLimit, rebuyOptions }: RebuyDetailsProps) {
  if (rebuyOptions.length === 0) {
    return <EmptyRuleSection title="Rebuys" />;
  }

  return (
    <section className="space-y-4">
      <h2 className="text-xl font-semibold tracking-tight">Rebuys</h2>

      {/* A zero limit means all available rebuys are exempt. */}
      {rebuyLimit !== 0 && (
        <p className="text-sm">
          <span className="text-muted-foreground">Tournament limit:</span>{" "}
          {rebuyLimit === null ? "Unlimited" : `${rebuyLimit} per player`}
        </p>
      )}

      {/* Desktop and tablet */}
      <div className="hidden overflow-hidden rounded-lg border md:block">
        <Table>
          <colgroup span={4} />
          <colgroup span={2} />
          <TableHeader className="bg-muted/50">
            <TableRow>
              <PurchaseHeaders label="Rebuy" rowSpan={2} />
              <TableHead
                scope="colgroup"
                colSpan={2}
                className="border-l text-center"
              >
                Counts toward
              </TableHead>
            </TableRow>
            <TableRow>
              <TableHead scope="col" className="border-l text-center">
                Tournament
              </TableHead>
              <TableHead scope="col" className="text-center">
                Season
              </TableHead>
            </TableRow>
          </TableHeader>

          <TableBody>
            {rebuyOptions.map((option) => (
              <TableRow key={option.name}>
                <PurchaseCells option={option} />
                <TableCell className="border-l text-center">
                  <LimitIndicator counts={option.countsTowardTournamentLimit} />
                </TableCell>
                <TableCell className="text-center">
                  <LimitIndicator counts={option.countsTowardSeasonLimit} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {/* Mobile */}
      <div className="divide-y rounded-lg border md:hidden">
        {rebuyOptions.map((option) => (
          <PurchaseCard key={option.name} option={option}>
            <div>
              <dt className="text-muted-foreground">Tournament limit</dt>
              <dd>
                {option.countsTowardTournamentLimit ? "Counts" : "Exempt"}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Season limit</dt>
              <dd>{option.countsTowardSeasonLimit ? "Counts" : "Exempt"}</dd>
            </div>
          </PurchaseCard>
        ))}
      </div>
    </section>
  );
}
