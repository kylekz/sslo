import { Schema } from "effect";
/** Runs Chrome without a window, for scripts that need the panel's code for drawing pictures. */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const CHROME =
  process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

const Target = Schema.fromJsonString(Schema.Struct({ webSocketDebuggerUrl: Schema.String }));

const Message = Schema.fromJsonString(
  Schema.Union([
    Schema.Struct({
      id: Schema.Int,
      error: Schema.optionalKey(Schema.Struct({ message: Schema.String })),
      result: Schema.optionalKey(
        Schema.Struct({
          exceptionDetails: Schema.optionalKey(
            Schema.Struct({
              exception: Schema.optionalKey(
                Schema.Struct({ description: Schema.optionalKey(Schema.String) }),
              ),
            }),
          ),
        }),
      ),
    }),
    Schema.Struct({
      method: Schema.Literal("Runtime.consoleAPICalled"),
      params: Schema.Struct({
        type: Schema.String,
        args: Schema.Array(Schema.Struct({ value: Schema.optionalKey(Schema.String) })),
      }),
    }),
    Schema.Struct({ method: Schema.String }),
  ]),
);

type Cookie = { readonly name: string; readonly value: string };

/** Opens a page and runs code in it until its promise is done. What it writes with console.info shows up here. */
export const runInPage = async (url: string, cookie: Cookie, code: string): Promise<void> => {
  const profile = mkdtempSync(join(tmpdir(), "sslo-chrome-"));
  const chrome = Bun.spawn(
    [
      CHROME,
      "--headless",
      "--no-first-run",
      "--remote-debugging-port=0",
      `--user-data-dir=${profile}`,
    ],
    { stdout: "ignore", stderr: "ignore" },
  );
  try {
    const portFile = Bun.file(join(profile, "DevToolsActivePort"));
    while (!(await portFile.exists())) {
      if (chrome.exitCode !== null) throw new Error("Chrome did not start");
      await Bun.sleep(50);
    }
    const [port] = (await portFile.text()).split("\n");
    const opened = await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: "PUT" });
    const { webSocketDebuggerUrl } = Schema.decodeUnknownSync(Target)(await opened.text());
    const socket = new WebSocket(webSocketDebuggerUrl);
    await new Promise((resolve) => socket.addEventListener("open", resolve, { once: true }));

    const waiting = new Map<number, PromiseWithResolvers<void>>();
    socket.addEventListener("message", ({ data }) => {
      const message = Schema.decodeUnknownSync(Message)(data);
      if ("params" in message) {
        const text = message.params.args[0]?.value;
        // React's advertisement for its tools begins with a style
        if (message.params.type === "info" && text?.startsWith("%c") === false) console.info(text);
        return;
      }
      if (!("id" in message)) return;
      const problem =
        message.error?.message ?? message.result?.exceptionDetails?.exception?.description;
      const call = waiting.get(message.id);
      if (message.error === undefined && message.result?.exceptionDetails === undefined)
        call?.resolve();
      // The rest says where in the page it happened
      else call?.reject(new Error(problem?.split("\n")[0] ?? "the page failed"));
    });
    const send = async (method: string, params: Readonly<Record<string, string | boolean>>) => {
      const id = waiting.size + 1;
      const call = Promise.withResolvers<void>();
      waiting.set(id, call);
      socket.send(JSON.stringify({ id, method, params }));
      await call.promise;
    };

    await send("Network.setCookie", { ...cookie, url });
    await send("Runtime.enable", {});
    await send("Page.enable", {});
    await send("Page.navigate", { url });
    await send("Runtime.evaluate", {
      expression: `new Promise((resolve) => document.readyState === "complete" ? resolve() : addEventListener("load", resolve)).then(() => { ${code} })`,
      awaitPromise: true,
    });
    socket.close();
  } finally {
    chrome.kill();
    await chrome.exited;
    rmSync(profile, { recursive: true, force: true });
  }
};
