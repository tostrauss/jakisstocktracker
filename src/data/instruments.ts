import type { Instrument } from "../../shared/types.ts";
import raw from "../../config/instruments.json";

/** ETFs und Zusatztitel, beim Bauen fest in die App übernommen. */
export const instruments = raw as Instrument[];
