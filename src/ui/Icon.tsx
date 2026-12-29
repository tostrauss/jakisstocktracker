export type IconName =
  | "heute"
  | "news"
  | "depot"
  | "settings"
  | "copy"
  | "check"
  | "external"
  | "chevron"
  | "up"
  | "down"
  | "flat"
  | "warning"
  | "cross"
  | "eye"
  | "eye-off"
  | "back";

const PATHS: Record<IconName, string> = {
  heute: "M4 5h16M4 19h16M4 10h16v5H4z",
  news: "M4 4h16v16H4zM8 8h8M8 12h3v4H8zM14 12h2M14 16h2",
  depot: "M4 20h16M6 20v-7h3v7M11 20V5h3v15M16 20V10h3v10",
  settings: "M4 7h8M18 7h2M15 4.2a2.8 2.8 0 1 0 0 5.6 2.8 2.8 0 0 0 0-5.6zM4 17h2M12 17h8M9 14.2a2.8 2.8 0 1 0 0 5.6 2.8 2.8 0 0 0 0-5.6z",
  copy: "M9 9h11v11H9zM15 9V4H4v11h5",
  check: "M4 12.5l5.5 5.5L20 6.5",
  external: "M14 4h6v6M20 4l-9 9M18 14v6H4V6h6",
  chevron: "M6 9l6 6 6-6",
  up: "M12 20V5M5.5 11.5L12 5l6.5 6.5",
  down: "M12 4v15M5.5 12.5L12 19l6.5-6.5",
  flat: "M4 12h16",
  warning: "M12 4l9.5 16.5h-19zM12 10v5M12 17.2v.6",
  cross: "M6 6l12 12M18 6L6 18",
  eye: "M2 12s3.5-6.5 10-6.5S22 12 22 12s-3.5 6.5-10 6.5S2 12 2 12zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z",
  "eye-off":
    "M2 12s3.5-6.5 10-6.5S22 12 22 12s-3.5 6.5-10 6.5S2 12 2 12zM4 20L20 4",
  back: "M20 12H5M11.5 5.5L5 12l6.5 6.5",
};

interface Props {
  name: IconName;
  /** Nur setzen, wenn das Symbol ohne Text daneben steht. */
  label?: string;
  size?: number;
}

export function Icon({ name, label, size = 20 }: Props) {
  return (
    <svg
      className="icon"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinejoin="round"
      strokeLinecap="round"
      focusable="false"
      {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
