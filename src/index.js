#!/usr/bin/env node

import path from "node:path";
import process from "node:process";
import readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";

import { MiniCodexAgent } from "./core/agent.js";
import { resolveLlmConfig } from "./core/config.js";
import { SessionStore } from "./core/session-store.js";
import { createToolRegistry } from "./tools/registry.js";

const args = parseArgs(process.argv.slice(2));

if (args.help) {
  printHelp();
  process.exit(0);
}

const workspaceRoot = path.resolve(args.cwd || process.cwd());
const llm = resolveLlmConfig(args);

const rl = readline.createInterface({ input, output });

try {
  const sessionStore = new SessionStore(workspaceRoot);
  const session = args.session
    ? await sessionStore.load(args.session)
    : await sessionStore.create({ cwd: workspaceRoot });

  const toolRegistry = createToolRegistry({
    workspaceRoot,
    onToolEvent(event) {
      output.write(`\n[tool] ${event.name}\n`);
    },
    async approvalPrompt(request) {
      output.write(
        `\n[approval]\ncommand: ${request.command}\ncwd: ${request.cwd}\nreason: ${request.justification}\n`,
      );
      const answer = await rl.question("Approve command? [y/N] ");
      return answer.trim().toLowerCase() === "y";
    },
  });

  const agent = new MiniCodexAgent({
    apiKey: llm.apiKey,
    baseURL: llm.baseURL,
    model: llm.model,
    cwd: workspaceRoot,
    toolRegistry,
    sessionStore,
  });

  const runtime = await agent.boot(session);

  output.write(
    `Mini Codex ready.\nworkspace: ${workspaceRoot}\nsession: ${runtime.session.id}\nmodel: ${llm.model}\nbase URL: ${llm.baseURL}\n\n`,
  );
  if (!llm.apiKey) {
    output.write("Warning: LLM_API_KEY is not set. Informational commands work, but agent turns will fail until you set it.\n\n");
  }

  if (args.prompt) {
    const result = await agent.runTurn(runtime, args.prompt);
    output.write(`${result.text}\n`);
    process.exit(0);
  }

  while (true) {
    let userText;
    try {
      userText = await rl.question("> ");
    } catch {
      break;
    }
    const trimmed = userText.trim();
    if (!trimmed) {
      continue;
    }

    if (trimmed === "/exit") {
      break;
    }
    if (trimmed === "/help") {
      printHelp();
      continue;
    }
    if (trimmed === "/session") {
      output.write(`${runtime.session.id}\n`);
      continue;
    }
    if (trimmed === "/instructions") {
      output.write(`\nSources:\n${runtime.instructions.sources.map((source) => `- ${source}`).join("\n") || "- none"}\n\n`);
      output.write(`${runtime.instructions.text || "No AGENTS guidance loaded."}\n\n`);
      continue;
    }
    if (trimmed === "/skills") {
      output.write(
        `${runtime.skills.map((skill) => `- ${skill.name}: ${skill.description}`).join("\n") || "No skills found."}\n`,
      );
      continue;
    }

    try {
      const result = await agent.runTurn(runtime, trimmed);
      if (result.activeSkills.length) {
        output.write(`[skills] ${result.activeSkills.join(", ")}\n`);
      }
      output.write(`${result.text}\n\n`);
    } catch (error) {
      output.write(`Error: ${error.message}\n\n`);
    }
  }
} catch (error) {
  output.write(`Startup error: ${error.message}\n`);
  process.exitCode = 1;
} finally {
  rl.close();
}

function parseArgs(argv) {
  const parsed = {};
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (token === "--help" || token === "-h") {
      parsed.help = true;
    } else if (token === "--prompt") {
      parsed.prompt = argv[index + 1];
      index += 1;
    } else if (token === "--model") {
      parsed.model = argv[index + 1];
      index += 1;
    } else if (token === "--api-key") {
      parsed.apiKey = argv[index + 1];
      index += 1;
    } else if (token === "--base-url") {
      parsed.baseURL = argv[index + 1];
      index += 1;
    } else if (token === "--cwd") {
      parsed.cwd = argv[index + 1];
      index += 1;
    } else if (token === "--session") {
      parsed.session = argv[index + 1];
      index += 1;
    }
  }
  return parsed;
}

function printHelp() {
  output.write(`
Mini Codex

Usage:
  npm start
  npm start -- --prompt "Summarize this repo"
  npm start -- --session <id>

Flags:
  --model <name>
  --api-key <key>
  --base-url <url>
  --cwd <path>
  --prompt <text>
  --session <id>
  --help

Interactive commands:
  /help
  /skills
  /instructions
  /session
  /exit
`);
}
