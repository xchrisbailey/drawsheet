import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import {
  CheckIcon,
  CopyIcon,
  LinkIcon,
  ShieldCheckIcon,
  Trash2Icon,
  UserPlusIcon,
} from "lucide-react";
import { useState } from "react";
import {
  AlertDialog,
  AlertDialogBackdrop,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "#/components/ui/alert-dialog.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Card } from "#/components/ui/card.tsx";
import { Input } from "#/components/ui/input.tsx";
import {
  createCoOrganizerInviteFn,
  removeLeagueOrganizerFn,
  revokeCoOrganizerInviteFn,
} from "#/features/leagues/leagues.functions.ts";
import { leaguesKeys } from "#/features/leagues/leagues.queries.ts";
import type { LeagueDetail } from "#/features/leagues/leagues.server.ts";
import { toAppError } from "#/server/errors.ts";

export function CoOrganizersPanel({
  league,
  currentUserId,
}: {
  league: LeagueDetail;
  currentUserId: string;
}) {
  const queryClient = useQueryClient();
  const router = useRouter();
  const [generatedLink, setGeneratedLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const isLastOrganizer = league.organizers.length <= 1;

  async function refreshLeague() {
    await queryClient.invalidateQueries({ queryKey: leaguesKeys.all });
    await router.invalidate();
  }

  async function handleGenerateInvite() {
    setErrorMessage(null);
    setBusy(true);
    try {
      const result = await createCoOrganizerInviteFn({ data: { leagueId: league.id } });
      const origin = typeof window !== "undefined" ? window.location.origin : "";
      setGeneratedLink(origin ? `${origin}${result.invitePath}` : result.inviteUrl);
      setCopied(false);
      await refreshLeague();
    } catch (error) {
      setErrorMessage(toAppError(error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleCopy() {
    if (!generatedLink || typeof navigator === "undefined" || !navigator.clipboard) {
      return;
    }
    await navigator.clipboard.writeText(generatedLink);
    setCopied(true);
  }

  async function handleRevokeInvite(inviteId: string) {
    setErrorMessage(null);
    try {
      await revokeCoOrganizerInviteFn({ data: { leagueId: league.id, inviteId } });
      await refreshLeague();
    } catch (error) {
      setErrorMessage(toAppError(error).message);
    }
  }

  async function handleRemoveOrganizer(targetUserId: string) {
    setErrorMessage(null);
    try {
      await removeLeagueOrganizerFn({ data: { leagueId: league.id, targetUserId } });
      await refreshLeague();
      if (targetUserId === currentUserId) {
        await router.navigate({ to: "/" });
      }
    } catch (error) {
      setErrorMessage(toAppError(error).message);
    }
  }

  return (
    <Card className="flex flex-col gap-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2 className="text-title2 text-text">Co-organizers</h2>
          <p className="text-callout text-text-muted">
            All Organizers share equal admin authority over {league.name}.
          </p>
        </div>

        <Button type="button" variant="secondary" disabled={busy} onClick={handleGenerateInvite}>
          <UserPlusIcon className="h-4 w-4" aria-hidden="true" />
          {busy ? "Generating…" : "Generate invite link"}
        </Button>
      </div>

      {errorMessage ? (
        <div
          role="alert"
          className="rounded-md border border-danger bg-danger-subtle px-3 py-2 text-callout text-danger-text"
        >
          {errorMessage}
        </div>
      ) : null}

      {generatedLink ? (
        <div className="flex flex-col gap-2 rounded-md border border-border bg-bg p-3">
          <div className="flex items-center gap-2 text-callout font-medium text-text">
            <LinkIcon className="h-4 w-4 text-primary-text" aria-hidden="true" />
            <span>Single-use co-organizer invite link (expires in 7 days)</span>
          </div>
          <div className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
            <Input
              aria-label="Co-organizer invite link"
              value={generatedLink}
              readOnly
              className="font-mono text-caption"
            />
            <Button type="button" variant="secondary" onClick={handleCopy}>
              {copied ? (
                <>
                  <CheckIcon className="h-4 w-4 text-success-text" aria-hidden="true" />
                  Copied
                </>
              ) : (
                <>
                  <CopyIcon className="h-4 w-4" aria-hidden="true" />
                  Copy link
                </>
              )}
            </Button>
          </div>
        </div>
      ) : null}

      <div className="flex flex-col divide-y divide-border rounded-md border border-border bg-bg">
        {league.organizers.map((member) => {
          const isSelf = member.userId === currentUserId;
          return (
            <div
              key={member.userId}
              className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
            >
              <div className="flex min-w-0 flex-col gap-0.5">
                <div className="flex items-center gap-2">
                  <span className="truncate text-body font-medium text-text">{member.name}</span>
                  {isSelf ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-primary-subtle px-2 py-0.5 text-caption font-medium text-primary-text">
                      <ShieldCheckIcon className="h-3 w-3" aria-hidden="true" />
                      You
                    </span>
                  ) : null}
                </div>
                <span className="truncate text-caption text-text-muted">{member.email}</span>
              </div>

              {isLastOrganizer ? (
                <span className="text-caption text-text-muted">Last remaining Organizer</span>
              ) : (
                <AlertDialog
                  onOpenChange={(open, details) => {
                    if (
                      !open &&
                      details.reason === "close-press" &&
                      details.returnValue === "confirm"
                    ) {
                      void handleRemoveOrganizer(member.userId);
                    }
                  }}
                >
                  <AlertDialogTrigger variant="ghost">
                    <Trash2Icon className="h-4 w-4" aria-hidden="true" />
                    {isSelf ? "Leave League" : "Remove"}
                  </AlertDialogTrigger>
                  <AlertDialogBackdrop />
                  <AlertDialogContent>
                    <AlertDialogTitle>
                      {isSelf ? `Leave ${league.name}?` : `Remove ${member.name}?`}
                    </AlertDialogTitle>
                    <AlertDialogDescription>
                      {isSelf
                        ? "You will immediately lose admin access to this League unless another Organizer invites you back."
                        : `${member.name} (${member.email}) will immediately lose admin access to ${league.name}.`}
                    </AlertDialogDescription>
                    <div className="flex justify-end gap-2 pt-2">
                      <AlertDialogClose>Cancel</AlertDialogClose>
                      <AlertDialogClose variant="danger" value="confirm">
                        {isSelf ? "Leave League" : "Remove"}
                      </AlertDialogClose>
                    </div>
                  </AlertDialogContent>
                </AlertDialog>
              )}
            </div>
          );
        })}
      </div>

      {league.pendingInvites.length > 0 ? (
        <div className="flex flex-col gap-2">
          <h3 className="text-callout font-medium text-text-muted">Pending invite links</h3>
          <div className="flex flex-col divide-y divide-border rounded-md border border-border bg-bg">
            {league.pendingInvites.map((inv) => (
              <div
                key={inv.id}
                className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5"
              >
                <div className="flex flex-col gap-0.5">
                  <span className="text-callout text-text">Invited by {inv.createdByName}</span>
                  <span className="text-caption text-text-muted">
                    Expires {new Date(inv.expiresAt).toLocaleDateString()}
                  </span>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => handleRevokeInvite(inv.id)}
                >
                  Revoke
                </Button>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </Card>
  );
}
