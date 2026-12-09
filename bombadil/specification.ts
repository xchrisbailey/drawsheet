import type { ActionGenerator, Formula } from "@antithesishq/bombadil";
import { actions, always, extract, weighted } from "@antithesishq/bombadil";
import type { ActionTemplate, State } from "@antithesishq/bombadil/browser";
import { registerCustomAction } from "@antithesishq/bombadil/browser";
import {
  back,
  clicks,
  forward,
  inputs,
  scroll,
} from "@antithesishq/bombadil/browser/defaults/actions";
import {
  noUncaughtExceptions,
  noUnhandledPromiseRejections,
} from "@antithesishq/bombadil/browser/defaults/properties";

export { noUncaughtExceptions, noUnhandledPromiseRejections };

const SEED_ORGANIZER_EMAIL = "fuzz-organizer@example.com";
const SEED_ORGANIZER_PASSWORD = "drawsheet-fuzz-password";

const readyState = extract((state: State) => state.document.readyState);

const horizontalOverflowPx = extract((state: State) => {
  const docEl = state.document.documentElement;
  if (!docEl) {
    return 0;
  }
  return Math.max(0, docEl.scrollWidth - docEl.clientWidth);
});

const hasNonEmptyBody = extract(
  (state: State) => (state.document.body?.innerText ?? "").trim().length > 0,
);

const showsUnhandledErrorScreen = extract((state: State) => {
  const text = state.document.body?.innerText ?? "";
  return (
    text.includes("Internal Server Error") ||
    text.includes("An unhandled error occurred") ||
    text.includes("Something went wrong!")
  );
});

const hasBrokenNumericText = extract((state: State) => {
  const text = state.document.body?.innerText ?? "";
  return /\bNaN\b/.test(text);
});

const hasExternalKatagamiLink = extract((state: State) => {
  const links = state.document.querySelectorAll('link[rel="stylesheet"]');
  for (const link of links) {
    const href = link.getAttribute("href") ?? "";
    if (href.includes("katagami.kevinliu.studio")) {
      return true;
    }
  }
  return false;
});

const onSignInPage = extract((state: State) =>
  state.navigationHistory.current.url.includes("/sign-in"),
);

const hasEmptyFocusedNumberInput = extract((state: State) => {
  const active = state.document.activeElement;
  if (!active || active.tagName !== "INPUT") {
    return false;
  }
  if (active.getAttribute("type") !== "number") {
    return false;
  }
  return "value" in active && active.value === "";
});

function setControlledInputValue(input: HTMLInputElement, nextValue: string): void {
  const descriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
  descriptor?.set?.call(input, nextValue);
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("change", { bubbles: true }));
}

const performSignIn = registerCustomAction(
  "signInSeededOrganizer",
  async (document, _window, email: string, password: string) => {
    const emailInput = document.querySelector<HTMLInputElement>('input[type="email"]');
    const passwordInput = document.querySelector<HTMLInputElement>('input[type="password"]');
    const submitButton = document.querySelector<HTMLButtonElement>('button[type="submit"]');
    if (!emailInput || !passwordInput || !submitButton) {
      return;
    }

    setControlledInputValue(emailInput, email);
    setControlledInputValue(passwordInput, password);
    submitButton.click();
  },
);

export const noHorizontalOverflow: Formula = always(() => horizontalOverflowPx.current <= 1);

export const noBlankScreen: Formula = always(
  () => readyState.current !== "complete" || hasNonEmptyBody.current,
);

export const noUnhandledErrorScreen: Formula = always(() => !showsUnhandledErrorScreen.current);

export const noBrokenTemplateValues: Formula = always(() => !hasBrokenNumericText.current);

export const noExternalKatagamiFont: Formula = always(() => !hasExternalKatagamiLink.current);

export const signInOrganizerAction: ActionGenerator<ActionTemplate> = actions(() => [
  performSignIn(SEED_ORGANIZER_EMAIL, SEED_ORGANIZER_PASSWORD),
]).when(onSignInPage);

export const realisticTennisScoreInputs: ActionGenerator<ActionTemplate> = actions(() => [
  { TypeText: { text: { Regexp: "[0-7]" } } },
]).when(hasEmptyFocusedNumberInput);

export const drawsheetActions: ActionGenerator<ActionTemplate> = weighted([
  [6, clicks],
  [3, inputs],
  [2, scroll],
  [1, back],
  [1, forward],
]);
