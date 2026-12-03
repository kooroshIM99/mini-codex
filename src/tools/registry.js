import fs from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";

import { clampText, ensureDir, isInside, pathExists } from "../utils/fs.js";

export function createToolRegistry({ workspaceRoot, approvalPrompt, onToolEvent }) {
  const tools = {
    read_file: {
      description: "Read a local file inside the workspace. Use this before editing or summarizing code.",
      parameters: {
        type: "object",
        additionalProperties: false,
        properties: {
          path: { type: "string", description: "Relative or absolute path to the file." },
          start_line: { type: "integer", description: "Optional 1-based start line." },
          end_line: { type: "integer", description: "Optional 1-based end line." }
        },
        required: ["path"]
      },
      execute: async ({ path: targetPath, start_line: startLine, end_line: endLine }) => {
        const resolved = resolveWorkspacePath(workspaceRoot, targetPath);
        const content = await fs.readFile(resolved, "utf8");
        const lines = content.split("\n");
        const from = startLine ? Math.max(1, startLine) : 1;
        const to = endLine ? Math.min(lines.length, endLine) : lines.length;
        const window = lines
          .slice(from - 1, to)
          .map((line, index) => `${from + index}: ${line}`)
          .join("\n");
        return {
          path: resolved,
          content: clampText(window),
        };
      },
    },
    write_file: {
      description: "Write full content to a file inside the workspace.",
      parameters: {
        type: "object",
        additionalProperties: false,
        properties: {
          path: { type: "string", description: "Target file path." },
          content: { type: "string", description: "Full content to write." }
        },
        required: ["path", "content"]
      },
      execute: async ({ path: targetPath, content }) => {
        const resolved = resolveWorkspacePath(workspaceRoot, targetPath);
        await ensureDir(path.dirname(resolved));
        await fs.writeFile(resolved, content, "utf8");
        return { ok: true, path: resolved, bytes: Buffer.byteLength(content) };
      },
    },
    replace_in_file: {
      description: "Replace exact text in a file without rewriting unrelated content.",
      parameters: {
        type: "object",
        additionalProperties: false,
        properties: {
          path: { type: "string" },
          search: { type: "string" },
          replace: { type: "string" },
          replace_all: { type: "boolean", description: "Replace every match when true." }
        },
        required: ["path", "search", "replace"]
      },
      execute: async ({ path: targetPath, search, replace, replace_all: replaceAll = false }) => {
        const resolved = resolveWorkspacePath(workspaceRoot, targetPath);
        const content = await fs.readFile(resolved, "utf8");
        if (!content.includes(search)) {
          throw new Error("Search text not found in file.");
        }
        const nextContent = replaceAll ? content.split(search).join(replace) : content.replace(search, replace);
        await fs.writeFile(resolved, nextContent, "utf8");
        return { ok: true, path: resolved };
      },
    },
    list_files: {
      description: "List files and folders inside the workspace.",
      parameters: {
        type: "object",
        additionalProperties: false,
        properties: {
          path: { type: "string", description: "Directory to inspect." },
          max_depth: { type: "integer", description: "Maximum depth to recurse." }
        },
        required: []
      },
      execute: async ({ path: targetPath = ".", max_depth: maxDepth = 2 }) => {
        const resolved = resolveWorkspacePath(workspaceRoot, targetPath);
        const entries = [];
        await walk(resolved, 0, maxDepth, entries);
        return {
          path: resolved,
          entries: entries.slice(0, 200),
        };
      },
    },
    search_files: {
      description: "Search text across files in the workspace using ripgrep.",
      parameters: {
        type: "object",
        additionalProperties: false,
        properties: {
          query: { type: "string" },
          path: { type: "string", description: "Directory to search from." }
        },
        required: ["query"]
      },
      execute: async ({ query, path: targetPath = "." }) => {
        const resolved = resolveWorkspacePath(workspaceRoot, targetPath);
        let output;
        try {
          output = await exec(["rg", "--line-number", "--hidden", "--smart-case", query, resolved], workspaceRoot);
        } catch {
          output = await exec(["grep", "-RIn", query, resolved], workspaceRoot);
        }
        return {
          path: resolved,
          output: clampText(output.stdout || output.stderr || "No matches."),
        };
      },
    },
    run_command: {
      description: "Run a shell command inside the workspace. Always explain why you need it.",
      parameters: {
        type: "object",
        additionalProperties: false,
        properties: {
          command: { type: "string", description: "Command to run." },
          cwd: { type: "string", description: "Working directory relative to the workspace." },
          justification: { type: "string", description: "Why this command is necessary." }
        },
        required: ["command", "justification"]
      },
      execute: async ({ command, cwd = ".", justification }) => {
        const resolvedCwd = resolveWorkspacePath(workspaceRoot, cwd);
        const approved = await approvalPrompt({
          kind: "run_command",
          command,
          cwd: resolvedCwd,
          justification,
        });

        if (!approved) {
          return {
            ok: false,
            rejected: true,
            message: "User rejected the command.",
          };
        }

        const output = await exec(["zsh", "-lc", command], resolvedCwd);
        return {
          ok: true,
          cwd: resolvedCwd,
          stdout: clampText(output.stdout),
          stderr: clampText(output.stderr),
          exit_code: output.exitCode,
        };
      },
    },
  };

  const definitions = Object.entries(tools).map(([name, tool]) => ({
    type: "function",
    name,
    description: tool.description,
    parameters: tool.parameters,
  }));

  return {
    definitions,
    async execute(name, args) {
      const tool = tools[name];
      if (!tool) {
        throw new Error(`Unknown tool: ${name}`);
      }

      onToolEvent?.({ name, args });
      return tool.execute(args);
    },
  };
}

function resolveWorkspacePath(workspaceRoot, targetPath) {
  const resolved = path.resolve(workspaceRoot, targetPath);
  if (!isInside(workspaceRoot, resolved)) {
    throw new Error(`Path escapes workspace: ${targetPath}`);
  }
  return resolved;
}

async function walk(currentPath, depth, maxDepth, entries) {
  if (!(await pathExists(currentPath))) {
    throw new Error(`Path not found: ${currentPath}`);
  }

  if (depth > maxDepth) {
    return;
  }

  const stats = await fs.stat(currentPath);
  if (stats.isFile()) {
    entries.push(currentPath);
    return;
  }

  const children = await fs.readdir(currentPath, { withFileTypes: true });
  for (const child of children) {
    const nextPath = path.join(currentPath, child.name);
    entries.push(nextPath);
    if (child.isDirectory()) {
      await walk(nextPath, depth + 1, maxDepth, entries);
    }
  }
}

async function exec(argv, cwd) {
  return new Promise((resolve, reject) => {
    const child = spawn(argv[0], argv.slice(1), {
      cwd,
      env: process.env,
      stdio: ["ignore", "pipe", "pipe"],
    });

    let stdout = "";
    let stderr = "";

    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString();
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });
    child.on("error", reject);
    child.on("close", (exitCode) => {
      resolve({ stdout, stderr, exitCode });
    });
  });
}
