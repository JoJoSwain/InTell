import type { AudioProvenance } from "@intell/shared";

/** Shared provenance inputs for audio upload and asset edit (Sound Bible §10). */
export function ProvenanceFields({
  initial,
  required = false,
}: {
  initial?: AudioProvenance | null;
  required?: boolean;
}) {
  return (
    <fieldset className="space-y-3 rounded-md border border-border p-4">
      <legend className="px-1 text-sm font-medium">Provenance</legend>
      <p className="text-xs text-textMuted">
        Optional. Recorded, generated, or mixed — with tool, model, and terms
        when known (ADR 0009).
      </p>
      <label className="block text-sm">
        <span className="text-textMuted">Source</span>
        <select
          name="provenance_source"
          defaultValue={initial?.source ?? ""}
          required={required}
          aria-label="Provenance source"
          className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2"
        >
          <option value="">—</option>
          <option value="recorded">recorded</option>
          <option value="generated">generated</option>
          <option value="mixed">mixed</option>
        </select>
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="block text-sm">
          <span className="text-textMuted">Tool</span>
          <input
            name="provenance_tool"
            defaultValue={initial?.tool ?? ""}
            aria-label="Provenance tool"
            className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2"
          />
        </label>
        <label className="block text-sm">
          <span className="text-textMuted">Model</span>
          <input
            name="provenance_model"
            defaultValue={initial?.model ?? ""}
            aria-label="Provenance model"
            className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2"
          />
        </label>
      </div>
      <label className="block text-sm">
        <span className="text-textMuted">Prompt or session</span>
        <input
          name="provenance_prompt_or_session"
          defaultValue={initial?.promptOrSession ?? ""}
          aria-label="Provenance prompt or session"
          className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2"
        />
      </label>
      <label className="block text-sm">
        <span className="text-textMuted">Reference file</span>
        <input
          name="provenance_reference_file"
          defaultValue={initial?.referenceFile ?? ""}
          aria-label="Provenance reference file"
          className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2"
        />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="block text-sm">
          <span className="text-textMuted">Date (ISO)</span>
          <input
            name="provenance_date"
            defaultValue={initial?.date ?? ""}
            placeholder="2026-12-01"
            aria-label="Provenance date"
            className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2"
          />
        </label>
        <label className="block text-sm">
          <span className="text-textMuted">Terms</span>
          <input
            name="provenance_terms"
            defaultValue={initial?.terms ?? ""}
            aria-label="Provenance terms"
            className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2"
          />
        </label>
      </div>
      <label className="block text-sm">
        <span className="text-textMuted">Notes</span>
        <textarea
          name="provenance_notes"
          rows={2}
          defaultValue={initial?.notes ?? ""}
          aria-label="Provenance notes"
          className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2"
        />
      </label>
    </fieldset>
  );
}
