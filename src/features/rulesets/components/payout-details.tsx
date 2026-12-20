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

type PayoutDetailsProps = Pick<RulesetInput, "payoutTiers">;

const percentageFormatter = new Intl.NumberFormat("en-US", {
  style: "percent",
  maximumFractionDigits: 2,
});

const ordinalRules = new Intl.PluralRules("en-US", {
  type: "ordinal",
});

function formatPlace(place: number) {
  switch (ordinalRules.select(place)) {
    case "one":
      return `${place}st`;
    case "two":
      return `${place}nd`;
    case "few":
      return `${place}rd`;
    default:
      return `${place}th`;
  }
}

function formatPlayerRange(minimum: number, nextMinimum?: number) {
  // The final tier also covers attendance above the registration capacity.
  if (nextMinimum === undefined) {
    return `${minimum}+`;
  }

  if (nextMinimum === minimum + 1) {
    return String(minimum);
  }

  return `${minimum}–${nextMinimum - 1}`;
}

function formatPercentage(basisPoints: number) {
  return percentageFormatter.format(basisPoints / 10_000);
}

export function PayoutDetails({ payoutTiers }: PayoutDetailsProps) {
  if (payoutTiers.length === 0) {
    return <EmptyRuleSection title="Payouts" description="No cash payouts" />;
  }

  // Form previews may contain tiers in a different order.
  const tiers = [...payoutTiers].sort(
    (a, b) => a.minimumPlayers - b.minimumPlayers,
  );

  const paidPlaces = Math.max(
    ...tiers.map((tier) => tier.payoutBasisPoints.length),
  );

  const places = Array.from({ length: paidPlaces }, (_, index) => index + 1);

  return (
    <section className="space-y-4">
      <h2 className="text-xl font-semibold tracking-tight">Payouts</h2>

      <div className="overflow-hidden rounded-lg border">
        <Table>
          <TableHeader className="bg-muted/50">
            <TableRow>
              <TableHead scope="col">Players</TableHead>
              {places.map((place) => (
                <TableHead key={place} scope="col" className="text-right">
                  {formatPlace(place)}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>

          <TableBody>
            {tiers.map((tier, index) => (
              <TableRow key={tier.minimumPlayers}>
                <TableHead scope="row">
                  {formatPlayerRange(
                    tier.minimumPlayers,
                    tiers[index + 1]?.minimumPlayers,
                  )}
                </TableHead>

                {places.map((place) => {
                  const share = tier.payoutBasisPoints[place - 1];

                  return (
                    <TableCell key={place} className="text-right">
                      {share === undefined ? (
                        <span className="text-muted-foreground">—</span>
                      ) : (
                        formatPercentage(share)
                      )}
                    </TableCell>
                  );
                })}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </section>
  );
}
