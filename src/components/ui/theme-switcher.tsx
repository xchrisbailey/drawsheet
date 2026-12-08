import { CheckIcon, MonitorIcon, MoonIcon, SunIcon } from "lucide-react";
import {
  Menu,
  MenuContent,
  MenuGroupLabel,
  MenuItemIcon,
  MenuItemIndicator,
  MenuRadioGroup,
  MenuRadioItem,
  MenuTrigger,
} from "./menu.tsx";
import { colorScheme, useColorScheme } from "./preferences.tsx";

const OPTIONS = [
  { value: "system", label: "System", icon: MonitorIcon },
  { value: "light", label: "Light", icon: SunIcon },
  { value: "dark", label: "Dark", icon: MoonIcon },
] as const;

export function ThemeSwitcher() {
  const { value, resolved } = useColorScheme();
  const ActiveIcon = resolved === "dark" ? MoonIcon : resolved === "light" ? SunIcon : MonitorIcon;

  return (
    <Menu>
      <MenuTrigger
        aria-label="Theme"
        className="h-9 w-9 px-0 border-border bg-bg-surface text-text-muted hover:text-text"
      >
        <ActiveIcon className="h-4 w-4" aria-hidden="true" />
      </MenuTrigger>
      <MenuContent align="end">
        <MenuRadioGroup
          value={value}
          onValueChange={(next, details) => {
            if (next === "system" || next === "light" || next === "dark") {
              colorScheme.set(next, { event: details.event });
            }
          }}
        >
          <MenuGroupLabel>Appearance</MenuGroupLabel>
          {OPTIONS.map((option) => {
            const Icon = option.icon;
            return (
              <MenuRadioItem key={option.value} value={option.value}>
                <MenuItemIcon>
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </MenuItemIcon>
                <span>{option.label}</span>
                <MenuItemIndicator>
                  <CheckIcon className="h-4 w-4" aria-hidden="true" />
                </MenuItemIndicator>
              </MenuRadioItem>
            );
          })}
        </MenuRadioGroup>
      </MenuContent>
    </Menu>
  );
}
