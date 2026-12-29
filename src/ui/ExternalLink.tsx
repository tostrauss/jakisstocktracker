import type { ReactNode } from "react";
import { safeHttpsUrl } from "../lib/safeUrl.ts";
import { Icon } from "./Icon.tsx";

interface Props {
  url: string;
  lang?: string;
  children: ReactNode;
}

/** Link nach außen. Ohne sichere https-Adresse bleibt nur der Text. */
export function ExternalLink({ url, lang, children }: Props) {
  const href = safeHttpsUrl(url);
  if (href === null) {
    return (
      <span className="outlink" lang={lang}>
        {children}
      </span>
    );
  }
  return (
    <a className="outlink" href={href} target="_blank" rel="noopener noreferrer">
      <span lang={lang}>{children}</span>
      <Icon name="external" size={16} label="öffnet eine andere Seite" />
    </a>
  );
}
