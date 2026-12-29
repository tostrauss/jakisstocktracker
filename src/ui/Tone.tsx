import type { Direction } from "../lib/labels.ts";
import { Icon } from "./Icon.tsx";

interface Props {
  direction: Direction;
  label: string;
}

/** Stimmung einer Nachricht als Pfeil und Wort. */
export function Tone({ direction, label }: Props) {
  return (
    <span className={`delta delta--${direction}`}>
      <Icon name={direction} size={16} />
      {label}
    </span>
  );
}
