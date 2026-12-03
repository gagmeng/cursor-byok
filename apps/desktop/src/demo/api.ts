//! Supplies in-memory management HTTP responses for the desktop demo.
import type {
  CallDetail,
  CapabilityResult,
  ConnectionDiagnostic,
  CursorHarnessStatus,
  ExternalApiSettings,
  LlmCall,
  MagpieImportModel,
  Model,
  ModelInput,
  ModelBadgeSettings,
  ModelSystemPromptSettings,
  Overview,
  OverviewTokenUsageBucket,
  ProxySettings,
  StatisticsStorage,
  TabSettings,
} from "../shared/api";

const API_ROOT = "/__byok-api__/api";
const FIXED_NOW = Date.UTC(2026, 7, 27, 8, 0, 0);

// 演示里的模型目录可被删除操作修改:分组删除要能看到模型真的消失。
let models: Model[] = [
  createModel({ hash: "mock-claude-sonnet", order: 1, name: "Claude Sonnet 4", type: "anthropic", url: "https://api.anthropic.com", modelId: "claude-sonnet-4-20250514" }),
  createModel({ hash: "mock-claude-opus", order: 2, name: "Claude Opus 4", type: "anthropic", url: "https://api.anthropic.com", modelId: "claude-opus-4-20250514" }),
  createModel({ hash: "mock-gpt", order: 3, name: "GPT-5.2", type: "openai", url: "https://api.openai.com", modelId: "gpt-5.2" }),
  createModel({ hash: "mock-o3", order: 4, name: "o3", type: "openai", url: "https://api.openai.com", modelId: "o3" }),
  createModel({ hash: "mock-deepseek-v3", order: 5, name: "DeepSeek V3.2", type: "openai", url: "https://api.deepseek.com", modelId: "deepseek-chat", endpoint: "/v1/chat/completions", icon: "brand:deepseek" }),
  createModel({ hash: "mock-deepseek-r1", order: 6, name: "DeepSeek R1", type: "openai", url: "https://api.deepseek.com", modelId: "deepseek-reasoner", endpoint: "/v1/chat/completions", icon: "brand:deepseek" }),
  createModel({ hash: "mock-gemini-pro", order: 7, name: "Gemini 2.5 Pro", type: "openai", url: "https://generativelanguage.googleapis.com", modelId: "gemini-2.5-pro", endpoint: "/v1beta/openai/chat/completions" }),
  createModel({ hash: "mock-gemini-flash", order: 8, name: "Gemini 2.5 Flash", type: "openai", url: "https://generativelanguage.googleapis.com", modelId: "gemini-2.5-flash", endpoint: "/v1beta/openai/chat/completions" }),
  createModel({ hash: "mock-qwen-max", order: 9, name: "Qwen3 Max", type: "openai", url: "https://dashscope.aliyuncs.com/compatible-mode", modelId: "qwen3-max", endpoint: "/v1/chat/completions" }),
  createModel({ hash: "mock-qwen-plus", order: 10, name: "Qwen Plus", type: "openai", url: "https://dashscope.aliyuncs.com/compatible-mode", modelId: "qwen-plus", endpoint: "/v1/chat/completions" }),
  createModel({ hash: "mock-kimi-k2", order: 11, name: "Kimi K2", type: "openai", url: "https://api.moonshot.cn", modelId: "kimi-k2-0711-preview", endpoint: "/v1/chat/completions" }),
  createModel({ hash: "mock-kimi-128k", order: 12, name: "Moonshot V1 128K", type: "openai", url: "https://api.moonshot.cn", modelId: "moonshot-v1-128k", endpoint: "/v1/chat/completions" }),
  createModel({ hash: "mock-glm-45", order: 13, name: "GLM-4.5", type: "openai", url: "https://open.bigmodel.cn", modelId: "glm-4.5", endpoint: "/api/paas/v4/chat/completions", icon: "brand:zhipu" }),
  createModel({ hash: "mock-glm-air", order: 14, name: "GLM-4.5-Air", type: "openai", url: "https://open.bigmodel.cn", modelId: "glm-4.5-air", endpoint: "/api/paas/v4/chat/completions", icon: "brand:zhipu" }),
  createModel({ hash: "mock-mistral-large", order: 15, name: "Mistral Large", type: "openai", url: "https://api.mistral.ai", modelId: "mistral-large-latest", endpoint: "/v1/chat/completions" }),
  createModel({ hash: "mock-mistral-small", order: 16, name: "Mistral Small", type: "openai", url: "https://api.mistral.ai", modelId: "mistral-small-latest", endpoint: "/v1/chat/completions" }),
];

const calls: LlmCall[] = Array.from({ length: 24 }, (_, index) => {
  const model = models[index % models.length];
  const failed = index === 7 || index === 19;
  return {
    call_kind: "provider_llm",
    route: "local_byok",
    call_id: `mock-call-${String(index + 1).padStart(3, "0")}`,
    run_id: `mock-run-${Math.floor(index / 3) + 1}`,
    conversation_id: `mock-conversation-${Math.floor(index / 4) + 1}`,
    provider_call_index: index + 1,
    model_hash: model.model_hash,
    provider_type: model.type,
    provider_url: model.base_url,
    request_type: model.type === "anthropic" ? "messages" : "responses",
    request_url: model.type === "anthropic" ? `${model.base_url}/v1/messages` : `${model.base_url}${model.openai_endpoint}`,
    model_id: model.model_id,
    display_name: model.display_name,
    reasoning_effort: index % 2 === 0 ? "high" : null,
    fast: index % 3 === 0,
    status: failed ? "failed" : "completed",
    finish_reason: failed ? null : "stop",
    created_at_ms: FIXED_NOW - index * 3 * 60_000,
    ttfb_ms: 210 + index * 13,
    ttfr_ms: 290 + index * 15,
    ttft_ms: 370 + index * 17,
    duration_ms: failed ? 812 : 1_420 + index * 71,
    input_tokens: 4_800 + index * 337,
    output_tokens: failed ? 0 : 820 + index * 43,
    total_tokens: failed ? 4_800 + index * 337 : 5_620 + index * 380,
    cache_read_tokens: 3_100 + index * 251,
    cache_write_tokens: 320 + index * 19,
    reasoning_tokens: index % 2 === 0 ? 420 + index * 11 : null,
    message_count: 14 + (index % 8),
    tool_count: 3 + (index % 5),
    http_status: failed ? 429 : 200,
    error_kind: failed ? "provider_rate_limit" : null,
    error_message: failed ? "Mock provider rate limit" : null,
    detailed: true,
    phase: failed ? "failed" : "done",
    activity: null,
  };
});

let harnessStatus: CursorHarnessStatus = {
  platform: "macos",
  ca: "ready",
  configured_models: models.length,
  enabled_models: models.length,
  integration: "enabled",
  settings_applied: true,
  proxy_url: "http://127.0.0.1:54321",
  ca_install_command: null,
  startup_error: null,
};

let detailed = true;
let portSettings = { proxy_port: 0, service_port: 0 };
let externalApiSettings: ExternalApiSettings = { enabled: false, api_key: "" };
let proxySettings: ProxySettings = {
  mode: "default",
  address: "",
  auth_enabled: false,
  username: "",
  has_password: false,
};
let tabSettings: TabSettings = { mode: "public", address: "" };
let modelBadgeSettings: ModelBadgeSettings = { color: "neutral" };
const modelSystemPrompts = new Map<string, ModelSystemPromptSettings>();
/** 演示里的 magpie 目录:一小份真实形状的数据,让「查询」有可勾选的结果。 */
const magpieModels: MagpieImportModel[] = [
  { model_id: "trae-cn/glm-5.3", display_name: "GLM-5.3", provider: "trae-cn", routing_group: false, endpoint: "openai-chat", context_window_tokens: 116_000, max_completion_tokens: 16_000, reasoning_levels: ["low", "high"], existing: false },
  { model_id: "trae-cn/doubao-seed-code", display_name: "Doubao Seed Code", provider: "trae-cn", routing_group: false, endpoint: "openai-chat", context_window_tokens: 256_000, max_completion_tokens: 32_000, reasoning_levels: [], existing: false },
  { model_id: "qoder-cn/ultimate", display_name: "Qoder Ultimate", provider: "qoder-cn", routing_group: false, endpoint: "openai-chat", context_window_tokens: 200_000, max_completion_tokens: 16_000, reasoning_levels: [], existing: true },
  { model_id: "anyrouter/claude-sonnet-4.6", display_name: "Claude Sonnet 4.6", provider: "anyrouter", routing_group: false, endpoint: "anthropic", context_window_tokens: 200_000, max_completion_tokens: 32_000, reasoning_levels: ["low", "medium", "high"], existing: false },
  // 路由组:magpie 把同名模型的多个供应商合成一条入口,与上面的成员模型重复。
  { model_id: "auto/glm-5.3", display_name: "GLM-5.3", provider: "auto", routing_group: true, endpoint: "openai-chat", context_window_tokens: 116_000, max_completion_tokens: 16_000, reasoning_levels: ["low", "high"], existing: false },
];
let storage: StatisticsStorage = { call_count: calls.length, trace_count: calls.length };
const diagnosticSessions: ConnectionDiagnostic[] = [];
const capabilityResults: CapabilityResult[] = [];

export function installDemoApi() {
  const nativeFetch = window.fetch.bind(window);

  window.fetch = async (input, init) => {
    const requestUrl = input instanceof Request ? input.url : input instanceof URL ? input.href : input;
    const url = new URL(requestUrl, window.location.href);
    if (!url.pathname.startsWith(API_ROOT)) return nativeFetch(input, init);

    const path = url.pathname.slice(API_ROOT.length) || "/";
    const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
    const body = await readBody(input, init);

    if (path === "/session") return new Response(null, {status: 204});
    if (path === "/plugins") return json([]);
    if (path === "/plugins/runtime") return json({state:"uninitialized",version:"demo",target:null,phase:null,downloaded_bytes:0,total_bytes:null,error:null});
    if (path === "/settings/pricing") return json({input_per_million:0,output_per_million:0,cache_read_per_million:0,cache_write_per_million:0});
    if (path === "/settings/auto-review-model") return json(null);
    if (path === "/settings/commit") return json({model_id:"",prompt:"",custom_prompt:false});
    if (path === "/diagnostics/connection" && method === "GET") return json({harness: harnessStatus, configured_models: models.length, sessions: diagnosticSessions});
    if (path === "/diagnostics/connection" && method === "POST") {
      const id = crypto.randomUUID();
      const session: ConnectionDiagnostic = { diagnostic_id:id, scope:(body as {scope:"local"|"ssh"}).scope, marker:`BYOK_DIAGNOSTIC_${id.replaceAll("-","")}`, created_at_ms:Date.now(), request_id:null, conversation_id:null, request_seen_at_ms:null, stream_seen_at_ms:null, upstream_response_at_ms:null, tool_result_at_ms:null, error_message:null };
      diagnosticSessions.unshift(session);
      return json(session);
    }
    if (path === "/diagnostics/models") return json({health: [], capabilities: capabilityResults});
    if (/^\/models\/[^/]+\/capabilities\/[^/]+$/.test(path) && method === "POST") {
      const result: CapabilityResult = {model_id:decodeURIComponent(path.split("/")[2]),capability:(body as {capability:CapabilityResult["capability"]}).capability,status:"passed",tested_at_ms:Date.now(),duration_ms:120,detail:"Demo capability result"};
      const index=capabilityResults.findIndex(item=>item.model_id===result.model_id && item.capability===result.capability);
      if(index>=0) capabilityResults.splice(index,1);
      capabilityResults.push(result);
      return json(result);
    }
    if (/^\/models\/[^/]+\/test\/[^/]+$/.test(path) && method === "DELETE") return empty();
    if (path === "/models" && method === "GET") return json(models);
    if (path === "/models/batch" && method === "DELETE") {
      const hashes=new Set((body as {model_hashes:string[]}).model_hashes);
      models=models.filter(model=>!hashes.has(model.model_hash));
      return empty();
    }
    if (path === "/models/batch" && method === "PUT") {
      const updates=(body as {models:{model_hash:string;config:ModelInput}[]}).models;
      const saved=updates.map(update=>({...models.find(model=>model.model_hash===update.model_hash)!,...update.config,updated_at_ms:Date.now()}));
      models=models.map(model=>saved.find(update=>update.model_hash===model.model_hash)??model);
      return json(saved);
    }
    if (/^\/models\/[^/]+$/.test(path) && method === "GET") return json(models.find(model => model.model_hash === path.split("/").at(-1)));
    if (path === "/models" && method === "POST") return json(models);
    if (path === "/models/import" && method === "POST") {
      const inputs = (body as { models: ModelInput[] }).models;
      const existing = new Set(models.map((model) => `${model.model_id}\n${model.display_name}\n${model.base_url}`));
      const created = inputs
        .filter((input) => !existing.has(`${input.model_id}\n${input.display_name}\n${input.base_url}`))
        .map((input, index) => ({ ...input, model_hash: `mock-import-${Date.now()}-${index}` } as Model));
      models = [...models, ...created];
      return json({ imported: created.length, skipped: inputs.length - created.length, total: inputs.length });
    }
    if (path === "/models/discover") return json({ models: models.map((model) => model.model_id) });
    if (path === "/models/favicon" && method === "POST") return json({ icon: "brand:openai" });
    if (path === "/model-system-prompts" && method === "GET") {
      return json(modelSystemPrompts.get(url.searchParams.get("model_id") ?? "") ?? { enabled: false, content: "", position: "after" });
    }
    if (path === "/model-system-prompts" && method === "PUT") {
      const { model_id, enabled, content, position } = body as ModelSystemPromptSettings & { model_id: string };
      const settings: ModelSystemPromptSettings = { enabled, content, position };
      modelSystemPrompts.set(model_id, settings);
      return json(settings);
    }
    if (path === "/magpie" && method === "GET") return json({ address: url.searchParams.get("address") || "127.0.0.1:3425", version: "0.1.3359", models: magpieModels });
    if (path === "/magpie/import") return json({ imported: 0, skipped: 0, total: 0 });
    if (path === "/models/import-v0049" && method === "GET") {
      return json({ source: "demo", total: 0, new_models: 0, existing_models: 0, models: [] });
    }
    if (path === "/models/import-v0049") return json({ imported: 0, skipped: 0, total: 0 });
    if (/^\/models\/[^/]+\/test\/[^/]+$/.test(path) && method === "POST") {
      return json({ duration_ms: 1_284, first_valid_response_ms: 418, output_tokens: 42, tokens_per_second: 38.6, tokens_estimated: false, output: "Mock connectivity test passed." });
    }
    if (/^\/models\/[^/]+\/test\/[^/]+$/.test(path) || /^\/models\/[^/]+$/.test(path)) {
      if (method !== "DELETE") return json(models[0]);
      const hash = decodeURIComponent(path.split("/")[2] ?? "");
      models = models.filter((model) => model.model_hash !== hash);
      return empty();
    }
    if (path === "/overview") return json(createOverview(url.searchParams));
    if (path === "/llm-calls") {
      const status = url.searchParams.get("status");
      const model = url.searchParams.get("model");
      const conversation = url.searchParams.get("conversation_id");
      const before = Number(url.searchParams.get("before_created_at_ms") ?? "");
      const beforeId = url.searchParams.get("before_call_id");
      let rows = calls.filter((call) => (!status || call.status === status)
        && (!model || call.model_id === model || call.display_name === model || call.model_hash === model)
        && (!conversation || call.conversation_id === conversation));
      if (Number.isFinite(before) && beforeId) {
        rows = rows.filter((call) => call.created_at_ms < before || (call.created_at_ms === before && call.call_id < beforeId));
      }
      const limit = Number(url.searchParams.get("limit") ?? "50");
      const page = rows.slice(0, Number.isFinite(limit) ? limit : 50);
      const last = page.at(-1);
      return json({ calls: page, next: last && rows.length > page.length ? { created_at_ms: last.created_at_ms, call_id: last.call_id } : null });
    }
    if (path === "/settings/request-budget" && method === "GET") return json({ request_timeout_seconds: 3600, stream_idle_timeout_seconds: 1800 });
    if (path === "/settings/request-budget") return json(body);
    if (path === "/backups" && method === "GET") return json({
      last_error: null,
      last_error_at_ms: null,
      backups: [0, 1, 2, 3, 4, 5, 6].map((index) => ({
        name: `cursor-byok-backup-demo-${index}.json`,
        bytes: 1200,
        exported_at_ms: FIXED_NOW - index * 3 * 60 * 60 * 1000,
        readable: true,
      })),
    });
    if (path.startsWith("/backups/") && path.endsWith("/preview")) return json({ name: "demo.json", exported_at_ms: FIXED_NOW, models_added: [], models_changed: [], models_unchanged: 0, models_only_local: [], plugin_models_added: [], plugin_models_changed: [], plugin_models_only_local: [], accounts_added: 0, accounts_changed: 0 });
    if (path.startsWith("/backups/") && path.endsWith("/restore")) return json({ snapshot: "cursor-byok-backup-demo.json", result: { models_added: 0, models_updated: 0, models_total: 0, resources_added: 0, resources_updated: 0, plugin_models_added: 0, plugin_models_updated: 0, warnings: [] } });
    if (path.startsWith("/llm-calls/")) return json(createCallDetail(path.slice("/llm-calls/".length)));
    if (path === "/harness/cursor/status") return json(harnessStatus);
    if (path === "/harness/cursor/ca/initialize") return json(harnessStatus);
    if (path === "/harness/cursor/enabled") {
      const enabled = Boolean((body as { enabled?: unknown } | null)?.enabled);
      harnessStatus = {
        ...harnessStatus,
        integration: enabled ? "enabled" : "disabled",
        settings_applied: enabled,
        proxy_url: enabled ? "http://127.0.0.1:54321" : null,
      };
      return json(harnessStatus);
    }
    if (path === "/settings/observability" && method === "GET") return json({ detailed });
    if (path === "/settings/observability") {
      detailed = Boolean((body as { detailed?: unknown } | null)?.detailed);
      return json({ detailed });
    }
    if (path === "/settings/ports" && method === "GET") return json(portSettings);
    if (path === "/settings/ports") {
      portSettings = body as typeof portSettings;
      return json(portSettings);
    }
    if (path === "/settings/external-api" && method === "GET") return json(externalApiSettings);
    if (path === "/settings/external-api") {
      externalApiSettings = body as ExternalApiSettings;
      return json(externalApiSettings);
    }
    if (path === "/settings/storage/statistics" && method === "GET") return json(storage);
    if (path === "/settings/storage/statistics") {
      const scope = (body as { scope?: string } | null)?.scope ?? "details";
      storage = scope === "all" ? { call_count: 0, trace_count: 0 } : storage;
      return json(storage);
    }
    if (path === "/settings/proxy" && method === "GET") return json(proxySettings);
    if (path === "/settings/proxy") {
      const next = body as Partial<ProxySettings>;
      proxySettings = { ...proxySettings, ...next, has_password: Boolean(next.has_password) };
      return json(proxySettings);
    }
    if (path === "/settings/tab" && method === "GET") return json(tabSettings);
    if (path === "/settings/tab") {
      tabSettings = body as TabSettings;
      return json(tabSettings);
    }
    if (path === "/settings/desktop" && method === "GET") return json({ silent_start: false, show_dock_icon: true });
    if (path === "/settings/desktop") return json(body);
    if (path === "/settings/model-badges" && method === "GET") return json(modelBadgeSettings);
    if (path === "/settings/model-badges") {
      modelBadgeSettings = body as ModelBadgeSettings;
      return json(modelBadgeSettings);
    }
    if (path === "/desktop/open-external-url") {
      const target = (body as { url?: string } | null)?.url;
      if (target) {
        const next = new URL(target, window.location.href);
        if (next.origin === window.location.origin && next.hash) window.location.hash = next.hash;
      }
      return empty();
    }
    if (path.endsWith("/dismissals")) return empty();

    return json({ message: `Unhandled demo endpoint: ${method} ${path}` }, 404);
  };
}

function createModel({ hash, order, name, type, url, modelId, endpoint = "/v1/responses", icon = null }: {
  hash: string;
  order: number;
  name: string;
  type: Model["type"];
  url: string;
  modelId: string;
  endpoint?: string;
  icon?: string | null;
}): Model {
  return {
    model_hash: hash,
    sort_order: order,
    display_name: name,
    group_name: null,
    icon,
    fallback_model_hash: null,
    type,
    base_url: url,
    use_full_url: false,
    api_key: "demo-key",
    tooltip_data: `${name} Mock 通道`,
    model_id: modelId,
    reasoning_effort: type === "openai" ? "high" : null,
    openai_endpoint: type === "openai" ? endpoint : "",
    openai_extra_params_enabled: false,
    openai_extra_params: {},
    custom_headers_enabled: false,
    custom_headers: {},
    anthropic_extra_params_enabled: false,
    anthropic_extra_params: {},
    context_window_tokens: 200_000,
    max_completion_tokens: type === "openai" ? 32_000 : null,
    anthropic_max_tokens: type === "anthropic" ? 32_000 : null,
    anthropic_thinking_effort: type === "anthropic" ? "high" : null,
    thinking_budget_tokens: null,
    created_at_ms: FIXED_NOW - order * 86_400_000,
    updated_at_ms: FIXED_NOW,
  };
}

function createOverview(params: URLSearchParams): Overview {
  const start = Number(params.get("start_ms"));
  const end = Number(params.get("end_ms"));
  const duration = Number.isFinite(start) && Number.isFinite(end) && end > start ? end - start : 365 * 86_400_000;
  const granularity = duration <= 2 * 60 * 60_000 ? "minute" : duration <= 2 * 86_400_000 ? "hour" : "day";
  const step = granularity === "minute" ? 60_000 : granularity === "hour" ? 3_600_000 : 86_400_000;
  const count = granularity === "minute" ? Math.min(60, Math.max(10, Math.ceil(duration / step))) : granularity === "hour" ? Math.min(24, Math.max(8, Math.ceil(duration / step))) : Math.min(365, Math.max(7, Math.ceil(duration / step)));
  const series = createSeries(count, step, Number.isFinite(end) && end > 0 ? end : FIXED_NOW);
  const totals = series.reduce((sum, bucket) => ({
    input: sum.input + bucket.input_tokens,
    cacheRead: sum.cacheRead + bucket.cache_read_tokens,
    cacheWrite: sum.cacheWrite + bucket.cache_write_tokens,
    output: sum.output + bucket.output_tokens,
  }), { input: 0, cacheRead: 0, cacheWrite: 0, output: 0 });
  const llmCalls = Math.max(12, Math.round(count * 5.4));

  return {
    metrics: {
      llm_calls: llmCalls,
      successful_calls: llmCalls - Math.max(1, Math.floor(llmCalls * 0.008)),
      failed_calls: Math.max(1, Math.floor(llmCalls * 0.008)),
      token_usage: totals.input + totals.cacheRead + totals.cacheWrite + totals.output,
      prompt_tokens: totals.input + totals.cacheRead + totals.cacheWrite,
      input_tokens: totals.input,
      cache_read_tokens: totals.cacheRead,
      cache_write_tokens: totals.cacheWrite,
      output_tokens: totals.output,
    },
    token_usage_granularity: granularity,
    token_usage_series: series,
  };
}

function createSeries(count: number, step: number, end: number): OverviewTokenUsageBucket[] {
  return Array.from({ length: count }, (_, index) => {
    const wave = 0.72 + ((index * 17) % 31) / 50;
    return {
      bucket_start_ms: end - (count - index) * step,
      // input : cache_read = 1 : 99，使默认口径缓存命中率恰为 99%
      input_tokens: Math.round(800 * wave),
      cache_read_tokens: Math.round(79_200 * wave),
      cache_write_tokens: Math.round(7_500 * wave),
      output_tokens: Math.round(12_500 * wave),
    };
  });
}

function createCallDetail(id: string): CallDetail {
  const call = calls.find((item) => item.call_id === decodeURIComponent(id)) ?? calls[0];
  return {
    call,
    request: {
      headers: { authorization: "Bearer sk-demo-••••", "content-type": "application/json" },
      body: { model: call.model_id, stream: true, messages: [{ role: "user", content: "Mock Agent request" }] },
      byte_count: 8_426,
    },
    response_chunks: [
      { seq: 1, received_offset_ms: 418, data: "event: response.created", byte_count: 128 },
      { seq: 2, received_offset_ms: 512, data: "event: response.output_text.delta", byte_count: 256 },
    ],
    cursor_trace: null,
  };
}

async function readBody(input: RequestInfo | URL, init?: RequestInit): Promise<unknown> {
  const raw = init?.body ?? (input instanceof Request ? await input.clone().text() : null);
  if (typeof raw !== "string" || raw.length === 0) return null;
  try { return JSON.parse(raw) as unknown; }
  catch { return raw; }
}

function json(value: unknown, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function empty() {
  return new Response(null, { status: 204 });
}
