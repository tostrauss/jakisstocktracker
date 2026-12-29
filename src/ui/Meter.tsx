interface Props {
  /** 0 bis 100 */
  value: number;
}

/** Balken von 0 bis 100. Der Zahlenwert steht immer als Text daneben. */
export function Meter({ value }: Props) {
  return (
    <span className="meter" aria-hidden="true">
      <span className="meter__fill" style={{ width: `${Math.min(100, Math.max(0, value))}%` }} />
    </span>
  );
}
