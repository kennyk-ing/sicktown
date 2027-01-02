import { useHydrated, useRouter } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { ConfirmDialog } from "#/components/confirm-dialog";
import { Button } from "#/components/ui/button";
import { Input } from "#/components/ui/input";
import { Label } from "#/components/ui/label";
import * as playersApi from "./api";
import { setPlayerBannedSchema } from "./schemas";

type PlayerBanControlProps = {
  playerId: string;
  name: string;
  banned: boolean;
  banVersion: number;
};

export function PlayerBanControl(props: PlayerBanControlProps) {
  const router = useRouter();
  const hydrated = useHydrated();
  const trigger = useRef<HTMLButtonElement>(null);

  // Keep the action and version the administrator saw when opening the dialog.
  const [review, setReview] = useState<PlayerBanControlProps | null>(null);
  const { playerId, name, banned, banVersion } = review ?? props;

  async function handleConfirm(formData: FormData) {
    const input = setPlayerBannedSchema.safeParse({
      playerId,
      banned: !banned,
      expectedBanVersion: banVersion,
      reason: formData.get("reason"),
    });

    if (!input.success) {
      return { success: false, error: input.error.issues[0].message } as const;
    }

    const result = await playersApi.setPlayerBanned({ data: input.data });

    switch (result.status) {
      case "updated":
        await router.invalidate({ sync: true });
        return { success: true } as const;
      case "status-changed":
        await router.invalidate({ sync: true });
        return {
          success: false,
          close: true,
          error: "Ban status changed. Review the latest player details.",
        } as const;
      case "player-not-found":
        return { success: false, error: "Player not found." } as const;
      case "protected-player":
        return {
          success: false,
          error: "You cannot change your own ban status.",
        } as const;
      case "last-active-admin":
        return {
          success: false,
          error:
            "Assign another administrator before banning the last active administrator.",
        } as const;
      case "forbidden":
        return {
          success: false,
          error: "You cannot manage player bans.",
        } as const;
    }
  }

  return (
    <>
      <Button
        ref={trigger}
        type="button"
        variant={props.banned ? "outline" : "destructive"}
        className="min-h-11 px-4"
        disabled={!hydrated}
        aria-haspopup="dialog"
        onClick={() => setReview(props)}
      >
        {props.banned ? "Reinstate player" : "Ban player"}
      </Button>
      <ConfirmDialog
        control={{
          open: review !== null,
          onOpenChange: (open) => setReview(open ? props : null),
          finalFocus: trigger,
        }}
        action={banned ? "Reinstate player" : "Ban player"}
        description={
          banned
            ? `${name} will be eligible to play again. If they have an account, they must sign in again.`
            : `${name} will be unable to play or sign in. All active sessions will end. Tournament history will be preserved.`
        }
        pendingLabel={banned ? "Reinstating..." : "Banning..."}
        successMessage={banned ? "Player reinstated" : "Player banned"}
        destructive={!banned}
        onConfirm={handleConfirm}
      >
        <div className="grid gap-2">
          <Label htmlFor="ban-reason">
            {banned ? "Reason for reinstatement" : "Reason for ban"}
          </Label>
          <Input id="ban-reason" name="reason" maxLength={500} required />
          <p className="text-sm text-muted-foreground">
            Only administrators can see this reason in the ban history.
          </p>
        </div>
      </ConfirmDialog>
    </>
  );
}
