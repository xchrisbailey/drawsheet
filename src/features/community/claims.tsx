import { useForm } from "@tanstack/react-form";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CopyIcon, Link2Icon, UnlinkIcon } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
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
import { Field, FieldDescription, FieldError, FieldLabel } from "#/components/ui/field.tsx";
import { Input } from "#/components/ui/input.tsx";
import { toAppError } from "#/server/errors.ts";
import {
  consumeClaimFn,
  generateClaimFn,
  revokeClaimFn,
  unlinkPlayerFn,
} from "./claims.functions.ts";
import { claimPlayersQueryOptions, linkedPlayersQueryOptions } from "./claims.queries.ts";
import { normalizeClaimCode } from "./claims.schema.ts";
import type { ClaimPlayerRow, LinkedPlayer } from "./claims.server.ts";

function formatExpiry(value: Date | string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "soon";
  }
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

async function copyText(value: string): Promise<boolean> {
  try {
    if (!navigator.clipboard?.writeText) {
      return false;
    }
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    return false;
  }
}

type GeneratedLink = {
  playerId: string;
  playerName: string;
  claimUrl: string;
  expiresAt: Date | string;
};

function ClaimPlayerRowView({
  player,
  generated,
  busy,
  onGenerate,
  onRevoke,
}: {
  player: ClaimPlayerRow;
  generated: GeneratedLink | null;
  busy: boolean;
  onGenerate: (player: ClaimPlayerRow) => void;
  onRevoke: (player: ClaimPlayerRow) => void;
}) {
  return (
    <li className="flex flex-col gap-2 rounded-md border border-border bg-bg p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-col gap-0.5">
          <p className="wrap-anywhere text-callout font-medium text-text">{player.name}</p>
          <p className="text-caption text-text-muted">
            {player.linked
              ? "Linked to a verified account"
              : player.claim
                ? player.claim.expired
                  ? `Claim link expired ${formatExpiry(player.claim.expiresAt)}`
                  : `Claim link ready until ${formatExpiry(player.claim.expiresAt)}`
                : "Not linked · no active claim link"}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {player.linked ? (
            <span className="rounded-full bg-success-subtle px-2.5 py-0.5 text-caption font-medium text-success-text">
              Linked
            </span>
          ) : (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={busy}
              aria-label={`${player.claim ? "Generate new claim link" : "Generate claim link"} for ${player.name}`}
              onClick={() => onGenerate(player)}
            >
              <Link2Icon className="h-3.5 w-3.5" aria-hidden="true" />
              {player.claim ? "New claim link" : "Generate claim link"}
            </Button>
          )}
          {player.claim && !player.linked ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={busy}
              aria-label={`Revoke claim link for ${player.name}`}
              onClick={() => onRevoke(player)}
            >
              Revoke link
            </Button>
          ) : null}
        </div>
      </div>
      {generated && generated.playerId === player.playerId ? (
        <div className="flex flex-col gap-1.5 rounded-md border border-border bg-bg-surface p-3">
          <label
            htmlFor={`claim-link-${player.playerId}`}
            className="text-caption font-medium text-text-muted"
          >
            Private claim link for {player.name}
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <Input
              id={`claim-link-${player.playerId}`}
              readOnly
              value={generated.claimUrl}
              className="min-w-0 flex-1 font-mono text-caption"
            />
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => void copyText(generated.claimUrl)}
            >
              <CopyIcon className="h-3.5 w-3.5" aria-hidden="true" />
              Copy link
            </Button>
          </div>
          <p className="text-caption text-text-muted">
            Single-use link, expires {formatExpiry(generated.expiresAt)}. Share it privately with{" "}
            {player.name}. It is shown only now and cannot be recovered later.
          </p>
          <p className="text-caption text-text-muted">
            If signing in drops the link fragment, the Player can paste the full link or code under
            Linked Players.
          </p>
        </div>
      ) : null}
    </li>
  );
}

export function ClaimPanel({ leagueId }: { leagueId: string }) {
  const queryClient = useQueryClient();
  const query = useQuery(claimPlayersQueryOptions(leagueId));
  const [generated, setGenerated] = useState<GeneratedLink | null>(null);
  const [busyPlayerId, setBusyPlayerId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function refreshClaims() {
    await queryClient.invalidateQueries({ queryKey: ["community"] });
  }

  async function handleGenerate(player: ClaimPlayerRow) {
    setError(null);
    setNotice(null);
    setBusyPlayerId(player.playerId);
    try {
      const created = await generateClaimFn({
        data: { leagueId, playerId: player.playerId },
      });
      setGenerated({
        playerId: player.playerId,
        playerName: player.name,
        claimUrl: created.claimUrl,
        expiresAt: created.expiresAt,
      });
      await refreshClaims();
      setNotice(`New single-use claim link generated for ${player.name}.`);
    } catch (error_) {
      setError(toAppError(error_).message);
    } finally {
      setBusyPlayerId(null);
    }
  }

  async function handleRevoke(player: ClaimPlayerRow) {
    setError(null);
    setNotice(null);
    setBusyPlayerId(player.playerId);
    try {
      await revokeClaimFn({ data: { leagueId, playerId: player.playerId } });
      if (generated?.playerId === player.playerId) {
        setGenerated(null);
      }
      await refreshClaims();
      setNotice(`Claim link revoked for ${player.name}.`);
    } catch (error_) {
      setError(toAppError(error_).message);
    } finally {
      setBusyPlayerId(null);
    }
  }

  const players = query.data?.players ?? [];

  return (
    <Card className="flex flex-col gap-4">
      <div className="flex items-start gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary-subtle text-primary-text">
          <Link2Icon className="h-4 w-4" aria-hidden="true" />
        </div>
        <div className="min-w-0 flex-col gap-1">
          <h3 className="text-title3 text-text">Player claims</h3>
          <p className="text-callout text-text-muted">
            Select a Player and generate a private single-use link so their verified account can
            claim their League record. Claims are never matched by name or email.
          </p>
        </div>
      </div>

      {query.isPending ? <p className="text-callout text-text-muted">Loading Players…</p> : null}
      {query.isError ? (
        <div
          role="alert"
          className="rounded-md border border-danger bg-danger-subtle px-3 py-2 text-callout text-danger-text"
        >
          {toAppError(query.error).message}
        </div>
      ) : null}
      {error ? (
        <div
          role="alert"
          className="rounded-md border border-danger bg-danger-subtle px-3 py-2 text-callout text-danger-text"
        >
          {error}
        </div>
      ) : null}
      {notice ? (
        <div
          role="status"
          className="rounded-md border border-success bg-success-subtle px-3 py-2 text-callout text-success-text"
        >
          {notice}
        </div>
      ) : null}

      {query.isSuccess && players.length === 0 ? (
        <p className="text-callout text-text-muted">
          No Players in this League yet. Add Players before creating claim links.
        </p>
      ) : null}

      {players.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {players.map((player) => (
            <ClaimPlayerRowView
              key={player.playerId}
              player={player}
              generated={generated}
              busy={busyPlayerId === player.playerId}
              onGenerate={(row) => void handleGenerate(row)}
              onRevoke={(row) => void handleRevoke(row)}
            />
          ))}
        </ul>
      ) : null}
    </Card>
  );
}

function LinkedPlayerRow({
  player,
  busy,
  onUnlink,
}: {
  player: LinkedPlayer;
  busy: boolean;
  onUnlink: (player: LinkedPlayer) => void;
}) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-bg p-3">
      <div className="flex min-w-0 flex-col gap-0.5">
        <p className="wrap-anywhere text-callout font-medium text-text">{player.playerName}</p>
        <p className="wrap-anywhere text-caption text-text-muted">{player.leagueName}</p>
      </div>
      <AlertDialog>
        <AlertDialogTrigger variant="ghost" size="sm" disabled={busy}>
          <UnlinkIcon className="h-3.5 w-3.5" aria-hidden="true" />
          Unlink
        </AlertDialogTrigger>
        <AlertDialogBackdrop />
        <AlertDialogContent>
          <AlertDialogTitle>Unlink {player.playerName}?</AlertDialogTitle>
          <AlertDialogDescription>
            Unlinking revokes your access to this Player record in {player.leagueName}. League
            memberships, matches and historical results stay in the League. Pending applications,
            Sub List enrollments and pending Sub offers from this link are cleared.
          </AlertDialogDescription>
          <div className="flex flex-wrap justify-end gap-2">
            <AlertDialogClose variant="secondary" size="sm">
              Cancel
            </AlertDialogClose>
            <AlertDialogClose
              variant="danger"
              size="sm"
              disabled={busy}
              onClick={() => onUnlink(player)}
            >
              Unlink Player
            </AlertDialogClose>
          </div>
        </AlertDialogContent>
      </AlertDialog>
    </li>
  );
}

function readHashClaimCode(): string {
  return typeof window !== "undefined" && window.location.hash.startsWith("#claim=")
    ? normalizeClaimCode(window.location.hash)
    : "";
}

export function LinkedPlayers() {
  const queryClient = useQueryClient();
  const query = useQuery(linkedPlayersQueryOptions());
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [unlinkingId, setUnlinkingId] = useState<string | null>(null);

  const refreshLinked = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: ["community"] });
  }, [queryClient]);

  const [defaultValues] = useState(() => ({
    code: readHashClaimCode(),
  }));

  const form = useForm({
    defaultValues,
    onSubmit: async ({ value }) => {
      const token = normalizeClaimCode(value.code);
      setError(null);
      setNotice(null);
      setFieldError(null);
      if (!token) {
        setFieldError("Enter a claim code or paste the private claim link.");
        return;
      }

      try {
        const result = await consumeClaimFn({ data: { token } });
        await refreshLinked();
        form.setFieldValue("code", "");
        setNotice(
          `Linked to ${result.playerName} in ${result.leagueName}. Your historical results and statistics are now available.`,
        );
      } catch (error_) {
        const appError = toAppError(error_);
        if (appError.field === "token") {
          setFieldError(appError.message);
        } else {
          setError(appError.message);
        }
      } finally {
        if (window.location.hash.includes("claim=")) {
          window.history.replaceState(
            window.history.state,
            "",
            `${window.location.pathname}${window.location.search}`,
          );
        }
      }
    },
  });

  useEffect(() => {
    function readClaim() {
      if (window.location.hash.startsWith("#claim=")) {
        form.setFieldValue("code", normalizeClaimCode(window.location.hash));
      }
    }
    window.addEventListener("hashchange", readClaim);
    return () => window.removeEventListener("hashchange", readClaim);
  }, [form]);

  async function handleUnlink(player: LinkedPlayer) {
    setError(null);
    setNotice(null);
    setUnlinkingId(player.playerId);
    try {
      await unlinkPlayerFn({ data: { playerId: player.playerId } });
      await refreshLinked();
      setNotice(
        `Unlinked from ${player.playerName} in ${player.leagueName}. League history is preserved.`,
      );
    } catch (error_) {
      setError(toAppError(error_).message);
    } finally {
      setUnlinkingId(null);
    }
  }

  const linked = query.data ?? [];

  return (
    <Card className="flex flex-col gap-4">
      <div className="flex items-start gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary-subtle text-primary-text">
          <Link2Icon className="h-4 w-4" aria-hidden="true" />
        </div>
        <div className="min-w-0 flex-1 flex-col gap-1">
          <h2 className="text-title2 text-text">Linked Players</h2>
          <p className="text-callout text-text-muted">
            Claim links connect your verified account to your League Player record, keeping access
            to your historical results and statistics. Claims are single-use and never matched by
            name or email.
          </p>
        </div>
      </div>

      {error ? (
        <div
          role="alert"
          className="rounded-md border border-danger bg-danger-subtle px-3 py-2 text-callout text-danger-text"
        >
          {error}
        </div>
      ) : null}
      {notice ? (
        <div
          role="status"
          className="rounded-md border border-success bg-success-subtle px-3 py-2 text-callout text-success-text"
        >
          {notice}
        </div>
      ) : null}

      <form
        onSubmit={(event) => {
          event.preventDefault();
          void form.handleSubmit();
        }}
        className="flex flex-col gap-2"
        noValidate
      >
        <form.Subscribe selector={(state) => state.isSubmitting}>
          {(busy) => (
            <form.Field name="code">
              {(field) => (
                <Field name="token" invalid={fieldError ? true : undefined}>
                  <FieldLabel>Claim code or link</FieldLabel>
                  <div className="flex flex-wrap items-start gap-2">
                    <Input
                      placeholder="/play?view=links#claim=… or paste the code"
                      value={field.state.value}
                      onValueChange={(next) => {
                        field.handleChange(next);
                        if (fieldError) {
                          setFieldError(null);
                        }
                      }}
                      disabled={busy}
                      className="min-w-0 flex-1"
                      autoComplete="off"
                      spellCheck={false}
                    />
                    <Button type="submit" variant="primary" size="md" disabled={busy}>
                      {busy ? "Linking…" : "Link Player"}
                    </Button>
                  </div>
                  {fieldError ? <FieldError match>{fieldError}</FieldError> : null}
                  <FieldDescription>
                    Open the private link from your Organizer while signed in, or paste it here. If
                    signing in removed the link fragment, paste the full link or code again.
                  </FieldDescription>
                </Field>
              )}
            </form.Field>
          )}
        </form.Subscribe>
      </form>

      {query.isPending ? (
        <p className="text-callout text-text-muted">Loading linked Players…</p>
      ) : null}
      {query.isError ? (
        <div
          role="alert"
          className="rounded-md border border-danger bg-danger-subtle px-3 py-2 text-callout text-danger-text"
        >
          {toAppError(query.error).message}
        </div>
      ) : null}
      {query.isSuccess && linked.length === 0 ? (
        <p className="text-callout text-text-muted">
          No linked Players yet. Claim a League Player record with a private link from your
          Organizer.
        </p>
      ) : null}

      {linked.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {linked.map((player) => (
            <LinkedPlayerRow
              key={`${player.leagueId}:${player.playerId}`}
              player={player}
              busy={unlinkingId === player.playerId}
              onUnlink={(row) => void handleUnlink(row)}
            />
          ))}
        </ul>
      ) : null}
    </Card>
  );
}
