import {
  CalendarIcon,
  CheckCircle2Icon,
  ClockIcon,
  MapPinIcon,
  ShieldAlertIcon,
  TrophyIcon,
  XCircleIcon,
} from "lucide-react";
import { useState } from "react";
import { BrandMark } from "#/components/brand-mark.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Card } from "#/components/ui/card.tsx";
import { ThemeSwitcher } from "#/components/ui/theme-switcher.tsx";
import { FeeLine } from "#/features/leagues/components/fee-line.tsx";
import { GenderCategoryPill } from "#/features/leagues/components/gender-category-pill.tsx";
import type { GenderCategory } from "#/features/leagues/gender-category.ts";
import { respondToSubInviteFn } from "#/features/subs/subs.functions.ts";
import type { SubInviteDecision } from "#/features/subs/subs.schema.ts";
import type {
  RespondToSubInviteResult,
  SubInviteMatchSummary,
  SubInvitePublicParticipant,
  SubInviteView,
} from "#/features/subs/subs.server.ts";
import { toAppError } from "#/server/errors.ts";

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

export function SubInviteResponseView({
  token,
  view,
  onRefresh,
  onRespond = (decision) => respondToSubInviteFn({ data: { token, decision } }),
}: {
  token: string;
  view: SubInviteView;
  onRefresh: () => Promise<void>;
  onRespond?: (decision: SubInviteDecision) => Promise<RespondToSubInviteResult>;
}) {
  const [busyDecision, setBusyDecision] = useState<SubInviteDecision | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (view.status === "invalid") {
    return (
      <div className="min-h-dvh bg-bg flex flex-col">
        <SubInviteHeader />
        <main className="mx-auto flex w-full max-w-lg flex-1 items-center px-4 py-10">
          <Card className="w-full flex flex-col items-start gap-4">
            <div className="inline-flex h-10 w-10 items-center justify-center rounded-md bg-warning-subtle text-warning-text">
              <ShieldAlertIcon className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="flex flex-col gap-1">
              <h1 className="text-title1 text-text">Sub invite unavailable</h1>
              <p className="text-body text-text-muted">
                This Sub invite link is invalid. Ask your League Organizer for an updated link.
              </p>
            </div>
          </Card>
        </main>
      </div>
    );
  }

  const { summary } = view;

  async function handleDecision(decision: SubInviteDecision) {
    setErrorMessage(null);
    setBusyDecision(decision);
    try {
      await onRespond(decision);
      await onRefresh();
    } catch (error) {
      setErrorMessage(toAppError(error).message);
      await onRefresh();
    } finally {
      setBusyDecision(null);
    }
  }

  return (
    <div className="min-h-dvh bg-bg flex flex-col">
      <SubInviteHeader leagueName={summary?.leagueName} genderCategory={summary?.genderCategory} />

      <main className="mx-auto w-full max-w-lg flex-1 px-4 py-8">
        <div className="flex flex-col gap-4">
          {errorMessage ? (
            <div
              role="alert"
              className="rounded-md border border-danger bg-danger-subtle px-4 py-3 text-callout text-danger-text"
            >
              {errorMessage}
            </div>
          ) : null}

          {view.status === "expired" ? (
            <Card className="flex flex-col gap-4">
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-md bg-warning-subtle text-warning-text">
                <ShieldAlertIcon className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="flex flex-col gap-1">
                <span className="text-caption font-medium text-warning-text">Invite Expired</span>
                <h1 className="text-title1 text-text">Sub spot no longer available</h1>
                <p className="text-body text-text-muted">{view.message}</p>
              </div>
              {view.summary ? <MatchSummaryBlock summary={view.summary} /> : null}
            </Card>
          ) : view.status === "accepted" ? (
            <Card className="flex flex-col gap-4">
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-md bg-success-subtle text-success-text">
                <CheckCircle2Icon className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="flex flex-col gap-1">
                <span className="text-caption font-medium text-success-text">Confirmed</span>
                <h1 className="text-title1 text-text">
                  You&apos;re in as Sub, {view.summary.candidateName}
                </h1>
                <p className="text-body text-text-muted">
                  This spot is now filled and the League Organizer has been notified. No account
                  needed.
                </p>
              </div>
              <MatchSummaryBlock summary={view.summary} />
            </Card>
          ) : view.status === "declined" ? (
            <Card className="flex flex-col gap-4">
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-md bg-bg-subtle text-text-muted">
                <XCircleIcon className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="flex flex-col gap-1">
                <span className="text-caption font-medium text-text-muted">Declined</span>
                <h1 className="text-title1 text-text">Thanks for letting us know</h1>
                <p className="text-body text-text-muted">
                  The spot remains open and the League Organizer has been notified so they can
                  invite another Sub.
                </p>
              </div>
              <MatchSummaryBlock summary={view.summary} />
            </Card>
          ) : (
            <Card className="flex flex-col gap-5">
              <div className="min-w-0 flex flex-col gap-1">
                <span className="text-caption font-medium text-primary-text">
                  1-to-1 Sub Invite
                </span>
                <h1 className="wrap-anywhere text-title1 text-text">
                  Hi, {view.summary.candidateName}
                </h1>
                <p className="wrap-anywhere text-body text-text-muted">
                  You&apos;re invited to fill an open Sub spot in {view.summary.leagueName}. Tap
                  Accept or Decline below — no account needed.
                </p>
              </div>

              <MatchSummaryBlock summary={view.summary} />

              <div className="flex flex-col gap-2.5 sm:flex-row">
                <Button
                  type="button"
                  variant="primary"
                  size="lg"
                  disabled={busyDecision !== null}
                  onClick={() => handleDecision("accept")}
                  className="flex-1"
                >
                  <CheckCircle2Icon className="h-4 w-4" aria-hidden="true" />
                  {busyDecision === "accept" ? "Accepting..." : "Accept Sub Spot"}
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="lg"
                  disabled={busyDecision !== null}
                  onClick={() => handleDecision("decline")}
                  className="flex-1"
                >
                  <XCircleIcon className="h-4 w-4" aria-hidden="true" />
                  {busyDecision === "decline" ? "Declining..." : "Decline"}
                </Button>
              </div>
            </Card>
          )}
        </div>
      </main>
    </div>
  );
}

function MatchSummaryBlock({ summary }: { summary: SubInviteMatchSummary }) {
  return (
    <div className="flex flex-col gap-2.5 rounded-md border border-border bg-bg p-4 text-callout">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-medium text-text">
          <CalendarIcon className="h-4 w-4 text-text-muted" aria-hidden="true" />
          <span>{summary.formattedDate}</span>
        </div>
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

      <div className="flex flex-col gap-1 border-t border-border pt-2.5 text-caption">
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
        <div className="border-t border-border pt-3">
          <FeeLine fee={summary.fee} />
        </div>
      ) : null}
    </div>
  );
}

function SubInviteHeader({
  leagueName,
  genderCategory,
}: {
  leagueName?: string;
  genderCategory?: GenderCategory;
}) {
  return (
    <header className="border-b border-border bg-bg-surface">
      <div className="mx-auto flex w-full max-w-4xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-2.5">
          <BrandMark />
          <span className="text-title3 text-text shrink-0">Drawsheet</span>
          {leagueName ? (
            <>
              <span className="text-border-strong select-none" aria-hidden="true">
                /
              </span>
              <span className="truncate text-callout text-text-muted">{leagueName}</span>
              {genderCategory ? <GenderCategoryPill category={genderCategory} /> : null}
            </>
          ) : null}
        </div>
        <ThemeSwitcher />
      </div>
    </header>
  );
}
