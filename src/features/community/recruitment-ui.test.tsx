import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { AppError } from "#/server/errors.ts";
import {
  RecruitmentSettingsEditor,
  SeasonRecruitmentPanel,
} from "./components/recruitment-panel.tsx";
import { recruitmentKeys } from "./recruitment.queries.ts";
import type { RecruitmentSettings } from "./recruitment.server.ts";

const { closeRecruitmentFnMock, getRecruitmentSettingsFnMock, updateRecruitmentSettingsFnMock } =
  vi.hoisted(() => ({
    getRecruitmentSettingsFnMock: vi.fn(),
    updateRecruitmentSettingsFnMock: vi.fn(),
    closeRecruitmentFnMock: vi.fn(),
  }));

vi.mock("#/features/community/recruitment.functions.ts", () => ({
  getRecruitmentSettingsFn: getRecruitmentSettingsFnMock,
  updateRecruitmentSettingsFn: updateRecruitmentSettingsFnMock,
  closeRecruitmentFn: closeRecruitmentFnMock,
  getRecruitmentListingFn: vi.fn(),
}));

const SAMPLE_SETTINGS: RecruitmentSettings = {
  seasonId: "season-1",
  leagueId: "league-1",
  leagueName: "Thursday Night Doubles",
  seasonName: "Spring 2026",
  format: "team",
  discipline: "doubles",
  listed: true,
  location: "Oakridge Tennis Center",
  schedule: "Tuesdays 6:30–8:30 PM",
  level: "3.5–4.5 NTRP",
  capacity: 6,
  subOpen: true,
  entry: "instant",
  rosterCount: 2,
  remaining: 4,
  fee: {
    kind: "season",
    amountCents: 12_000,
    subPerPlayCents: 1500,
    paymentNote: "Venmo @organizer",
  },
  isConfigured: true,
};

const SAMPLE_DETAIL = {
  league: {
    id: "league-1",
    discipline: "doubles" as const,
    format: "team" as const,
  },
  season: {
    id: "season-1",
    name: "Spring 2026",
  },
};

describe("recruitment UI (@ui-sdk/react)", () => {
  beforeEach(() => {
    getRecruitmentSettingsFnMock.mockReset();
    updateRecruitmentSettingsFnMock.mockReset();
    closeRecruitmentFnMock.mockReset();
  });

  it("validates capacity and submits listing details and entry mode from the settings editor", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn(async () => {});

    render(
      <RecruitmentSettingsEditor
        settings={SAMPLE_SETTINGS}
        onSubmit={onSubmit}
        onCancel={() => {}}
      />,
    );

    expect(screen.getByLabelText<HTMLInputElement>("Location").value).toBe(
      "Oakridge Tennis Center",
    );
    expect(screen.getByLabelText<HTMLTextAreaElement>("Schedule").value).toBe(
      "Tuesdays 6:30–8:30 PM",
    );
    expect(screen.getByLabelText<HTMLInputElement>("Rating expectations").value).toBe(
      "3.5–4.5 NTRP",
    );

    const capacityInput = screen.getByLabelText<HTMLInputElement>("Regular roster capacity");
    await user.clear(capacityInput);
    await user.type(capacityInput, "1");
    await user.click(screen.getByRole("button", { name: "Save recruitment" }));

    expect(
      screen.getByText("Capacity cannot be less than the 2 Players already on the regular roster.")
        .isConnected,
    ).toBe(true);
    expect(onSubmit).not.toHaveBeenCalled();

    await user.clear(capacityInput);
    await user.type(capacityInput, "10");
    await user.click(screen.getByRole("radio", { name: "Approval required" }));
    await user.click(screen.getByRole("checkbox", { name: "Open Sub List to new Subs" }));
    await user.click(screen.getByRole("button", { name: "Save recruitment" }));

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith({
        listed: true,
        location: "Oakridge Tennis Center",
        schedule: "Tuesdays 6:30–8:30 PM",
        level: "3.5–4.5 NTRP",
        capacity: 10,
        subOpen: false,
        entry: "approval",
      });
    });

    onSubmit.mockRejectedValueOnce(new AppError("VALIDATION", "Location is required.", "location"));
    await user.click(screen.getByRole("button", { name: "Save recruitment" }));
    expect((await screen.findByText("Location is required.")).isConnected).toBe(true);
  });

  it("shows the published listing summary and closes recruitment without touching memberships", async () => {
    const user = userEvent.setup();
    getRecruitmentSettingsFnMock.mockResolvedValue({ ...SAMPLE_SETTINGS, listed: false });
    closeRecruitmentFnMock.mockResolvedValue({ ...SAMPLE_SETTINGS, listed: false });

    expect(recruitmentKeys.all).toEqual(["community", "recruitment"]);
    expect(recruitmentKeys.settings("league-1", "season-1")).toEqual([
      "community",
      "recruitment",
      "settings",
      "league-1",
      "season-1",
    ]);

    const queryClient = new QueryClient({
      defaultOptions: { queries: { staleTime: Infinity, retry: false } },
    });
    queryClient.setQueryData(recruitmentKeys.settings("league-1", "season-1"), SAMPLE_SETTINGS);

    render(
      <QueryClientProvider client={queryClient}>
        <SeasonRecruitmentPanel detail={SAMPLE_DETAIL} />
      </QueryClientProvider>,
    );

    expect(screen.getByText("Listed publicly").isConnected).toBe(true);
    expect(screen.getByText("Oakridge Tennis Center").isConnected).toBe(true);
    expect(screen.getByText("Instant entry").isConnected).toBe(true);
    expect(screen.getByText(/2 of 6 filled · 4 remaining/).isConnected).toBe(true);
    expect(screen.getByText("$120 per Season").isConnected).toBe(true);
    expect(screen.getByText("$15 per League Day for Subs").isConnected).toBe(true);

    await user.click(screen.getByRole("button", { name: "Close recruitment" }));
    await waitFor(() => {
      expect(closeRecruitmentFnMock).toHaveBeenCalledWith({
        data: { leagueId: "league-1", seasonId: "season-1" },
      });
    });
    expect(
      (await screen.findByText("Recruitment closed. Existing Teams and memberships are unchanged."))
        .isConnected,
    ).toBe(true);
    await waitFor(() => {
      expect(screen.getByText("Unlisted").isConnected).toBe(true);
    });

    await user.click(screen.getByRole("button", { name: "Configure recruitment" }));
    const dialog = await screen.findByRole("dialog");
    expect(dialog.isConnected).toBe(true);
    expect(screen.getByLabelText<HTMLInputElement>("Location").value).toBe(
      "Oakridge Tennis Center",
    );
  });
});
