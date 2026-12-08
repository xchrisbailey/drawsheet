# Project rules (Bedrock)

Chris's rules for coding agents (Claude Code, Codex, OpenCode) on every project. This file is the core: Part A applies to all projects, and Part B is Bedrock's design system for anything with a UI. Platform rules live beside it and are added only where they apply.

| Platform file | For                                                              |
| ------------- | ---------------------------------------------------------------- |
| `swift.md`    | Swift and SwiftUI apps (iOS, iPadOS, macOS, watchOS, visionOS)   |
| `web.md`      | Web apps and sites (Rat Stack, Vite+, Electron). Add `js.md` too |
| `expo.md`     | Expo and React Native apps. Add `js.md` too                      |
| `js.md`       | Any JavaScript or TypeScript: tooling and, for UI, motion skills |

**Setup:** a project's `AGENTS.md` is this file up to `## Project`, then each platform file that applies, in the table's order, then the project's own `## Project` section. In `CLAUDE.md`, add the line `@AGENTS.md`. Where the project section conflicts with these rules, the project section wins.

These rules override defaults or habits you bring. If a rule blocks the task, stop and ask; don't work around it.

# Part A: General

## A1. Dependencies

- Install with the project's package manager (look at the lockfile). Don't switch package managers.
- If a release-age, security or other install policy blocks a package, stop and ask. Don't change the policy.
- Use the docs that ship with the installed version (`node_modules/<pkg>/docs`, skills, `llms.txt`) over memory.

## A2. Workflow: Matt Pocock's skills

Matt Pocock's skills (https://github.com/mattpocock/skills) are the default way work moves from idea to shipped code.

**Install** (once per agent, one method each; installing twice duplicates every skill):

- Claude Code: `claude plugin install mattpocock-skills@claude-plugins-official`
- Codex: `codex plugin marketplace add mattpocock/skills`, then `codex plugin add mattpocock-skills@mattpocock`
- OpenCode and others: `npx skills@latest add mattpocock/skills -a opencode`, including `setup-matt-pocock-skills`

**Per repo, once:** run `/setup-matt-pocock-skills` before the other skills. It asks which issue tracker to use, the triage labels, and where docs go. Ask Chris; don't choose for him.

**The flow** for any feature or non-trivial change:

1. `grill-with-docs`: stress-test the idea and update the domain docs (glossary, ADRs).
2. `to-spec`: turn the conversation into a spec on the tracker.
3. `to-tickets`: break the spec into tracer-bullet tickets with blocking edges.
4. `implement-spec`: build the spec ticket by ticket, ending with its code review.
5. `retro`: suggest improvements to the environment after the session.

- Don't skip ahead. Without a spec and tickets from this flow, don't start implementing a feature. Small, self-contained fixes such as a typo or a one-file bug can go straight to code; say that you did.
- Move to the next step only when Chris says to, unless he asked for the whole flow end to end.
- Read the glossary and ADRs that `grill-with-docs` maintains before planning, and use their terms in code, specs and tickets.
- `implement-spec`'s review doesn't replace the gate: A9 still applies before you report done.
- If `retro` suggests something that would help every project, such as a new rule or check, say so, so it can go into Bedrock.
- Other skills in the set, such as `diagnosing-bugs` and `tdd`, are fine where they fit. The five-step flow stays the default.

## A9. Before you finish

- The gate in each platform file that applies passes.
- Report what you ran, what passed, and anything you couldn't check. Don't claim something works if you didn't run it.

# Part B: Design

## B1. Tokens only

- **Do not write raw colour values** in app code: no hex, `rgb()`, `hsl()`, `oklch()`, SwiftUI `Color.blue` or `Color(red:…)`, and no Tailwind default palette classes (`bg-gray-100`, `text-blue-600`). Every colour comes from Bedrock's tokens.
- **Use semantic tokens first:** `bg`, `bg-surface`, `bg-subtle`, `bg-muted`, `border`, `border-strong`, `text`, `text-muted`, `text-subtle`, `primary`, `primary-hover`, `on-primary`, `primary-subtle`, `primary-text`, `accent*`, `reward*`, `info*`, `success*`, `warning*`, `on-warning`, `danger*`, `on-danger`, `scrim`, `on-scrim`.
- **Use raw ramps only for** charts, tags, avatars and illustration (`teal-500`, `clay-300`…). Never use a ramp for text, backgrounds or borders of standard UI.
- **Spacing is a 4px grid**: Tailwind `p-1`…`p-16`, Swift `Space.s1`…`Space.s16`. No arbitrary values (`p-[13px]`, `mt-[7px]`).
- **Radius**: `xs` 4 · `sm` 6 · `md` 10 · `lg` 14 · `xl` 20 · `full`. Buttons and cards use `md`, sheets and floating panels use `lg`, pills and avatars use `full`.
- **Type styles only**: `hero`, `display`, `title1`, `title2`, `title3`, `body`, `callout`, `caption`, `code`. No ad-hoc font sizes or weights. `hero` is for one glanceable number per screen at most.
- **Numbers that must line up** (timers, weights, counts, tables) use the style's mono variant: Swift `.bedrockType(.title2.numeric)`, web `font-mono` with the type class.
- **Pairings that pass contrast:**
  - Text on a fill: `on-primary` on `primary`, `on-danger` on `danger`, `on-accent` on `accent`, `on-reward` on `reward`, `on-warning` on `warning`, `on-scrim` on `scrim` (only over photos and media). Never put `text` on `accent`, `warning` or `reward`: it turns light in dark mode.
  - Tinted fills: `*-text` on `*-subtle`.
  - `text-subtle` is for placeholders and disabled states only.
- **Missing token?** Don't invent a one-off. Name the role you need in your summary so it can be added to Bedrock (`design/tokens/semantic.json`, then `npm run build`). Never edit Bedrock's generated files inside a project.

## B2. Fonts: chosen per project

Chris picks the font at project creation. It's either **Geist** (https://vercel.com/font) or **Katagami** (https://github.com/Kevin-Liu-01/Katagami).

- **When creating a project,** ask which one, and record the answer in the `## Project` section as `Font: geist` or `Font: katagami`.
- **For an existing project without one,** ask before adding it. Until Chris answers, the system font set is the fallback.
- **Never mix sets or add other font families.** Type styles (B1) stay the same whichever set is chosen.
- Both are SIL Open Font License 1.1, so the font files can be bundled. Each platform file says how to install and activate them.
- Geist's families: Geist, Geist Mono, Geist Serif, Geist Pixel (display only). Katagami's: Katagami Sans, Round, Text, Serif, Mono, plus CJK companions.
- **Geist Pixel** is for display text only: a logo, hero numbers or a splash screen. Never use it for body or UI text.
- **Katagami's extra members:**
  - Text: long reading (articles, books, notes), applied to reading views only.
  - Round: softer interfaces, only if Chris asks for it.
  - CJK: add the companions only when the app shows Chinese, Japanese or Korean text.

## B3. Look and feel

- The canvas is `bg` (warm paper), and cards sit on `bg-surface` with a `border` hairline. Use no pure white backgrounds.
- **Borders over shadows.** Shadows belong only on floating layers: menus, popovers, dialogs, toasts.
- **One primary action per view**, in `primary`. Secondary actions are neutral: `bg-subtle` fill or `border-strong` outline, with `text`.
- Signal colours (`danger`, `warning`, `success`, `info`) mean state. Don't use them as decoration. `accent` (coral) is for highlights and empty states, never body text. `reward` (gold) is for achievements only, such as a personal record or a milestone; its text uses `reward-text`.
- No gradients, no emoji as icons, no coloured left-border cards, no blue-to-purple "AI" styling.
- Icons: SF Symbols on Apple, `lucide-react` on the web. Default colour is `text-muted`; use the signal token when an icon shows state.
- Motion: default to 150–200ms ease-out for enter and exit. On web and Expo, Emil's skills (A7) decide the details. Always honour `prefers-reduced-motion` / `accessibilityReduceMotion`.

# Never

- Never start implementing a feature without going through the A2 flow, unless it's a small, self-contained fix.
- Never change an install policy or package manager to get a dependency in.
- Never report a check as passing without running it.
- Never hard-code a font family or add a font outside the project's chosen set (B2).
- Never use raw colour values in app code (B1).
- Never edit Bedrock's generated files (`design.css`, `tokens.js`, `Palette.swift`…) inside a project.
- Never use `warning` (amber), `accent` (coral) or `reward` (gold) as text colours; use their `*-text` tokens.

# Platform: Web

## A3. Web projects: choose the stack

Every new web project starts from **Rat Stack** (https://ratstack.sh) or **Vite+** (https://viteplus.dev). Pick the one that fits, say which and why in one or two sentences, and ask Chris before scaffolding if it isn't clear. An existing project keeps its stack; don't migrate it unasked.

| Choose **Rat Stack** when…                                                | Choose **Vite+** when…                                                                                                                                  |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| It's a full-stack product: backend logic, a database, auth, durable state | It's frontend-heavy, with light server needs at most (SSR, server functions, an API proxy via TanStack Start): SPA, dashboard, static or marketing site |
| It's hosted on Cloudflare (Workers, Durable Objects, D1/Hyperdrive)       | It's an Electron renderer, browser extension or embedded web UI                                                                                         |
| It needs the same capability exposed as HTTP, CLI, MCP and RPC            | It's a library or package (`vp pack`)                                                                                                                   |
| Infrastructure should be code alongside the app (Alchemy)                 | The backend lives elsewhere: an existing API, a third-party service, or none                                                                            |
| Effect, XState and a monorepo are acceptable overhead                     | It should be React + TanStack + ui-sdk + Bedrock design with minimal moving parts                                                                       |

If both fit, prefer **Vite+**: it's smaller, and you can move to Rat Stack later when a real backend appears.

**Rat Stack setup**

- Start from the template and follow its `AGENTS.md`. It's the repo law for architecture, commands and the check gate.
- Run its keep-or-cut step to remove pieces the project doesn't need.
- Replace its Project law and Architecture sections with this project's rules, and keep this file's Part A and Part B alongside them.
- Rat Stack's toolchain wins inside a Rat Stack repo: pnpm, Turborepo, Oxlint with Ultracite and its anti-slop rules, Oxfmt, and effect-tsrs. Don't swap in the Cloudflare Oxlint preset or loosen its fence.
- Its gate before claiming a change is ready: `pnpm turbo run check test build --summarize`.

**Vite+ setup**

- Scaffold with `vp create`, or `npm create vite-plus@latest` (or the pnpm/bun/yarn equivalent) when the global `vp` isn't installed. Use `vp migrate` to convert an existing Vite project.
- Use `vp` for the lifecycle: `vp install`, `vp dev`, `vp check` (format, lint, type checks), `vp test` (Vitest) and `vp build`.
- Lint and format config go in `vite.config.ts`, not separate files: copy `templates/vite-plus/vite.config.ts` (Cloudflare preset in `lint`, `fmt: {}`). Per-path rules use `lint.overrides`; nested lint configs are ignored.

## A4. Web libraries: TanStack first

In web work, a TanStack library is the default whenever one covers the need. Check https://tanstack.com/libraries before reaching for anything else, and use the React adapters.

| Need                                                | Use                                      | Instead of                                  |
| --------------------------------------------------- | ---------------------------------------- | ------------------------------------------- |
| App framework, SSR, server functions                | **Start** (on Vite+)                     | Next.js, Remix, React Router framework mode |
| Routing, search params, loaders                     | **Router**                               | React Router, wouter                        |
| Server state, fetching, caching, mutations          | **Query**                                | SWR, RTK Query, fetch in effects            |
| Client-first reactive data synced with an API       | **DB**                                   | ad-hoc stores                               |
| Shared client state                                 | **Store**                                | Zustand, Redux, Jotai                       |
| AI features: chat, streaming, tools                 | **AI**                                   | Vercel AI SDK, LangChain.js                 |
| Forms and validation                                | **Form**                                 | React Hook Form, Formik                     |
| Tables and data grids                               | **Table**                                | AG Grid, MUI DataGrid                       |
| Long lists                                          | **Virtual**                              | react-window, react-virtuoso                |
| App-level keyboard shortcuts                        | **Hotkeys**                              | mousetrap, react-hotkeys-hook               |
| Debounce, throttle, rate limiting, queues           | **Pacer**                                | lodash debounce, p-queue                    |
| Charts                                              | **Charts**                               | Recharts, Chart.js                          |
| Markdown / AI-stream documents, syntax highlighting | **Markdown**, **Highlight**              | remark/react-markdown, Shiki, Prism         |
| Devtools                                            | **Devtools** (with each library's panel) | —                                           |

- Follow the docs and agent skills that ship with the installed packages over memory, as in A1. Pin exact versions of libraries marked alpha or beta (Store, Pacer, Hotkeys, Devtools), and mention when you add one.
- **Division of labour with ui-sdk:** ui-sdk owns component behaviour (focus, keyboard navigation inside a control, popups, selection). TanStack owns data, routing and app state. Hotkeys is for app-wide shortcuts, not keyboard handling inside a control. Use Virtual for virtualization unless a ui-sdk component needs it tied into its own focus and selection; in that case use ui-sdk's virtualizer and say why.
- Never swap React for **Redact**, or adopt another alternative runtime, unasked.
- **Rat Stack exception:** Foldkit, Effect and Rat Stack's contracts own routing, data and state. Use TanStack only for gaps its stack doesn't cover, such as Table, Virtual, Pacer or Charts, and never in a way that bypasses a contract.
- Not covered by TanStack? Pick a small, well-maintained library, and ask Chris before adding anything sizeable.

## A8. Designing sites: Hallmark

- Design websites and web pages with Hallmark (https://www.usehallmark.com/), an open-source design skill for coding agents. That covers new sites, landing and marketing pages, and redesigns of existing pages.
- If it isn't installed, install it: `npx skills add nutlope/hallmark -g`. If `npx` is missing, stop and ask.
- Build with `/hallmark <prompt>`; redesign with `/hallmark redesign <path>`. Give it real material (copy, numbers, screenshots, photos) rather than letting it invent placeholders.
- **Precedence:**
  - Hallmark decides page design: layout, composition, hierarchy, imagery and copy structure.
  - Bedrock's design tokens and Part B still decide colours, type, spacing and radius. Don't use Hallmark's themes; apply Bedrock's tokens to its layouts.
  - When Hallmark and Bedrock's design rules conflict, mention it in your summary.

## Fonts on the web

|                           | Geist                                                                                            | Katagami                                                                                                                                                                                    |
| ------------------------- | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Install (Vite+, Electron) | `npm i @fontsource-variable/geist @fontsource-variable/geist-mono`, import both in the app entry | No npm package. Self-host the release's font files with `@font-face` (always for Electron and offline apps), or link `https://katagami.kevinliu.studio/fonts/katagami.css` for online sites |
| Activate                  | `<html data-font="geist">`                                                                       | `<html data-font="katagami">`                                                                                                                                                               |

- `design.css` swaps `--bedrock-font-sans`, `-mono` and `-serif` on `data-font`. Tailwind's `font-sans`, `font-mono` and `font-serif` follow. Never hard-code a `font-family`.

## B4. Web UI (React, Electron)

**Rat Stack exception:** Rat Stack's web app is Foldkit with Effect UI headless primitives, not React. There, use Effect UI instead of ui-sdk and skip the React wrapper rules below. Keep Bedrock's look: set Rat Stack's existing CSS tokens to Bedrock's design values rather than adding a second token layer. All of B1, B2, B3 and the dark-mode rule still apply.

### Stack

- React 19+, TanStack (A4), Tailwind v4, Bedrock's `design.css` + `design.tailwind.css` (`npm i github:<owner>/bedrock`, then `@import "bedrock/design.css"`), and **ui-sdk** (`@ui-sdk/react`, `@ui-sdk/core`) for every interactive control.
- Do not add other component or behaviour libraries: no Radix, shadcn/ui, Headless UI, React Aria, Base UI, MUI, Chakra, Mantine, Ark, or Floating UI.
- Do not hand-roll keyboard navigation, focus management, typeahead, popups, drag and drop or virtualization. ui-sdk has behaviours for these (`createRovingFocus`, `createTypeahead`, `createPopup`, `createSelection`, `createReorder`, `createVirtualizer`…).

### Before building anything interactive

1. Follow the `ui-sdk` skill if it's installed (`npx skills@latest add vercel-labs/ui --skill ui-sdk`). Otherwise read `node_modules/@ui-sdk/core/skills/`.
2. Read `node_modules/@ui-sdk/react/docs/llms.txt`. Use the docs for the installed version, not memory.
3. Choose, in this order:
   - (a) an existing ui-sdk component,
   - (b) existing behaviours composed together,
   - (c) a new primitive with `definePrimitive`. Before writing one, search `docs/core.md` by heading and read `docs/rendering.md`.
4. Start with one working example with fixed data, then add edge cases: empty, loading, error, disabled, long text.

### Styled wrappers

- Style each ui-sdk component **once**, in `src/components/ui/<name>.tsx`. App code imports the wrapper, never `@ui-sdk/react/*` directly. Reuse an existing wrapper before creating one.
- Style through **`data-slot` and state attributes**, never generated ids or DOM position. Tailwind v4 data variants work directly: `data-open:`, `data-highlighted:`, `data-selected:`, `data-disabled:`, `data-placeholder:`.
- Popups use `bg-bg-surface border border-border rounded-md shadow-lg`, sized with the anchor variables: `w-(--anchor-width) max-h-(--available-height)`.
- Enter and exit animations use `data-starting-style` and `data-ending-style`, which keep the part mounted until the transition ends.
- Focus ring on every focusable part: `outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary`.

| State            | Classes                                                                             |
| ---------------- | ----------------------------------------------------------------------------------- |
| Control at rest  | `bg-bg-surface border border-border-strong text-text rounded-md px-3 h-9 text-body` |
| Open / active    | `data-open:border-primary`                                                          |
| Highlighted item | `data-highlighted:bg-bg-subtle`                                                     |
| Selected item    | `data-selected:text-primary-text data-selected:font-medium`                         |
| Placeholder      | `data-placeholder:text-text-subtle`                                                 |
| Disabled         | `data-disabled:opacity-50 data-disabled:pointer-events-none`                        |
| Invalid          | `aria-invalid:border-danger` and the message in `text-danger-text text-caption`     |

```tsx
// src/components/ui/select.tsx: reference wrapper
import * as S from '@ui-sdk/react/select';

export function Select({
  label,
  placeholder,
  items,
  ...props
}: {
  label: string;
  placeholder?: string;
  items: { value: string; label: string }[];
} & Omit<React.ComponentProps<typeof S.Select>, 'children'>) {
  return (
    <S.Select placeholder={placeholder} {...props}>
      <S.SelectLabel className="text-caption text-text-muted mb-1 block">{label}</S.SelectLabel>
      <S.SelectTrigger className="flex h-9 w-full items-center justify-between gap-2 rounded-md border border-border-strong bg-bg-surface px-3 text-body text-text outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary data-open:border-primary data-disabled:opacity-50">
        <S.SelectValue className="truncate data-placeholder:text-text-subtle" />
      </S.SelectTrigger>
      <S.SelectContent className="w-(--anchor-width) max-h-(--available-height) overflow-auto rounded-md border border-border bg-bg-surface p-1 shadow-lg transition-opacity duration-150 data-starting-style:opacity-0 data-ending-style:opacity-0">
        {items.map((i) => (
          <S.SelectItem
            key={i.value}
            value={i.value}
            className="rounded-sm px-2 py-1.5 text-body text-text data-highlighted:bg-bg-subtle data-selected:text-primary-text data-selected:font-medium data-disabled:opacity-50"
          >
            {i.label}
          </S.SelectItem>
        ))}
      </S.SelectContent>
    </S.Select>
  );
}
```

### Dark mode

- Use ui-sdk's colour-scheme preference: `createColorScheme({ storage: createLocalStorage("color-scheme"), global: true })` with `<Preferences>` from `@ui-sdk/react/preferences`. Put `preferencesScript([colorScheme])` at the top of `<head>` so there is no flash before first paint. Server-rendered apps use the `"color-scheme"` cookie via `createCookieStorage` / `readColorScheme`.
- `design.css` already responds to `data-color-scheme` on `<html>`. Semantic tokens swap on their own, so **don't use Tailwind `dark:` to change colours.** Use `dark:` only for genuinely different content, such as a different illustration.

### Check by hand

- Check by hand: Tab in, use the arrow keys, select with Enter, close with Escape. Try the empty state and both colour schemes.
- Write tests for the interactions you built with `@ui-sdk/core/testing` (keyboard, focus, ARIA).

## Before you finish (web)

- Sites designed with Hallmark (A8): it has linted and reviewed the page.

## Never (web)

- Never use a non-TanStack library where a TanStack one covers the need (A4), unless Chris says so.
- Never start a web project without choosing Rat Stack or Vite+ (A3), or migrate an existing project between them unasked.
- Never use Tailwind default palette classes, arbitrary values, or `style={{ color: "#…" }}`.
- Never add another UI library or copy in shadcn or Radix components.
- Never import `@ui-sdk/react/*` in app code; always go through `components/ui/` wrappers.
- Never use Tailwind `dark:` for colours.
- Never reimplement focus, keyboard or popup behaviour by hand.

# Platform: JavaScript and TypeScript

## A5. JavaScript / TypeScript: Oxlint + Oxfmt

- Every JS/TS project lints with **Oxlint** and formats with **Oxfmt**. Outside Rat Stack, Oxlint uses **`@cloudflare/oxlint-config`**; Rat Stack keeps its own preset (A3). Don't add ESLint, Prettier, Biome or their plugins. If a project has them, migrate (`oxfmt --migrate prettier`) and remove them in a separate, clearly labelled change.
- Setup for a project without Vite+ or Rat Stack (Node scripts, CLIs, Workers), if missing:
  - Install: `npm install -D @cloudflare/oxlint-config oxlint@^1.94.0 tsrs@^7.1.0-beta.tsrs2 oxfmt`. Use the project's package manager. `tsrs` is the type-aware backend the preset needs.
  - Copy from Bedrock's `templates/js/`: `oxlint.config.ts` (the Cloudflare preset plus the React override for async JSX handlers), `.oxfmtrc.json`, and the scripts in `package.scripts.json` (`lint`, `lint:fix`, `fmt`, `fmt:check`, `typecheck`, `check`).
- In Vite+ projects, install `@cloudflare/oxlint-config` and configure it in `vite.config.ts` instead (A3). `vp check` replaces the `lint`, `fmt` and `typecheck` scripts.
- The preset doesn't run the TypeScript compiler. Keep `tsc --noEmit` in `check`, or set `typeAware` and `typeCheck` under `lint.options` in Vite+.
- Project-specific settings go **after** `...cloudflare` (in `oxlint.config.ts` or `vite.config.ts`). When adding to a preset field such as `overrides`, spread the preset's value first.
- **Fix lint errors; don't silence them.** Don't loosen or turn off preset rules to make code pass. An `oxlint-disable` comment is allowed only for a single line, with the rule name and a reason (`// oxlint-disable-next-line no-console -- CLI entry point`). Allow `no-console` with a file override for real entry points only.
- Don't hand-format code or argue with Oxfmt; run the formatter (`npm run fmt`, `vp fmt` or `pnpm fix`). Keep formatting-only changes out of feature diffs unless the project was never formatted.

## A7. Web and Expo: Emil Kowalski's design skills

- Every web project (Vite+, Rat Stack, Electron) and every Expo / React Native project uses Emil Kowalski's skills (https://github.com/emilkowalski/skills).
- If they aren't installed, install them at **project scope** so they're committed with the repo: `npx skills@latest add emilkowalski/skills`. Install the whole set. If `npx` is missing, stop and ask.
- Use them for motion and interaction craft:
  - `emil-design-eng` is the base skill.
  - `animate` for web motion; `animate-expo` for React Native and Expo.
  - `gestures` for drag, swipe and sheets, and `choreograph` for multi-element motion.
  - `mobile-native` for web apps used on phones.
  - `ask-emil` when unsure which skill fits.
- **Before finishing UI work:**
  - Run `review-animations` on any motion you added or changed.
  - Run `break-ui` on new screens: long text, empty lists, huge counts.
- **At the end of a session with design corrections,** run `learn-taste`. It writes the project's `DESIGN.md`. If a correction should apply to every project, such as a token, colour or type change, say so in your summary so it can go into Bedrock.
- **Precedence:**
  - Emil's skills decide motion: easing, duration, choreography, gestures, performance. They override B3's default timings.
  - Bedrock's design tokens decide colours, type, spacing and radius.
  - Component libraries are fixed by these rules: ui-sdk on the web, Effect UI in Rat Stack, native controls in SwiftUI. Use `pick-ui-library` only for a need those don't cover, such as toasts, and ask Chris before adding the library it recommends.
  - When Emil's skills and Bedrock's design rules conflict, mention it in your summary.

## Before you finish (JS/TS)

- The project's gate passes. Vite+: `vp check` and `vp test`. Rat Stack: `pnpm turbo run check test build --summarize`. Otherwise: `npm run check` and the relevant tests.
- Web and Expo UI: `review-animations` and `break-ui` are done where A7 asks for them.

## Never (JS/TS)

- Never add ESLint, Prettier or Biome, or loosen the Oxlint preset (Cloudflare's or Rat Stack's) to get code to pass.
- Never add a UI library suggested by `pick-ui-library` without asking Chris.

## Project

- **Font:** `Font: katagami`
- **Stack:** Vite+ with TanStack Start, React 19+, TanStack libraries, `@ui-sdk/react` wrappers, Tailwind v4 + Bedrock design tokens (`bedrock/design.css`, `bedrock/design.tailwind.css`), Drizzle ORM on SQLite, and Better Auth (see `docs/adr/0001-vite-plus-over-rat-stack.md`).
- **Platform (v1):** Mobile-first responsive web app (native iOS/Android deferred to v2).
- **Deferred decisions:** Deployment target (keeping Cloudflare + Alchemy / D1 open via SQLite) and SMS/email notification providers.

### Agent skills

#### Issue tracker

Issues are tracked in GitHub Issues (`xchrisbailey/drawsheet`) via the `gh` CLI. See `docs/agents/issue-tracker.md`.

#### Triage labels

Default triage labels (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See `docs/agents/triage-labels.md`.

#### Domain docs

Single-context layout (`GLOSSARY.md` and `docs/adr/` at the repo root). See `docs/agents/domain.md`.
