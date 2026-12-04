import { defineNitroPlugin, useStorage } from "nitropack/runtime";
import { createShutdownLifecycle, initialize } from "../core/application";

export default defineNitroPlugin(async (nitro) => {
  const page =
    await useStorage("assets:browser").getItem<string>("page_runtime.js");
  if (!page) throw Error("Bundled browser asset missing");
  const livePage = await useStorage("assets:browser").getItem<string>("browser-page.js");
  if (!livePage) throw Error("Bundled live browser asset missing: browser-page.js");
  const resources = await initialize(page, livePage);
  const lifecycle = createShutdownLifecycle(resources);
  nitro.hooks.hook("close", () => lifecycle.closeAll());
});
