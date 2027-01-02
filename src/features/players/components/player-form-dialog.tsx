import { useForm } from "@tanstack/react-form";
import { useState } from "react";
import { Button } from "#/components/ui/button.tsx";
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "#/components/ui/dialog.tsx";
import { Field, FieldDescription, FieldError, FieldLabel } from "#/components/ui/field.tsx";
import { Input } from "#/components/ui/input.tsx";
import {
  SegmentedControl,
  SegmentedControlIndicator,
  SegmentedControlItem,
} from "#/components/ui/segmented-control.tsx";
import { createPlayerFn, updatePlayerFn } from "#/features/players/players.functions.ts";
import {
  formatPlayerGender,
  isPlayerGender,
  PLAYER_GENDERS,
} from "#/features/players/player-gender.ts";
import { editPlayerInputSchema, playerInputSchema } from "#/features/players/players.schema.ts";
import type { OrganizerPlayer } from "#/features/players/players.server.ts";
import { toAppError } from "#/server/errors.ts";

type FieldErrors = Partial<Record<"name" | "email" | "phone" | "skillLabel", string>>;

export function PlayerFormDialog({
  open,
  onOpenChange,
  leagueId,
  editingPlayer,
  defaultIsSubList = false,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  leagueId: string;
  editingPlayer: OrganizerPlayer | null;
  defaultIsSubList?: boolean;
  onSaved: () => Promise<void>;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogBackdrop />
      <DialogContent>
        {open ? (
          <PlayerFormBody
            key={editingPlayer?.id ?? `new-${String(defaultIsSubList)}`}
            leagueId={leagueId}
            editingPlayer={editingPlayer}
            defaultIsSubList={defaultIsSubList}
            onClose={() => onOpenChange(false)}
            onSaved={onSaved}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function PlayerFormBody({
  leagueId,
  editingPlayer,
  defaultIsSubList,
  onClose,
  onSaved,
}: {
  leagueId: string;
  editingPlayer: OrganizerPlayer | null;
  defaultIsSubList: boolean;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const isEdit = editingPlayer !== null;

  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);

  const form = useForm({
    defaultValues: {
      name: editingPlayer?.name ?? "",
      email: editingPlayer?.email ?? "",
      phone: editingPlayer?.phone ?? "",
      preferredChannel: editingPlayer?.preferredChannel ?? "email",
      skillLabel: editingPlayer?.skillLabel ?? "",
      gender: editingPlayer?.gender ?? "not_set",
      isSubList: editingPlayer?.isSubList ?? defaultIsSubList,
    },
    onSubmit: async ({ value }) => {
      setFieldErrors({});
      setServerError(null);

      const parsed = (
        editingPlayer && !editingPlayer.email && !editingPlayer.phone
          ? editPlayerInputSchema
          : playerInputSchema
      ).safeParse(value);

      if (!parsed.success) {
        const nextErrors: FieldErrors = {};
        for (const issue of parsed.error.issues) {
          const key = issue.path[0];
          if (
            (key === "name" || key === "email" || key === "phone" || key === "skillLabel") &&
            !nextErrors[key]
          ) {
            nextErrors[key] = issue.message;
          }
        }
        setFieldErrors(nextErrors);
        if (Object.keys(nextErrors).length === 0) {
          setServerError(
            parsed.error.issues[0]?.message ?? "Check the Player details and try again.",
          );
        }
        return;
      }

      try {
        if (editingPlayer) {
          await updatePlayerFn({
            data: {
              leagueId,
              playerId: editingPlayer.id,
              ...parsed.data,
            },
          });
        } else {
          await createPlayerFn({
            data: {
              leagueId,
              ...parsed.data,
            },
          });
        }
        await onSaved();
        onClose();
      } catch (error) {
        const appErr = toAppError(error);
        if (
          appErr.field === "name" ||
          appErr.field === "email" ||
          appErr.field === "phone" ||
          appErr.field === "skillLabel"
        ) {
          setFieldErrors({ [appErr.field]: appErr.message });
        } else {
          setServerError(appErr.message);
        }
      }
    },
  });

  return (
    <>
      <div className="flex flex-col gap-1">
        <DialogTitle>{isEdit ? `Edit ${editingPlayer.name}` : "Add Player"}</DialogTitle>
        <DialogDescription>
          {isEdit
            ? "Update contact info, preferred notification channel, or roster placement."
            : "Every Player receives a unique personal magic link automatically."}
        </DialogDescription>
      </div>

      {serverError ? (
        <div
          role="alert"
          className="rounded-md border border-danger bg-danger-subtle px-3 py-2 text-callout text-danger-text"
        >
          {serverError}
        </div>
      ) : null}

      <form
        onSubmit={(event) => {
          event.preventDefault();
          void form.handleSubmit();
        }}
        className="flex flex-col gap-4"
      >
        <form.Field name="name">
          {(field) => (
            <Field name={field.name} invalid={Boolean(fieldErrors.name)}>
              <FieldLabel>Name</FieldLabel>
              <Input
                value={field.state.value}
                onValueChange={(next) => field.handleChange(next)}
                placeholder="Alice Mercer"
                autoFocus
              />
              {fieldErrors.name ? <FieldError match>{fieldErrors.name}</FieldError> : null}
            </Field>
          )}
        </form.Field>

        {editingPlayer && !editingPlayer.email && !editingPlayer.phone ? (
          <p className="text-callout text-text-muted">
            Leave both contact fields blank to keep notifications in Drawsheet.
          </p>
        ) : null}
        <form.Field name="preferredChannel">
          {(field) => (
            <Field name={field.name}>
              <FieldLabel>Preferred notification channel</FieldLabel>
              <SegmentedControl
                value={field.state.value}
                onValueChange={(next) => {
                  if (next === "email" || next === "sms" || next === "both") {
                    field.handleChange(next);
                  }
                }}
              >
                <SegmentedControlIndicator />
                <SegmentedControlItem value="email">Email</SegmentedControlItem>
                <SegmentedControlItem value="sms">SMS</SegmentedControlItem>
                <SegmentedControlItem value="both">Both</SegmentedControlItem>
              </SegmentedControl>
            </Field>
          )}
        </form.Field>

        <form.Subscribe selector={(state) => state.values.preferredChannel}>
          {(preferredChannel) => (
            <div className="grid gap-4 sm:grid-cols-2">
              <form.Field name="email">
                {(field) => (
                  <Field name={field.name} invalid={Boolean(fieldErrors.email)}>
                    <FieldLabel>Email{preferredChannel === "sms" ? " (optional)" : ""}</FieldLabel>
                    <Input
                      type="email"
                      value={field.state.value}
                      onValueChange={(next) => field.handleChange(next)}
                      placeholder="alice@example.com"
                    />
                    {fieldErrors.email ? <FieldError match>{fieldErrors.email}</FieldError> : null}
                  </Field>
                )}
              </form.Field>

              <form.Field name="phone">
                {(field) => (
                  <Field name={field.name} invalid={Boolean(fieldErrors.phone)}>
                    <FieldLabel>
                      Phone{preferredChannel === "email" ? " (optional)" : ""}
                    </FieldLabel>
                    <Input
                      type="tel"
                      value={field.state.value}
                      onValueChange={(next) => field.handleChange(next)}
                      placeholder="555-201-0001"
                    />
                    {fieldErrors.phone ? <FieldError match>{fieldErrors.phone}</FieldError> : null}
                  </Field>
                )}
              </form.Field>
            </div>
          )}
        </form.Subscribe>

        <form.Field name="skillLabel">
          {(field) => (
            <Field name={field.name} invalid={Boolean(fieldErrors.skillLabel)}>
              <FieldLabel>Skill label (optional)</FieldLabel>
              <Input
                value={field.state.value}
                onValueChange={(next) => field.handleChange(next)}
                placeholder="4.0, A, or Intermediate"
              />
              <FieldDescription>
                Static organizer-assigned label shown on Lineups and player views.
              </FieldDescription>
              {fieldErrors.skillLabel ? (
                <FieldError match>{fieldErrors.skillLabel}</FieldError>
              ) : null}
            </Field>
          )}
        </form.Field>

        <form.Field name="gender">
          {(field) => (
            <Field name={field.name}>
              <FieldLabel>Gender</FieldLabel>
              <SegmentedControl
                value={field.state.value}
                onValueChange={(next) => {
                  if (isPlayerGender(next)) {
                    field.handleChange(next);
                  }
                }}
              >
                <SegmentedControlIndicator />
                {PLAYER_GENDERS.map((gender) => (
                  <SegmentedControlItem key={gender} value={gender}>
                    {formatPlayerGender(gender)}
                  </SegmentedControlItem>
                ))}
              </SegmentedControl>
              <FieldDescription>
                Only Organizers see Player gender. Mixed Leagues use it to pair one Man and one
                Woman on each side.
              </FieldDescription>
            </Field>
          )}
        </form.Field>

        <form.Field name="isSubList">
          {(field) => (
            <Field name="rosterRole">
              <FieldLabel>Roster placement</FieldLabel>
              <SegmentedControl
                value={field.state.value ? "sub" : "roster"}
                onValueChange={(next) => {
                  if (next === "sub") {
                    field.handleChange(true);
                  } else if (next === "roster") {
                    field.handleChange(false);
                  }
                }}
              >
                <SegmentedControlIndicator />
                <SegmentedControlItem value="roster">Regular roster</SegmentedControlItem>
                <SegmentedControlItem value="sub">Sub List</SegmentedControlItem>
              </SegmentedControl>
              <FieldDescription>
                Sub List Players skip weekly Availability asks and are contacted when open spots
                need a Sub.
              </FieldDescription>
            </Field>
          )}
        </form.Field>

        <form.Subscribe selector={(state) => state.isSubmitting}>
          {(submitting) => (
            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <DialogClose>Cancel</DialogClose>
              <Button type="submit" disabled={submitting}>
                {submitting ? "Saving…" : isEdit ? "Save changes" : "Add Player"}
              </Button>
            </div>
          )}
        </form.Subscribe>
      </form>
    </>
  );
}
