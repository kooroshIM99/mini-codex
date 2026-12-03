import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { resolveLlmConfig } from "../src/core/config.js";

const names = ["LLM_API_KEY", "LLM_BASE_URL", "LLM_MODEL_NAME"];
const saved = Object.fromEntries(names.map((name) => [name, process.env[name]]));
afterEach(() => {
  for (const name of names) {
    if (saved[name] === undefined) delete process.env[name];
    else process.env[name] = saved[name];
  }
});

test("an unconfigured checkout has no embedded provider credential", () => {
  delete process.env.LLM_API_KEY;
  assert.equal(resolveLlmConfig().apiKey, "");
});

test("provider configuration can be supplied through the environment", () => {
  process.env.LLM_API_KEY = "local-test-credential";
  process.env.LLM_BASE_URL = "https://provider.example/v1";
  process.env.LLM_MODEL_NAME = "test-model";
  const config = resolveLlmConfig();
  assert.equal(config.apiKey, "local-test-credential");
  assert.equal(config.baseURL, "https://provider.example/v1");
  assert.equal(config.model, "test-model");
});

test("explicit invocation settings override environment configuration", () => {
  process.env.LLM_MODEL_NAME = "environment-model";
  const config = resolveLlmConfig({ model: "explicit-model" });
  assert.equal(config.model, "explicit-model");
});
