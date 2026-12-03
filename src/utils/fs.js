import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";

export async function pathExists(targetPath) {
  try {
    await fs.access(targetPath);
    return true;
  } catch {
    return false;
  }
}

export async function ensureDir(targetPath) {
  await fs.mkdir(targetPath, { recursive: true });
}

export function resolveHomeDir() {
  return process.env.CODEX_HOME || path.join(os.homedir(), ".codex");
}

export function isInside(parentPath, candidatePath) {
  const relative = path.relative(parentPath, candidatePath);
  return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
}

export function clampText(value, maxChars = 12000) {
  if (value.length <= maxChars) {
    return value;
  }

  return `${value.slice(0, maxChars)}\n\n... [truncated ${value.length - maxChars} chars]`;
}
