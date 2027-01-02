import { useQuery, useQueryClient } from "@tanstack/react-query";
import { SearchIcon, UserRoundIcon } from "lucide-react";
import { useState } from "react";
import { Button } from "#/components/ui/button.tsx";
import { Card } from "#/components/ui/card.tsx";
import { Field, FieldLabel } from "#/components/ui/field.tsx";
import { Input } from "#/components/ui/input.tsx";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "#/components/ui/select.tsx";
import { toAppError } from "#/server/errors.ts";
import { PLAYING_PREFERENCE_OPTIONS } from "./profile.schema.ts";
import type { PlayingPreference } from "./profile.schema.ts";
import { sendRecruitmentInviteFn, revokeRecruitmentInviteFn } from "./search.functions.ts";
import { playerSearchQueryOptions, seasonInvitationsQueryOptions } from "./search.queries.ts";
import type { InvitationKind } from "./search.schema.ts";
import type {
  InvitationStatus,
  PlayerSearchResult,
  SeasonInvitationView,
} from "./search.server.ts";
import type { PlayerSearchFilters } from "./search.schema.ts";

const PREFERENCE_ITEMS: Array<{ value: PlayingPreference | "any"; label: string }> = [
  { value: "any", label: "Any preference" },
  ...PLAYING_PREFERENCE_OPTIONS.map((option) => ({
    value: option.value,
    label: option.label,
  })),
];

const KIND_FILTER_ITEMS: Array<{ value: InvitationKind | "any"; label: string }> = [
  { value: "any", label: "Any invitation" },
  { value: "regular", label: "Regular spot" },
  { value: "sub", label: "Substitute" },
];

function isPreferenceFilter(value: string): value is PlayingPreference | "any" {
  return value === "any" || PLAYING_PREFERENCE_OPTIONS.some((option) => option.value === value);
}

function isKindFilter(value: string): value is InvitationKind | "any" {
  return value === "any" || value === "regular" || value === "sub";
}

function parseOptionalNumber(value: string): number | undefined {
  const trimmed = value.trim();
  if (!trimmed) {
    return undefined;
  }
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function preferenceLabel(preference: PlayingPreference): string {
  return (
    PLAYING_PREFERENCE_OPTIONS.find((option) => option.value === preference)?.label ?? preference
  );
}

function invitationKindLabel(kind: InvitationKind): string {
  return kind === "regular" ? "Regular spot" : "Substitute";
}

function invitationStatusLabel(status: InvitationStatus): string {
  switch (status) {
    case "pending":
      return "Pending";
    case "accepted":
      return "Accepted";
    case "declined":
      return "Declined";
    case "expired":
      return "Expired";
    default:
      return "Revoked";
  }
}

function invitationStatusTone(status: InvitationStatus): string {
  if (status === "pending") {
    return "bg-info-subtle text-info-text";
  }
  if (status === "accepted") {
    return "bg-success-subtle text-success-text";
  }
  if (status === "declined" || status === "revoked") {
    return "bg-bg-subtle text-text-muted";
  }
  return "bg-bg-subtle text-text-muted";
}

function formatDate(value: Date | string): string {
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  return date.toISOString().slice(0, 10);
}

function RatingSummary({ result }: { result: PlayerSearchResult }) {
  const parts: Array<string> = [];
  if (result.ntrp !== null) {
    parts.push(`NTRP ${result.ntrp}`);
  }
  if (result.utr !== null) {
    parts.push(`UTR ${result.utr}`);
  }
  if (parts.length === 0) {
    return <span className="text-caption text-text-muted">No ratings shared</span>;
  }
  return (
    <span className="inline-flex flex-wrap items-baseline gap-1 text-caption text-text-muted">
      <span className="font-mono tabular-nums">{parts.join(" · ")}</span>
      <span>(Self-reported)</span>
    </span>
  );
}

export function PlayerSearch({ leagueId, seasonId }: { leagueId: string; seasonId: string }) {
  const queryClient = useQueryClient();
  const [location, setLocation] = useState("");
  const [availability, setAvailability] = useState("");
  const [preference, setPreference] = useState<PlayingPreference | "any">("any");
  const [kind, setKind] = useState<InvitationKind | "any">("any");
  const [minNtrp, setMinNtrp] = useState("");
  const [maxNtrp, setMaxNtrp] = useState("");
  const [minUtr, setMinUtr] = useState("");
  const [maxUtr, setMaxUtr] = useState("");
  const [busySearchId, setBusySearchId] = useState<string | null>(null);
  const [busyInviteId, setBusyInviteId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const filters: PlayerSearchFilters = {
    location: location.trim() || undefined,
    availability: availability.trim() || undefined,
    preference: preference === "any" ? undefined : preference,
    kind: kind === "any" ? undefined : kind,
    minNtrp: parseOptionalNumber(minNtrp),
    maxNtrp: parseOptionalNumber(maxNtrp),
    minUtr: parseOptionalNumber(minUtr),
    maxUtr: parseOptionalNumber(maxUtr),
  };

  const resultsQuery = useQuery(playerSearchQueryOptions(leagueId, seasonId, filters));
  const invitationsQuery = useQuery(seasonInvitationsQueryOptions(leagueId, seasonId));

  async function refresh() {
    await queryClient.invalidateQueries({ queryKey: ["community"] });
  }

  async function handleInvite(result: PlayerSearchResult, inviteKind: InvitationKind) {
    setError(null);
    setNotice(null);
    setBusySearchId(result.searchId);
    try {
      await sendRecruitmentInviteFn({
        data: {
          leagueId,
          seasonId,
          searchId: result.searchId,
          kind: inviteKind,
        },
      });
      await refresh();
      setNotice(
        `Invitation sent to ${result.displayName} for a ${
          inviteKind === "regular" ? "regular spot" : "substitute spot"
        }. It appears in their Drawsheet inbox for 7 days.`,
      );
    } catch (error_) {
      setError(toAppError(error_).message);
    } finally {
      setBusySearchId(null);
    }
  }

  async function handleRevoke(invitation: SeasonInvitationView) {
    setError(null);
    setNotice(null);
    setBusyInviteId(invitation.id);
    try {
      await revokeRecruitmentInviteFn({
        data: { leagueId, seasonId, inviteId: invitation.id },
      });
      await refresh();
      setNotice(`Invitation to ${invitation.displayName} revoked.`);
    } catch (error_) {
      setError(toAppError(error_).message);
    } finally {
      setBusyInviteId(null);
    }
  }

  const results = resultsQuery.data ?? [];
  const invitations = invitationsQuery.data ?? [];

  return (
    <Card className="flex flex-col gap-5">
      <div className="flex items-start gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary-subtle text-primary-text">
          <SearchIcon className="h-4 w-4" aria-hidden="true" />
        </div>
        <div className="flex flex-col gap-1">
          <h2 className="text-title2 text-text">Player search</h2>
          <p className="text-callout text-text-muted">
            Find Players who opted into discovery and invite them to this Season in Drawsheet.
            Contact details stay private and no email or text is sent.
          </p>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <Field name="location">
          <FieldLabel>Location</FieldLabel>
          <Input
            placeholder="City or area"
            maxLength={120}
            value={location}
            onValueChange={setLocation}
          />
        </Field>
        <Field name="availability">
          <FieldLabel>Availability</FieldLabel>
          <Input
            placeholder="e.g. Tuesday evening"
            maxLength={200}
            value={availability}
            onValueChange={setAvailability}
          />
        </Field>
        <Field name="preference">
          <FieldLabel>Playing preference</FieldLabel>
          <Select
            items={PREFERENCE_ITEMS}
            value={preference}
            onValueChange={(next) => {
              if (typeof next === "string" && isPreferenceFilter(next)) {
                setPreference(next);
              }
            }}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PREFERENCE_ITEMS.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field name="kind">
          <FieldLabel>Looking for</FieldLabel>
          <Select
            items={KIND_FILTER_ITEMS}
            value={kind}
            onValueChange={(next) => {
              if (typeof next === "string" && isKindFilter(next)) {
                setKind(next);
              }
            }}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {KIND_FILTER_ITEMS.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <div className="grid grid-cols-2 gap-3 sm:col-span-2 sm:grid-cols-4">
          <Field name="minNtrp">
            <FieldLabel>Min NTRP</FieldLabel>
            <Input
              inputMode="decimal"
              placeholder="1.0"
              value={minNtrp}
              onValueChange={setMinNtrp}
            />
          </Field>
          <Field name="maxNtrp">
            <FieldLabel>Max NTRP</FieldLabel>
            <Input
              inputMode="decimal"
              placeholder="7.0"
              value={maxNtrp}
              onValueChange={setMaxNtrp}
            />
          </Field>
          <Field name="minUtr">
            <FieldLabel>Min UTR</FieldLabel>
            <Input
              inputMode="decimal"
              placeholder="1.00"
              value={minUtr}
              onValueChange={setMinUtr}
            />
          </Field>
          <Field name="maxUtr">
            <FieldLabel>Max UTR</FieldLabel>
            <Input
              inputMode="decimal"
              placeholder="16.50"
              value={maxUtr}
              onValueChange={setMaxUtr}
            />
          </Field>
          <p className="col-span-2 text-caption text-text-muted sm:col-span-4">
            NTRP and UTR ratings are self-reported by Players.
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

      {resultsQuery.isPending ? (
        <p className="text-callout text-text-muted">Searching Players…</p>
      ) : null}

      {resultsQuery.isError ? (
        <div
          role="alert"
          className="rounded-md border border-danger bg-danger-subtle px-3 py-2 text-callout text-danger-text"
        >
          {toAppError(resultsQuery.error).message}
        </div>
      ) : null}

      {!resultsQuery.isPending && !resultsQuery.isError && results.length === 0 ? (
        <div className="flex flex-col items-start gap-1 rounded-md border border-border bg-bg p-4">
          <p className="text-callout font-medium text-text">No Players match these filters.</p>
          <p className="text-caption text-text-muted">
            Players only appear when they turn on discovery and consent to regular or substitute
            invitations.
          </p>
        </div>
      ) : null}

      {results.length > 0 ? (
        <ul className="flex flex-col gap-3">
          {results.map((result) => {
            const busy = busySearchId === result.searchId;
            return (
              <li key={result.searchId}>
                <div className="flex flex-col gap-3 rounded-md border border-border bg-bg p-4">
                  <div className="flex items-start gap-3">
                    {result.photo ? (
                      <img
                        src={result.photo}
                        alt={`${result.displayName} profile photo`}
                        className="h-12 w-12 shrink-0 rounded-full border border-border bg-bg-subtle object-cover"
                      />
                    ) : (
                      <div
                        aria-hidden="true"
                        className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-border bg-bg-subtle text-text-muted"
                      >
                        <UserRoundIcon className="h-5 w-5" />
                      </div>
                    )}
                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <h3 className="wrap-anywhere text-title3 text-text">
                          {result.displayName}
                        </h3>
                        <RatingSummary result={result} />
                      </div>
                      <p className="wrap-anywhere text-callout text-text-muted">
                        {result.location || "Location not shared"}
                        {result.radius !== null ? ` · travels up to ${result.radius} mi` : ""}
                        {result.timezone ? ` · ${result.timezone}` : ""}
                      </p>
                      {result.availability ? (
                        <p className="wrap-anywhere text-callout text-text">
                          {result.availability}
                        </p>
                      ) : null}
                      <div className="flex flex-wrap gap-1.5">
                        {result.preferences.map((item) => (
                          <span
                            key={item}
                            className="rounded-full bg-bg-subtle px-2.5 py-0.5 text-caption font-medium text-text-muted"
                          >
                            {preferenceLabel(item)}
                          </span>
                        ))}
                        {result.regular ? (
                          <span className="rounded-full bg-info-subtle px-2.5 py-0.5 text-caption font-medium text-info-text">
                            Regular spot
                          </span>
                        ) : null}
                        {result.sub ? (
                          <span className="rounded-full bg-accent-subtle px-2.5 py-0.5 text-caption font-medium text-accent-text">
                            Substitute
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {result.canInvite.length === 0 ? (
                      <p className="text-caption text-text-muted">Not accepting invitations</p>
                    ) : null}
                    {result.canInvite.map((inviteKind) => {
                      const pending = result.pendingInvites.includes(inviteKind);
                      return (
                        <Button
                          key={inviteKind}
                          variant={inviteKind === "regular" ? "primary" : "secondary"}
                          size="sm"
                          disabled={busy || pending}
                          onClick={() => void handleInvite(result, inviteKind)}
                        >
                          {pending
                            ? `${invitationKindLabel(inviteKind)} invited`
                            : `Invite ${inviteKind === "regular" ? "regular" : "as sub"}`}
                        </Button>
                      );
                    })}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      ) : null}

      <section className="flex flex-col gap-3">
        <div className="flex flex-col gap-1">
          <h3 className="text-title3 text-text">Invitations</h3>
          <p className="text-callout text-text-muted">
            In-app invitations expire after 7 days. Players accept or decline in their Drawsheet
            inbox.
          </p>
        </div>

        {invitationsQuery.isPending ? (
          <p className="text-callout text-text-muted">Loading invitations…</p>
        ) : null}

        {invitationsQuery.isError ? (
          <div
            role="alert"
            className="rounded-md border border-danger bg-danger-subtle px-3 py-2 text-callout text-danger-text"
          >
            {toAppError(invitationsQuery.error).message}
          </div>
        ) : null}

        {!invitationsQuery.isPending && !invitationsQuery.isError && invitations.length === 0 ? (
          <p className="text-callout text-text-muted">No invitations sent for this Season yet.</p>
        ) : null}

        {invitations.length > 0 ? (
          <ul className="flex flex-col gap-2">
            {invitations.map((invitation) => (
              <li
                key={invitation.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-bg p-3"
              >
                <div className="flex min-w-0 flex-col gap-0.5">
                  <p className="wrap-anywhere text-callout font-medium text-text">
                    {invitation.displayName}
                  </p>
                  <p className="text-caption text-text-muted">
                    {invitationKindLabel(invitation.kind)} · Expires{" "}
                    {formatDate(invitation.expiresAt)}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-caption font-medium ${invitationStatusTone(
                      invitation.status,
                    )}`}
                  >
                    {invitationStatusLabel(invitation.status)}
                  </span>
                  {invitation.status === "pending" ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={busyInviteId === invitation.id}
                      onClick={() => void handleRevoke(invitation)}
                    >
                      Revoke
                    </Button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        ) : null}
      </section>
    </Card>
  );
}
