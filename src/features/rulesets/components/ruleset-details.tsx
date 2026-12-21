import type { RulesetInput } from "../schemas";
import { AddOnDetails } from "./add-on-details";
import { BonusDetails } from "./bonus-details";
import { PayoutDetails } from "./payout-details";
import { RebuyDetails } from "./rebuy-details";

type RulesetDetailsProps = {
  ruleset: RulesetInput;
};

export function RulesetDetails({ ruleset }: RulesetDetailsProps) {
  const { playerLimits, buyIn, rebuys, addOns, bonuses, payoutTiers } = ruleset;

  return (
    <div className="flex flex-col gap-8">
      <section className="space-y-4">
        <h2 className="text-xl font-semibold tracking-tight">Attendance</h2>

        <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          <div>
            <dt className="text-sm text-muted-foreground">Minimum players</dt>
            <dd className="font-medium">{playerLimits.min}</dd>
          </div>

          <div>
            <dt className="text-sm text-muted-foreground">Player capacity</dt>
            <dd className="font-medium">{playerLimits.cap}</dd>
          </div>

          <div>
            <dt className="text-sm text-muted-foreground">Waitlist capacity</dt>
            <dd className="font-medium">
              {playerLimits.waitlist || "Disabled"}
            </dd>
          </div>
        </dl>
      </section>

      <section className="space-y-4">
        <h2 className="text-xl font-semibold tracking-tight">Buy-in</h2>

        <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          <div>
            <dt className="text-sm text-muted-foreground">Amount</dt>
            <dd className="font-medium">${buyIn.amount}</dd>
          </div>

          <div>
            <dt className="text-sm text-muted-foreground">VIP contribution</dt>
            <dd className="font-medium">${buyIn.vipContribution}</dd>
          </div>

          <div>
            <dt className="text-sm text-muted-foreground">Starting chips</dt>
            <dd className="font-medium">
              {buyIn.chips.toLocaleString("en-US")}
            </dd>
          </div>
        </dl>
      </section>

      <RebuyDetails rebuys={rebuys} />
      <AddOnDetails addOns={addOns} />
      <BonusDetails bonuses={bonuses} />
      <PayoutDetails payoutTiers={payoutTiers} />
    </div>
  );
}
