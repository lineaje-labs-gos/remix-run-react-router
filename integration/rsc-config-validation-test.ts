import { test, expect } from "@playwright/test";

import { build, createProject, reactRouterConfig } from "./helpers/vite.js";

test.describe("RSC Framework config validation", () => {
  test("rejects routeDiscovery.manifestPath", async () => {
    let cwd = await createProject(
      {
        "react-router.config.ts": reactRouterConfig({
          routeDiscovery: { mode: "lazy", manifestPath: "/custom-manifest" },
        }),
      },
      "rsc-vite-framework",
    );

    let result = build({ cwd });
    expect(result.status).toBe(1);
    expect(result.stderr.toString()).toContain(
      "RSC Framework Mode does not currently support the following React Router config:\n - routeDiscovery.manifestPath",
    );
  });

  test("accepts routeDiscovery.mode without a manifestPath", async () => {
    let cwd = await createProject(
      {
        "react-router.config.ts": reactRouterConfig({
          routeDiscovery: { mode: "initial" },
        }),
      },
      "rsc-vite-framework",
    );

    let result = build({ cwd });
    expect(result.stderr.toString()).not.toContain(
      "RSC Framework Mode does not currently support",
    );
    expect(result.status).toBe(0);
  });
});
