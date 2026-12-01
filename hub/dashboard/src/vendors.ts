/**
 * Which company a model name belongs to. One table gives both the provider
 * label under a model and the logo next to it, so the two cannot disagree.
 * Order matters: the first matching pattern wins.
 */
export const VENDORS = [
  { id: "anthropic", name: "Anthropic", logo: "claude", pattern: /claude|anthropic|sonnet|opus|haiku/ },
  { id: "openai", name: "OpenAI", logo: "codex", pattern: /gpt|openai|chatgpt|codex|(?:^|[^a-z])o[1-9](?:[-.]|$)/ },
  { id: "google", name: "Google", logo: "gemini", pattern: /gemini|gemma|google/ },
  { id: "xai", name: "xAI", logo: "grok", pattern: /grok|xai/ },
  { id: "deepseek", name: "DeepSeek", logo: "deepseek", pattern: /deepseek/ },
  { id: "qwen", name: "Qwen", logo: "qwen", pattern: /qwen|qwq/ },
  { id: "glm", name: "GLM", logo: "zai", pattern: /glm|zhipu|\bzai\b/ },
  { id: "kimi", name: "Kimi", logo: "kimi", pattern: /kimi|moonshot|k2d6-agent|k3-agent|(?:^|[^a-z0-9])k[23](?:[-._]|$)/ },
  { id: "mistral", name: "Mistral", logo: "mistral", pattern: /mistral|mixtral|codestral/ },
  // "llama" must start a word: "ollama" is a local runner, not Meta.
  { id: "meta", name: "Meta", logo: "meta", pattern: /(?:^|[^a-z0-9])muse[\s-]*spark|(?:^|[^a-z])llama|meta/ },
  { id: "minimax", name: "MiniMax", logo: "minimax", pattern: /minimax/ },
  // StepFun model ids are "step-" plus a version or product line
  // (step-5-preview, step-3.7-flash, step-1o-turbo-vision, step-audio-2);
  // a bare "step" is too common a word to match on its own.
  { id: "stepfun", name: "StepFun", logo: "stepfun", pattern: /stepfun|(?:^|[^a-z0-9])step-(?:\d|r\d|audio|tts|asr)/ },
  { id: "doubao", name: "Doubao", logo: "doubao", pattern: /doubao|bytedance/ },
  // Inkling is Thinking Machines Lab's family. "machines" must follow
  // "thinking", so a "-thinking" model suffix never matches.
  { id: "thinkingmachines", name: "Thinking Machines", logo: "thinkingmachines", pattern: /inkling|thinking[ -]?machines/ },
  { id: "hunyuan", name: "Hunyuan", logo: "hunyuan", pattern: /hunyuan/ },
  { id: "cohere", name: "Cohere", logo: "cohere", pattern: /command-r|cohere|aya-/ },
  { id: "inflection", name: "Inflection", logo: "pi", pattern: /^pi$|^pi-|inflection/ },
  { id: "cursor", name: "Cursor", logo: "cursor", pattern: /cursor|composer/ },
  { id: "copilot", name: "GitHub Copilot", logo: "copilot", pattern: /copilot|github/ },
  { id: "antigravity", name: "Antigravity", logo: "antigravity", pattern: /antigravity/ },
  { id: "openrouter", name: "OpenRouter", logo: "openrouter", pattern: /openrouter/ },
  { id: "newapi", name: "New API", logo: "newapi", pattern: /new.?api|third.?party/ },
  { id: "mimo", name: "Xiaomi MiMo", logo: "xiaomi", pattern: /xiaomi|mimo|micode/ },
] as const;

export function vendorFor(name: string) {
  const key = name.trim().toLowerCase();
  return VENDORS.find((vendor) => vendor.pattern.test(key));
}

/** Provider ids reported by the service that are clients rather than model vendors. */
const CLIENT_NAMES: Record<string, string> = {
  amp: "Amp",
  factory: "Factory Droid",
  droid: "Factory Droid",
  devin: "Devin",
  omp: "Oh My Pi",
  muse: "Muse",
  stepfun: "StepFun",
  cline: "Cline",
  typesafe: "TypeSafe",
  alibaba: "Alibaba Cloud",
  catpaw: "CatPaw",
  fx: "FX",
  mcode: "MiniMax Code",
  notion: "Notion AI",
  manus: "Manus",
  opendesign: "OpenDesign",
  hark: "Hark",
  grok: "Grok",
  zai: "GLM",
  zaiteam: "GLM Team",
  volcengine: "Volcengine",
  thirdparty: "第三方接口",
};

const CLIENT_TITLES: Record<string, string> = {
  codex: "Codex",
  claude: "Claude Code",
  cursor: "Cursor",
  gemini: "Gemini CLI",
  goose: "Goose",
  opencode: "OpenCode",
  openclaw: "OpenClaw",
  pi: "Pi",
  omp: "Oh My Pi",
  senpi: "OmO Native",
  kimi: "Kimi Code",
  qoder: "Qoder",
  qodercn: "Qoder (中国)",
  // v0.88–v0.95 usage clients. "mistral" as a model vendor or an allowance
  // provider stays "Mistral"; the usage client is the Vibe CLI.
  mistral: "Mistral Vibe",
  "prime-agent": "Prime Agent",
  jcode: "Jcode",
  junie: "Junie",
  opencodereview: "OpenCodeReview",
  trae: "Trae",
  kiro: "Kiro",
  copilot: "GitHub Copilot",
  zed: "Zed",
  kilo: "Kilo Code",
  kilocode: "Kilo Code",
  commandcode: "Command Code",
  codebuddy: "CodeBuddy",
  workbuddy: "WorkBuddy",
  antigravity: "Antigravity",
  cherrystudio: "Cherry Studio",
  hermes: "Hermes Agent",
  "hermes-agent": "Hermes Agent",
  micode: "MiCode",
  mimo: "Xiaomi MiMo",
  zcode: "Z Code",
  proma: "Proma",
  dsh: "DSH",
  reasonix: "Reasonix",
  cline: "Cline",
  ollama: "Ollama",
  lmstudio: "LM Studio",
  unsloth: "Unsloth",
  ...CLIENT_NAMES,
  stepfun: "阶跃星辰",
  alibaba: "阿里云百炼",
  // Since v0.84 the allowance provider is "Muse" (CLI and web product); the
  // usage client is still Muse Code.
  muse: "Muse Code",
};

const VENDOR_NAMES: Record<string, string> = Object.fromEntries(
  VENDORS.map((vendor) => [vendor.id, vendor.name]),
);

export function clientName(id: string): string {
  const key = id.trim().toLowerCase();
  return CLIENT_TITLES[key] ?? id;
}

export function providerFor(name: string): string {
  return vendorFor(name)?.id ?? "other";
}

export function providerName(provider: string): string {
  const key = provider.trim().toLowerCase();
  if (key === "other") return "其他";
  return VENDOR_NAMES[key] ?? CLIENT_NAMES[key] ?? CLIENT_TITLES[key] ?? provider;
}

/** Names for `windows[].productId`. Upstream sends ids only, so these follow
 * each provider's own product names; an id not listed is shown as sent. */
const PRODUCT_NAMES: Record<string, Record<string, string>> = {
  opencode: { go: "Go", zen: "Zen" },
  minimax: { mcode: "MiniMax Code", api: "API" },
  volcengine: { "coding-plan": "Coding Plan", "agent-plan": "Agent Plan", ark: "方舟" },
  alibaba: { "token-plan-team": "Token Plan 团队版", "token-plan-personal": "Token Plan 个人版" },
  mimo: { console: "控制台", membership: "会员" },
  muse: { code: "Muse Code", web: "网页版" },
};

export function quotaProductName(provider: string, productId: string): string {
  return PRODUCT_NAMES[provider.trim().toLowerCase()]?.[productId] ?? productId;
}

/** Quota rows: Muse reports its CLI (Muse Code) and its web subscription as
 * separate rows, titled as upstream does. */
export function quotaProviderName(provider: string, source = ""): string {
  if (provider.trim().toLowerCase() === "muse" && source === "cli") return "Muse Code";
  return providerName(provider);
}
