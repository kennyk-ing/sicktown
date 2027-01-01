import type { StandaloneRuleset } from "../snapshots";
import { TournamentRules } from "./tournament-rules";

type RulesetPreviewProps = {
  ruleset: StandaloneRuleset;
};

export function RulesetPreview({ ruleset }: RulesetPreviewProps) {
  const { buyIn, playerLimits } = ruleset;

  return (
    <div className="space-y-4 rounded-lg border p-4">
      <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
        <div>
          <dt className="text-sm text-muted-foreground">Buy-in</dt>
          <dd className="font-medium">${buyIn.amount}</dd>
        </div>

        <div>
          <dt className="text-sm text-muted-foreground">Starting chips</dt>
          <dd className="font-medium">{buyIn.chips.toLocaleString("en-US")}</dd>
        </div>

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
          <dd className="font-medium">{playerLimits.waitlist || "Disabled"}</dd>
        </div>
      </dl>

      <details className="space-y-4 border-t pt-2">
        <summary className="min-h-11 cursor-pointer rounded-md py-2 font-medium focus-visible:outline-2 focus-visible:outline-ring">
          View full rules
        </summary>

        <TournamentRules ruleset={ruleset} />
      </details>
    </div>
  );
}
