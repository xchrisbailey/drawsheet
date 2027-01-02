import { useForm } from "@tanstack/react-form";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { UploadIcon, UserRoundIcon } from "lucide-react";
import { useRef, useState } from "react";
import type { ChangeEvent } from "react";
import { Button } from "#/components/ui/button.tsx";
import { Card } from "#/components/ui/card.tsx";
import { Checkbox, CheckboxIndicator } from "#/components/ui/checkbox.tsx";
import { Field, FieldDescription, FieldError, FieldLabel } from "#/components/ui/field.tsx";
import { Input } from "#/components/ui/input.tsx";
import { Textarea } from "#/components/ui/textarea.tsx";
import { toAppError } from "#/server/errors.ts";
import { updatePlayerProfileFn } from "./profile.functions.ts";
import { playerProfileQueryOptions, profileKeys } from "./profile.queries.ts";
import {
  PLAYING_PREFERENCE_OPTIONS,
  PROFILE_PHOTO_ACCEPT,
  PROFILE_PHOTO_MAX_BYTES,
  isPlayingPreference,
  isProfilePhotoMimeType,
  isValidProfilePhotoDataUrl,
  playerProfileInputSchema,
} from "./profile.schema.ts";
import type { PlayerProfileInput, PlayingPreference } from "./profile.schema.ts";
import type { PlayerProfileView } from "./profile.server.ts";

const PROFILE_FIELDS = [
  "displayName",
  "photo",
  "location",
  "radius",
  "timezone",
  "availability",
  "preferences",
  "ntrp",
  "utr",
] as const;

type ProfileField = (typeof PROFILE_FIELDS)[number];
type ProfileFieldErrors = Partial<Record<ProfileField, string>>;

type PlayerProfileFormValues = {
  displayName: string;
  photo: string | null;
  location: string;
  radiusText: string;
  timezone: string;
  availability: string;
  preferences: Array<PlayingPreference>;
  ntrpText: string;
  utrText: string;
  regular: boolean;
  sub: boolean;
  discoverable: boolean;
  paused: boolean;
  unavailable: boolean;
  notify: boolean;
};

function isProfileField(value: unknown): value is ProfileField {
  return PROFILE_FIELDS.some((field) => field === value);
}

function profileToFormValues(profile: PlayerProfileView): PlayerProfileFormValues {
  return {
    displayName: profile.displayName,
    photo: profile.photo,
    location: profile.location,
    radiusText: profile.radius === null ? "" : String(profile.radius),
    timezone: profile.timezone,
    availability: profile.availability,
    preferences: profile.preferences.filter(isPlayingPreference),
    ntrpText: profile.ntrp === null ? "" : String(profile.ntrp),
    utrText: profile.utr === null ? "" : String(profile.utr),
    regular: profile.regular,
    sub: profile.sub,
    discoverable: profile.discoverable,
    paused: profile.paused,
    unavailable: profile.unavailable,
    notify: profile.notify,
  };
}

function parseOptionalNumber(value: string): number | null | "invalid" {
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : "invalid";
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        resolve(reader.result);
      } else {
        reject(new Error("Could not read image."));
      }
    };
    reader.onerror = () => reject(reader.error ?? new Error("Could not read image."));
    reader.readAsDataURL(file);
  });
}

function CheckOption({
  checked,
  disabled,
  label,
  description,
  onCheckedChange,
}: {
  checked: boolean;
  disabled: boolean;
  label: string;
  description?: string;
  onCheckedChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-start gap-2.5 rounded-md border border-border bg-bg p-3 text-callout text-text select-none">
      <Checkbox
        aria-label={label}
        checked={checked}
        onCheckedChange={(next) => onCheckedChange(next === true)}
        disabled={disabled}
        className="mt-0.5"
      >
        <CheckboxIndicator />
      </Checkbox>
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="font-medium text-text">{label}</span>
        {description ? <span className="text-caption text-text-muted">{description}</span> : null}
      </span>
    </label>
  );
}

export function PlayerProfile() {
  const query = useQuery(playerProfileQueryOptions());

  if (query.isPending) {
    return (
      <Card>
        <p role="status" className="text-body text-text-muted">
          Loading your profile…
        </p>
      </Card>
    );
  }

  if (query.isError) {
    return (
      <Card className="flex flex-col gap-3">
        <div
          role="alert"
          className="rounded-md border border-danger bg-danger-subtle px-3 py-2 text-callout text-danger-text"
        >
          {toAppError(query.error).message}
        </div>
        <div>
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              void query.refetch();
            }}
          >
            Try again
          </Button>
        </div>
      </Card>
    );
  }

  return <PlayerProfileForm profile={query.data} />;
}

function PlayerProfileForm({ profile }: { profile: PlayerProfileView }) {
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [defaultValues, setDefaultValues] = useState<PlayerProfileFormValues>(() =>
    profileToFormValues(profile),
  );
  const [fieldErrors, setFieldErrors] = useState<ProfileFieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [savedMessage, setSavedMessage] = useState<string | null>(null);

  function clearFieldError(field: ProfileField) {
    setFieldErrors((previous) => {
      if (!previous[field]) {
        return previous;
      }
      const next = { ...previous };
      delete next[field];
      return next;
    });
  }

  const form = useForm({
    defaultValues,
    onSubmit: async ({ value }) => {
      setSavedMessage(null);
      setFormError(null);

      const radius = parseOptionalNumber(value.radiusText);
      const ntrp = parseOptionalNumber(value.ntrpText);
      const utr = parseOptionalNumber(value.utrText);

      if (radius === "invalid" || ntrp === "invalid" || utr === "invalid") {
        const nextErrors: ProfileFieldErrors = {};
        if (radius === "invalid") {
          nextErrors.radius = "Enter a valid travel radius in miles.";
        }
        if (ntrp === "invalid") {
          nextErrors.ntrp = "Enter a valid NTRP rating.";
        }
        if (utr === "invalid") {
          nextErrors.utr = "Enter a valid UTR rating.";
        }
        setFieldErrors(nextErrors);
        return;
      }

      const payload: PlayerProfileInput = {
        displayName: value.displayName,
        photo: value.photo,
        location: value.location,
        radius,
        timezone: value.timezone,
        availability: value.availability,
        preferences: value.preferences,
        ntrp,
        utr,
        regular: value.regular,
        sub: value.sub,
        discoverable: value.discoverable,
        paused: value.paused,
        unavailable: value.unavailable,
        notify: value.notify,
      };

      const parsed = playerProfileInputSchema.safeParse(payload);
      if (!parsed.success) {
        const nextErrors: ProfileFieldErrors = {};
        let unplacedMessage: string | null = null;
        for (const issue of parsed.error.issues) {
          const field = issue.path[0];
          if (isProfileField(field)) {
            if (!nextErrors[field]) {
              nextErrors[field] = issue.message;
            }
          } else if (!unplacedMessage) {
            unplacedMessage = issue.message;
          }
        }
        setFieldErrors(nextErrors);
        if (Object.keys(nextErrors).length === 0) {
          setFormError(unplacedMessage ?? "Check the highlighted fields.");
        }
        return;
      }

      setFieldErrors({});
      try {
        const saved = await updatePlayerProfileFn({ data: parsed.data });
        const nextValues = profileToFormValues(saved);
        setDefaultValues(nextValues);
        form.reset(nextValues);
        queryClient.setQueryData(profileKeys.all, saved);
        await queryClient.invalidateQueries({ queryKey: ["community"] });
        setSavedMessage("Profile saved. Discovery and invitation changes are live.");
      } catch (error) {
        const appError = toAppError(error);
        if (isProfileField(appError.field)) {
          setFieldErrors({ [appError.field]: appError.message });
        } else {
          setFormError(appError.message);
        }
      }
    },
  });

  async function handlePhotoChange(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = "";
    if (!file) {
      return;
    }
    setSavedMessage(null);
    clearFieldError("photo");
    if (!isProfilePhotoMimeType(file.type)) {
      setFieldErrors((previous) => ({
        ...previous,
        photo: "Choose a PNG, JPEG or WebP image.",
      }));
      return;
    }
    if (file.size > PROFILE_PHOTO_MAX_BYTES) {
      setFieldErrors((previous) => ({
        ...previous,
        photo: "Photo must be 1 MB or smaller.",
      }));
      return;
    }
    try {
      const dataUrl = await readFileAsDataUrl(file);
      if (!isValidProfilePhotoDataUrl(dataUrl)) {
        setFieldErrors((previous) => ({
          ...previous,
          photo: "That file is not a valid PNG, JPEG or WebP image.",
        }));
        return;
      }
      form.setFieldValue("photo", dataUrl);
    } catch {
      setFieldErrors((previous) => ({
        ...previous,
        photo: "Could not read that image. Try another file.",
      }));
    }
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
      noValidate
      className="flex flex-col gap-6"
    >
      <div className="flex flex-col gap-1">
        <h1 className="text-title1 text-text">Player profile</h1>
        <p className="text-body text-text-muted">
          Control what other Players see and how Leagues can reach you.
        </p>
      </div>

      {formError ? (
        <div
          role="alert"
          className="rounded-md border border-danger bg-danger-subtle px-3 py-2 text-callout text-danger-text"
        >
          {formError}
        </div>
      ) : null}

      <form.Subscribe selector={(state) => state.isSubmitting}>
        {(saving) => (
          <>
            <Card className="flex flex-col gap-4">
              <div className="flex flex-col gap-1">
                <h2 className="text-title2 text-text">About you</h2>
                <p className="text-body text-text-muted">
                  Your name, approximate location and how far you will travel to play.
                </p>
              </div>

              <form.Field name="photo">
                {(field) => {
                  const photo = field.state.value;
                  const renderablePhoto =
                    photo !== null && isValidProfilePhotoDataUrl(photo) ? photo : null;
                  return (
                    <Field name="photo" invalid={fieldErrors.photo ? true : undefined}>
                      <FieldLabel>Profile photo</FieldLabel>
                      <div className="flex flex-wrap items-center gap-4">
                        {renderablePhoto ? (
                          <img
                            src={renderablePhoto}
                            alt="Profile photo preview"
                            className="h-20 w-20 shrink-0 rounded-full border border-border bg-bg-subtle object-cover"
                          />
                        ) : (
                          <div
                            aria-hidden="true"
                            className="flex h-20 w-20 shrink-0 items-center justify-center rounded-full border border-border bg-bg-subtle text-text-muted"
                          >
                            <UserRoundIcon className="h-8 w-8" />
                          </div>
                        )}
                        <div className="flex min-w-0 flex-1 flex-col gap-2">
                          <input
                            ref={fileInputRef}
                            type="file"
                            accept={PROFILE_PHOTO_ACCEPT}
                            className="sr-only"
                            aria-label="Upload profile photo"
                            onChange={(event) => {
                              void handlePhotoChange(event);
                            }}
                          />
                          <div className="flex flex-wrap gap-2">
                            <Button
                              type="button"
                              variant="secondary"
                              size="sm"
                              disabled={saving}
                              onClick={() => fileInputRef.current?.click()}
                            >
                              <UploadIcon className="h-3.5 w-3.5" aria-hidden="true" />
                              {photo ? "Change photo" : "Choose photo"}
                            </Button>
                            {photo ? (
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                disabled={saving}
                                onClick={() => {
                                  field.handleChange(null);
                                  setSavedMessage(null);
                                  clearFieldError("photo");
                                }}
                              >
                                Remove photo
                              </Button>
                            ) : null}
                          </div>
                          <FieldDescription>
                            PNG, JPEG or WebP up to 1 MB. Stored on Drawsheet only, never loaded
                            from an external link.
                          </FieldDescription>
                        </div>
                      </div>
                      {fieldErrors.photo ? (
                        <FieldError match>{fieldErrors.photo}</FieldError>
                      ) : null}
                    </Field>
                  );
                }}
              </form.Field>

              <div className="grid gap-4 sm:grid-cols-2">
                <form.Field name="displayName">
                  {(field) => (
                    <Field name="displayName" invalid={fieldErrors.displayName ? true : undefined}>
                      <FieldLabel>Display name</FieldLabel>
                      <Input
                        value={field.state.value}
                        onValueChange={(next) => {
                          field.handleChange(next);
                          clearFieldError("displayName");
                        }}
                        maxLength={80}
                        autoComplete="name"
                        disabled={saving}
                      />
                      {fieldErrors.displayName ? (
                        <FieldError match>{fieldErrors.displayName}</FieldError>
                      ) : null}
                    </Field>
                  )}
                </form.Field>

                <form.Field name="location">
                  {(field) => (
                    <Field name="location" invalid={fieldErrors.location ? true : undefined}>
                      <FieldLabel>General location</FieldLabel>
                      <Input
                        value={field.state.value}
                        onValueChange={(next) => {
                          field.handleChange(next);
                          clearFieldError("location");
                        }}
                        placeholder="Portland, OR"
                        maxLength={120}
                        autoComplete="address-level2"
                        disabled={saving}
                      />
                      <FieldDescription>
                        City or neighborhood, not a street address.
                      </FieldDescription>
                      {fieldErrors.location ? (
                        <FieldError match>{fieldErrors.location}</FieldError>
                      ) : null}
                    </Field>
                  )}
                </form.Field>
              </div>

              <form.Field name="radiusText">
                {(field) => (
                  <Field name="radius" invalid={fieldErrors.radius ? true : undefined}>
                    <FieldLabel>Travel radius (miles)</FieldLabel>
                    <Input
                      value={field.state.value}
                      onValueChange={(next) => {
                        field.handleChange(next);
                        clearFieldError("radius");
                      }}
                      inputMode="numeric"
                      placeholder="25"
                      autoComplete="off"
                      disabled={saving}
                    />
                    <FieldDescription>
                      How far you are willing to travel for a League Day. Leave blank to keep it
                      unset.
                    </FieldDescription>
                    {fieldErrors.radius ? (
                      <FieldError match>{fieldErrors.radius}</FieldError>
                    ) : null}
                  </Field>
                )}
              </form.Field>
            </Card>

            <Card className="flex flex-col gap-4">
              <div className="flex flex-col gap-1">
                <h2 className="text-title2 text-text">Availability</h2>
                <p className="text-body text-text-muted">
                  Share a recurring weekly pattern with the timezone it applies to.
                </p>
              </div>

              <form.Field name="timezone">
                {(field) => (
                  <Field name="timezone" invalid={fieldErrors.timezone ? true : undefined}>
                    <FieldLabel>Timezone</FieldLabel>
                    <Input
                      value={field.state.value}
                      onValueChange={(next) => {
                        field.handleChange(next);
                        clearFieldError("timezone");
                      }}
                      placeholder="America/New_York"
                      autoComplete="off"
                      disabled={saving}
                    />
                    <FieldDescription>
                      Use an IANA name such as America/New_York or UTC.
                    </FieldDescription>
                    {fieldErrors.timezone ? (
                      <FieldError match>{fieldErrors.timezone}</FieldError>
                    ) : null}
                  </Field>
                )}
              </form.Field>

              <form.Field name="availability">
                {(field) => (
                  <Field name="availability" invalid={fieldErrors.availability ? true : undefined}>
                    <FieldLabel>Recurring weekly availability</FieldLabel>
                    <Textarea
                      value={field.state.value}
                      onValueChange={(next) => {
                        field.handleChange(next);
                        clearFieldError("availability");
                      }}
                      placeholder="Tue & Thu after 6pm; Saturday mornings"
                      maxLength={1000}
                      disabled={saving}
                    />
                    <FieldDescription>
                      Describe the days and times you can usually play each week in your timezone.
                    </FieldDescription>
                    {fieldErrors.availability ? (
                      <FieldError match>{fieldErrors.availability}</FieldError>
                    ) : null}
                  </Field>
                )}
              </form.Field>
            </Card>

            <Card className="flex flex-col gap-4">
              <div className="flex flex-col gap-1">
                <h2 className="text-title2 text-text">Playing preferences and ratings</h2>
                <p className="text-body text-text-muted">
                  Tell Leagues what kind of tennis you want and your self-reported level.
                </p>
              </div>

              <form.Field name="preferences">
                {(field) => (
                  <fieldset className="grid gap-2">
                    <legend className="text-callout text-text">Playing preferences</legend>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {PLAYING_PREFERENCE_OPTIONS.map((option) => (
                        <CheckOption
                          key={option.value}
                          label={option.label}
                          description={option.description}
                          checked={field.state.value.includes(option.value)}
                          disabled={saving}
                          onCheckedChange={(checked) => {
                            setSavedMessage(null);
                            clearFieldError("preferences");
                            const previous = field.state.value;
                            field.handleChange(
                              checked
                                ? previous.includes(option.value)
                                  ? previous
                                  : [...previous, option.value]
                                : previous.filter((item) => item !== option.value),
                            );
                          }}
                        />
                      ))}
                    </div>
                    {fieldErrors.preferences ? (
                      <p role="alert" className="text-caption text-danger-text">
                        {fieldErrors.preferences}
                      </p>
                    ) : null}
                  </fieldset>
                )}
              </form.Field>

              <div className="grid gap-4 sm:grid-cols-2">
                <form.Field name="ntrpText">
                  {(field) => (
                    <Field name="ntrp" invalid={fieldErrors.ntrp ? true : undefined}>
                      <FieldLabel>NTRP rating (self-reported)</FieldLabel>
                      <Input
                        value={field.state.value}
                        onValueChange={(next) => {
                          field.handleChange(next);
                          clearFieldError("ntrp");
                        }}
                        inputMode="decimal"
                        placeholder="4.0"
                        autoComplete="off"
                        disabled={saving}
                      />
                      <FieldDescription>Optional. Enter 1.0 to 7.0 in 0.5 steps.</FieldDescription>
                      {fieldErrors.ntrp ? <FieldError match>{fieldErrors.ntrp}</FieldError> : null}
                    </Field>
                  )}
                </form.Field>

                <form.Field name="utrText">
                  {(field) => (
                    <Field name="utr" invalid={fieldErrors.utr ? true : undefined}>
                      <FieldLabel>UTR rating (self-reported)</FieldLabel>
                      <Input
                        value={field.state.value}
                        onValueChange={(next) => {
                          field.handleChange(next);
                          clearFieldError("utr");
                        }}
                        inputMode="decimal"
                        placeholder="6.25"
                        autoComplete="off"
                        disabled={saving}
                      />
                      <FieldDescription>Optional. Enter 1.00 to 16.50.</FieldDescription>
                      {fieldErrors.utr ? <FieldError match>{fieldErrors.utr}</FieldError> : null}
                    </Field>
                  )}
                </form.Field>
              </div>
            </Card>

            <Card className="flex flex-col gap-4">
              <div className="flex flex-col gap-1">
                <h2 className="text-title2 text-text">Recruitment and discovery</h2>
                <p className="text-body text-text-muted">
                  Discovery is off until you turn it on. You can pause invitations or step away at
                  any time.
                </p>
              </div>

              <div className="flex flex-col gap-2">
                <p className="text-callout font-medium text-text">What you are looking for</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  <form.Field name="regular">
                    {(field) => (
                      <CheckOption
                        label="Looking for a regular league spot"
                        checked={field.state.value}
                        disabled={saving}
                        onCheckedChange={(checked) => {
                          field.handleChange(checked);
                          setSavedMessage(null);
                        }}
                      />
                    )}
                  </form.Field>
                  <form.Field name="sub">
                    {(field) => (
                      <CheckOption
                        label="Available as a substitute"
                        checked={field.state.value}
                        disabled={saving}
                        onCheckedChange={(checked) => {
                          field.handleChange(checked);
                          setSavedMessage(null);
                        }}
                      />
                    )}
                  </form.Field>
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <p className="text-callout font-medium text-text">Visibility</p>
                <div className="flex flex-col gap-2">
                  <form.Field name="discoverable">
                    {(field) => (
                      <CheckOption
                        label="Show my profile in player search"
                        description="Lets Organizers find you for Leagues that match your preferences."
                        checked={field.state.value}
                        disabled={saving}
                        onCheckedChange={(checked) => {
                          field.handleChange(checked);
                          setSavedMessage(null);
                        }}
                      />
                    )}
                  </form.Field>
                  <form.Field name="paused">
                    {(field) => (
                      <CheckOption
                        label="Pause recruitment invitations"
                        description={
                          field.state.value
                            ? "Invitations are paused. Turn off search above to hide your profile."
                            : "New invitations are delivered in the app while this is unchecked."
                        }
                        checked={field.state.value}
                        disabled={saving}
                        onCheckedChange={(checked) => {
                          field.handleChange(checked);
                          setSavedMessage(null);
                        }}
                      />
                    )}
                  </form.Field>
                  <form.Field name="unavailable">
                    {(field) => (
                      <CheckOption
                        label="Temporarily unavailable"
                        description={
                          field.state.value
                            ? "You are marked unavailable for now. Uncheck when you are available again."
                            : "Mark yourself unavailable without hiding your profile details."
                        }
                        checked={field.state.value}
                        disabled={saving}
                        onCheckedChange={(checked) => {
                          field.handleChange(checked);
                          setSavedMessage(null);
                        }}
                      />
                    )}
                  </form.Field>
                  <form.Field name="notify">
                    {(field) => (
                      <CheckOption
                        label="In-app alerts"
                        description="Get in-app notifications for invitations and recruitment updates."
                        checked={field.state.value}
                        disabled={saving}
                        onCheckedChange={(checked) => {
                          field.handleChange(checked);
                          setSavedMessage(null);
                        }}
                      />
                    )}
                  </form.Field>
                </div>
              </div>
            </Card>

            <div className="flex flex-wrap items-center gap-3">
              <Button type="submit" disabled={saving}>
                {saving ? "Saving profile…" : "Save profile"}
              </Button>
              {savedMessage ? (
                <p role="status" className="text-callout text-success-text">
                  {savedMessage}
                </p>
              ) : null}
            </div>
          </>
        )}
      </form.Subscribe>
    </form>
  );
}
