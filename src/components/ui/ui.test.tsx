import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { settle } from "@ui-sdk/core/testing";
import { act } from "react";
import { describe, expect, it, vi } from "vite-plus/test";
import { Button } from "./button.tsx";
import { Field, FieldDescription, FieldError, FieldLabel } from "./field.tsx";
import { Input } from "./input.tsx";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "./menu.tsx";
import { PasswordInput } from "./password-input.tsx";
import { AppPreferences } from "./preferences.tsx";
import { ThemeSwitcher } from "./theme-switcher.tsx";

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
});
