import { useQueryClient } from "@tanstack/react-query";
import { Link, useRouter } from "@tanstack/react-router";
import {
  ArrowLeftIcon,
  BellIcon,
  CheckCircle2Icon,
  ClockIcon,
  HelpCircleIcon,
  MailIcon,
  MapPinIcon,
  MessageSquareIcon,
  SendIcon,
  ShieldOffIcon,
  TriangleAlertIcon,
  UsersIcon,
  XCircleIcon,
} from "lucide-react";
import { useState } from "react";
import { Button } from "#/components/ui/button.tsx";
import { Card } from "#/components/ui/card.tsx";
import {
  remindLeagueDayNonRespondersFn,
  sendLeagueDayAvailabilityAskFn,
} from "#/features/availability/availability.functions.ts";
import { availabilityKeys } from "#/features/availability/availability.queries.ts";
import type {
  AvailabilityDispatchSummary,
  LeagueDayAvailabilityDetail,
  LeagueDayChannelDelivery,
  LeagueDayPlayerAvailability,
} from "#/features/availability/availability.server.ts";
import { seasonsKeys } from "#/features/seasons/seasons.queries.ts";
import { toAppError } from "#/server/errors.ts";
import type { PlayerNotificationChannel } from "#/server/schema.ts";

const CHANNEL_LABELS: Record<PlayerNotificationChannel, string> = {
  email: "Email",
  sms: "SMS",
  both: "SMS & Email",
};

function formatTimestamp(date: Date | null, timeZone: string): string {
  if (!date) {
    return "Not yet";
  }
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(date));
}

function formatDispatchSummary(summary: AvailabilityDispatchSummary): string {
  const label = summary.kind === "ask" ? "Availability ask" : "Non-responder & Maybe reminder";
  const parts = [
    `${summary.targetedPlayers} ${summary.targetedPlayers === 1 ? "Player" : "Players"} targeted`,
    `${summary.sentCount} sent`,
  ];
  if (summary.failedCount > 0) {
    parts.push(`${summary.failedCount} failed`);
  }
  if (summary.optedOutCount > 0) {
    parts.push(`${summary.optedOutCount} opted out / STOP`);
  }
  return `${label}: ${parts.join(" · ")}.`;
}

export function LeagueDayAvailabilityView({ detail }: { detail: LeagueDayAvailabilityDetail }) {
  const queryClient = useQueryClient();
  const router = useRouter();
  const { league, season, leagueDay, counts, groups } = detail;

  const [busyAction, setBusyAction] = useState<"ask" | "remind" | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const isCancelled = leagueDay.status === "cancelled";
  const askAlreadySent = leagueDay.askSentAt !== null;

  async function refreshDay() {
    await queryClient.invalidateQueries({
      queryKey: availabilityKeys.leagueDay(league.id, season.id, leagueDay.id),
    });
    await queryClient.invalidateQueries({
      queryKey: seasonsKeys.detail(league.id, season.id),
    });
    await router.invalidate();
  }

  async function handleSendAsk() {
    setErrorMessage(null);
    setStatusNotice(null);
    setBusyAction("ask");
    try {
      const summary = await sendLeagueDayAvailabilityAskFn({
        data: { leagueId: league.id, seasonId: season.id, leagueDayId: leagueDay.id },
      });
      setStatusNotice(formatDispatchSummary(summary));
      await refreshDay();
    } catch (error) {
      setErrorMessage(toAppError(error).message);
    } finally {
      setBusyAction(null);
    }
  }

  async function handleRemindNonResponders() {
    setErrorMessage(null);
    setStatusNotice(null);
    setBusyAction("remind");
    try {
      const summary = await remindLeagueDayNonRespondersFn({
        data: { leagueId: league.id, seasonId: season.id, leagueDayId: leagueDay.id },
      });
      setStatusNotice(formatDispatchSummary(summary));
      await refreshDay();
    } catch (error) {
      setErrorMessage(toAppError(error).message);
    } finally {
      setBusyAction(null);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3">
        <Link
          to="/leagues/$leagueId/seasons/$seasonId"
          params={{ leagueId: league.id, seasonId: season.id }}
          className="inline-flex w-fit items-center gap-1.5 text-callout text-text-muted hover:text-text no-underline outline-none focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary rounded-xs"
        >
          <ArrowLeftIcon className="h-4 w-4" aria-hidden="true" />
          Back to {season.name}
        </Link>

        <Card className="flex flex-col gap-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex flex-col gap-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-title2 text-text">{leagueDay.formattedDate}</h2>
                <span className="font-mono tabular-nums text-caption text-text-muted">
                  {leagueDay.date}
                </span>
                {isCancelled ? (
                  <span className="rounded-full bg-danger-subtle px-2.5 py-0.5 text-caption font-medium text-danger-text">
                    Cancelled
                  </span>
                ) : leagueDay.status === "rescheduled" ? (
                  <span className="rounded-full bg-warning-subtle px-2.5 py-0.5 text-caption font-medium text-warning-text">
                    Rescheduled
                    {leagueDay.formattedRescheduledFromDate
                      ? ` (from ${leagueDay.formattedRescheduledFromDate})`
                      : ""}
                  </span>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center gap-2 text-callout text-text-muted">
                <span className="inline-flex items-center gap-1.5">
                  <MapPinIcon className="h-3.5 w-3.5" aria-hidden="true" />
                  {leagueDay.venue}
                </span>
                {leagueDay.notes ? <span>· {leagueDay.notes}</span> : null}
              </div>

              <div className="flex flex-wrap gap-2 pt-1">
                {leagueDay.courtSlots.map((slot, index) => (
                  <span
                    key={`${slot.court}-${slot.startTime}-${index}`}
                    className="inline-flex items-center gap-1.5 rounded-md border border-border bg-bg px-2.5 py-1 text-caption"
                  >
                    <span className="font-medium text-text">{slot.court}</span>
                    <span className="inline-flex items-center gap-1 font-mono tabular-nums text-text-muted">
                      <ClockIcon className="h-3 w-3" aria-hidden="true" />
                      {slot.formattedTime}
                    </span>
                  </span>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant={askAlreadySent ? "secondary" : "primary"}
                size="sm"
                disabled={isCancelled || busyAction !== null || counts.totalRoster === 0}
                onClick={handleSendAsk}
              >
                <SendIcon className="h-3.5 w-3.5" aria-hidden="true" />
                {busyAction === "ask" ? "Sending ask..." : "Send ask now"}
              </Button>
              <Button
                variant={askAlreadySent ? "primary" : "secondary"}
                size="sm"
                disabled={isCancelled || busyAction !== null || counts.totalRoster === 0}
                onClick={handleRemindNonResponders}
              >
                <BellIcon className="h-3.5 w-3.5" aria-hidden="true" />
                {busyAction === "remind" ? "Reminding..." : "Remind non-responders"}
              </Button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3 text-caption text-text-muted">
            <div className="flex flex-wrap items-center gap-4">
              <span>
                Ask sent:{" "}
                <span className="font-mono tabular-nums text-text">
                  {formatTimestamp(leagueDay.askSentAt, league.timezone)}
                </span>
              </span>
              <span>
                Reminder sent:{" "}
                <span className="font-mono tabular-nums text-text">
                  {formatTimestamp(leagueDay.reminderSentAt, league.timezone)}
                </span>
              </span>
              <span>
                Auto schedule:{" "}
                <span className="font-mono tabular-nums text-text">
                  Ask -{league.defaultAskDaysBefore}d · Remind -{league.defaultReminderDaysBefore}d
                </span>
              </span>
            </div>
            <span>
              Sub List Players are excluded from routine asks; reminders include non-responders and
              Maybes.
            </span>
          </div>
        </Card>
      </div>

      {errorMessage ? (
        <div
          role="alert"
          className="rounded-md border border-danger bg-danger-subtle px-4 py-3 text-callout text-danger-text"
        >
          {errorMessage}
        </div>
      ) : null}

      {statusNotice ? (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-success bg-success-subtle px-4 py-3 text-callout text-success-text"
        >
          <span>{statusNotice}</span>
          <Button variant="ghost" size="sm" onClick={() => setStatusNotice(null)}>
            Dismiss
          </Button>
        </div>
      ) : null}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <SummaryStatCard label="Yes (Confirmed)" count={counts.yes} tone="success" />
        <SummaryStatCard label="Maybe (Unconfirmed)" count={counts.maybe} tone="warning" />
        <SummaryStatCard label="No" count={counts.no} tone="danger" />
        <SummaryStatCard label="Non-responders" count={counts.nonResponder} tone="neutral" />
      </div>

      {counts.totalRoster === 0 ? (
        <Card className="flex flex-col items-start gap-2">
          <div className="inline-flex h-10 w-10 items-center justify-center rounded-md bg-bg-subtle text-text-muted">
            <UsersIcon className="h-5 w-5" aria-hidden="true" />
          </div>
          <p className="text-body font-medium text-text">No regular Players enrolled yet</p>
          <p className="text-callout text-text-muted">
            Enroll regular Players in {season.name} ({league.format === "team" ? "Teams" : "Pool"})
            before sending Availability asks. Sub List Players are excluded from routine weekly
            asks.
          </p>
          <Button
            render={
              <Link
                to="/leagues/$leagueId/seasons/$seasonId"
                params={{ leagueId: league.id, seasonId: season.id }}
              />
            }
            variant="secondary"
            size="sm"
          >
            Go to Season roster
          </Button>
        </Card>
      ) : (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-callout text-text-muted">
            <span>
              Roster tracked:{" "}
              <span className="font-mono tabular-nums font-medium text-text">
                {counts.totalRoster}
              </span>
            </span>
            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-success" aria-hidden="true" />
                Sent:{" "}
                <span className="font-mono tabular-nums font-medium text-text">{counts.sent}</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-danger" aria-hidden="true" />
                Failed:{" "}
                <span className="font-mono tabular-nums font-medium text-text">
                  {counts.failed}
                </span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-warning" aria-hidden="true" />
                Opted out / STOP:{" "}
                <span className="font-mono tabular-nums font-medium text-text">
                  {counts.optedOut}
                </span>
              </span>
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <AvailabilityGroupCard
              title="Yes"
              subtitle="Confirmed available"
              players={groups.yes}
              emptyText="No confirmed Yes responses yet."
              icon={<CheckCircle2Icon className="h-4 w-4 text-success-text" aria-hidden="true" />}
              timeZone={league.timezone}
            />
            <AvailabilityGroupCard
              title="Maybe (Unconfirmed)"
              subtitle="Kept separate from Yes and included in non-responder reminders"
              players={groups.maybe}
              emptyText="No Maybe responses."
              icon={<HelpCircleIcon className="h-4 w-4 text-warning-text" aria-hidden="true" />}
              timeZone={league.timezone}
            />
            <AvailabilityGroupCard
              title="Non-responders"
              subtitle="Targeted by Remind non-responders"
              players={groups.nonResponder}
              emptyText="Everyone on the roster has responded."
              icon={<BellIcon className="h-4 w-4 text-text-muted" aria-hidden="true" />}
              timeZone={league.timezone}
            />
            <AvailabilityGroupCard
              title="No"
              subtitle="Unavailable for this League Day"
              players={groups.no}
              emptyText="No No responses."
              icon={<XCircleIcon className="h-4 w-4 text-danger-text" aria-hidden="true" />}
              timeZone={league.timezone}
            />
          </div>
        </div>
      )}
    </div>
  );
}

function SummaryStatCard({
  label,
  count,
  tone,
}: {
  label: string;
  count: number;
  tone: "success" | "warning" | "danger" | "neutral";
}) {
  const valueClass =
    tone === "success"
      ? "text-success-text"
      : tone === "warning"
        ? "text-warning-text"
        : tone === "danger"
          ? "text-danger-text"
          : "text-text";

  return (
    <Card className="p-4 flex flex-col gap-1">
      <span className="text-caption text-text-muted">{label}</span>
      <span className={`font-mono tabular-nums text-title1 ${valueClass}`}>{count}</span>
    </Card>
  );
}

function AvailabilityGroupCard({
  title,
  subtitle,
  players,
  emptyText,
  icon,
  timeZone,
}: {
  title: string;
  subtitle: string;
  players: Array<LeagueDayPlayerAvailability>;
  emptyText: string;
  icon: React.ReactNode;
  timeZone: string;
}) {
  return (
    <Card className="flex flex-col gap-3">
      <div className="flex items-start justify-between gap-2">
        <div className="flex flex-col gap-0.5">
          <div className="flex items-center gap-2">
            {icon}
            <h3 className="text-title3 text-text">
              {title} (<span className="font-mono tabular-nums">{players.length}</span>)
            </h3>
          </div>
          <p className="text-caption text-text-muted">{subtitle}</p>
        </div>
      </div>

      {players.length === 0 ? (
        <p className="rounded-md border border-border bg-bg px-3 py-2.5 text-callout text-text-muted">
          {emptyText}
        </p>
      ) : (
        <ul className="flex flex-col divide-y divide-border rounded-md border border-border bg-bg">
          {players.map((p) => (
            <li key={p.playerId} className="flex flex-col gap-2 px-3 py-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <span className="truncate text-callout font-medium text-text">{p.name}</span>
                  {p.skillLabel ? (
                    <span className="rounded-full bg-bg-subtle px-2 py-0.5 text-caption text-text-muted">
                      {p.skillLabel}
                    </span>
                  ) : null}
                  {p.teamName ? (
                    <span className="rounded-full bg-primary-subtle px-2 py-0.5 text-caption font-medium text-primary-text">
                      {p.teamName}
                    </span>
                  ) : null}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <DeliveryStatusBadges player={p} />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-caption text-text-muted">
                <span>Channel: {CHANNEL_LABELS[p.preferredChannel]}</span>
                {p.respondedAt ? (
                  <span className="font-mono tabular-nums">
                    Updated {formatTimestamp(p.respondedAt, timeZone)}
                  </span>
                ) : null}
              </div>

              {p.channelDeliveries
                .filter((d) => d.status === "failed" && d.error)
                .map((d) => (
                  <p key={`${d.channel}-err`} className="text-caption text-danger-text">
                    {d.channel.toUpperCase()} error: {d.error}
                  </p>
                ))}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function DeliveryStatusBadges({ player }: { player: LeagueDayPlayerAvailability }) {
  const showPerChannel =
    player.channelDeliveries.length > 1 &&
    player.channelDeliveries.some(
      (d) => d.status !== player.channelDeliveries[0]?.status || d.status !== "not_sent",
    );

  if (showPerChannel) {
    return (
      <>
        {player.channelDeliveries.map((d) => (
          <ChannelStatusBadge key={d.channel} delivery={d} showChannelPrefix />
        ))}
      </>
    );
  }

  const primary = player.channelDeliveries[0];
  if (!primary) {
    return (
      <span className="rounded-full bg-bg-subtle px-2.5 py-0.5 text-caption text-text-muted">
        Not sent
      </span>
    );
  }

  return <ChannelStatusBadge delivery={primary} showChannelPrefix={false} />;
}

function ChannelStatusBadge({
  delivery,
  showChannelPrefix,
}: {
  delivery: LeagueDayChannelDelivery;
  showChannelPrefix: boolean;
}) {
  const prefix = showChannelPrefix ? `${delivery.channel === "sms" ? "SMS" : "Email"}: ` : "";
  const ChannelIcon = delivery.channel === "sms" ? MessageSquareIcon : MailIcon;

  if (delivery.status === "sent") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-success-subtle px-2.5 py-0.5 text-caption font-medium text-success-text">
        <ChannelIcon className="h-3 w-3" aria-hidden="true" />
        {prefix}Sent
      </span>
    );
  }

  if (delivery.status === "failed") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-danger-subtle px-2.5 py-0.5 text-caption font-medium text-danger-text">
        <TriangleAlertIcon className="h-3 w-3" aria-hidden="true" />
        {prefix}Failed
      </span>
    );
  }

  if (delivery.status === "opted_out") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-warning-subtle px-2.5 py-0.5 text-caption font-medium text-warning-text">
        <ShieldOffIcon className="h-3 w-3" aria-hidden="true" />
        {prefix}Opted out / STOP
      </span>
    );
  }

  return (
    <span className="rounded-full bg-bg-subtle px-2.5 py-0.5 text-caption text-text-muted">
      {prefix}Not sent
    </span>
  );
}
