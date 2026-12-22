import { AppPreview } from "@/domains/appearance/previews/AppPreview";
import { useAppearance } from "@/domains/appearance/store";
import { AccentPicker, AddThemeButton, ThemePicker } from "@/domains/appearance/ThemePicker";
import { type ColorScheme, THEMES, type ThemeId } from "@/domains/appearance/themes";
import { AppearanceGroup } from "./AppearanceGroup";
import { SettingRow } from "./SettingRow";

const NOT_SYSTEM = "Applies when the theme is System.";

/** What this group's reset puts back. */
const KEYS = ["theme", "lightTheme", "darkTheme", "accent"] as const;

// Appearance → Theme: the app's colours. The System theme's light and dark picks
// are always shown, and only inactive (dimmed, out of reach, with the reason in
// the hint's place) under another theme: showing and hiding them would move
// everything below as the theme changes.
export function ThemeAppearance() {
  const prefs = useAppearance((s) => s.prefs);
  const update = useAppearance((s) => s.update);
  const reset = useAppearance((s) => s.reset);
  const isSystem = prefs.theme === "system";
  return (
    <AppearanceGroup
      title="Theme"
      desc="Colours for the whole app."
      preview={<AppPreview />}
      onReset={() => reset(KEYS)}
    >
      <ThemePicker />
      <SettingRow
        label="Your own theme"
        hint="Pick its colours, starting from the theme you use now."
      >
        <AddThemeButton />
      </SettingRow>
      <SettingRow
        label="In light mode"
        hint="The theme System uses while the OS is light."
        inactive={!isSystem}
        inactiveReason={NOT_SYSTEM}
      >
        <SystemPick
          label="Light mode theme"
          scheme="light"
          value={prefs.lightTheme}
          onChange={(lightTheme) => update({ lightTheme })}
        />
      </SettingRow>
      <SettingRow
        label="In dark mode"
        hint="The theme System uses while the OS is dark."
        inactive={!isSystem}
        inactiveReason={NOT_SYSTEM}
      >
        <SystemPick
          label="Dark mode theme"
          scheme="dark"
          value={prefs.darkTheme}
          onChange={(darkTheme) => update({ darkTheme })}
        />
      </SettingRow>
      <SettingRow
        label="Accent"
        hint="Focus, selection and highlights. Amber, blue and green stay reserved for agent state."
      >
        <AccentPicker />
      </SettingRow>
    </AppearanceGroup>
  );
}

interface SystemPickProps {
  label: string;
  scheme: ColorScheme;
  value: ThemeId;
  onChange: (id: ThemeId) => void;
}

/** Which theme System uses for one OS mode: the built-in ones of that kind, and your own. */
function SystemPick({ label, scheme, value, onChange }: SystemPickProps) {
  const customs = useAppearance((s) => s.prefs.customThemes);
  return (
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value as ThemeId)}>
      {[...THEMES, ...customs]
        .filter((t) => t.scheme === scheme)
        .map((t) => (
          <option key={t.id} value={t.id}>
            {t.label}
          </option>
        ))}
    </select>
  );
}
