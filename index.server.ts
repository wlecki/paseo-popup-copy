import type { PluginServerContext } from "@getpaseo/plugin/server";
import { buttonSettings } from "./shared/buttons";

export default function contribute(server: PluginServerContext) {
  server.registerSettings(buttonSettings);
  return () => {};
}
