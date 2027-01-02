import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { AppError } from "#/server/errors.ts";
import { PlayerProfile } from "./profile.tsx";
import type { PlayerProfileInput } from "./profile.schema.ts";
import type { PlayerProfileView } from "./profile.server.ts";
import { profileKeys } from "./profile.queries.ts";

const { getPlayerProfileFnMock, updatePlayerProfileFnMock } = vi.hoisted(() => ({
  getPlayerProfileFnMock: vi.fn(),
  updatePlayerProfileFnMock: vi.fn(),
}));

vi.mock("#/features/community/profile.functions.ts", () => ({
  getPlayerProfileFn: getPlayerProfileFnMock,
  updatePlayerProfileFn: updatePlayerProfileFnMock,
  savePlayerProfileFn: updatePlayerProfileFnMock,
}));

const SAMPLE_PROFILE: PlayerProfileView = {
  userId: "user-1",
  displayName: "Avery Stone",
  photo: null,
  location: "Portland, OR",
  radius: 25,
  timezone: "America/Los_Angeles",
  availability: "Tue & Thu after 6pm",
  preferences: ["singles", "competitive"],
  ntrp: 4,
  utr: 6.25,
  regular: true,
  sub: false,
  discoverable: false,
  paused: false,
  unavailable: false,
  notify: true,
};

const initialWidth = window.innerWidth;
const initialHeight = window.innerHeight;

function renderProfile() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  queryClient.setQueryData(profileKeys.all, SAMPLE_PROFILE);
  const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");
  render(
    <QueryClientProvider client={queryClient}>
      <PlayerProfile />
    </QueryClientProvider>,
  );
  return { queryClient, invalidateSpy };
}

describe("player profile UI (@ui-sdk/react)", () => {
  beforeEach(() => {
    getPlayerProfileFnMock.mockReset();
    updatePlayerProfileFnMock.mockReset();
    getPlayerProfileFnMock.mockResolvedValue(SAMPLE_PROFILE);
    updatePlayerProfileFnMock.mockImplementation(async (input: { data: PlayerProfileInput }) => ({
      ...SAMPLE_PROFILE,
      ...input.data,
      userId: SAMPLE_PROFILE.userId,
    }));
  });

  afterEach(() => {
    Object.defineProperty(window, "innerWidth", {
      configurable: true,
      writable: true,
      value: initialWidth,
    });
    Object.defineProperty(window, "innerHeight", {
      configurable: true,
      writable: true,
      value: initialHeight,
    });
  });

  it("validates ratings and radius, edits travel preferences and visibility, and saves them", async () => {
    const user = userEvent.setup();
    const { invalidateSpy } = renderProfile();

    const displayName = await screen.findByLabelText<HTMLInputElement>("Display name");
    expect(displayName.value).toBe("Avery Stone");
    expect(screen.getByLabelText<HTMLInputElement>("Travel radius (miles)").value).toBe("25");
    expect(screen.getByLabelText<HTMLInputElement>("Timezone").value).toBe("America/Los_Angeles");
    expect(
      screen
        .getByRole("checkbox", { name: "Show my profile in player search" })
        .getAttribute("aria-checked"),
    ).toBe("false");

    const ntrp = screen.getByLabelText<HTMLInputElement>("NTRP rating (self-reported)");
    await user.clear(ntrp);
    await user.type(ntrp, "9");
    const radius = screen.getByLabelText<HTMLInputElement>("Travel radius (miles)");
    await user.clear(radius);
    await user.type(radius, "-5");
    await user.click(screen.getByRole("button", { name: "Save profile" }));

    expect((await screen.findByText("NTRP must be between 1.0 and 7.0.")).isConnected).toBe(true);
    expect(screen.getByText("Travel radius cannot be negative.").isConnected).toBe(true);
    expect(updatePlayerProfileFnMock).not.toHaveBeenCalled();

    await user.clear(ntrp);
    await user.type(ntrp, "4.5");
    await user.clear(radius);
    await user.type(radius, "40");
    await user.clear(displayName);
    await user.type(displayName, "Avery S.");
    const location = screen.getByLabelText<HTMLInputElement>("General location");
    await user.clear(location);
    await user.type(location, "Beaverton, OR");
    const availability = screen.getByLabelText<HTMLTextAreaElement>(
      "Recurring weekly availability",
    );
    await user.clear(availability);
    await user.type(availability, "Weekends");

    await user.click(screen.getByRole("checkbox", { name: "Doubles" }));
    await user.click(screen.getByRole("checkbox", { name: "Available as a substitute" }));
    await user.click(screen.getByRole("checkbox", { name: "Show my profile in player search" }));
    await user.click(screen.getByRole("checkbox", { name: "Pause recruitment invitations" }));
    await user.click(screen.getByRole("checkbox", { name: "Temporarily unavailable" }));
    await user.click(screen.getByRole("checkbox", { name: "In-app alerts" }));
    await user.click(screen.getByRole("button", { name: "Save profile" }));

    await waitFor(() => {
      expect(updatePlayerProfileFnMock).toHaveBeenCalledWith({
        data: {
          displayName: "Avery S.",
          photo: null,
          location: "Beaverton, OR",
          radius: 40,
          timezone: "America/Los_Angeles",
          availability: "Weekends",
          preferences: ["singles", "competitive", "doubles"],
          ntrp: 4.5,
          utr: 6.25,
          regular: true,
          sub: true,
          discoverable: true,
          paused: true,
          unavailable: true,
          notify: false,
        },
      });
    });
    expect(
      (await screen.findByText("Profile saved. Discovery and invitation changes are live."))
        .isConnected,
    ).toBe(true);
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["community"] });

    updatePlayerProfileFnMock.mockRejectedValueOnce(
      new AppError("VALIDATION", "Enter NTRP in 0.5 steps (for example 4.0).", "ntrp"),
    );
    await user.click(screen.getByRole("button", { name: "Save profile" }));
    expect(
      (await screen.findByText("Enter NTRP in 0.5 steps (for example 4.0).")).isConnected,
    ).toBe(true);
  });

  it("handles local photo selection, rejects non-raster files and removes photos on a mobile viewport", async () => {
    Object.defineProperty(window, "innerWidth", {
      configurable: true,
      writable: true,
      value: 390,
    });
    Object.defineProperty(window, "innerHeight", {
      configurable: true,
      writable: true,
      value: 844,
    });
    const user = userEvent.setup({ applyAccept: false });
    renderProfile();

    await screen.findByLabelText("Display name");
    const fileInput = screen.getByLabelText<HTMLInputElement>("Upload profile photo");

    await user.upload(fileInput, new File(["not an image"], "notes.txt", { type: "text/plain" }));
    expect((await screen.findByText("Choose a PNG, JPEG or WebP image.")).isConnected).toBe(true);
    expect(updatePlayerProfileFnMock).not.toHaveBeenCalled();

    const pngBytes = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    await user.upload(fileInput, new File([pngBytes], "avatar.png", { type: "image/png" }));
    const preview = await screen.findByAltText<HTMLImageElement>("Profile photo preview");
    expect(preview.src).toBe("data:image/png;base64,iVBORw0KGgo=");

    await user.click(screen.getByRole("button", { name: "Save profile" }));
    await waitFor(() => {
      expect(updatePlayerProfileFnMock).toHaveBeenCalledWith({
        data: expect.objectContaining({
          photo: expect.stringMatching(/^data:image\/png;base64,/),
        }),
      });
    });
    await screen.findByText("Profile saved. Discovery and invitation changes are live.");

    await user.click(screen.getByRole("button", { name: "Remove photo" }));
    expect(screen.queryByAltText("Profile photo preview")).toBeNull();

    await user.click(screen.getByRole("button", { name: "Save profile" }));
    await waitFor(() => {
      expect(updatePlayerProfileFnMock).toHaveBeenLastCalledWith({
        data: expect.objectContaining({ photo: null }),
      });
    });
  });
});
