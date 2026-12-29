import type { DailyReport } from "../../shared/types.ts";
import { moodOf } from "../lib/labels.ts";
import { StandLine } from "./StandLine.tsx";
import { Tone } from "./Tone.tsx";

interface Props {
  mood: DailyReport["marketMood"];
  generatedAt: string;
  checking: boolean;
}

export function MoodLine({ mood, generatedAt, checking }: Props) {
  const { direction, label } = moodOf(mood.score);
  return (
    <div className="mood">
      <p className="mood__label">
        Stimmung am Markt: <Tone direction={direction} label={label} />
      </p>
      {mood.text !== "" && <p>{mood.text}</p>}
      <StandLine generatedAt={generatedAt} checking={checking} />
    </div>
  );
}
