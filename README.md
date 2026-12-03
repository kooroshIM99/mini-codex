![Mini Codex: architecture overview](docs/assets/overview.svg)

# Mini Codex

**A small JavaScript coding-agent CLI for learning how instructions, tools, and sessions fit together.**

Node.js · JavaScript ESM · OpenAI-Compatible API · Local Sessions

An educational coding-agent harness built from small modules. It discovers repository instructions, catalogs skills for lazy loading, connects a model to file and shell tools, and saves local conversations so a session can continue later.

The project is intentionally compact: a useful codebase for reading the mechanics of an agent rather than treating a large framework as a black box.

## Architecture

```mermaid
flowchart TD
  CLI[CLI input] --> Instructions[Discover AGENTS guidance]
  Instructions --> Catalog[Available skills and tools]
  Catalog --> Model[Model decision]
  Model --> Call[Select file or shell action]
  Call --> Approval[Approval when required]
  Approval --> Tool[Execute tool]
  Tool --> Observation[Tool result]
  Observation --> Model
  Model --> Reply[Response]
  Reply --> Session[(Local session store)]
```

## Implemented features

- Hierarchical `AGENTS.md` and override discovery.
- Skill catalogs and lazy loading of `SKILL.md` content.
- A model/tool/observation loop.
- File and shell tools with an approval interaction.
- Saved sessions and explicit session selection.
- Inspectable CLI commands for loaded instructions and skills.

## Run

Requires Node.js 18+ and `rg` for the search tool.

```bash
npm ci
export LLM_API_KEY="your-provider-key"
export LLM_BASE_URL="https://your-provider.example/v1"
export LLM_MODEL_NAME="your-model"
npm start
```

Example commands:

```bash
npm start -- --cwd /path/to/project --prompt "Summarize this repository"
npm start -- --session SESSION_ID
```

| Interactive command | Purpose |
| --- | --- |
| `/help` | Show commands. |
| `/instructions` | Inspect loaded repository guidance. |
| `/skills` | Inspect the skill catalog. |
| `/session` | Show session information. |
| `/exit` | Leave the CLI. |

Model and base URL also have CLI overrides. Prefer environment variables for the provider key so it is not placed in shell-command history.

## Read the implementation

| File | Responsibility |
| --- | --- |
| [index.js](src/index.js) | CLI entry point and argument parsing. |
| [agent.js](src/core/agent.js) | Main agent loop. |
| [instructions.js](src/core/instructions.js) | Instruction discovery. |
| [skills.js](src/core/skills.js) | Skill catalog and content loading. |
| [session-store.js](src/core/session-store.js) | Session persistence. |
| [registry.js](src/tools/registry.js) | Tool schemas and execution. |

## Verification and current limits

```bash
npm run check
npm test
```

The package check validates the entrypoint. In the **2026-12-03 documentation audit**, `node --check` was also run successfully on all 8 JavaScript modules under `src/`. These are syntax checks, not unit tests, model evaluations, or proof of a security sandbox.

The published [config.js](src/core/config.js) has no embedded provider credential. Three configuration regression tests verify the empty default, environment configuration, and explicit invocation precedence. Local `.mini-codex` state and generated task files should not be mistaken for application source.

Mini Codex and Koorosh Harness demonstrate different scopes: this project is the smaller JavaScript learning implementation; the separate Harness project adds a more developed runtime, web interface, and deterministic test suite.
