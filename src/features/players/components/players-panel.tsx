import { claimsKeys } from "#/features/community/claims.queries.ts";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import {
  ArrowLeftRightIcon,
  CheckIcon,
  CopyIcon,
  KeyRoundIcon,
  MoreHorizontalIcon,
  PencilIcon,
  PlusIcon,
  RefreshCwIcon,
  SearchIcon,
  ShieldOffIcon,
  UploadIcon,
  UserCheckIcon,
  UserMinusIcon,
  UsersIcon,
} from "lucide-react";
import { useMemo, useState } from "react";
import {
  AlertDialog,
  AlertDialogBackdrop,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
} from "#/components/ui/alert-dialog.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Card } from "#/components/ui/card.tsx";
import { Checkbox, CheckboxIndicator } from "#/components/ui/checkbox.tsx";
import { Input, InputGroup } from "#/components/ui/input.tsx";
import {
  Menu,
  MenuContent,
  MenuItem,
  MenuItemIcon,
  MenuSeparator,
  MenuTrigger,
} from "#/components/ui/menu.tsx";
import { Tabs, TabsIndicator, TabsList, TabsPanel, TabsTab } from "#/components/ui/tabs.tsx";
import {
  regeneratePlayerMagicLinkFn,
  revokePlayerMagicLinkFn,
  setPlayerActiveFn,
  setPlayerSubListFn,
} from "#/features/players/players.functions.ts";
import { playersKeys } from "#/features/players/players.queries.ts";
import { formatPlayerGender } from "#/features/players/player-gender.ts";
import type { PlayerGender } from "#/features/players/player-gender.ts";
import type { LeaguePlayersResult, OrganizerPlayer } from "#/features/players/players.server.ts";
import type { GenderCategory } from "#/features/leagues/gender-category.ts";
import { toAppError } from "#/server/errors.ts";
import { BulkImportDialog } from "./bulk-import-dialog.tsx";
import { PlayerFormDialog } from "./player-form-dialog.tsx";

type ConfirmAction =
  | { kind: "regenerate"; player: OrganizerPlayer }
  | { kind: "revoke"; player: OrganizerPlayer }
  | { kind: "deactivate"; player: OrganizerPlayer };

const CHANNEL_LABELS: Record<OrganizerPlayer["preferredChannel"], string> = {
  email: "Email",
  sms: "SMS",
  both: "SMS & Email",
};

export function PlayersPanel({
  leagueId,
  leagueName,
  genderCategory,
  playersData,
}: {
  leagueId: string;
  leagueName: string;
  genderCategory: GenderCategory;
  playersData: LeaguePlayersResult;
}) {
  const queryClient = useQueryClient();
  const router = useRouter();

  const [activeTab, setActiveTab] = useState<"roster" | "sublist">("roster");
  const [searchQuery, setSearchQuery] = useState("");
  const [showInactive, setShowInactive] = useState(false);

  const [formOpen, setFormOpen] = useState(false);
  const [editingPlayer, setEditingPlayer] = useState<OrganizerPlayer | null>(null);
  const [importOpen, setImportOpen] = useState(false);

  const [copiedPlayerId, setCopiedPlayerId] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<ConfirmAction | null>(null);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function refreshPlayers() {
    await Promise.all(
      [playersKeys.league(leagueId), claimsKeys.league(leagueId)].map((queryKey) =>
        queryClient.invalidateQueries({ queryKey }),
      ),
    );
    await router.invalidate();
  }

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredRoster = useMemo(
    () => filterPlayers(playersData.rosterPlayers, normalizedQuery, showInactive),
    [playersData.rosterPlayers, normalizedQuery, showInactive],
  );

  const filteredSubList = useMemo(
    () => filterPlayers(playersData.subListPlayers, normalizedQuery, showInactive),
    [playersData.subListPlayers, normalizedQuery, showInactive],
  );

  async function handleCopyMagicLink(target: OrganizerPlayer) {
    if (!target.magicPath || typeof navigator === "undefined" || !navigator.clipboard) {
      return;
    }
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    const url = origin ? `${origin}${target.magicPath}` : (target.magicUrl ?? target.magicPath);
    await navigator.clipboard.writeText(url);
    setCopiedPlayerId(target.id);
    window.setTimeout(() => {
      setCopiedPlayerId((curr) => (curr === target.id ? null : curr));
    }, 2500);
  }

  async function handleMoveRosterRole(target: OrganizerPlayer, isSubList: boolean) {
    setErrorMessage(null);
    setActionBusyId(target.id);
    try {
      await setPlayerSubListFn({
        data: { leagueId, playerId: target.id, isSubList },
      });
      await refreshPlayers();
    } catch (error) {
      setErrorMessage(toAppError(error).message);
    } finally {
      setActionBusyId(null);
    }
  }

  async function handleReactivate(target: OrganizerPlayer) {
    setErrorMessage(null);
    setActionBusyId(target.id);
    try {
      await setPlayerActiveFn({
        data: { leagueId, playerId: target.id, active: true },
      });
      await refreshPlayers();
    } catch (error) {
      setErrorMessage(toAppError(error).message);
    } finally {
      setActionBusyId(null);
    }
  }

  async function handleGenerateLink(target: OrganizerPlayer) {
    setErrorMessage(null);
    setActionBusyId(target.id);
    try {
      await regeneratePlayerMagicLinkFn({
        data: { leagueId, playerId: target.id },
      });
      await refreshPlayers();
    } catch (error) {
      setErrorMessage(toAppError(error).message);
    } finally {
      setActionBusyId(null);
    }
  }

  async function runConfirmedAction(action: ConfirmAction) {
    setErrorMessage(null);
    setActionBusyId(action.player.id);
    try {
      if (action.kind === "regenerate") {
        await regeneratePlayerMagicLinkFn({
          data: { leagueId, playerId: action.player.id },
        });
      } else if (action.kind === "revoke") {
        await revokePlayerMagicLinkFn({
          data: { leagueId, playerId: action.player.id },
        });
      } else {
        await setPlayerActiveFn({
          data: { leagueId, playerId: action.player.id, active: false },
        });
      }
      await refreshPlayers();
    } catch (error) {
      setErrorMessage(toAppError(error).message);
    } finally {
      setActionBusyId(null);
      setConfirmAction(null);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <Card className="flex flex-col gap-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex flex-col gap-1">
            <h2 className="text-title2 text-text">Players &amp; Sub List</h2>
            <p className="text-callout text-text-muted">
              Manage {leagueName} Players, keep the Sub List separate from regular roster outreach,
              and copy or rotate personal magic links.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="secondary" onClick={() => setImportOpen(true)}>
              <UploadIcon className="h-4 w-4" aria-hidden="true" />
              Bulk import
            </Button>
            <Button
              type="button"
              variant="primary"
              onClick={() => {
                setEditingPlayer(null);
                setFormOpen(true);
              }}
            >
              <PlusIcon className="h-4 w-4" aria-hidden="true" />
              Add Player
            </Button>
          </div>
        </div>

        {errorMessage ? (
          <div
            role="alert"
            className="rounded-md border border-danger bg-danger-subtle px-3 py-2 text-callout text-danger-text"
          >
            {errorMessage}
          </div>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <InputGroup className="w-full sm:max-w-xs">
            <SearchIcon className="h-4 w-4 shrink-0 text-text-muted" aria-hidden="true" />
            <Input
              aria-label="Search Players"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search name, email, phone, or skill…"
              className="h-9 border-0 bg-transparent px-0 focus-visible:outline-none"
            />
          </InputGroup>

          <label className="inline-flex items-center gap-2 text-callout text-text select-none cursor-pointer">
            <Checkbox
              checked={showInactive}
              onCheckedChange={(checked) => setShowInactive(checked === true)}
            >
              <CheckboxIndicator />
            </Checkbox>
            Show inactive (
            <span className="font-mono tabular-nums">
              {playersData.counts.inactiveRoster + playersData.counts.inactiveSubList}
            </span>
            )
          </label>
        </div>

        <Tabs
          value={activeTab}
          onValueChange={(next) => {
            if (next === "roster" || next === "sublist") {
              setActiveTab(next);
            }
          }}
        >
          <TabsList aria-label="League Player lists">
            <TabsTab value="roster">
              Regular Roster
              <span className="rounded-full bg-bg-subtle px-2 py-0.5 text-caption font-mono tabular-nums text-text-muted">
                {playersData.counts.activeRoster}
              </span>
            </TabsTab>
            <TabsTab value="sublist">
              Sub List
              <span className="rounded-full bg-bg-subtle px-2 py-0.5 text-caption font-mono tabular-nums text-text-muted">
                {playersData.counts.activeSubList}
              </span>
            </TabsTab>
            <TabsIndicator />
          </TabsList>

          <TabsPanel value="roster">
            <PlayerListSection
              players={filteredRoster}
              highlightNotSet={genderCategory === "mixed"}
              emptyTitle={
                normalizedQuery
                  ? "No matching regular roster Players"
                  : "No regular roster Players yet"
              }
              emptyBody={
                normalizedQuery
                  ? "Try clearing your search or enabling inactive Players."
                  : "Add Players manually or bulk-import from a spreadsheet to issue personal magic links."
              }
              copiedPlayerId={copiedPlayerId}
              busyPlayerId={actionBusyId}
              onCopyMagicLink={handleCopyMagicLink}
              onEdit={(target) => {
                setEditingPlayer(target);
                setFormOpen(true);
              }}
              onMoveRole={(target) => handleMoveRosterRole(target, true)}
              onReactivate={handleReactivate}
              onGenerateLink={handleGenerateLink}
              onRequestConfirm={setConfirmAction}
            />
          </TabsPanel>

          <TabsPanel value="sublist">
            <PlayerListSection
              players={filteredSubList}
              highlightNotSet={genderCategory === "mixed"}
              emptyTitle={
                normalizedQuery ? "No matching Sub List Players" : "No Sub List Players yet"
              }
              emptyBody={
                normalizedQuery
                  ? "Try clearing your search or enabling inactive Players."
                  : "Sub List Players skip weekly Availability asks and stay ready when a spot opens up."
              }
              copiedPlayerId={copiedPlayerId}
              busyPlayerId={actionBusyId}
              onCopyMagicLink={handleCopyMagicLink}
              onEdit={(target) => {
                setEditingPlayer(target);
                setFormOpen(true);
              }}
              onMoveRole={(target) => handleMoveRosterRole(target, false)}
              onReactivate={handleReactivate}
              onGenerateLink={handleGenerateLink}
              onRequestConfirm={setConfirmAction}
            />
          </TabsPanel>
        </Tabs>
      </Card>

      <PlayerFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        leagueId={leagueId}
        editingPlayer={editingPlayer}
        defaultIsSubList={activeTab === "sublist"}
        onSaved={refreshPlayers}
      />

      <BulkImportDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        leagueId={leagueId}
        defaultIsSubList={activeTab === "sublist"}
        onImported={refreshPlayers}
      />

      <AlertDialog
        open={confirmAction !== null}
        onOpenChange={(open, details) => {
          if (!open) {
            if (
              details.reason === "close-press" &&
              details.returnValue === "confirm" &&
              confirmAction
            ) {
              void runConfirmedAction(confirmAction);
            } else {
              setConfirmAction(null);
            }
          }
        }}
      >
        <AlertDialogBackdrop />
        <AlertDialogContent>
          <AlertDialogTitle>
            {confirmAction?.kind === "regenerate"
              ? `Regenerate magic link for ${confirmAction.player.name}?`
              : confirmAction?.kind === "revoke"
                ? `Revoke magic link for ${confirmAction.player.name}?`
                : confirmAction
                  ? `Deactivate ${confirmAction.player.name}?`
                  : ""}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {confirmAction?.kind === "regenerate"
              ? "Their previous personal magic link will stop working immediately, and a brand new link will be generated."
              : confirmAction?.kind === "revoke"
                ? "Their current personal magic link will stop working immediately until you generate a new one."
                : "Deactivated Players cannot open their personal magic link and are excluded from active lists, while keeping historical match records intact."}
          </AlertDialogDescription>
          <div className="flex justify-end gap-2 pt-2">
            <AlertDialogClose>Cancel</AlertDialogClose>
            <AlertDialogClose variant="danger" value="confirm">
              {confirmAction?.kind === "regenerate"
                ? "Regenerate link"
                : confirmAction?.kind === "revoke"
                  ? "Revoke link"
                  : "Deactivate"}
            </AlertDialogClose>
          </div>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function PlayerListSection({
  players,
  highlightNotSet,
  emptyTitle,
  emptyBody,
  copiedPlayerId,
  busyPlayerId,
  onCopyMagicLink,
  onEdit,
  onMoveRole,
  onReactivate,
  onGenerateLink,
  onRequestConfirm,
}: {
  players: Array<OrganizerPlayer>;
  highlightNotSet: boolean;
  emptyTitle: string;
  emptyBody: string;
  copiedPlayerId: string | null;
  busyPlayerId: string | null;
  onCopyMagicLink: (player: OrganizerPlayer) => Promise<void>;
  onEdit: (player: OrganizerPlayer) => void;
  onMoveRole: (player: OrganizerPlayer) => Promise<void>;
  onReactivate: (player: OrganizerPlayer) => Promise<void>;
  onGenerateLink: (player: OrganizerPlayer) => Promise<void>;
  onRequestConfirm: (action: ConfirmAction) => void;
}) {
  if (players.length === 0) {
    return (
      <div className="flex flex-col items-start gap-2 rounded-md border border-border bg-bg p-6">
        <div className="inline-flex h-9 w-9 items-center justify-center rounded-md bg-accent-subtle text-accent-text">
          <UsersIcon className="h-4 w-4" aria-hidden="true" />
        </div>
        <h3 className="text-title3 text-text">{emptyTitle}</h3>
        <p className="text-callout text-text-muted max-w-md">{emptyBody}</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col divide-y divide-border rounded-md border border-border bg-bg">
      {players.map((p) => {
        const isCopied = copiedPlayerId === p.id;
        const isBusy = busyPlayerId === p.id;

        return (
          <div key={p.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
            <div className="flex min-w-0 max-w-full flex-1 flex-col gap-1">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <span className="min-w-0 wrap-anywhere text-body font-medium text-text">
                  {p.name}
                </span>
                {p.skillLabel ? (
                  <span className="shrink-0 rounded-full bg-bg-subtle px-2 py-0.5 text-caption font-medium text-text">
                    {p.skillLabel}
                  </span>
                ) : null}
                <PlayerGenderChip gender={p.gender} highlightNotSet={highlightNotSet} />
                <span className="shrink-0 rounded-full bg-primary-subtle px-2 py-0.5 text-caption font-medium text-primary-text">
                  {CHANNEL_LABELS[p.preferredChannel]}
                </span>
                {!p.active ? (
                  <span className="shrink-0 rounded-full bg-bg-muted px-2 py-0.5 text-caption font-medium text-text-muted">
                    Inactive
                  </span>
                ) : null}
              </div>

              <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-0.5 text-caption text-text-muted">
                {p.email ? <span className="min-w-0 wrap-anywhere">{p.email}</span> : null}
                {p.phone ? <span className="font-mono tabular-nums">{p.phone}</span> : null}
                {!p.magicToken ? (
                  <span className="text-warning-text font-medium">Magic link revoked</span>
                ) : null}
              </div>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2">
              {p.magicToken ? (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={isBusy}
                  onClick={() => onCopyMagicLink(p)}
                >
                  {isCopied ? (
                    <>
                      <CheckIcon className="h-3.5 w-3.5 text-success-text" aria-hidden="true" />
                      Copied
                    </>
                  ) : (
                    <>
                      <CopyIcon className="h-3.5 w-3.5" aria-hidden="true" />
                      Copy magic link
                    </>
                  )}
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={isBusy}
                  onClick={() => onGenerateLink(p)}
                >
                  <KeyRoundIcon className="h-3.5 w-3.5" aria-hidden="true" />
                  Generate link
                </Button>
              )}

              <Menu>
                <MenuTrigger aria-label={`Actions for ${p.name}`} className="h-8 px-2.5">
                  <MoreHorizontalIcon className="h-4 w-4 text-text-muted" aria-hidden="true" />
                </MenuTrigger>
                <MenuContent align="end" className="w-56">
                  <MenuItem value="edit" onSelect={() => onEdit(p)}>
                    <MenuItemIcon>
                      <PencilIcon className="h-4 w-4" aria-hidden="true" />
                    </MenuItemIcon>
                    Edit Player
                  </MenuItem>
                  <MenuItem value="move-role" onSelect={() => onMoveRole(p)}>
                    <MenuItemIcon>
                      <ArrowLeftRightIcon className="h-4 w-4" aria-hidden="true" />
                    </MenuItemIcon>
                    {p.isSubList ? "Move to Regular Roster" : "Move to Sub List"}
                  </MenuItem>
                  <MenuSeparator />
                  <MenuItem
                    value="regenerate-link"
                    onSelect={() => onRequestConfirm({ kind: "regenerate", player: p })}
                  >
                    <MenuItemIcon>
                      <RefreshCwIcon className="h-4 w-4" aria-hidden="true" />
                    </MenuItemIcon>
                    Regenerate magic link
                  </MenuItem>
                  {p.magicToken ? (
                    <MenuItem
                      value="revoke-link"
                      onSelect={() => onRequestConfirm({ kind: "revoke", player: p })}
                    >
                      <MenuItemIcon>
                        <ShieldOffIcon className="h-4 w-4" aria-hidden="true" />
                      </MenuItemIcon>
                      Revoke magic link
                    </MenuItem>
                  ) : null}
                  <MenuSeparator />
                  {p.active ? (
                    <MenuItem
                      value="deactivate"
                      destructive
                      onSelect={() => onRequestConfirm({ kind: "deactivate", player: p })}
                    >
                      <MenuItemIcon>
                        <UserMinusIcon className="h-4 w-4" aria-hidden="true" />
                      </MenuItemIcon>
                      Deactivate Player
                    </MenuItem>
                  ) : (
                    <MenuItem value="reactivate" onSelect={() => onReactivate(p)}>
                      <MenuItemIcon>
                        <UserCheckIcon className="h-4 w-4" aria-hidden="true" />
                      </MenuItemIcon>
                      Reactivate Player
                    </MenuItem>
                  )}
                </MenuContent>
              </Menu>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function PlayerGenderChip({
  gender,
  highlightNotSet,
}: {
  gender: PlayerGender;
  highlightNotSet: boolean;
}) {
  // In a Mixed League a Player without a gender can't be paired, so the chip
  // carries the warning tokens and the words "Not set" rather than colour alone.
  const isMissing = highlightNotSet && gender === "not_set";

  return (
    <span
      className={
        isMissing
          ? "shrink-0 rounded-full bg-warning-subtle px-2 py-1 text-caption font-medium text-warning-text"
          : "shrink-0 rounded-full bg-bg-subtle px-2 py-1 text-caption font-medium text-text-muted"
      }
    >
      {formatPlayerGender(gender)}
    </span>
  );
}

function filterPlayers(
  list: Array<OrganizerPlayer>,
  query: string,
  showInactive: boolean,
): Array<OrganizerPlayer> {
  return list.filter((p) => {
    if (!showInactive && !p.active) {
      return false;
    }
    if (!query) {
      return true;
    }
    return (
      p.name.toLowerCase().includes(query) ||
      (p.email?.toLowerCase().includes(query) ?? false) ||
      (p.phone?.toLowerCase().includes(query) ?? false) ||
      (p.skillLabel?.toLowerCase().includes(query) ?? false)
    );
  });
}
