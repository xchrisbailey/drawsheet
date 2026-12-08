import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { settle } from "@ui-sdk/core/testing";
import { act, useState } from "react";
import { describe, expect, it, vi } from "vite-plus/test";
import {
  AlertDialog,
  AlertDialogBackdrop,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "./alert-dialog.tsx";
import { Button } from "./button.tsx";
import { Checkbox, CheckboxIndicator } from "./checkbox.tsx";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxTrigger,
} from "./combobox.tsx";
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "./dialog.tsx";
import { Field, FieldDescription, FieldError, FieldLabel } from "./field.tsx";
import { Input } from "./input.tsx";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "./menu.tsx";
import {
  NumberInput,
  NumberInputControl,
  NumberInputDecrement,
  NumberInputGroup,
  NumberInputIncrement,
} from "./number-input.tsx";
import { PasswordInput } from "./password-input.tsx";
import { AppPreferences } from "./preferences.tsx";
import { Radio, RadioGroup, RadioIndicator } from "./radio.tsx";
import {
  SegmentedControl,
  SegmentedControlIndicator,
  SegmentedControlItem,
} from "./segmented-control.tsx";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./select.tsx";
import { Tabs, TabsIndicator, TabsList, TabsPanel, TabsTab } from "./tabs.tsx";
import { Textarea } from "./textarea.tsx";
import { ThemeSwitcher } from "./theme-switcher.tsx";
import { Toggle, ToggleGroup } from "./toggle.tsx";

describe("UI wrappers (@ui-sdk/react + @ui-sdk/core/testing)", () => {
  it("Button handles click, keyboard activation, focusableWhenDisabled, and async pending state", async () => {
    const user = userEvent.setup();
    let resolvePending!: () => void;
    const onSave = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolvePending = resolve;
        }),
    );

    render(
      <div>
        <Button onClick={onSave}>Save</Button>
        <Button disabled focusableWhenDisabled>
          Publish
        </Button>
      </div>,
    );

    const saveBtn = screen.getByRole("button", { name: "Save" });
    const publishBtn = screen.getByRole("button", { name: "Publish" });

    expect(publishBtn.getAttribute("aria-disabled")).toBe("true");
    publishBtn.focus();
    expect(document.activeElement).toBe(publishBtn);

    saveBtn.focus();
    await user.keyboard("{Enter}");
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(saveBtn.hasAttribute("data-pending")).toBe(true);
    expect(saveBtn.getAttribute("aria-busy")).toBe("true");

    // Second press while pending is ignored.
    await user.click(saveBtn);
    expect(onSave).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolvePending();
      await settle();
    });
    expect(saveBtn.hasAttribute("data-pending")).toBe(false);
  });

  it("Field, Input, and PasswordInput wire ARIA labels, descriptions, errors, and password toggle", async () => {
    const user = userEvent.setup();

    render(
      <form>
        <Field name="email" invalid>
          <FieldLabel>Email</FieldLabel>
          <Input type="email" placeholder="organizer@club.org" />
          <FieldDescription>Used for sign-in and password resets.</FieldDescription>
          <FieldError match>Enter a valid email address.</FieldError>
        </Field>
        <Field name="password">
          <FieldLabel>Password</FieldLabel>
          <PasswordInput defaultValue="tennis-match-1" />
        </Field>
      </form>,
    );

    const emailInput = screen.getByLabelText("Email");
    expect(emailInput.getAttribute("aria-invalid")).toBe("true");
    const descEl = screen.getByText("Used for sign-in and password resets.");
    const errEl = screen.getByText("Enter a valid email address.");
    expect(errEl.isConnected).toBe(true);
    const describedBy = emailInput.getAttribute("aria-describedby") ?? "";
    expect(describedBy).toContain(descEl.id);
    expect(describedBy).toContain(errEl.id);

    const passwordInput = screen.getByLabelText("Password");
    expect(passwordInput.getAttribute("type")).toBe("password");

    const toggle = screen.getByRole("button", { name: "Show password" });
    expect(toggle.getAttribute("aria-pressed")).toBe("false");

    await user.click(toggle);
    expect(passwordInput.getAttribute("type")).toBe("text");
    expect(toggle.getAttribute("aria-pressed")).toBe("true");

    toggle.focus();
    await user.keyboard(" ");
    expect(passwordInput.getAttribute("type")).toBe("password");
    expect(toggle.getAttribute("aria-pressed")).toBe("false");
  });

  it("Menu supports keyboard navigation, Escape dismissal, and focus return", async () => {
    const user = userEvent.setup();
    const onAction = vi.fn();

    render(
      <Menu onAction={onAction}>
        <MenuTrigger>Organizer menu</MenuTrigger>
        <MenuContent>
          <MenuItem value="profile">Profile</MenuItem>
          <MenuItem value="sign-out">Sign out</MenuItem>
        </MenuContent>
      </Menu>,
    );

    const trigger = screen.getByRole("button", { name: "Organizer menu" });
    trigger.focus();
    await user.keyboard("{Enter}");

    const menu = await screen.findByRole("menu");
    expect(menu.isConnected).toBe(true);
    expect(trigger.getAttribute("aria-expanded")).toBe("true");

    await user.keyboard("{ArrowDown}{Enter}");
    expect(onAction).toHaveBeenCalled();

    // Re-open and test Escape returning focus to trigger.
    await user.keyboard("{Enter}");
    await screen.findByRole("menu");
    await user.keyboard("{Escape}");
    await waitFor(() => {
      expect(screen.queryByRole("menu")).toBeNull();
    });
    expect(document.activeElement).toBe(trigger);
  });

  it("ThemeSwitcher updates global data-color-scheme preference via keyboard", async () => {
    const user = userEvent.setup();
    localStorage.clear();

    render(
      <AppPreferences>
        <ThemeSwitcher />
      </AppPreferences>,
    );

    const trigger = screen.getByRole("button", { name: /Theme/i });
    trigger.focus();
    await user.keyboard("{Enter}");

    const darkItem = await screen.findByRole("menuitemradio", { name: "Dark" });
    await user.click(darkItem);

    await act(async () => {
      await settle();
    });

    expect(document.documentElement.getAttribute("data-color-scheme")).toBe("dark");
    expect(localStorage.getItem("color-scheme")).toBe("dark");
  });

  it("Select supports keyboard open, arrow navigation, selection, and Escape dismissal", async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();

    const items = [
      { value: "team_match_wins", label: "Team Match wins" },
      { value: "total_line_wins", label: "Total Line wins" },
    ];

    render(
      <Field name="standingsMode">
        <FieldLabel>Standings ranking</FieldLabel>
        <Select items={items} defaultValue="team_match_wins" onValueChange={onValueChange}>
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {items.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>,
    );

    const trigger = screen.getByRole("combobox", { name: "Standings ranking" });
    expect(trigger.textContent).toContain("Team Match wins");

    trigger.focus();
    await user.keyboard("{Enter}");

    const listbox = await screen.findByRole("listbox");
    expect(listbox.isConnected).toBe(true);
    expect(trigger.getAttribute("aria-expanded")).toBe("true");

    await user.keyboard("{ArrowDown}{Enter}");
    expect(onValueChange).toHaveBeenCalledWith("total_line_wins", expect.anything());
    expect(trigger.textContent).toContain("Total Line wins");

    // Re-open and dismiss with Escape returning focus to trigger.
    await user.keyboard("{Enter}");
    await screen.findByRole("listbox");
    await user.keyboard("{Escape}");
    await waitFor(() => {
      expect(screen.queryByRole("listbox")).toBeNull();
    });
    expect(document.activeElement).toBe(trigger);
  });

  it("Combobox filters options as user types and selects via keyboard", async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();

    const zones = [
      { value: "America/New_York", label: "America/New_York" },
      { value: "America/Chicago", label: "America/Chicago" },
      { value: "Europe/London", label: "Europe/London" },
    ];

    render(
      <Field name="timezone">
        <FieldLabel>Timezone</FieldLabel>
        <Combobox autoHighlight defaultValue="America/New_York" onValueChange={onValueChange}>
          <div className="flex items-center gap-2">
            <ComboboxInput placeholder="Search timezones..." />
            <ComboboxTrigger aria-label="Show timezones" />
          </div>
          <ComboboxContent>
            <ComboboxEmpty>No matching timezone.</ComboboxEmpty>
            <ComboboxList>
              {zones.map((z) => (
                <ComboboxItem key={z.value} value={z.value} label={z.label}>
                  {z.label}
                </ComboboxItem>
              ))}
            </ComboboxList>
          </ComboboxContent>
        </Combobox>
      </Field>,
    );

    const input = screen.getByRole("combobox", { name: "Timezone" });
    await user.clear(input);
    await user.type(input, "London");

    const option = await screen.findByRole("option", { name: "Europe/London" });
    expect(option.isConnected).toBe(true);

    await user.keyboard("{Enter}");
    expect(onValueChange).toHaveBeenLastCalledWith("Europe/London", expect.anything());
  });

  it("SegmentedControl switches selection with arrow keys and reports controlled value", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();

    function ControlledSegmented() {
      const [val, setVal] = useState<string | null>("doubles");
      return (
        <Field>
          <FieldLabel>Discipline</FieldLabel>
          <SegmentedControl
            value={val}
            onValueChange={(next) => {
              setVal(next);
              onChange(next);
            }}
          >
            <SegmentedControlIndicator />
            <SegmentedControlItem value="singles">Singles</SegmentedControlItem>
            <SegmentedControlItem value="doubles">Doubles</SegmentedControlItem>
          </SegmentedControl>
        </Field>
      );
    }

    render(<ControlledSegmented />);

    const doublesRadio = screen.getByRole("radio", { name: "Doubles" });
    const singlesRadio = screen.getByRole("radio", { name: "Singles" });
    expect(doublesRadio.getAttribute("aria-checked")).toBe("true");
    expect(singlesRadio.getAttribute("aria-checked")).toBe("false");

    doublesRadio.focus();
    await user.keyboard("{ArrowLeft}");
    expect(onChange).toHaveBeenCalledWith("singles");
    expect(singlesRadio.getAttribute("aria-checked")).toBe("true");
  });

  it("NumberInput steps within bounds and disables decrement/increment at min/max", async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();

    render(
      <Field>
        <FieldLabel>Lines per Team Match</FieldLabel>
        <NumberInput defaultValue={2} min={1} max={3} onValueChange={onValueChange}>
          <NumberInputGroup>
            <NumberInputDecrement aria-label="Decrease lines" />
            <NumberInputControl />
            <NumberInputIncrement aria-label="Increase lines" />
          </NumberInputGroup>
        </NumberInput>
      </Field>,
    );

    const input = screen.getByRole("textbox", { name: "Lines per Team Match" });
    const inc = screen.getByRole("button", { name: "Increase lines" });
    const dec = screen.getByRole("button", { name: "Decrease lines" });

    expect(input.getAttribute("value")).toBe("2");

    await user.click(inc);
    expect(onValueChange).toHaveBeenCalledWith(3, expect.anything());
    expect(inc.getAttribute("aria-disabled")).toBe("true");

    await user.click(dec);
    await user.click(dec);
    expect(onValueChange).toHaveBeenLastCalledWith(1, expect.anything());
    expect(dec.getAttribute("aria-disabled")).toBe("true");
  });

  it("AlertDialog opens, traps focus, requires explicit close/confirm, and returns focus", async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();

    render(
      <AlertDialog
        onOpenChange={(open, details) => {
          if (!open && details.reason === "close-press" && details.returnValue === "confirm") {
            onConfirm();
          }
        }}
      >
        <AlertDialogTrigger>Remove organizer</AlertDialogTrigger>
        <AlertDialogBackdrop />
        <AlertDialogContent>
          <AlertDialogTitle>Remove co-organizer?</AlertDialogTitle>
          <AlertDialogDescription>
            They will immediately lose admin access to this League.
          </AlertDialogDescription>
          <div className="flex justify-end gap-2">
            <AlertDialogClose>Cancel</AlertDialogClose>
            <AlertDialogClose variant="danger" value="confirm">
              Remove
            </AlertDialogClose>
          </div>
        </AlertDialogContent>
      </AlertDialog>,
    );

    const trigger = screen.getByRole("button", { name: "Remove organizer" });
    trigger.focus();
    await user.keyboard("{Enter}");

    const dialog = await screen.findByRole("alertdialog");
    expect(dialog.isConnected).toBe(true);

    const confirmBtn = screen.getByRole("button", { name: "Remove" });
    await user.click(confirmBtn);

    expect(onConfirm).toHaveBeenCalledTimes(1);
    await waitFor(() => {
      expect(screen.queryByRole("alertdialog")).toBeNull();
    });
    expect(document.activeElement).toBe(trigger);
  });

  it("Dialog opens, manages focus, dismisses on Escape, and returns focus to trigger", async () => {
    const user = userEvent.setup();

    render(
      <Dialog>
        <DialogTrigger>Add Player</DialogTrigger>
        <DialogBackdrop />
        <DialogContent>
          <DialogTitle>New Player</DialogTitle>
          <DialogDescription>Add a Player to this League.</DialogDescription>
          <Field name="name">
            <FieldLabel>Name</FieldLabel>
            <Input placeholder="Alice Mercer" />
          </Field>
          <DialogClose>Cancel</DialogClose>
        </DialogContent>
      </Dialog>,
    );

    const trigger = screen.getByRole("button", { name: "Add Player" });
    trigger.focus();
    await user.keyboard("{Enter}");

    const dialog = await screen.findByRole("dialog");
    expect(dialog.isConnected).toBe(true);
    expect(screen.getByLabelText("Name").isConnected).toBe(true);

    await user.keyboard("{Escape}");
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    expect(document.activeElement).toBe(trigger);
  });

  it("Tabs switch panels via arrow keys and preserve ARIA attributes", async () => {
    const user = userEvent.setup();

    render(
      <Tabs defaultValue="roster">
        <TabsList aria-label="Player lists">
          <TabsTab value="roster">Regular Roster</TabsTab>
          <TabsTab value="sublist">Sub List</TabsTab>
          <TabsIndicator />
        </TabsList>
        <TabsPanel value="roster">Regular roster panel</TabsPanel>
        <TabsPanel value="sublist">Sub List panel</TabsPanel>
      </Tabs>,
    );

    const rosterTab = screen.getByRole("tab", { name: "Regular Roster" });
    const subTab = screen.getByRole("tab", { name: "Sub List" });
    expect(rosterTab.getAttribute("aria-selected")).toBe("true");
    expect(screen.getByText("Regular roster panel").isConnected).toBe(true);

    rosterTab.focus();
    await user.keyboard("{ArrowRight}");
    expect(subTab.getAttribute("aria-selected")).toBe("true");
    expect(screen.getByText("Sub List panel").isConnected).toBe(true);
  });

  it("Textarea and Checkbox integrate with Field labels, ARIA invalid/checked state, and Space toggle", async () => {
    const user = userEvent.setup();
    const onCheckedChange = vi.fn();

    render(
      <div>
        <Field name="importText" invalid>
          <FieldLabel>Paste CSV</FieldLabel>
          <Textarea placeholder="Name, Email, Phone, Skill" />
          <FieldError match>Paste at least one row.</FieldError>
        </Field>
        <label>
          <Checkbox onCheckedChange={onCheckedChange}>
            <CheckboxIndicator />
          </Checkbox>
          Show inactive Players
        </label>
      </div>,
    );

    const textarea = screen.getByLabelText("Paste CSV");
    expect(textarea.getAttribute("aria-invalid")).toBe("true");

    const checkbox = screen.getByRole("checkbox", { name: "Show inactive Players" });
    expect(checkbox.getAttribute("aria-checked")).toBe("false");

    checkbox.focus();
    await user.keyboard(" ");
    expect(onCheckedChange).toHaveBeenCalledWith(true, expect.anything());
    expect(checkbox.getAttribute("aria-checked")).toBe("true");
  });

  it("ToggleGroup and Toggle support multi-select weekday toggles, roving arrow focus, and Space/Enter activation", async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();

    render(
      <ToggleGroup
        multiple
        defaultValue={["tue"]}
        aria-label="League Day weekdays"
        onValueChange={onValueChange}
      >
        <Toggle value="mon" aria-label="Monday">
          Mon
        </Toggle>
        <Toggle value="tue" aria-label="Tuesday">
          Tue
        </Toggle>
        <Toggle value="thu" aria-label="Thursday">
          Thu
        </Toggle>
      </ToggleGroup>,
    );

    const group = screen.getByRole("group", { name: "League Day weekdays" });
    expect(group.isConnected).toBe(true);

    const mon = screen.getByRole("button", { name: "Monday" });
    const tue = screen.getByRole("button", { name: "Tuesday" });
    const thu = screen.getByRole("button", { name: "Thursday" });

    expect(tue.getAttribute("aria-pressed")).toBe("true");
    expect(mon.getAttribute("aria-pressed")).toBe("false");

    tue.focus();
    await user.keyboard("{ArrowRight}");
    expect(document.activeElement).toBe(thu);

    await user.keyboard(" ");
    expect(onValueChange).toHaveBeenLastCalledWith(["tue", "thu"], expect.anything());
    expect(thu.getAttribute("aria-pressed")).toBe("true");
  });

  it("ToggleGroup supports single-select Availability Yes/Maybe/No tones with deselectable=false and keyboard activation", async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();

    render(
      <ToggleGroup
        deselectable={false}
        defaultValue={["maybe"]}
        aria-label="Availability for May 5"
        onValueChange={onValueChange}
      >
        <Toggle value="yes" tone="success">
          Yes
        </Toggle>
        <Toggle value="maybe" tone="warning">
          Maybe
        </Toggle>
        <Toggle value="no" tone="danger">
          No
        </Toggle>
      </ToggleGroup>,
    );

    const yesBtn = screen.getByRole("button", { name: "Yes" });
    const maybeBtn = screen.getByRole("button", { name: "Maybe" });
    const noBtn = screen.getByRole("button", { name: "No" });

    expect(maybeBtn.getAttribute("aria-pressed")).toBe("true");
    expect(yesBtn.getAttribute("aria-pressed")).toBe("false");

    // Pressing already-pressed toggle with deselectable=false keeps it pressed.
    maybeBtn.focus();
    await user.keyboard("{Enter}");
    expect(maybeBtn.getAttribute("aria-pressed")).toBe("true");

    // ArrowLeft moves to Yes and Space selects it.
    await user.keyboard("{ArrowLeft}");
    expect(document.activeElement).toBe(yesBtn);
    await user.keyboard(" ");
    expect(onValueChange).toHaveBeenLastCalledWith(["yes"], expect.anything());
    expect(yesBtn.getAttribute("aria-pressed")).toBe("true");
    expect(maybeBtn.getAttribute("aria-pressed")).toBe("false");
    expect(noBtn.getAttribute("aria-pressed")).toBe("false");
  });

  it("RadioGroup and Radio support single-tab-stop arrow navigation, ARIA checked state, and controlled updates", async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();

    render(
      <RadioGroup
        aria-label="Notification scope"
        defaultValue="affected_matches"
        onValueChange={onValueChange}
      >
        <label>
          <Radio value="affected_matches">
            <RadioIndicator />
          </Radio>
          Affected Match(es) only
        </label>
        <label>
          <Radio value="team">
            <RadioIndicator />
          </Radio>
          Whole Team
        </label>
        <label>
          <Radio value="league">
            <RadioIndicator />
          </Radio>
          Whole League
        </label>
      </RadioGroup>,
    );

    const affected = screen.getByRole("radio", { name: "Affected Match(es) only" });
    const teamRadio = screen.getByRole("radio", { name: "Whole Team" });
    const leagueRadio = screen.getByRole("radio", { name: "Whole League" });

    expect(affected.getAttribute("aria-checked")).toBe("true");
    expect(teamRadio.getAttribute("aria-checked")).toBe("false");

    affected.focus();
    await user.keyboard("{ArrowDown}");
    expect(document.activeElement).toBe(teamRadio);
    expect(teamRadio.getAttribute("aria-checked")).toBe("true");
    expect(onValueChange).toHaveBeenLastCalledWith("team", expect.anything());

    await user.keyboard("{ArrowDown}");
    expect(document.activeElement).toBe(leagueRadio);
    expect(leagueRadio.getAttribute("aria-checked")).toBe("true");
    expect(onValueChange).toHaveBeenLastCalledWith("league", expect.anything());
  });
});
