import { spawn } from "node:child_process";
import { existsSync, openSync, appendFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { port, projectId } from "./local.mjs";

const origin = "http://127.0.0.1:" + port;
const restart = process.argv.includes("--restart");
const log = openSync("glyphian.log", "a");
function launch(command, args, stdio = "ignore") {
  const child = spawn(command, args, {
    detached: true,
    windowsHide: true,
    stdio,
  });
  child.unref();
}
async function check() {
  const res = await fetch(origin + "/__glyphian", {
    signal: AbortSignal.timeout(900),
  }).catch(() => null);
  if (!res) return;
  if (!res.ok || res.headers.get("x-glyphian") !== projectId)
    throw Error("Port is occupied by another application");
  return res.text();
}
async function run() {
  const current = await check();
  if (!current)
    launch(
      process.execPath,
      [resolve("node_modules/vite/bin/vite.js")],
      ["ignore", log, log],
    );
  else if (restart) writeFileSync(".glyphian-restart", String(Date.now()));
  for (let i = 0; i < 100; i++) {
    const id = await check();
    if (id && (!restart || current !== id)) {
      console.log("Glyphian ready", origin, id);
      if (!restart && !process.argv.includes("--no-open")) {
        const browser = [
          process.env.ProgramFiles,
          process.env.LOCALAPPDATA,
          process.env["ProgramFiles(x86)"],
        ]
          .filter(Boolean)
          .flatMap((dir) =>
            [
              "Google/Chrome/Application/chrome.exe",
              "Microsoft/Edge/Application/msedge.exe",
            ].map((p) => resolve(dir, p)),
          )
          .find(existsSync);
        if (browser) launch(browser, ["--app=" + origin, "--start-maximized"]);
        else launch("explorer.exe", [origin]);
      }
      return;
    }
    await wait(180);
  }
  throw Error("Timed out waiting for Glyphian");
}
run().catch((err) => {
  appendFileSync(log, String(err) + "\n");
  console.error(err);
  process.exitCode = 1;
});
