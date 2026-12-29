import type { Theme } from "../lib/theme.ts";

const OPTIONS: { value: Theme; label: string }[] = [
  { value: "system", label: "System" },
  { value: "hell", label: "Hell" },
  { value: "dunkel", label: "Dunkel" },
];

interface Props {
  theme: Theme;
  onChange: (theme: Theme) => void;
}

export function ThemePicker({ theme, onChange }: Props) {
  return (
    <fieldset className="picker">
      <legend className="visually-hidden">Darstellung</legend>
      {OPTIONS.map((option) => (
        <label key={option.value}>
          <input
            type="radio"
            name="theme"
            value={option.value}
            checked={theme === option.value}
            onChange={() => onChange(option.value)}
          />
          <span>{option.label}</span>
        </label>
      ))}
    </fieldset>
  );
}
