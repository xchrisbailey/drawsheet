import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2Icon, ClipboardListIcon, UserPlusIcon } from "lucide-react";
import { useState } from "react";
import { Button } from "#/components/ui/button.tsx";
import { Card } from "#/components/ui/card.tsx";
import { toAppError } from "#/server/errors.ts";
import {
  approveVolunteerFn,
  rejectVolunteerFn,
  volunteerFn,
  withdrawVolunteerFn,
} from "./volunteer.functions.ts";
import {
  mySubListsQueryOptions,
  seasonVolunteersQueryOptions,
  subEnrollmentStateQueryOptions,
} from "./volunteer.queries.ts";
import type { SubEnrollmentStatus } from "./volunteer.server.ts";

function StatusPill({ status }: { status: SubEnrollmentStatus | "none" }) {
  const label =
    status === "approved"
      ? "Approved"
      : status === "pending"
        ? "Pending approval"
        : status === "rejected"
          ? "Not approved"
          : status === "withdrawn"
            ? "Withdrawn"
            : "Not joined";
  const tone =
    status === "approved"
      ? "bg-success-subtle text-success-text"
      : status === "pending"
        ? "bg-info-subtle text-info-text"
        : "bg-bg-subtle text-text-muted";
  return (
    <span className={`rounded-full px-2.5 py-0.5 text-caption font-medium ${tone}`}>{label}</span>
  );
}

export function SubEnrollment({ seasonId }: { seasonId: string }) {
  const queryClient = useQueryClient();
  const stateQuery = useQuery(subEnrollmentStateQueryOptions(seasonId));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function refresh() {
    await queryClient.invalidateQueries({ queryKey: ["community"] });
  }

  async function handleJoin() {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      await volunteerFn({ data: { seasonId } });
      await refresh();
      setNotice("You joined the Sub List. An organizer must approve you before match offers.");
    } catch (error_) {
      setError(toAppError(error_).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleLeave() {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      await withdrawVolunteerFn({ data: { seasonId } });
      await refresh();
      setNotice("You left the Sub List and any pending match offers for it were cancelled.");
    } catch (error_) {
      setError(toAppError(error_).message);
    } finally {
      setBusy(false);
    }
  }

  const state = stateQuery.data;

  return (
    <Card className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent-subtle text-accent-text">
            <UserPlusIcon className="h-4 w-4" aria-hidden="true" />
          </div>
          <div className="flex min-w-0 flex-col gap-1">
            <h2 className="text-title3 text-text">Sub List</h2>
            {state ? (
              <p className="text-callout text-text-muted">
                {state.leagueName} · {state.seasonName}
              </p>
            ) : null}
          </div>
        </div>
        {state ? <StatusPill status={state.status ?? "none"} /> : null}
      </div>

      <p className="text-callout text-text-muted">
        Joining the Sub List does not change your regular roster assignment. Match offers begin only
        after an organizer approves your Season eligibility.
      </p>

      {stateQuery.isPending ? (
        <p className="text-callout text-text-muted">Loading Sub List status…</p>
      ) : null}

      {stateQuery.isError ? (
        <div
          role="alert"
          className="rounded-md border border-danger bg-danger-subtle px-3 py-2 text-callout text-danger-text"
        >
          {toAppError(stateQuery.error).message}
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

      {state ? (
        <div className="flex flex-wrap items-center gap-2">
          {state.canVolunteer ? (
            <Button variant="primary" size="sm" disabled={busy} onClick={handleJoin}>
              Join Sub List
            </Button>
          ) : null}
          {state.canWithdraw ? (
            <Button variant="secondary" size="sm" disabled={busy} onClick={handleLeave}>
              Leave Sub List
            </Button>
          ) : null}
          {!state.subOpen && !state.canWithdraw ? (
            <p className="text-callout text-text-muted">
              This Season&apos;s Sub List is not accepting new volunteers right now.
            </p>
          ) : null}
        </div>
      ) : null}
    </Card>
  );
}

export function VolunteersPanel({ leagueId, seasonId }: { leagueId: string; seasonId: string }) {
  const queryClient = useQueryClient();
  const volunteersQuery = useQuery(seasonVolunteersQueryOptions(leagueId, seasonId));
  const [busyPlayerId, setBusyPlayerId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function refresh() {
    await Promise.all(
      ["community", "lineups", "seasons", "players"].map((key) =>
        queryClient.invalidateQueries({ queryKey: [key] }),
      ),
    );
  }

  async function handleApprove(playerId: string) {
    setError(null);
    setNotice(null);
    setBusyPlayerId(playerId);
    try {
      await approveVolunteerFn({ data: { leagueId, seasonId, playerId } });
      await refresh();
      setNotice("Volunteer approved for match offers.");
    } catch (error_) {
      setError(toAppError(error_).message);
    } finally {
      setBusyPlayerId(null);
    }
  }

  async function handleReject(playerId: string) {
    setError(null);
    setNotice(null);
    setBusyPlayerId(playerId);
    try {
      await rejectVolunteerFn({ data: { leagueId, seasonId, playerId } });
      await refresh();
      setNotice("Volunteer application declined.");
    } catch (error_) {
      setError(toAppError(error_).message);
    } finally {
      setBusyPlayerId(null);
    }
  }

  const volunteers = volunteersQuery.data ?? [];

  return (
    <Card className="flex flex-col gap-4">
      <div className="flex items-start gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary-subtle text-primary-text">
          <ClipboardListIcon className="h-4 w-4" aria-hidden="true" />
        </div>
        <div className="flex flex-col gap-1">
          <h3 className="text-title3 text-text">Sub List volunteers</h3>
          <p className="text-callout text-text-muted">
            Approve Season eligibility before sending substitute match offers.
          </p>
        </div>
      </div>

      {volunteersQuery.isPending ? (
        <p className="text-callout text-text-muted">Loading volunteers…</p>
      ) : null}

      {volunteersQuery.isError ? (
        <div
          role="alert"
          className="rounded-md border border-danger bg-danger-subtle px-3 py-2 text-callout text-danger-text"
        >
          {toAppError(volunteersQuery.error).message}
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

      {volunteersQuery.isSuccess && volunteers.length === 0 ? (
        <p className="text-callout text-text-muted">
          No Players have volunteered for this Season&apos;s Sub List yet.
        </p>
      ) : null}

      {volunteers.length > 0 ? (
        <ul className="flex flex-col divide-y divide-border">
          {volunteers.map((volunteer) => {
            const busy = busyPlayerId === volunteer.playerId;
            return (
              <li
                key={volunteer.playerId}
                className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
              >
                <div className="flex min-w-0 flex-col gap-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="wrap-anywhere text-callout font-medium text-text">
                      {volunteer.playerName}
                    </span>
                    <StatusPill status={volunteer.status} />
                  </div>
                  {volunteer.skillLabel ? (
                    <span className="text-caption text-text-muted">{volunteer.skillLabel}</span>
                  ) : null}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {volunteer.status === "pending" ? (
                    <>
                      <Button
                        variant="primary"
                        size="sm"
                        disabled={busy}
                        onClick={() => handleApprove(volunteer.playerId)}
                      >
                        Approve
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={busy}
                        onClick={() => handleReject(volunteer.playerId)}
                      >
                        Decline
                      </Button>
                    </>
                  ) : null}
                  {volunteer.status === "approved" ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={busy}
                      onClick={() => handleReject(volunteer.playerId)}
                    >
                      Revoke approval
                    </Button>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      ) : null}
    </Card>
  );
}

export function MySubLists() {
  const queryClient = useQueryClient();
  const listsQuery = useQuery(mySubListsQueryOptions());
  const [busySeasonId, setBusySeasonId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function handleLeave(seasonId: string) {
    setError(null);
    setNotice(null);
    setBusySeasonId(seasonId);
    try {
      await withdrawVolunteerFn({ data: { seasonId } });
      await queryClient.invalidateQueries({ queryKey: ["community"] });
      setNotice("You left the Sub List and its pending match offers were cancelled.");
    } catch (error_) {
      setError(toAppError(error_).message);
    } finally {
      setBusySeasonId(null);
    }
  }

  const lists = listsQuery.data ?? [];

  return (
    <Card className="flex flex-col gap-4">
      <div className="flex items-start gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-success-subtle text-success-text">
          <CheckCircle2Icon className="h-4 w-4" aria-hidden="true" />
        </div>
        <div className="flex flex-col gap-1">
          <h2 className="text-title2 text-text">My Sub Lists</h2>
          <p className="text-body text-text-muted">
            Seasons where you are pending approval or approved for substitute match offers.
          </p>
        </div>
      </div>

      {listsQuery.isPending ? (
        <p className="text-callout text-text-muted">Loading your Sub Lists…</p>
      ) : null}

      {listsQuery.isError ? (
        <div
          role="alert"
          className="rounded-md border border-danger bg-danger-subtle px-3 py-2 text-callout text-danger-text"
        >
          {toAppError(listsQuery.error).message}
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

      {listsQuery.isSuccess && lists.length === 0 ? (
        <p className="text-callout text-text-muted">You have not joined any Sub Lists yet.</p>
      ) : null}

      {lists.length > 0 ? (
        <ul className="flex flex-col divide-y divide-border">
          {lists.map((entry) => (
            <li
              key={entry.seasonId}
              className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
            >
              <div className="flex min-w-0 flex-col gap-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="wrap-anywhere text-callout font-medium text-text">
                    {entry.leagueName} · {entry.seasonName}
                  </span>
                  <StatusPill status={entry.status} />
                </div>
                <p className="text-caption text-text-muted">
                  {entry.status === "approved"
                    ? "Approved for substitute match offers."
                    : "Waiting for organizer approval before match offers."}
                </p>
              </div>
              <Button
                variant="secondary"
                size="sm"
                disabled={busySeasonId === entry.seasonId}
                onClick={() => handleLeave(entry.seasonId)}
              >
                Leave Sub List
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
    </Card>
  );
}
