//! 把勾选的发现结果与编辑草稿合成为批量添加的模型配置。
import type { ModelInput } from "../../shared/api";
import type { CursorModelDraft } from "./CursorModelEditor";

/** 批量路径固定用模型 id 当显示名称与备注;继承草稿只会让 N 个模型重名。 */
export function discoveredModelInputs(
  draft: CursorModelDraft,
  modelIds: readonly string[],
  nextSortOrder: number,
): ModelInput[] {
  const model = draft.model;
  const baseUrl = model.base_url.trim();
  const apiKey = model.api_key.trim();
  if (!baseUrl || !apiKey) throw new Error(t("服务器地址或完整请求 URL 和 API Key 不能为空"));
  return modelIds.map((modelId, index) => ({
    ...model,
    model_id: modelId,
    display_name: modelId,
    tooltip_data: modelId,
    sort_order: nextSortOrder + index,
    base_url: baseUrl,
    api_key: apiKey,
  }));
}
