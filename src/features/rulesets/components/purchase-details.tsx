import { CheckIcon } from "lucide-react";
import type { ReactNode } from "react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "#/components/ui/table";
import type { PurchaseOption, RulesetInput } from "../schemas";
import { EmptyRuleSection } from "./empty-rule-section";

// Shared purchase presentation

type PurchaseHeadersProps = {
  label: string;
  rowSpan?: number;
};

// Desktop and tablet column headings.
function PurchaseHeaders({ label, rowSpan }: PurchaseHeadersProps) {
  return (
    <>
      <TableHead scope="col" rowSpan={rowSpan}>
        {label}
      </TableHead>
      <TableHead scope="col" rowSpan={rowSpan} className="text-right">
        Cost
      </TableHead>
      <TableHead scope="col" rowSpan={rowSpan} className="text-right">
        VIP contribution
      </TableHead>
      <TableHead scope="col" rowSpan={rowSpan} className="text-right">
        Chips
      </TableHead>
    </>
  );
}

type PurchaseCellsProps = {
  option: PurchaseOption;
};

// Desktop and tablet purchase details.
function PurchaseCells({ option }: PurchaseCellsProps) {
  return (
    <>
      <TableHead scope="row" className="whitespace-normal">
        {option.name}
        {option.description && (
          <p className="font-normal text-muted-foreground">
            {option.description}
          </p>
        )}
      </TableHead>
      <TableCell className="text-right">${option.amount}</TableCell>
      <TableCell className="text-right">${option.vipContribution}</TableCell>
      <TableCell className="text-right">
        {option.chips.toLocaleString("en-US")}
      </TableCell>
    </>
  );
}

type PurchaseCardProps = {
  option: PurchaseOption;
  children?: ReactNode;
};

// Mobile purchase details with optional fields for rebuy limits.
function PurchaseCard({ option, children }: PurchaseCardProps) {
  return (
    <div className="space-y-3 p-4">
      <div>
        <div className="flex justify-between gap-4 font-medium">
          <h3>{option.name}</h3>
          <span>${option.amount}</span>
        </div>
        {option.description && (
          <p className="text-sm text-muted-foreground">{option.description}</p>
        )}
      </div>

      <dl className="grid grid-cols-2 gap-3 text-sm">
        <div>
          <dt className="text-muted-foreground">VIP contribution</dt>
          <dd>${option.vipContribution}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Chips</dt>
          <dd>{option.chips.toLocaleString("en-US")}</dd>
        </div>
        {children}
      </dl>
    </div>
  );
}

// Rebuys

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

type RebuyDetailsProps = Pick<RulesetInput, "rebuys">;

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

// Add-ons

type AddOnDetailsProps = Pick<RulesetInput, "addOns">;

export function AddOnDetails({ addOns }: AddOnDetailsProps) {
  if (addOns.length === 0) {
    return <EmptyRuleSection title="Add-ons" />;
  }

  return (
    <section className="space-y-4">
      <h2 className="text-xl font-semibold tracking-tight">Add-ons</h2>

      {/* Desktop and tablet */}
      <div className="hidden overflow-hidden rounded-lg border md:block">
        <Table>
          <TableHeader className="bg-muted/50">
            <TableRow>
              <PurchaseHeaders label="Add-on" />
            </TableRow>
          </TableHeader>

          <TableBody>
            {addOns.map((option) => (
              <TableRow key={option.name}>
                <PurchaseCells option={option} />
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {/* Mobile */}
      <div className="divide-y rounded-lg border md:hidden">
        {addOns.map((option) => (
          <PurchaseCard key={option.name} option={option} />
        ))}
      </div>
    </section>
  );
}
