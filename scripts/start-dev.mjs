import { spawn } from "child_process";
import path from "path";
import { fileURLToPath } from "url";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const children = [
  spawn(process.execPath, [path.join(root, "server.js")], { cwd: root, stdio: "inherit", env: process.env }),
  spawn(process.execPath, [path.join(root, "scripts", "chart-services.mjs")], { cwd: root, stdio: "inherit", env: process.env }),
];

function stop() {
  for (const child of children) child.kill("SIGTERM");
}

process.on("SIGINT", stop);
process.on("SIGTERM", stop);
for (const child of children) child.on("exit", (code) => {
  if (code && !process.signalCode) process.exitCode = code;
});
