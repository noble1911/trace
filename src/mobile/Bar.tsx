import type { ReactNode } from "react";
import { I } from "@/components/Icon";
import { IconButton } from "@/components/IconButton";
import { goBack } from "./nav";

interface BarProps {
  title: string;
  /** The line under the title. */
  detail?: ReactNode;
  /** The first screen has nowhere to go back to. */
  isFirst?: boolean;
  children?: ReactNode;
}

/** A screen's head: back, its name, and what can be done with it. */
export function Bar({ title, detail, isFirst = false, children }: BarProps) {
  return (
    <header className="mo-bar">
      {!isFirst && (
        <IconButton label="Back" className="ghost" onClick={goBack}>
          <I.Back size={16} />
        </IconButton>
      )}
      <div className="mo-grow">
        <h1>{title}</h1>
        {detail && <div className="mo-meta mo-bar-detail">{detail}</div>}
      </div>
      {children}
    </header>
  );
}
