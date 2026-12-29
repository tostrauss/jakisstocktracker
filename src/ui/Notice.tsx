import type { ReactNode } from "react";
import { Icon } from "./Icon.tsx";

interface Props {
  title: string;
  children?: ReactNode;
  /** "alert" wird Vorleseprogrammen sofort gemeldet. */
  role?: "status" | "alert";
}

export function Notice({ title, children, role }: Props) {
  return (
    <div className="notice" role={role}>
      <Icon name="warning" size={22} />
      <div>
        <p className="notice__title">{title}</p>
        {children}
      </div>
    </div>
  );
}
