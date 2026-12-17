import { useRouter } from "@tanstack/react-router";
import { ConfirmDialog } from "#/components/confirm-dialog";
import * as playersApi from "./api";

type AccountSuspensionControlProps = {
  playerId: string;
  suspended: boolean;
};

export function AccountSuspensionControl({
  playerId,
  suspended,
}: AccountSuspensionControlProps) {
  const router = useRouter();

  async function handleConfirm() {
    const result = await playersApi.setPlayerAccountSuspended({
      data: {
        playerId,
        suspended: !suspended,
      },
    });

    switch (result.status) {
      case "account-not-found":
        return {
          success: false,
          error: "This account was not found",
        } as const;

      case "protected-account":
        return {
          success: false,
          error: "This account cannot be managed here.",
        } as const;

      case "last-active-admin":
        return {
          success: false,
          error:
            "This account is the last active administrator for one of its roles. Assign another administrator before suspending it.",
        } as const;

      case "updated":
        await router.invalidate();
        return { success: true } as const;
    }
  }

  return (
    <ConfirmDialog
      action={suspended ? "Reinstate account" : "Suspend account"}
      description={
        suspended
          ? "This user will be able to sign in again. Previous sessions will not be restored."
          : "This user will be signed out of all active sessions and prevented from signing in until their account is reinstated. Their player record and tournament history will be preserved."
      }
      pendingLabel={suspended ? "Reinstating..." : "Suspending..."}
      successMessage={suspended ? "Account reinstated" : "Account suspended"}
      destructive={!suspended}
      onConfirm={handleConfirm}
    />
  );
}
