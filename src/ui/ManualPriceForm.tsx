import { useId, useState, type FormEvent } from "react";
import type { ManualPrice } from "../depot/types.ts";
import { formatDay } from "../lib/dates.ts";
import { formatNumber, formatPrice, parseEuroInput } from "../lib/format.ts";

interface Props {
  manualPrice: ManualPrice | null;
  /** Anleihen notieren in Prozent vom Nennwert. */
  isBond: boolean;
  onSave: (priceEur: number) => boolean;
  onClear: () => boolean;
}

export function ManualPriceForm({ manualPrice, isBond, onSave, onClear }: Props) {
  const [input, setInput] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [invalid, setInvalid] = useState(false);
  const id = useId();
  const price = parseEuroInput(input);
  const show = (value: number) => (isBond ? `${formatNumber(value, 4)}\u00a0%` : formatPrice(value));

  function submit(event: FormEvent) {
    event.preventDefault();
    if (price === null) {
      setInvalid(true);
      setMessage(isBond ? "Gib den Kurs so ein: 98,5" : "Gib den Kurs so ein: 123,45");
      return;
    }
    setMessage(onSave(price) ? "Kurs gespeichert." : "Der Speicher am Handy ist voll oder gesperrt.");
    setInput("");
  }

  function clear() {
    setMessage(onClear() ? "Eigener Kurs entfernt." : "Der Speicher am Handy ist gesperrt.");
  }

  return (
    <form className="price-form" onSubmit={submit} noValidate>
      <label htmlFor={id}>{isBond ? "Eigener Kurs in Prozent" : "Eigener Kurs in Euro je Stück"}</label>
      <div className="price-form__row">
        <input
          id={id}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          placeholder={isBond ? "98,5" : "123,45"}
          value={input}
          aria-invalid={invalid}
          aria-describedby={`${id}-hint`}
          onChange={(event) => {
            setInput(event.target.value);
            setInvalid(false);
            setMessage(null);
          }}
        />
        <button type="submit" className="button button--quiet">
          Kurs speichern
        </button>
      </div>
      <p className="meta" id={`${id}-hint`} role="status">
        {message ??
          (price !== null
            ? `Wird gespeichert als ${show(price)}`
            : manualPrice !== null
              ? `Dein Eintrag: ${show(manualPrice.priceEur)} vom ${formatDay(manualPrice.asOf)}. Ein neuerer Tageskurs geht vor.`
              : "Gilt, bis ein neuerer Tageskurs da ist.")}
      </p>
      {manualPrice !== null && (
        <button type="button" className="button button--quiet" onClick={clear}>
          Eigenen Kurs entfernen
        </button>
      )}
    </form>
  );
}
