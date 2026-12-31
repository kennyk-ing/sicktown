import { useRouter } from "@tanstack/react-router";
import { ConfirmDialog } from "#/components/confirm-dialog";
import * as rulesetsApi from "../api";

type RulesetDeletionControlProps = {
  rulesetId: string;
  name: string;
  version: number;
};

export function RulesetDeletionControl({
  rulesetId,
  name,
  version,
}: RulesetDeletionControlProps) {
  const router = useRouter();

  async function handleConfirm() {
    const result = await rulesetsApi.deleteRuleset({
      data: {
        id: rulesetId,
        version,
      },
    });

    switch (result.status) {
      case "not-found":
        return {
          success: false,
          error: "This ruleset no longer exists.",
        } as const;

      case "locked":
        return {
          success: false,
          error: "This ruleset has been locked and cannot be deleted.",
        } as const;

      case "stale":
        return {
          success: false,
          error:
            "This ruleset has changed since you opened it. Cancel and reload the page to review the latest configuration before deleting it.",
        } as const;

      case "deleted":
        // Leave the deleted ruleset's detail page before refreshing route data.
        await router.navigate({
          to: "/rulesets",
          replace: true,
        });

        await router.invalidate({ sync: true });

        return { success: true } as const;
    }
  }

  return (
    <ConfirmDialog
      action="Delete ruleset"
      description={`"${name}" and all of its rebuys, add-ons, bonuses and payout tiers will be permanently deleted. This action cannot be undone.`}
      pendingLabel="Deleting..."
      successMessage="Ruleset deleted"
      destructive
      onConfirm={handleConfirm}
    />
  );
}
