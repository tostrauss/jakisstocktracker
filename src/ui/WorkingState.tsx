interface Props {
  text: string;
}

export function WorkingState({ text }: Props) {
  return (
    <div className="working" role="status">
      <span className="working__bar" aria-hidden="true" />
      <p>{text}</p>
    </div>
  );
}
