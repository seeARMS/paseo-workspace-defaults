import { homedir } from "node:os";
import { join } from "node:path";
import type { PluginServerContext } from "@getpaseo/plugin/server";
import { getDefaults, saveDefaults } from "./shared/defaults";
import {
  readPreference,
  resolveDefaults,
  writePreference,
} from "./server/defaults";

export default function contribute(server: PluginServerContext) {
  const directory = join(
    process.env.PASEO_HOME ?? join(homedir(), ".paseo"),
    "workspace-defaults"
  );

  server.handle(getDefaults, async ({ projectId }, { paseo }) => {
    const { projects } = await paseo.projects.list();
    const project = projects.find((item) => item.projectId === projectId);
    if (!project) throw new Error("This project is unavailable on this host.");
    return resolveDefaults(project, readPreference(directory, projectId));
  });
  server.handle(saveDefaults, ({ projectId, isolation, baseRef }) => {
    writePreference(directory, projectId, {
      isolation,
      baseRef: isolation === "local" ? null : baseRef,
    });
    return { ok: true as const };
  });
  return () => {};
}
