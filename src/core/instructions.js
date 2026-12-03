import fs from "node:fs/promises";
import path from "node:path";

import { pathExists, resolveHomeDir } from "../utils/fs.js";

const DEFAULT_FALLBACKS = [];
const DEFAULT_MAX_BYTES = 32 * 1024;

export async function loadInstructionChain(cwd) {
  const sources = [];
  const chunks = [];
  let totalBytes = 0;

  const globalFile = await discoverGlobalInstructions();
  if (globalFile) {
    const content = await readNonEmptyFile(globalFile);
    if (content) {
      totalBytes += Buffer.byteLength(content);
      chunks.push(content);
      sources.push(globalFile);
    }
  }

  const projectRoot = await findProjectRoot(cwd);
  const chainDirs = projectRoot ? directoriesFromRoot(projectRoot, cwd) : [cwd];

  for (const dir of chainDirs) {
    const file = await discoverInstructionFile(dir, DEFAULT_FALLBACKS);
    if (!file) {
      continue;
    }

    const content = await readNonEmptyFile(file);
    if (!content) {
      continue;
    }

    const nextBytes = Buffer.byteLength(content);
    if (totalBytes + nextBytes > DEFAULT_MAX_BYTES) {
      break;
    }

    totalBytes += nextBytes;
    chunks.push(content);
    sources.push(file);
  }

  return {
    text: chunks.join("\n\n").trim(),
    sources,
  };
}

async function discoverGlobalInstructions() {
  const homeDir = resolveHomeDir();
  const candidates = [
    path.join(homeDir, "AGENTS.override.md"),
    path.join(homeDir, "AGENTS.md"),
  ];

  for (const candidate of candidates) {
    if (await readNonEmptyFile(candidate)) {
      return candidate;
    }
  }

  return null;
}

async function discoverInstructionFile(dir, fallbackNames) {
  const candidates = [
    path.join(dir, "AGENTS.override.md"),
    path.join(dir, "AGENTS.md"),
    ...fallbackNames.map((name) => path.join(dir, name)),
  ];

  for (const candidate of candidates) {
    if (await readNonEmptyFile(candidate)) {
      return candidate;
    }
  }

  return null;
}

async function readNonEmptyFile(filePath) {
  if (!(await pathExists(filePath))) {
    return "";
  }

  const content = await fs.readFile(filePath, "utf8");
  return content.trim();
}

async function findProjectRoot(cwd) {
  let current = path.resolve(cwd);

  while (true) {
    if (await pathExists(path.join(current, ".git"))) {
      return current;
    }

    const parent = path.dirname(current);
    if (parent === current) {
      return null;
    }
    current = parent;
  }
}

function directoriesFromRoot(rootDir, cwd) {
  const output = [];
  let current = path.resolve(cwd);

  while (true) {
    output.push(current);
    if (current === rootDir) {
      break;
    }
    current = path.dirname(current);
  }

  return output.reverse();
}
