import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import { clientName, providerFor, providerName, quotaProviderName, vendorFor } from "../src/vendors.ts";

test("models the logo table recognises get the same vendor as their label", () => {
  for (const [model, label, logo] of [
    ["qwen-max", "Qwen", "qwen"],
    ["mistral-large", "Mistral", "mistral"],
    ["llama-3.1-70b", "Meta", "meta"],
    ["o3-mini", "OpenAI", "codex"],
    ["gemma-3-27b", "Google", "gemini"],
    ["minimax-m2", "MiniMax", "minimax"],
    ["command-r-plus", "Cohere", "cohere"],
    ["k2", "Kimi", "kimi"],
  ]) {
    assert.equal(providerName(providerFor(model)), label, model);
    assert.equal(vendorFor(model)?.logo, logo, model);
  }
});

test("StepFun models are StepFun's, including through gateways", () => {
  // Ids from StepFun's price list and the routes tokscale prices them through.
  for (const model of [
    "step-5-preview",
    "step-3.7-flash",
    "step-3.5-flash-2603",
    "step-1o-turbo-vision",
    "step-audio-r1.5",
    "step-tts-2",
    "Step-3.7-Flash",
    "stepfun/step-5-preview",
    "deepinfra/stepfun-ai/Step-3.7-Flash",
    "openrouter/stepfun/step-3.7-flash",
  ]) {
    assert.equal(providerName(providerFor(model)), "StepFun", model);
    assert.equal(vendorFor(model)?.logo, "stepfun", model);
  }
  // "step" alone is an ordinary word, not a model family.
  assert.equal(providerFor("multistep-planner"), "other");
  assert.equal(providerFor("step-by-step"), "other");
  assert.equal(providerFor("gpt-5-step-2"), "openai");
});

test("unknown models are labelled in Chinese instead of the raw key", () => {
  assert.equal(providerFor("house-model-7"), "other");
  assert.equal(providerName("other"), "其他");
});

test("a local runner's name does not make a model Meta's", () => {
  assert.equal(providerFor("ollama"), "other");
  assert.equal(providerFor("ollama/qwen2.5"), "qwen");
  assert.equal(providerFor("ollama-llama3"), "meta");
});

test("service-reported client ids keep their product names", () => {
  assert.equal(providerName("droid"), "Factory Droid");
  assert.equal(providerName("stepfun"), "StepFun");
  assert.equal(providerName("mimo"), "Xiaomi MiMo");
  assert.equal(clientName("gemini"), "Gemini CLI");
  assert.equal(clientName("kimi"), "Kimi Code");
  assert.equal(clientName("stepfun"), "阶跃星辰");
  assert.equal(clientName("alibaba"), "阿里云百炼");
  assert.equal(clientName("fx"), "FX");
  assert.equal(clientName("mcode"), "MiniMax Code");
  assert.equal(clientName("droid"), "Factory Droid");
  assert.equal(clientName("kilo"), "Kilo Code");
  // v0.71–v0.74: Goose usage and Notion AI allowances.
  assert.equal(clientName("goose"), "Goose");
  assert.equal(providerName("notion"), "Notion AI");
  // v0.80: OmO Native usage and Muse Code allowances.
  assert.equal(clientName("senpi"), "OmO Native");
  // v0.84–v0.87: the allowance provider became "Muse" (CLI and web), while
  // usage still comes from the Muse Code client; Manus and OpenDesign quotas.
  assert.equal(providerName("muse"), "Muse");
  assert.equal(clientName("muse"), "Muse Code");
  assert.equal(quotaProviderName("muse", "cli"), "Muse Code");
  assert.equal(quotaProviderName("muse", "web"), "Muse");
  assert.equal(quotaProviderName("muse"), "Muse");
  assert.equal(quotaProviderName("cursor", "cli"), "Cursor");
  assert.equal(providerName("manus"), "Manus");
  assert.equal(providerName("opendesign"), "OpenDesign");
  // v0.88–v0.95: five more usage clients. Mistral's client is the Vibe CLI;
  // its allowance row and its models keep the company name.
  assert.equal(clientName("mistral"), "Mistral Vibe");
  assert.equal(providerName("mistral"), "Mistral");
  assert.equal(clientName("prime-agent"), "Prime Agent");
  assert.equal(clientName("jcode"), "Jcode");
  assert.equal(clientName("junie"), "Junie");
  assert.equal(clientName("opencodereview"), "OpenCodeReview");
});

test("Inkling models are Thinking Machines', a -thinking suffix is not", () => {
  for (const model of ["inkling-2-small", "openrouter/thinking-machines/inkling-2", "thinkingmachines/inkling"]) {
    assert.equal(providerName(providerFor(model)), "Thinking Machines", model);
    assert.equal(vendorFor(model)?.logo, "thinkingmachines", model);
  }
  assert.equal(providerFor("claude-opus-4-5-thinking"), "anthropic");
  assert.equal(providerFor("house-model-thinking"), "other");
});

test("all official limit providers resolve to formatted product names", () => {
  const named: [string, string][] = [
    ["claude", "Claude Code"],
    ["codex", "Codex"],
    ["opencode", "OpenCode"],
    ["cursor", "Cursor"],
    ["antigravity", "Antigravity"],
    ["cline", "Cline"],
    ["factory", "Factory Droid"],
    ["kimi", "Kimi"],
    ["grok", "Grok"],
    ["copilot", "GitHub Copilot"],
    ["zed", "Zed"],
    ["commandcode", "Command Code"],
    ["mimo", "Xiaomi MiMo"],
    ["muse", "Muse"],
    ["zai", "GLM"],
    ["zaiteam", "GLM Team"],
    ["kiro", "Kiro"],
    ["workbuddy", "WorkBuddy"],
    ["qoder", "Qoder"],
    ["deepseek", "DeepSeek"],
    ["devin", "Devin"],
    ["minimax", "MiniMax"],
    ["typesafe", "TypeSafe"],
    ["openrouter", "OpenRouter"],
    ["volcengine", "Volcengine"],
    ["ollama", "Ollama"],
    ["trae", "Trae"],
    ["alibaba", "Alibaba Cloud"],
    ["stepfun", "StepFun"],
    ["notion", "Notion AI"],
    ["manus", "Manus"],
    ["opendesign", "OpenDesign"],
    ["mistral", "Mistral"],
    ["hark", "Hark"],
    ["thirdparty", "第三方接口"],
  ];
  for (const [id, expected] of named) assert.equal(providerName(id), expected, id);
  // The list above must cover the vendored catalogue: a kernel update that
  // adds a provider fails here until the dashboard names it.
  const require = createRequire(import.meta.url);
  const { LIMIT_PROVIDER_IDS } = require("../../tm-core/vendor/src/shared/limits/providers.js");
  assert.deepEqual([...LIMIT_PROVIDER_IDS].sort(), named.map(([id]) => id).sort());
});
