import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "#/components/ui/table";
import type { RulesetInput } from "../schemas";

type BonusDetailsProps = Pick<RulesetInput, "chipBonusOptions">;

export function BonusDetails({ chipBonusOptions }: BonusDetailsProps) {
  return (
    <section className="space-y-4">
      <h2 className="text-xl font-semibold tracking-tight">Bonuses</h2>

      {chipBonusOptions.length === 0 ? (
        <p className="text-sm text-muted-foreground">No bonuses available.</p>
      ) : (
        <div className="overflow-hidden rounded-lg border">
          <Table>
            <TableHeader className="bg-muted/50">
              <TableRow>
                <TableHead scope="col">Bonus</TableHead>
                <TableHead scope="col" className="text-right">
                  Chips
                </TableHead>
              </TableRow>
            </TableHeader>

            <TableBody>
              {chipBonusOptions.map((option) => (
                <TableRow key={option.name}>
                  <TableHead scope="row" className="whitespace-normal">
                    {option.name}
                  </TableHead>
                  <TableCell className="text-right">
                    {option.chips.toLocaleString("en-US")}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </section>
  );
}
