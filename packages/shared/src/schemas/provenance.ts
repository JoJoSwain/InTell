import { z } from "zod";

/**
 * audio_assets.provenance (SOUND-V2 / ADR 0009; Sound Bible §10).
 * Optional at upload; validated in admin; included in export-archive.
 */
export const audioProvenanceSchema = z
  .object({
    source: z.enum(["recorded", "generated", "mixed"]),
    tool: z.string().min(1).optional(),
    model: z.string().min(1).optional(),
    promptOrSession: z.string().min(1).optional(),
    referenceFile: z.string().min(1).optional(),
    date: z.string().min(1).optional(), // ISO date preferred
    terms: z.string().min(1).optional(),
    notes: z.string().min(1).optional(),
  })
  .strict();

export type AudioProvenance = z.infer<typeof audioProvenanceSchema>;
