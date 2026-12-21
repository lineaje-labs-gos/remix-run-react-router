import {
  matchRSCServerRequest,
  redirect,
  type RSCMatch,
  type RSCRouteConfigEntry,
} from "../../lib/rsc/server.rsc";

let routes: RSCRouteConfigEntry[] = [
  { id: "root", path: "/", Component: () => null },
];

type RenderOptions = {
  onError(error: unknown): string | undefined;
  temporaryReferences: unknown;
};

async function handle({
  request = new Request("https://remix.run/"),
  serverFunction,
  render,
}: {
  request?: Request;
  serverFunction?: () => unknown;
  // Stands in for `renderToReadableStream`, which calls `onError` for errors
  // thrown while rendering server components
  render: (match: RSCMatch, options: RenderOptions) => void;
}) {
  let onError = jest.fn();
  await matchRSCServerRequest({
    createTemporaryReferenceSet: () => ({}),
    decodeReply: async () => [],
    loadServerAction: async () => serverFunction!,
    onError,
    request,
    routes,
    generateResponse(match, options) {
      render(match, options);
      return new Response("Encoded Flight", {
        status: match.statusCode,
        headers: match.headers,
      });
    },
  });
  return onError;
}

describe("matchRSCServerRequest onError", () => {
  test("reports errors thrown while rendering server components", async () => {
    let error = new Error("render error");
    let onError = await handle({
      render(_, options) {
        expect(options.onError(error)).toBeUndefined();
      },
    });
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError).toHaveBeenCalledWith(error);
  });

  test("doesn't report redirects thrown while rendering", async () => {
    let onError = await handle({
      render(_, options) {
        expect(typeof options.onError(redirect("/target"))).toBe("string");
      },
    });
    expect(onError).not.toHaveBeenCalled();
  });

  test("reports a Server Function error once, when its result is encoded", async () => {
    let error = new Error("server function error");
    let onError = await handle({
      request: new Request("https://remix.run/", {
        method: "POST",
        headers: { Origin: "https://remix.run", "rsc-action-id": "id" },
        body: "[]",
      }),
      serverFunction: async () => {
        throw error;
      },
      render(match, options) {
        // React reports the rejected `actionResult` promise to `onError`, which
        // is the only place the Server Function error is reported
        if (match.payload.type === "action") {
          match.payload.actionResult?.catch(() => {});
        }
        options.onError(error);
      },
    });
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError).toHaveBeenCalledWith(error);
  });
});
