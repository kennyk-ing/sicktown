import { useHydrated, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { ConfirmDialog } from "#/components/confirm-dialog";
import { Button } from "#/components/ui/button";
import { Spinner } from "#/components/ui/spinner";
import { toast } from "#/components/ui/toast";
import * as rulesetsApi from "../api";

type RulesetRetirementControlProps = {
  rulesetId: string;
  name: string;
  retired: boolean;
};

export function RulesetRetirementControl({
  rulesetId,
  name,
  retired,
}: RulesetRetirementControlProps) {
  const router = useRouter();
  const hydrated = useHydrated();

  const [isRestoring, setIsRestoring] = useState(false);

  async function setRetired(retired: boolean) {
    const result = await rulesetsApi.setRulesetRetired({
      data: {
        id: rulesetId,
        retired,
      },
    });

    if (result.status === "not-found") {
      return {
        success: false,
        error: "This ruleset no longer exists.",
      } as const;
    }

    // Refresh the displayed status even if another administrator
    // has already completed the requested action.
    await router.invalidate({ sync: true });

    return { success: true } as const;
  }

  async function handleRestore() {
    setIsRestoring(true);

    try {
      const result = await setRetired(false);

      if (!result.success) {
        toast.add({
          type: "error",
          title: result.error,
        });

        return;
      }

      toast.add({
        type: "success",
        title: "Ruleset restored",
      });
    } catch (error) {
      console.error(error);

      toast.add({
        type: "error",
        title: "Unable to restore ruleset. Please try again.",
      });
    } finally {
      setIsRestoring(false);
    }
  }

  if (retired) {
    return (
      <Button
        type="button"
        variant="outline"
        className="min-h-11 px-4"
        disabled={!hydrated || isRestoring}
        onClick={handleRestore}
      >
        {isRestoring && <Spinner aria-hidden="true" data-icon="inline-start" />}

        {isRestoring ? "Restoring..." : "Restore ruleset"}
      </Button>
    );
  }

  return (
    <ConfirmDialog
      action="Retire ruleset"
      description={`"${name}" will no longer be available for new tournaments or seasons. You can still view, duplicate or restore it at any time.`}
      pendingLabel="Retiring..."
      successMessage="Ruleset retired"
      onConfirm={() => setRetired(true)}
    />
  );
}
