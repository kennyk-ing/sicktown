import { BonusDetails } from "#/features/rulesets/components/bonus-details";
import { EmptyRuleSection } from "#/features/rulesets/components/empty-rule-section";
import { PayoutDetails } from "#/features/rulesets/components/payout-details";
import type { StandaloneRuleset } from "../snapshots";

type TournamentRulesProps = {
  ruleset: StandaloneRuleset;
};

// Rebuys and add-ons share the same purchase information.
// Only rebuys can count toward a tournament limit.
type PurchaseOption =
  | StandaloneRuleset["rebuys"]["options"][number]
  | StandaloneRuleset["addOns"][number];

type PurchaseListProps = {
  options: PurchaseOption[];
};

function PurchaseList({ options }: PurchaseListProps) {
  return (
    <div className="divide-y rounded-lg border">
      {options.map((option) => (
        <div key={option.name} className="space-y-1 px-4 py-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="wrap-break-word font-medium">{option.name}</h3>

            <p className="shrink-0 text-sm tabular-nums">
              ${option.amount} · {option.chips.toLocaleString("en-US")} chips
            </p>
          </div>

          {option.description && (
            <p className="wrap-break-word whitespace-pre-line text-sm text-muted-foreground">
              {option.description}
            </p>
          )}

          {"countsToward" in option && (
            <p className="text-sm text-muted-foreground">
              {option.countsToward.tournament
                ? "Counts toward the rebuy limit"
                : "Exempt from the rebuy limit"}
            </p>
          )}
        </div>
      ))}
    </div>
  );
}

export function TournamentRules({ ruleset }: TournamentRulesProps) {
  const { playerLimits, buyIn, rebuys, addOns, bonuses, payoutTiers } = ruleset;

  return (
    <div className="flex flex-col gap-8">
      <section className="space-y-4">
        <h2 className="text-xl font-semibold tracking-tight">Ruleset</h2>

        <div className="space-y-1">
          <p className="wrap-break-word font-medium">{ruleset.name}</p>

          {ruleset.description && (
            <p className="wrap-break-word whitespace-pre-line text-muted-foreground">
              {ruleset.description}
            </p>
          )}
        </div>
      </section>

      <section className="space-y-4">
        <h2 className="text-xl font-semibold tracking-tight">Buy-in</h2>

        <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          <div>
            <dt className="text-sm text-muted-foreground">Amount</dt>
            <dd className="font-medium">${buyIn.amount}</dd>
          </div>

          <div>
            <dt className="text-sm text-muted-foreground">Starting chips</dt>
            <dd className="font-medium">
              {buyIn.chips.toLocaleString("en-US")}
            </dd>
          </div>
        </dl>
      </section>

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

      {rebuys.options.length > 0 ? (
        <section className="space-y-4">
          <h2 className="text-xl font-semibold tracking-tight">Rebuys</h2>

          {rebuys.limit !== 0 && (
            <p className="text-sm">
              <span className="text-muted-foreground">Tournament limit:</span>{" "}
              {rebuys.limit === null
                ? "Unlimited"
                : `${rebuys.limit} per player`}
            </p>
          )}

          <PurchaseList options={rebuys.options} />
        </section>
      ) : (
        <EmptyRuleSection title="Rebuys" />
      )}

      {addOns.length > 0 ? (
        <section className="space-y-4">
          <h2 className="text-xl font-semibold tracking-tight">Add-ons</h2>
          <PurchaseList options={addOns} />
        </section>
      ) : (
        <EmptyRuleSection title="Add-ons" />
      )}

      <BonusDetails bonuses={bonuses} />
      <PayoutDetails payoutTiers={payoutTiers} />
    </div>
  );
}
