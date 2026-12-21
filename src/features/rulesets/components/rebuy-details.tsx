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

type RebuyDetailsProps = Pick<RulesetInput, "rebuys">;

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

export function RebuyDetails({ rebuys }: RebuyDetailsProps) {
  if (rebuys.options.length === 0) {
    return <EmptyRuleSection title="Rebuys" />;
  }

  return (
    <section className="space-y-4">
      <h2 className="text-xl font-semibold tracking-tight">Rebuys</h2>

      {/* A zero limit means all available rebuys are exempt. */}
      {rebuys.limit !== 0 && (
        <p className="text-sm">
          <span className="text-muted-foreground">Tournament limit:</span>{" "}
          {rebuys.limit === null ? "Unlimited" : `${rebuys.limit} per player`}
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
            {rebuys.options.map((option) => (
              <TableRow key={option.name}>
                <PurchaseCells option={option} />
                <TableCell className="border-l text-center">
                  <LimitIndicator counts={option.countsToward.tournament} />
                </TableCell>
                <TableCell className="text-center">
                  <LimitIndicator counts={option.countsToward.season} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {/* Mobile */}
      <div className="divide-y rounded-lg border md:hidden">
        {rebuys.options.map((option) => (
          <PurchaseCard key={option.name} option={option}>
            <div>
              <dt className="text-muted-foreground">Tournament limit</dt>
              <dd>{option.countsToward.tournament ? "Counts" : "Exempt"}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Season limit</dt>
              <dd>{option.countsToward.season ? "Counts" : "Exempt"}</dd>
            </div>
          </PurchaseCard>
        ))}
      </div>
    </section>
  );
}
