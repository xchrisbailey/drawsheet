import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CalendarIcon,
  CheckCircle2Icon,
  ClockIcon,
  MapPinIcon,
  TrophyIcon,
  XCircleIcon,
} from "lucide-react";
import { useState } from "react";
import { Button } from "#/components/ui/button.tsx";
import { Card } from "#/components/ui/card.tsx";
import { FeeLine } from "#/features/leagues/components/fee-line.tsx";
import type { SubInviteDecision } from "#/features/subs/subs.schema.ts";
import type {
  SubInviteMatchSummary,
  SubInvitePublicParticipant,
} from "#/features/subs/subs.server.ts";
import { toAppError } from "#/server/errors.ts";
import { respondToMatchOfferFn } from "./offers.functions.ts";
import { matchOffersQueryOptions, offerKeys } from "./offers.queries.ts";

function formatParticipantList(items: ReadonlyArray<SubInvitePublicParticipant>): string {
  if (items.length === 0) {
    return "TBD";
  }
  return items
    .map((item) => {
      if (item.status === "needs_sub") {
        return "Needs Sub";
      }
      if (item.name) {
        return item.skillLabel ? `${item.name} (${item.skillLabel})` : item.name;
      }
      return "Open";
    })
    .join(" & ");
}

function OfferMatchSummary({ summary }: { summary: SubInviteMatchSummary }) {
  return (
    <div className="flex flex-col gap-2 rounded-md border border-border bg-bg p-3 text-callout">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 font-medium text-text">
          <CalendarIcon className="h-4 w-4 text-text-muted" aria-hidden="true" />
          {summary.formattedDate}
        </span>
        <span className="font-mono tabular-nums text-caption text-text-muted">
          {summary.date} · {summary.timezoneAbbr}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-text-muted">
        <MapPinIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>{summary.venue}</span>
        {summary.court || summary.formattedTime ? (
          <>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1 font-mono tabular-nums text-text">
              <ClockIcon className="h-3.5 w-3.5 text-text-muted" aria-hidden="true" />
              {[summary.court, summary.formattedTime].filter(Boolean).join(" · ")}
            </span>
          </>
        ) : null}
      </div>
      {summary.teamMatchLabel || summary.lineLabel ? (
        <div className="flex items-center gap-2 text-text">
          <TrophyIcon className="h-4 w-4 text-text-muted" aria-hidden="true" />
          <span className="font-medium">
            {[summary.teamMatchLabel, summary.lineLabel].filter(Boolean).join(" · ")}
          </span>
        </div>
      ) : null}
      <div className="flex flex-col gap-0.5 border-t border-border pt-2 text-caption">
        <span className="text-text-muted">{summary.seasonName}</span>
        {summary.discipline === "doubles" && summary.partners.length > 0 ? (
          <span className="text-text">
            Partner: <strong>{formatParticipantList(summary.partners)}</strong>
          </span>
        ) : null}
        {summary.opponents.length > 0 ? (
          <span className="text-text">
            {summary.discipline === "doubles" ? "Opponents" : "Opponent"}:{" "}
            <strong>{formatParticipantList(summary.opponents)}</strong>
          </span>
        ) : null}
      </div>
      {summary.fee ? (
        <div className="border-t border-border pt-2">
          <FeeLine fee={summary.fee} />
        </div>
      ) : null}
    </div>
  );
}

export function MatchOffers() {
  const queryClient = useQueryClient();
  const offersQuery = useQuery(matchOffersQueryOptions());
  const [busyInviteId, setBusyInviteId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const offers = offersQuery.data ?? [];

  async function handleDecision(inviteId: string, decision: SubInviteDecision) {
    setErrorMessage(null);
    setBusyInviteId(inviteId);
    try {
      await respondToMatchOfferFn({ data: { inviteId, decision } });
      await queryClient.invalidateQueries({ queryKey: offerKeys.all });
    } catch (error) {
      setErrorMessage(toAppError(error).message);
    } finally {
      setBusyInviteId(null);
    }
  }

  return (
    <Card className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 className="text-title3 text-text">Match offers</h2>
        <p className="text-callout text-text-muted">
          Substitute spots your leagues have offered you. Accept or decline each offer here.
        </p>
      </div>

      {errorMessage ? (
        <div
          role="alert"
          className="rounded-md border border-danger bg-danger-subtle px-3 py-2 text-callout text-danger-text"
        >
          {errorMessage}
        </div>
      ) : null}

      {offersQuery.isError ? (
        <div
          role="alert"
          className="rounded-md border border-danger bg-danger-subtle px-3 py-2 text-callout text-danger-text"
        >
          {toAppError(offersQuery.error).message}
        </div>
      ) : offersQuery.isPending ? (
        <p role="status" className="text-callout text-text-muted">
          Loading Match offers…
        </p>
      ) : offers.length === 0 ? (
        <p role="status" className="text-callout text-text-muted">
          No pending Match offers.
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {offers.map((offer) => (
            <li key={offer.inviteId} className="flex flex-col gap-3">
              <div className="flex flex-col gap-0.5">
                <h3 className="wrap-anywhere text-callout font-medium text-text">
                  {offer.summary.leagueName}
                </h3>
                <span className="text-caption text-text-muted">
                  Sub offer for {offer.summary.candidateName}
                </span>
              </div>
              <OfferMatchSummary summary={offer.summary} />
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  disabled={busyInviteId !== null}
                  onClick={() => handleDecision(offer.inviteId, "accept")}
                >
                  <CheckCircle2Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  {busyInviteId === offer.inviteId ? "Saving..." : "Accept"}
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={busyInviteId !== null}
                  onClick={() => handleDecision(offer.inviteId, "decline")}
                >
                  <XCircleIcon className="h-3.5 w-3.5" aria-hidden="true" />
                  Decline
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
