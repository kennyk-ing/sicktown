import { ConfirmDialog } from "#/components/confirm-dialog";
import * as playersApi from "./api";

type SessionRevocationControlProps = {
  playerId: string;
};

export function SessionRevocationControl({
  playerId,
}: SessionRevocationControlProps) {
  async function handleConfirm() {
    const result = await playersApi.revokePlayerSessions({
      data: playerId,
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

      case "revoked":
        return { success: true } as const;
    }
  }

  return (
    <ConfirmDialog
      action="Revoke sessions"
      description="This user will be signed out of all devices. They can sign in again immediately."
      pendingLabel="Revoking..."
      successMessage="All sessions revoked"
      onConfirm={handleConfirm}
    />
  );
}
