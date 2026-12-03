import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";

import { ensureDir, pathExists } from "../utils/fs.js";

export class SessionStore {
  constructor(rootDir) {
    this.rootDir = path.join(rootDir, ".mini-codex", "sessions");
  }

  async create({ cwd }) {
    await ensureDir(this.rootDir);
    const id = `${new Date().toISOString().replace(/[:.]/g, "-")}-${crypto.randomBytes(3).toString("hex")}`;
    const session = {
      id,
      cwd,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      turns: [],
      responseItems: [],
      toolEvents: [],
    };
    await this.save(session);
    return session;
  }

  async save(session) {
    session.updatedAt = new Date().toISOString();
    await ensureDir(this.rootDir);
    await fs.writeFile(this.resolvePath(session.id), JSON.stringify(session, null, 2));
  }

  async load(sessionId) {
    const filePath = this.resolvePath(sessionId);
    if (!(await pathExists(filePath))) {
      throw new Error(`Session not found: ${sessionId}`);
    }

    const raw = await fs.readFile(filePath, "utf8");
    return JSON.parse(raw);
  }

  resolvePath(sessionId) {
    return path.join(this.rootDir, `${sessionId}.json`);
  }
}
