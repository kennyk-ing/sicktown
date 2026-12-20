import { LockIcon } from "lucide-react";
import { Badge } from "#/components/ui/badge";
import type { BaseRuleset } from "../schemas";

type RulesetStatusProps = Pick<BaseRuleset, "lockedAt" | "retiredAt">;

export function RulesetStatus({ lockedAt, retiredAt }: RulesetStatusProps) {
  if (!lockedAt && !retiredAt) {
    return null;
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {lockedAt && (
        <Badge variant="outline">
          <LockIcon aria-hidden="true" data-icon="inline-start" />
          Locked
        </Badge>
      )}

      {retiredAt && <Badge variant="secondary">Retired</Badge>}
    </div>
  );
}
