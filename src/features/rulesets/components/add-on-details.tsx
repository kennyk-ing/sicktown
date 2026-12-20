import { Table, TableBody, TableHeader, TableRow } from "#/components/ui/table";
import type { RulesetInput } from "../schemas";
import { EmptyRuleSection } from "./empty-rule-section";
import {
  PurchaseCard,
  PurchaseCells,
  PurchaseHeaders,
} from "./purchase-details";

type AddOnDetailsProps = Pick<RulesetInput, "addOnOptions">;

export function AddOnDetails({ addOnOptions }: AddOnDetailsProps) {
  if (addOnOptions.length === 0) {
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
            {addOnOptions.map((option) => (
              <TableRow key={option.name}>
                <PurchaseCells option={option} />
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {/* Mobile */}
      <div className="divide-y rounded-lg border md:hidden">
        {addOnOptions.map((option) => (
          <PurchaseCard key={option.name} option={option} />
        ))}
      </div>
    </section>
  );
}
