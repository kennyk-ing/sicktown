import { useRouter } from "@tanstack/react-router";
import { ConfirmDialog } from "#/components/confirm-dialog";
import { Input } from "#/components/ui/input";
import { Label } from "#/components/ui/label";
import * as playersApi from "./api";
import { setPlayerAccountSuspendedSchema } from "./schemas";

type AccountSuspensionControlProps = {
  playerId: string;
  suspended: boolean;
};

export function AccountSuspensionControl({
  playerId,
  suspended,
}: AccountSuspensionControlProps) {
  const router = useRouter();

  async function handleConfirm(formData: FormData) {
    const input = setPlayerAccountSuspendedSchema.safeParse(
      suspended
        ? { playerId, suspended: false }
        : {
            playerId,
            suspended: true,
            reason: formData.get("reason"),
          },
    );

    if (!input.success) {
      return {
        success: false,
        error: input.error.issues[0].message,
      } as const;
    }

    const result = await playersApi.setPlayerAccountSuspended({
      data: input.data,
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
            "This account is the last active administrator. Assign another administrator before suspending it.",
        } as const;

      case "status-changed":
        await router.invalidate();

        return {
          success: false,
          error: "This account's status has already changed.",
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
    >
      {!suspended && (
        <div className="grid gap-2">
          <Label htmlFor="suspension-reason">Reason for suspension</Label>
          <Input
            id="suspension-reason"
            name="reason"
            maxLength={500}
            required
          />
        </div>
      )}
    </ConfirmDialog>
  );
}
