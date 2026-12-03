import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";

import { pathExists } from "../utils/fs.js";

export async function discoverSkills(cwd) {
  const skillDirs = [];
  let current = path.resolve(cwd);

  while (true) {
    skillDirs.push(path.join(current, ".agents", "skills"));
    const parent = path.dirname(current);
    if (parent === current) {
      break;
    }
    current = parent;
  }

  skillDirs.push(path.join(os.homedir(), ".agents", "skills"));

  const catalog = [];

  for (const skillDir of skillDirs) {
    if (!(await pathExists(skillDir))) {
      continue;
    }

    const entries = await fs.readdir(skillDir, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isDirectory()) {
        continue;
      }

      const filePath = path.join(skillDir, entry.name, "SKILL.md");
      if (!(await pathExists(filePath))) {
        continue;
      }

      const raw = await fs.readFile(filePath, "utf8");
      const metadata = parseFrontmatter(raw);
      catalog.push({
        name: metadata.name || entry.name,
        description: metadata.description || "No description provided.",
        path: filePath,
      });
    }
  }

  const seen = new Set();
  return catalog.filter((skill) => {
    const key = `${skill.name}:${skill.path}`;
    if (seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });
}

export function selectSkillsForInput(input, catalog) {
  const requestedNames = new Set(
    [...input.matchAll(/\$([a-zA-Z0-9_-]+)/g)].map((match) => match[1]),
  );

  return catalog.filter((skill) => requestedNames.has(skill.name));
}

export async function loadSkill(skill) {
  const content = await fs.readFile(skill.path, "utf8");
  return {
    ...skill,
    content,
  };
}

function parseFrontmatter(value) {
  const match = value.match(/^---\n([\s\S]*?)\n---/);
  if (!match) {
    return {};
  }

  const metadata = {};
  for (const line of match[1].split("\n")) {
    const divider = line.indexOf(":");
    if (divider === -1) {
      continue;
    }
    const key = line.slice(0, divider).trim();
    const rawValue = line.slice(divider + 1).trim();
    metadata[key] = rawValue.replace(/^"|"$/g, "");
  }
  return metadata;
}
