"use client";

import { useState } from "react";
import { codePointLength } from "@intell/shared";

type Props = {
  name: string;
  defaultValue: string;
  max: number;
  rows?: number;
  multiline?: boolean;
  "aria-label": string;
};

/** Live code-point counter for short card fields (role, field note). */
export function CodePointCounter({
  name,
  defaultValue,
  max,
  rows = 2,
  multiline = false,
  "aria-label": ariaLabel,
}: Props) {
  const [value, setValue] = useState(defaultValue);
  const count = codePointLength(value);
  const over = count > max;

  return (
    <div>
      {multiline ? (
        <textarea
          name={name}
          rows={rows}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          aria-label={ariaLabel}
          className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2"
        />
      ) : (
        <input
          name={name}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          aria-label={ariaLabel}
          className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2"
        />
      )}
      <p
        className={`mt-1 text-xs ${over ? "text-destructive" : "text-textMuted"}`}
        aria-live="polite"
      >
        {count} / {max} characters
      </p>
    </div>
  );
}
