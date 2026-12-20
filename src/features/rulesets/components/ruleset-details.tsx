import type { RulesetInput } from "../schemas";
import { AddOnDetails } from "./add-on-details";
import { BonusDetails } from "./bonus-details";
import { PayoutDetails } from "./payout-details";
import { RebuyDetails } from "./rebuy-details";

type RulesetDetailsProps = {
  ruleset: RulesetInput;
};

export function RulesetDetails({ ruleset }: RulesetDetailsProps) {
  return (
    <div className="flex flex-col gap-8">
      <section className="space-y-4">
        <h2 className="text-xl font-semibold tracking-tight">Attendance</h2>

        <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          <div>
            <dt className="text-sm text-muted-foreground">Minimum players</dt>
            <dd className="font-medium">{ruleset.minimumPlayers}</dd>
          </div>

          <div>
            <dt className="text-sm text-muted-foreground">Player capacity</dt>
            <dd className="font-medium">{ruleset.playerCapacity}</dd>
          </div>

          <div>
            <dt className="text-sm text-muted-foreground">Waitlist capacity</dt>
            <dd className="font-medium">
              {ruleset.waitlistCapacity || "Disabled"}
            </dd>
          </div>
        </dl>
      </section>

      <section className="space-y-4">
        <h2 className="text-xl font-semibold tracking-tight">Buy-in</h2>

        <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          <div>
            <dt className="text-sm text-muted-foreground">Amount</dt>
            <dd className="font-medium">${ruleset.buyInAmount}</dd>
          </div>

          <div>
            <dt className="text-sm text-muted-foreground">VIP contribution</dt>
            <dd className="font-medium">${ruleset.buyInVipContribution}</dd>
          </div>

          <div>
            <dt className="text-sm text-muted-foreground">Starting chips</dt>
            <dd className="font-medium">
              {ruleset.buyInChips.toLocaleString("en-US")}
            </dd>
          </div>
        </dl>
      </section>

      <RebuyDetails
        rebuyLimit={ruleset.rebuyLimit}
        rebuyOptions={ruleset.rebuyOptions}
      />
      <AddOnDetails addOnOptions={ruleset.addOnOptions} />
      <BonusDetails chipBonusOptions={ruleset.chipBonusOptions} />
      <PayoutDetails payoutTiers={ruleset.payoutTiers} />
    </div>
  );
}
