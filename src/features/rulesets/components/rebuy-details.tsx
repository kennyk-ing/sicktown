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
  return (
    <section className="space-y-4">
      <h2 className="text-xl font-semibold tracking-tight">Rebuys</h2>

      {rebuyOptions.length === 0 ? (
        <p className="text-sm text-muted-foreground">No rebuys allowed.</p>
      ) : (
        <>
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
                  <TableHead scope="col" rowSpan={2}>
                    Rebuy
                  </TableHead>
                  <TableHead scope="col" rowSpan={2} className="text-right">
                    Cost
                  </TableHead>
                  <TableHead scope="col" rowSpan={2} className="text-right">
                    VIP contribution
                  </TableHead>
                  <TableHead scope="col" rowSpan={2} className="text-right">
                    Chips
                  </TableHead>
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
                    <TableCell className="border-l text-center">
                      <LimitIndicator
                        counts={option.countsTowardTournamentLimit}
                      />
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
                  <div>
                    <dt className="text-muted-foreground">Tournament limit</dt>
                    <dd>
                      {option.countsTowardTournamentLimit ? "Counts" : "Exempt"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Season limit</dt>
                    <dd>
                      {option.countsTowardSeasonLimit ? "Counts" : "Exempt"}
                    </dd>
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
