import OpenAI from "openai";

import { loadInstructionChain } from "./instructions.js";
import { discoverSkills, loadSkill, selectSkillsForInput } from "./skills.js";

const BASE_INSTRUCTIONS = `
You are Mini Codex, a coding agent.

Operate like a careful software engineer:
- Read before editing when the task depends on existing code.
- Use tools instead of guessing file contents.
- Keep changes scoped.
- Ask for shell approval only when a command is necessary.
- Do not fabricate command output or file contents.
- When AGENTS.md or an active skill adds constraints, follow them.
- Be concise but concrete in your final answers.
`.trim();

export class MiniCodexAgent {
  constructor({ apiKey, baseURL, model, cwd, toolRegistry, sessionStore }) {
    this.client = apiKey ? new OpenAI({ apiKey, baseURL }) : null;
    this.baseURL = baseURL;
    this.model = model;
    this.cwd = cwd;
    this.toolRegistry = toolRegistry;
    this.sessionStore = sessionStore;
  }

  async boot(session) {
    const instructions = await loadInstructionChain(this.cwd);
    const skills = await discoverSkills(this.cwd);
    return {
      session,
      instructions,
      skills,
    };
  }

  async runTurn(runtime, userText) {
    if (!this.client) {
      throw new Error("LLM_API_KEY is not set.");
    }

    const selectedSkills = selectSkillsForInput(userText, runtime.skills);
    const activeSkills = await Promise.all(selectedSkills.map((skill) => loadSkill(skill)));

    let input = [
      ...runtime.session.responseItems,
      {
        role: "user",
        content: [{ type: "input_text", text: userText }],
      },
    ];

    const instructions = composeInstructions(runtime.instructions.text, activeSkills);
    const toolEvents = [];
    let finalResponse = null;
    let guard = 0;

    while (guard < 12) {
      guard += 1;
      const response = await this.client.responses.create({
        model: this.model,
        input,
        instructions,
        tools: this.toolRegistry.definitions,
      });

      const functionCalls = response.output.filter((item) => item.type === "function_call");
      if (!functionCalls.length) {
        finalResponse = response;
        input = [...input, ...response.output];
        break;
      }

      const outputs = [];
      for (const call of functionCalls) {
        const args = JSON.parse(call.arguments || "{}");
        const result = await this.toolRegistry.execute(call.name, args);
        toolEvents.push({
          tool: call.name,
          args,
          result,
          at: new Date().toISOString(),
        });
        outputs.push({
          type: "function_call_output",
          call_id: call.call_id,
          output: JSON.stringify(result),
        });
      }

      input = [...input, ...response.output, ...outputs];
    }

    if (!finalResponse) {
      throw new Error("Agent hit the tool loop limit before producing a final answer.");
    }

    runtime.session.turns.push({
      user: userText,
      assistant: finalResponse.output_text,
      activeSkills: activeSkills.map((skill) => skill.name),
      at: new Date().toISOString(),
    });
    runtime.session.responseItems = input;
    runtime.session.toolEvents.push(...toolEvents);
    await this.sessionStore.save(runtime.session);

    return {
      text: finalResponse.output_text,
      activeSkills: activeSkills.map((skill) => skill.name),
      toolEvents,
    };
  }
}

function composeInstructions(agentGuidance, activeSkills) {
  const chunks = [BASE_INSTRUCTIONS];

  if (agentGuidance) {
    chunks.push(`AGENTS.md guidance:\n${agentGuidance}`);
  }

  if (activeSkills.length) {
    chunks.push(
      activeSkills
        .map((skill) => `Active skill: ${skill.name}\n${skill.content}`)
        .join("\n\n"),
    );
  }

  return chunks.join("\n\n");
}
