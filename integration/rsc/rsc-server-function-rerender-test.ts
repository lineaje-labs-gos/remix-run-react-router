import { test, expect } from "@playwright/test";
import getPort from "get-port";

import { implementations, js, setupRscTest } from "./utils";

implementations.forEach((implementation) => {
  test.describe(`RSC Server Function rerender (${implementation.name})`, () => {
    let port: number;
    let stop: () => void;

    test.afterAll(() => {
      stop?.();
    });

    test.beforeAll(async () => {
      port = await getPort();
      stop = await setupRscTest({
        implementation,
        port,
        files: {
          "src/routes.ts": js`
            import type { unstable_RSCRouteConfig as RSCRouteConfig } from "react-router";

            export const routes = [
              {
                id: "root",
                path: "",
                lazy: () => import("./routes/root"),
                children: [
                  {
                    id: "home",
                    index: true,
                    lazy: () => import("./routes/home"),
                  },
                  {
                    id: "skip",
                    path: "skip",
                    lazy: () => import("./routes/skip"),
                  },
                  {
                    id: "resource",
                    path: "resource",
                    lazy: () => import("./routes/resource"),
                  },
                ],
              },
            ] satisfies RSCRouteConfig;
          `,
          "src/routes/count.ts": js`
            export let count = { value: 0 };
          `,
          "src/routes/home.actions.ts": js`
            "use server";
            import { count } from "./count";

            export async function increment() {
              await new Promise((resolve) => setTimeout(resolve, 500));
              count.value++;
            }
          `,
          "src/routes/home.client.tsx": js`
            "use client";
            import { useFetcher } from "react-router";
            import { increment } from "./home.actions";

            export function Controls() {
              let fetcher = useFetcher();
              return (
                <>
                  <form action={increment}>
                    <button type="submit" data-increment>Increment</button>
                  </form>
                  <button type="button" data-fetch onClick={() => fetcher.load("/resource")}>
                    Fetch
                  </button>
                  {fetcher.data ? <p data-fetcher-data>{fetcher.data.ok}</p> : null}
                </>
              );
            }
          `,
          "src/routes/home.tsx": js`
            import { count } from "./count";
            import { Controls } from "./home.client";

            export function loader() {
              return { count: count.value };
            }

            export default function Home({ loaderData }) {
              return (
                <>
                  <p data-count>Count: {loaderData.count}</p>
                  <Controls />
                </>
              );
            }
          `,
          "src/routes/skip.loader-calls.ts": js`
            export let loaderCalls = { value: 0 };
          `,
          "src/routes/skip.actions.ts": js`
            "use server";

            export async function save(label, previousState, formData) {
              return label + ":" + formData.get("value");
            }
          `,
          "src/routes/skip.client.tsx": js`
            "use client";
            import { useActionState } from "react";
            import { save } from "./skip.actions";

            export function SkipForm() {
              let [state, action] = useActionState(save.bind(null, "bound"), null);
              return (
                <form action={action}>
                  <input type="hidden" name="$SKIP_REVALIDATION" />
                  <input type="hidden" name="value" value="saved" />
                  <button type="submit" data-save>Save</button>
                  {state ? <p data-state>{state}</p> : null}
                </form>
              );
            }
          `,
          "src/routes/skip.tsx": js`
            import { loaderCalls } from "./skip.loader-calls";
            import { SkipForm } from "./skip.client";

            export function loader() {
              loaderCalls.value++;
              return { loaderCalls: loaderCalls.value };
            }

            export default function Skip({ loaderData }) {
              return (
                <>
                  <p data-loader-calls>Loader calls: {loaderData.loaderCalls}</p>
                  <SkipForm />
                </>
              );
            }
          `,
          "src/routes/resource.ts": js`
            export function loader() {
              return Response.json({ ok: "fetched" });
            }
          `,
        },
      });
    });

    test("applies the rerender when a fetcher updates router state during the call", async ({
      page,
    }) => {
      await page.goto(`http://localhost:${port}/`, {
        waitUntil: "networkidle",
      });
      await expect(page.locator("[data-count]")).toHaveText("Count: 0");

      await page.click("[data-increment]");
      await page.click("[data-fetch]");
      await expect(page.locator("[data-fetcher-data]")).toHaveText("fetched");

      await expect(page.locator("[data-count]")).toHaveText("Count: 1");
    });

    test("skips revalidation with $SKIP_REVALIDATION when the function has bound arguments", async ({
      page,
    }) => {
      await page.goto(`http://localhost:${port}/skip`, {
        waitUntil: "networkidle",
      });
      await expect(page.locator("[data-loader-calls]")).toHaveText(
        "Loader calls: 1",
      );

      await page.click("[data-save]");
      await expect(page.locator("[data-state]")).toHaveText("bound:saved");

      // The Server Function call didn't run the loader, so this is its second call
      await page.reload({ waitUntil: "networkidle" });
      await expect(page.locator("[data-loader-calls]")).toHaveText(
        "Loader calls: 2",
      );
    });
  });
});
