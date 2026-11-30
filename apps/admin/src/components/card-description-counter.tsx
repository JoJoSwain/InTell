"use client";

import { useState } from "react";

/** Count Unicode code points — same rule as Postgres `char_length` / M8 checklist. */
export function codePointLength(text: string): number {
  return [...text].length;
}

type Props = {
  name: string;
  defaultValue: string;
  max?: number;
  rows?: number;
  "aria-label": string;
};

export function CardDescriptionCounter({
  name,
  defaultValue,
  max = 240,
  rows = 4,
  "aria-label": ariaLabel,
}: Props) {
  const [value, setValue] = useState(defaultValue);
  const count = codePointLength(value);
  const over = count > max;

  return (
    <div>
      <textarea
        name={name}
        rows={rows}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        aria-label={ariaLabel}
        className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2"
      />
      <p
        className={`mt-1 text-xs ${over ? "text-destructive" : "text-textMuted"}`}
        aria-live="polite"
      >
        {count} / {max} characters
      </p>
    </div>
  );
}
