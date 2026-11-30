"use client";

import { useState } from "react";
import { CheckIcon, CopyIcon } from "./Icons";

export function CopyButton({
  value,
  label,
  iconOnly = false,
}: {
  value: string;
  label?: string;
  /** Dense tables use the icon alone; the tooltip still names the action. */
  iconOnly?: boolean;
}) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      const area = document.createElement("textarea");
      area.value = value;
      document.body.appendChild(area);
      area.select();
      document.execCommand("copy");
      area.remove();
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1400);
  }

  const text = copied ? "Copied" : "Copy";

  return (
    <button
      className="btn btn-ghost btn-sm"
      onClick={copy}
      title={iconOnly ? `${text} ${label ?? "value"}` : `Copy ${label ?? "value"}`}
      aria-label={`${text} ${label ?? "value"}`}
    >
      {copied ? <CheckIcon size={13} /> : <CopyIcon size={13} />}
      {iconOnly ? null : text}
    </button>
  );
}
