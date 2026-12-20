import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "#/components/ui/table";
import type { RulesetInput } from "../schemas";

type AddOnDetailsProps = Pick<RulesetInput, "addOnOptions">;

export function AddOnDetails({ addOnOptions }: AddOnDetailsProps) {
  return (
    <section className="space-y-4">
      <h2 className="text-xl font-semibold tracking-tight">Add-ons</h2>

      {addOnOptions.length === 0 ? (
        <p className="text-sm text-muted-foreground">No add-ons allowed.</p>
      ) : (
        <>
          {/* Desktop and tablet */}
          <div className="hidden overflow-hidden rounded-lg border md:block">
            <Table>
              <TableHeader className="bg-muted/50">
                <TableRow>
                  <TableHead scope="col">Add-on</TableHead>
                  <TableHead scope="col" className="text-right">
                    Cost
                  </TableHead>
                  <TableHead scope="col" className="text-right">
                    VIP contribution
                  </TableHead>
                  <TableHead scope="col" className="text-right">
                    Chips
                  </TableHead>
                </TableRow>
              </TableHeader>

              <TableBody>
                {addOnOptions.map((option) => (
                  <TableRow key={option.name}>
                    <TableHead scope="row" className="whitespace-normal">
                      {option.name}
                      {option.description && (
                        <p className="font-normal text-muted-foreground">
                          {option.description}
                        </p>
                      )}
                    </TableHead>
                    <TableCell className="text-right">
                      ${option.amount}
                    </TableCell>
                    <TableCell className="text-right">
                      ${option.vipContribution}
                    </TableCell>
                    <TableCell className="text-right">
                      {option.chips.toLocaleString("en-US")}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          {/* Mobile */}
          <div className="divide-y rounded-lg border md:hidden">
            {addOnOptions.map((option) => (
              <div key={option.name} className="space-y-3 p-4">
                <div>
                  <div className="flex justify-between gap-4 font-medium">
                    <h3>{option.name}</h3>
                    <span>${option.amount}</span>
                  </div>
                  {option.description && (
                    <p className="text-sm text-muted-foreground">
                      {option.description}
                    </p>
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
                </dl>
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
