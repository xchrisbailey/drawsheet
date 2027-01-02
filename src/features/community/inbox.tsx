import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2Icon, InboxIcon, XCircleIcon } from "lucide-react";
import { useState } from "react";
import { Button } from "#/components/ui/button.tsx";
import { Card } from "#/components/ui/card.tsx";
import { toAppError } from "#/server/errors.ts";
import type { EntryStatus } from "./entry.server.ts";
import {
  acceptInboxInvitationFn,
  declineInboxInvitationFn,
  withdrawInboxApplicationFn,
  withdrawInboxSubEnrollmentFn,
} from "./inbox.functions.ts";
import { inboxQueryOptions } from "./inbox.queries.ts";
import type {
  InboxApplication,
  InboxInvitation,
  InboxInvitationStatus,
  InboxSubEnrollment,
} from "./inbox.server.ts";
import type { SubEnrollmentStatus } from "./volunteer.server.ts";

type Tone = "success" | "info" | "danger" | "neutral";

const TONE_CLASSES: Record<Tone, string> = {
  success: "bg-success-subtle text-success-text",
  info: "bg-info-subtle text-info-text",
  danger: "bg-danger-subtle text-danger-text",
  neutral: "bg-bg-subtle text-text-muted",
};

function Pill({ label, tone }: { label: string; tone: Tone }) {
  return (
    <span className={`rounded-full px-2.5 py-0.5 text-caption font-medium ${TONE_CLASSES[tone]}`}>
      {label}
    </span>
  );
}

function formatDate(value: Date | string): string {
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  return date.toISOString().slice(0, 10);
}

function invitationKindLabel(kind: InboxInvitation["kind"]): string {
  return kind === "regular" ? "Regular spot" : "Sub List";
}

function invitationStatusLabel(status: InboxInvitationStatus): string {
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

function invitationStatusTone(status: InboxInvitationStatus): Tone {
  if (status === "pending") {
    return "info";
  }
  return status === "accepted" ? "success" : "neutral";
}

function entryStatusLabel(status: EntryStatus): string {
  switch (status) {
    case "joined":
      return "Joined";
    case "pending":
      return "Application pending";
    case "waitlisted":
      return "On waitlist";
    case "rejected":
      return "Not selected";
    case "withdrawn":
      return "Withdrawn";
    default:
      return "Not joined";
  }
}

function entryStatusTone(status: EntryStatus): Tone {
  if (status === "joined") {
    return "success";
  }
  if (status === "pending" || status === "waitlisted") {
    return "info";
  }
  return status === "rejected" ? "danger" : "neutral";
}

function applicationDetail(application: InboxApplication): string {
  if (application.status === "joined") {
    return "You are on the regular roster for this Season.";
  }
  if (!application.recruitmentOpen) {
    return "Recruitment is closed for this Season.";
  }
  switch (application.status) {
    case "waitlisted":
      return application.remaining !== null && application.remaining > 0
        ? "A place is open. An organizer will review the waitlist."
        : "The Season is full. You will be promoted if a place opens.";
    case "pending":
      return "Waiting for organizer approval.";
    case "rejected":
      return "Your application was not selected.";
    case "withdrawn":
      return "You withdrew from this Season.";
    default:
      return "You are not on this Season's roster.";
  }
}

function subStatusLabel(status: SubEnrollmentStatus): string {
  switch (status) {
    case "pending":
      return "Pending approval";
    case "approved":
      return "Approved";
    case "rejected":
      return "Not approved";
    default:
      return "Withdrawn";
  }
}

function subStatusTone(status: SubEnrollmentStatus): Tone {
  if (status === "approved") {
    return "success";
  }
  if (status === "pending") {
    return "info";
  }
  return status === "rejected" ? "danger" : "neutral";
}

function subDetail(enrollment: InboxSubEnrollment): string {
  switch (enrollment.status) {
    case "pending":
      return "Waiting for organizer approval before match offers.";
    case "approved":
      return "Approved for substitute match offers.";
    case "rejected":
      return "The organizer did not approve this request.";
    default:
      return "You withdrew from the Sub List.";
  }
}

function closedInvitationNote(invitation: InboxInvitation): string | null {
  if (invitation.kind === "regular") {
    return invitation.recruitmentOpen
      ? null
      : "Recruitment is closed. This invitation stays pending until it reopens.";
  }
  return invitation.subOpen
    ? null
    : "The Sub List is closed. This invitation stays pending until it reopens.";
}

export function PlayerInbox() {
  const queryClient = useQueryClient();
  const inboxQuery = useQuery(inboxQueryOptions());
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function run(key: string, action: () => Promise<void>, successMessage: string) {
    setError(null);
    setNotice(null);
    setBusyKey(key);
    try {
      await action();
      await queryClient.invalidateQueries({ queryKey: ["community"] });
      setNotice(successMessage);
    } catch (error_) {
      setError(toAppError(error_).message);
    } finally {
      setBusyKey(null);
    }
  }

  const inbox = inboxQuery.data;
  const pendingInvitations =
    inbox?.invitations.filter((invite) => invite.status === "pending") ?? [];
  const pastInvitations = inbox?.invitations.filter((invite) => invite.status !== "pending") ?? [];
  const applications = inbox?.applications ?? [];
  const subEnrollments = inbox?.subEnrollments ?? [];
  const busy = busyKey !== null;

  return (
    <Card className="flex flex-col gap-5">
      <div className="flex items-start gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary-subtle text-primary-text">
          <InboxIcon className="h-4 w-4" aria-hidden="true" />
        </div>
        <div className="flex flex-col gap-1">
          <h2 className="text-title2 text-text">Inbox</h2>
          <p className="text-body text-text-muted">
            Invitations, applications, waitlist updates and Sub List decisions in one place.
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

      {inboxQuery.isPending ? (
        <p role="status" className="text-callout text-text-muted">
          Loading your inbox…
        </p>
      ) : null}

      {inboxQuery.isError ? (
        <div
          role="alert"
          className="rounded-md border border-danger bg-danger-subtle px-3 py-2 text-callout text-danger-text"
        >
          {toAppError(inboxQuery.error).message}
        </div>
      ) : null}

      {inbox ? (
        <>
          <section className="flex flex-col gap-2">
            <h3 className="text-title3 text-text">Pending invitations</h3>
            {pendingInvitations.length === 0 ? (
              <p className="text-callout text-text-muted">No pending invitations.</p>
            ) : (
              <ul className="flex flex-col gap-3">
                {pendingInvitations.map((invite) => {
                  const closedNote = closedInvitationNote(invite);
                  const acceptBusy = busyKey === `accept:${invite.id}`;
                  const declineBusy = busyKey === `decline:${invite.id}`;
                  return (
                    <li
                      key={invite.id}
                      className="flex flex-col gap-3 rounded-md border border-border bg-bg p-3"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="flex min-w-0 flex-col gap-0.5">
                          <h4 className="wrap-anywhere text-callout font-medium text-text">
                            {invite.leagueName}
                          </h4>
                          <p className="wrap-anywhere text-caption text-text-muted">
                            {invite.seasonName} · {invitationKindLabel(invite.kind)} · Expires{" "}
                            {formatDate(invite.expiresAt)}
                          </p>
                        </div>
                        <Pill label="Pending" tone="info" />
                      </div>
                      {closedNote ? (
                        <p className="text-caption text-text-muted">{closedNote}</p>
                      ) : null}
                      <div className="flex flex-wrap gap-2">
                        <Button
                          variant="primary"
                          size="sm"
                          disabled={busy || closedNote !== null}
                          aria-label={`Accept ${invite.leagueName} invitation`}
                          onClick={() =>
                            void run(
                              `accept:${invite.id}`,
                              async () => {
                                await acceptInboxInvitationFn({ data: { inviteId: invite.id } });
                              },
                              "Invitation accepted. Your entry status is in Applications.",
                            )
                          }
                        >
                          <CheckCircle2Icon className="h-3.5 w-3.5" aria-hidden="true" />
                          {acceptBusy ? "Accepting…" : "Accept"}
                        </Button>
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={busy}
                          aria-label={`Decline ${invite.leagueName} invitation`}
                          onClick={() =>
                            void run(
                              `decline:${invite.id}`,
                              async () => {
                                await declineInboxInvitationFn({ data: { inviteId: invite.id } });
                              },
                              "Invitation declined.",
                            )
                          }
                        >
                          <XCircleIcon className="h-3.5 w-3.5" aria-hidden="true" />
                          {declineBusy ? "Declining…" : "Decline"}
                        </Button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className="flex flex-col gap-2">
            <h3 className="text-title3 text-text">Applications and waitlist</h3>
            {applications.length === 0 ? (
              <p className="text-callout text-text-muted">No applications yet.</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {applications.map((application) => {
                  const withdrawBusy = busyKey === `application:${application.seasonId}`;
                  return (
                    <li
                      key={application.seasonId}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-bg p-3"
                    >
                      <div className="flex min-w-0 flex-col gap-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h4 className="wrap-anywhere text-callout font-medium text-text">
                            {application.leagueName}
                          </h4>
                          <Pill
                            label={entryStatusLabel(application.status)}
                            tone={entryStatusTone(application.status)}
                          />
                        </div>
                        <p className="wrap-anywhere text-caption text-text-muted">
                          {application.seasonName}
                        </p>
                        <p className="text-caption text-text-muted">
                          {applicationDetail(application)}
                        </p>
                        {application.capacity !== null && application.remaining !== null ? (
                          <p className="font-mono tabular-nums text-caption text-text-muted">
                            {application.remaining} of {application.capacity} places open
                          </p>
                        ) : null}
                        {application.updatedAt ? (
                          <p className="text-caption text-text-muted">
                            Updated {formatDate(application.updatedAt)}
                          </p>
                        ) : null}
                      </div>
                      {application.canWithdraw ? (
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={busy}
                          aria-label={`Withdraw from ${application.leagueName}`}
                          onClick={() =>
                            void run(
                              `application:${application.seasonId}`,
                              async () => {
                                await withdrawInboxApplicationFn({
                                  data: { seasonId: application.seasonId },
                                });
                              },
                              `You withdrew from ${application.leagueName}.`,
                            )
                          }
                        >
                          {withdrawBusy ? "Withdrawing…" : "Withdraw"}
                        </Button>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className="flex flex-col gap-2">
            <h3 className="text-title3 text-text">Sub List requests and decisions</h3>
            {subEnrollments.length === 0 ? (
              <p className="text-callout text-text-muted">No Sub List requests yet.</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {subEnrollments.map((enrollment) => {
                  const leaveBusy = busyKey === `sub:${enrollment.seasonId}`;
                  return (
                    <li
                      key={enrollment.seasonId}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-bg p-3"
                    >
                      <div className="flex min-w-0 flex-col gap-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h4 className="wrap-anywhere text-callout font-medium text-text">
                            {enrollment.leagueName}
                          </h4>
                          <Pill
                            label={subStatusLabel(enrollment.status)}
                            tone={subStatusTone(enrollment.status)}
                          />
                        </div>
                        <p className="wrap-anywhere text-caption text-text-muted">
                          {enrollment.seasonName}
                        </p>
                        <p className="text-caption text-text-muted">{subDetail(enrollment)}</p>
                        {!enrollment.subOpen && enrollment.canWithdraw ? (
                          <p className="text-caption text-text-muted">
                            The Sub List is closed to new volunteers.
                          </p>
                        ) : null}
                      </div>
                      {enrollment.canWithdraw ? (
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={busy}
                          aria-label={`Leave Sub List for ${enrollment.leagueName}`}
                          onClick={() =>
                            void run(
                              `sub:${enrollment.seasonId}`,
                              async () => {
                                await withdrawInboxSubEnrollmentFn({
                                  data: { seasonId: enrollment.seasonId },
                                });
                              },
                              "You left the Sub List.",
                            )
                          }
                        >
                          {leaveBusy ? "Leaving…" : "Leave Sub List"}
                        </Button>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {pastInvitations.length > 0 ? (
            <section className="flex flex-col gap-2">
              <h3 className="text-title3 text-text">Invitation history</h3>
              <ul className="flex flex-col divide-y divide-border">
                {pastInvitations.map((invite) => (
                  <li
                    key={invite.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-2 first:pt-0 last:pb-0"
                  >
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <span className="wrap-anywhere text-callout text-text">
                        {invite.leagueName} · {invite.seasonName}
                      </span>
                      <span className="text-caption text-text-muted">
                        {invitationKindLabel(invite.kind)}
                      </span>
                    </div>
                    <Pill
                      label={invitationStatusLabel(invite.status)}
                      tone={invitationStatusTone(invite.status)}
                    />
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </>
      ) : null}
    </Card>
  );
}
