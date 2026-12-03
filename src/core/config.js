export const DEFAULT_LLM_CONFIG = {
  apiKey: "",
  baseURL: "https://api.gapgpt.app/v1",
  model: "gpt-4.1-mini",
};

export function resolveLlmConfig(args = {}) {
  return {
    apiKey: args.apiKey || process.env.LLM_API_KEY || DEFAULT_LLM_CONFIG.apiKey,
    baseURL: args.baseURL || process.env.LLM_BASE_URL || DEFAULT_LLM_CONFIG.baseURL,
    model: args.model || process.env.LLM_MODEL_NAME || DEFAULT_LLM_CONFIG.model,
  };
}
