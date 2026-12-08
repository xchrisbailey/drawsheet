import { ClockIcon, TrophyIcon } from "lucide-react";
import type {
  PlayerDayAssignment,
  PlayerDayPartnerOrOpponent,
} from "#/features/availability/availability.server.ts";
import type { PublicLineupSlot, PublicPublishedLineup } from "#/features/seasons/seasons.server.ts";
import type { LeagueFormat } from "#/server/schema.ts";

function formatSideNames(
  slots: ReadonlyArray<PublicLineupSlot>,
): Array<{ key: string; text: string; isNeedsSub: boolean; isEmpty: boolean; isSub: boolean }> {
  return slots.map((slot) => {
    if (slot.status === "needs_sub") {
      return {
        key: `${slot.side}-${slot.position}`,
        text: "Needs Sub",
        isNeedsSub: true,
        isEmpty: false,
        isSub: false,
      };
    }
    if (slot.player) {
      return {
        key: `${slot.side}-${slot.position}`,
        text: slot.player.skillLabel
          ? `${slot.player.name} (${slot.player.skillLabel})`
          : slot.player.name,
        isNeedsSub: false,
        isEmpty: false,
        isSub: slot.isSub,
      };
    }
    return {
      key: `${slot.side}-${slot.position}`,
      text: "Open",
      isNeedsSub: false,
      isEmpty: true,
      isSub: false,
    };
  });
}

function formatPortalSideItems(items: ReadonlyArray<PlayerDayPartnerOrOpponent>): string {
  if (items.length === 0) {
    return "TBD";
  }
  return items
    .map((item) => {
      if (item.status === "needs_sub") {
        return "Needs Sub";
      }
      if (item.name) {
        const base = item.skillLabel ? `${item.name} (${item.skillLabel})` : item.name;
        return item.isSub ? `${base} [Sub]` : base;
      }
      return "Open";
    })
    .join(" & ");
}

export function PlayerAssignmentCard({
  assignment,
  venue,
}: {
  assignment: PlayerDayAssignment;
  venue: string;
}) {
  if (assignment.kind === "bye") {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-bg-subtle px-3.5 py-2.5 text-callout">
        <div className="flex items-center gap-2">
          <span className="rounded-full bg-bg-surface px-2.5 py-0.5 text-caption font-medium text-text">
            Bye
          </span>
          <span className="text-text">
            {assignment.teamName
              ? `${assignment.teamName} has a Bye for this League Day.`
              : "You are on a Bye for this League Day (with priority on the next League Day)."}
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2 rounded-md border border-primary bg-primary-subtle p-3.5 text-callout">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <TrophyIcon className="h-4 w-4 text-primary-text" aria-hidden="true" />
          <span className="font-medium text-primary-text">
            Your Published Lineup
            {assignment.lineLabel ? ` · ${assignment.lineLabel}` : ""}
          </span>
        </div>
        {assignment.court || assignment.formattedTime ? (
          <span className="inline-flex items-center gap-1.5 font-mono tabular-nums text-caption font-medium text-primary-text">
            <ClockIcon className="h-3.5 w-3.5" aria-hidden="true" />
            {[assignment.court, assignment.formattedTime].filter(Boolean).join(" · ")}
          </span>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-caption text-text">
        {assignment.teamMatchLabel ? <span>Match: {assignment.teamMatchLabel}</span> : null}
        <span>Venue: {venue}</span>
        {assignment.partners.length > 0 ? (
          <span>
            Partner: <strong>{formatPortalSideItems(assignment.partners)}</strong>
          </span>
        ) : null}
        <span>
          {assignment.partners.length > 0 ? "Opponents" : "Opponent"}:{" "}
          <strong>{formatPortalSideItems(assignment.opponents)}</strong>
        </span>
      </div>
    </div>
  );
}

export function PublishedLineupDetails({
  format,
  publishedLineup,
}: {
  format: LeagueFormat;
  publishedLineup: PublicPublishedLineup;
}) {
  if (format === "team") {
    const nonEmptyMatches = publishedLineup.teamMatchLines.filter((tm) => tm.lines.length > 0);
    if (nonEmptyMatches.length === 0) {
      return null;
    }

    return (
      <div className="flex flex-col gap-2.5 border-t border-border pt-3">
        <span className="text-caption font-medium text-text-muted">Published Lineups</span>
        <div className="flex flex-col gap-2.5">
          {nonEmptyMatches.map((tm) => (
            <div
              key={tm.teamMatchId}
              className="flex flex-col gap-2 rounded-md border border-border bg-bg p-3"
            >
              <span className="text-callout font-medium text-text">
                {tm.teamA.name} <span className="font-normal text-text-muted">vs</span>{" "}
                {tm.teamB.name}
              </span>
              <div className="flex flex-col divide-y divide-border">
                {tm.lines.map((line) => (
                  <div
                    key={line.matchId}
                    className="flex flex-col gap-1.5 py-2 first:pt-0 last:pb-0 text-caption"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium text-text">{line.label}</span>
                      {line.court || line.formattedTime ? (
                        <span className="font-mono tabular-nums text-text-muted">
                          {[line.court, line.formattedTime].filter(Boolean).join(" · ")}
                        </span>
                      ) : null}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-callout">
                      <SlotNamesInline slots={line.sideASlots} />
                      <span className="text-caption text-text-muted">vs</span>
                      <SlotNamesInline slots={line.sideBSlots} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (publishedLineup.poolMatches.length === 0 && publishedLineup.poolByes.length === 0) {
    return null;
  }

  return (
    <div className="flex flex-col gap-2.5 border-t border-border pt-3">
      <span className="text-caption font-medium text-text-muted">Published Lineup</span>
      <div className="flex flex-col gap-2">
        {publishedLineup.poolMatches.map((pm) => (
          <div
            key={pm.matchId}
            className="flex flex-col gap-1.5 rounded-md border border-border bg-bg p-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 text-caption">
              <span className="font-medium text-text">{pm.court}</span>
              <span className="font-mono tabular-nums text-text-muted">{pm.formattedTime}</span>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-callout">
              <SlotNamesInline slots={pm.sideASlots} />
              <span className="text-caption text-text-muted">vs</span>
              <SlotNamesInline slots={pm.sideBSlots} />
            </div>
          </div>
        ))}
      </div>

      {publishedLineup.poolByes.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1.5 text-caption text-text-muted">
          <span className="font-medium">Bye:</span>
          {publishedLineup.poolByes.map((p) => (
            <span
              key={p.id}
              className="rounded-full bg-bg-subtle px-2.5 py-0.5 text-caption text-text"
            >
              {p.name}
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function SlotNamesInline({ slots }: { slots: ReadonlyArray<PublicLineupSlot> }) {
  const formatted = formatSideNames(slots);
  return (
    <span className="inline-flex flex-wrap items-center gap-1 text-text">
      {formatted.map((entry, idx) => (
        <span key={entry.key} className="inline-flex items-center gap-1">
          {idx > 0 ? <span className="text-text-muted">&amp;</span> : null}
          <span
            className={
              entry.isNeedsSub
                ? "rounded-full bg-danger-subtle px-2 py-0.5 text-caption font-medium text-danger-text"
                : entry.isEmpty
                  ? "text-text-muted"
                  : "font-medium text-text"
            }
          >
            {entry.text}
          </span>
          {entry.isSub ? (
            <span className="rounded-full bg-info-subtle px-1.5 py-0.5 text-caption font-medium text-info-text">
              Sub
            </span>
          ) : null}
        </span>
      ))}
    </span>
  );
}
