import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

const project = z.object({ projectId: z.string().min(1) });

export const preference = z.object({
  isolation: z.enum(["local", "worktree"]),
  baseRef: z.string().min(1).max(1024).nullable(),
});

export type Preference = z.infer<typeof preference>;

export const getDefaults = defineRpc({
  name: "defaults.get",
  input: project,
  output: preference.extend({ primaryRef: z.string().nullable() }),
});

export const saveDefaults = defineRpc({
  name: "defaults.save",
  input: project.extend(preference.shape),
  output: z.object({ ok: z.literal(true) }),
});
