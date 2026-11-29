// A minimal MCP client for the tests: starts `modelith mcp <folder>` and calls one tool.
// Messages are JSON-RPC, one per line on standard input and output.

import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";

/**
 * Runs `modelith mcp` on a project folder and calls one of its tools.
 *
 * @param {string} folder - the project folder (with `modelith.json`)
 * @param {string} tool - the tool name, such as `list_problems`
 * @param {object} [args] - the tool's arguments
 * @returns {Promise<unknown>} the JSON that the tool returned
 * @example
 * await callTool("/tmp/project", "list_problems") // → [{ file: "model.sysml", diagnostic: { … } }]
 */
export async function callTool(folder, tool, args = {}) {
  const server = spawn(process.execPath, [modelithBin(), "mcp", folder], { stdio: ["pipe", "pipe", "inherit"] });
  const lines = createInterface({ input: server.stdout });
  const replies = new Map();
  const waiting = new Map();
  lines.on("line", (line) => {
    const message = JSON.parse(line);
    if (message.id === undefined) return;
    const resolve = waiting.get(message.id);
    if (resolve) resolve(message);
    else replies.set(message.id, message);
  });
  const request = (id, method, params) => {
    server.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`);
    return replies.has(id) ? Promise.resolve(replies.get(id)) : new Promise((resolve) => waiting.set(id, resolve));
  };
  try {
    await request(1, "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "plugin-tests", version: "0" } });
    server.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" })}\n`);
    const reply = await request(2, "tools/call", { name: tool, arguments: args });
    if (reply.error) throw new Error(`${tool}: ${reply.error.message}`);
    if (reply.result.isError) throw new Error(`${tool}: ${reply.result.content[0].text}`);
    return JSON.parse(reply.result.content[0].text);
  } finally {
    server.kill();
  }
}

/** Finds the `modelith` command of the installed modelith-cli package (its `bin` in package.json). */
function modelithBin() {
  const packageDir = fileURLToPath(new URL("../node_modules/modelith-cli/", import.meta.url));
  const { bin } = JSON.parse(readFileSync(join(packageDir, "package.json"), "utf8"));
  return join(packageDir, typeof bin === "string" ? bin : bin.modelith);
}
