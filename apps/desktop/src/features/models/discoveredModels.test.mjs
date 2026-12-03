//! 验证批量添加时显示名称与备注默认取模型 id,其余字段继承草稿且排序衔接。
import assert from "node:assert/strict";
import test from "node:test";
import { discoveredModelInputs } from "./discoveredModels.ts";

globalThis.t = (source, params) => {
  if (!params) return source;
  return source.replace(/\{(\w+)\}/g, (_, name) => String(params[name] ?? `{${name}}`));
};

const draft = (overrides = {}) => ({
  providerId: "builtin/openai",
  model: {
    sort_order: 0,
    display_name: "草稿名称",
    group_name: null,
    icon: "brand:deepseek",
    fallback_model_hash: null,
    type: "openai",
    base_url: " https://api.deepseek.com ",
    use_full_url: false,
    api_key: " shared-key ",
    tooltip_data: "草稿备注",
    model_id: "draft-model",
    reasoning_effort: null,
    openai_endpoint: "/v1/responses",
    openai_extra_params_enabled: true,
    openai_extra_params: { temperature: 0.2 },
    custom_headers_enabled: false,
    custom_headers: {},
    anthropic_extra_params_enabled: false,
    anthropic_extra_params: {},
    context_window_tokens: 200_000,
    max_completion_tokens: 32_000,
    anthropic_max_tokens: null,
    anthropic_thinking_effort: null,
    thinking_budget_tokens: null,
    ...overrides,
  },
  openAIExtraParamsText: "{}",
  customHeadersText: "{}",
  anthropicExtraParamsText: "{}",
});

test("batch_models_default_their_name_and_note_to_the_model_id", () => {
  const inputs = discoveredModelInputs(draft(), ["deepseek-chat", "deepseek-reasoner"], 5);
  assert.deepEqual(
    inputs.map((input) => [input.model_id, input.display_name, input.tooltip_data]),
    [
      ["deepseek-chat", "deepseek-chat", "deepseek-chat"],
      ["deepseek-reasoner", "deepseek-reasoner", "deepseek-reasoner"],
    ],
  );
});

test("batch_models_continue_after_the_existing_sort_order", () => {
  const inputs = discoveredModelInputs(draft(), ["a", "b", "c"], 7);
  assert.deepEqual(inputs.map((input) => input.sort_order), [7, 8, 9]);
});

test("batch_models_clone_the_draft_credentials_and_options", () => {
  const [input] = discoveredModelInputs(draft(), ["deepseek-chat"], 1);
  assert.equal(input.base_url, "https://api.deepseek.com");
  assert.equal(input.api_key, "shared-key");
  assert.equal(input.icon, "brand:deepseek");
  assert.equal(input.context_window_tokens, 200_000);
  assert.equal(input.max_completion_tokens, 32_000);
  assert.deepEqual(input.openai_extra_params, { temperature: 0.2 });
});

test("batch_models_without_credentials_are_rejected", () => {
  assert.throws(
    () => discoveredModelInputs(draft({ api_key: "  " }), ["deepseek-chat"], 1),
    /API Key/,
  );
  assert.throws(
    () => discoveredModelInputs(draft({ base_url: "" }), ["deepseek-chat"], 1),
    /服务器地址/,
  );
});
