import { useEffect, useMemo, useRef, useState } from "react";
import type { ModelInput, ModelType } from "../../shared/api";
import { defaultCustomHeadersText } from "../../shared/utils/modelDefaults";
import { modelPresets, presetEndpoint, trimTrailingSlash, type ModelPreset } from "../../shared/utils/modelPresets";
import { usesZcodeEnvironment, zcodeEnvironment } from "../../shared/utils/zcodeEnvironment";
import { Button } from "../../shared/ui/Button";
import { Checkbox } from "../../shared/ui/Checkbox";
import { FormField, SecretTextInput, TextInput } from "../../shared/ui/FormControls";
import { Icon } from "../../shared/ui/Icon";
import { JsonEditor } from "../../shared/ui/JsonEditor";
import { Combobox, Select, type ComboboxHandle } from "../../shared/ui/Select";
import { Switch } from "../../shared/ui/Switch";
import { useAppStore } from "../../shared/store/appStore";
import type { Model } from "../../shared/api";
import { TooltipTrigger } from "../../shared/ui/TooltipTrigger";
import { chevronDownIcon, claudeIcon, informationOutlineIcon, openAiIcon } from "../../shared/ui/icons";
import { VirtualList } from "../../shared/virtual/VirtualList";
import { CursorPresetChips, type MagpieChip } from "./CursorPresetChips";
import { ProviderIconPicker } from "./ProviderIconPicker";
import { modelNoteTooLong } from "./modelNote";
import styles from "./CursorSettings.module.scss";

export type CursorModelDraft = {
  providerId: string;
  model: ModelInput;
  openAIExtraParamsText: string;
  customHeadersText: string;
  anthropicExtraParamsText: string;
};

export const emptyCursorModelDraft = (): CursorModelDraft => ({
  providerId: "builtin/openai",
  model: {
    sort_order: 0,
    display_name: "",
    group_name: null,
    icon: null,
    fallback_model_hash: null,
    type: "openai",
    base_url: "",
    use_full_url: false,
    api_key: "",
    tooltip_data: "",
    model_id: "",
    reasoning_effort: null,
    openai_endpoint: "/v1/responses",
    openai_extra_params_enabled: false,
    openai_extra_params: {},
    custom_headers_enabled: false,
    custom_headers: {},
    anthropic_extra_params_enabled: false,
    anthropic_extra_params: {},
    context_window_tokens: null,
    max_completion_tokens: null,
    anthropic_max_tokens: null,
    anthropic_thinking_effort: "xhigh",
    thinking_budget_tokens: null,
  },
  openAIExtraParamsText: "{}",
  customHeadersText: defaultCustomHeadersText,
  anthropicExtraParamsText: "{}",
});

export function CursorModelEditor({ draft, modelOptions, discovering, zcodePluginReady, editingHash, magpieImport, onChange, onDiscover, onImportDiscovered }: {
  draft: CursorModelDraft;
  modelOptions: string[];
  discovering: boolean;
  zcodePluginReady: boolean;
  /** 编辑中的模型 hash;排除自身作为故障转移目标。 */
  editingHash?: string | null;
  /** 「常用预设」里的 Magpie 项:探测本机网关批量导入,而不是填充字段。 */
  magpieImport: MagpieChip;
  onChange: (draft: CursorModelDraft) => void;
  onDiscover: () => Promise<boolean>;
  /** 批量添加勾选的模型;返回 false 时面板保持展开以便重试。 */
  onImportDiscovered?: (modelIds: string[]) => Promise<boolean>;
}) {
  const modelCombobox = useRef<ComboboxHandle>(null);
  const { models } = useAppStore();
  const [panelOpen, setPanelOpen] = useState(false);
  const [panelQuery, setPanelQuery] = useState("");
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set());
  const [importing, setImporting] = useState(false);
  const setModel = (patch: Partial<ModelInput>) => onChange({ ...draft, model: { ...draft.model, ...patch } });
  const setType = (type: ModelType) => {
    // 切换协议类型时，若当前地址命中某预设的另一协议端点，自动换到该预设对应协议的端点，
    // 避免出现「类型是 Anthropic、URL 却是 OpenAI chat/completions」的错配
    const other: ModelType = type === "anthropic" ? "openai" : "anthropic";
    const preset = modelPresets.find((candidate) => trimTrailingSlash(presetEndpoint(candidate, other).baseUrl) === trimTrailingSlash(draft.model.base_url.trim()));
    const endpoint = preset ? presetEndpoint(preset, type) : null;
    onChange({
      ...draft,
      providerId: `builtin/${type}`,
      model: {
        ...draft.model,
        type,
        ...(endpoint ? {
          base_url: endpoint.baseUrl,
          use_full_url: endpoint.useFullUrl,
          custom_headers_enabled: endpoint.customHeaders !== null,
          custom_headers: endpoint.customHeaders ? { ...endpoint.customHeaders } : {},
        } : {}),
        openai_endpoint: type === "openai" ? (endpoint?.openaiEndpoint || draft.model.openai_endpoint || "/v1/responses") : "",
        anthropic_thinking_effort: type === "anthropic" ? draft.model.anthropic_thinking_effort || "xhigh" : null,
      },
      customHeadersText: endpoint?.customHeaders ? JSON.stringify(endpoint.customHeaders, null, 2) : draft.customHeadersText,
    });
  };
  const numberValue = (value: string) => value === "" ? null : Math.trunc(Number(value));
  const canDiscover = Boolean(draft.model.base_url.trim() && draft.model.api_key.trim());
  // 选中预设后，把该服务商已知的模型 id 并入下拉，方便直接选（仍可用「获取模型」发现）
  const presetModelOptions = modelPresets
    .filter((preset) => trimTrailingSlash(presetEndpoint(preset, draft.model.type).baseUrl) === trimTrailingSlash(draft.model.base_url.trim()))
    .flatMap((preset) => preset.models.map((item) => item.model_id));
  const combinedOptions = [...new Set([...modelOptions, ...presetModelOptions])];
  const batchMode = !editingHash && Boolean(onImportDiscovered);
  const filteredOptions = useMemo(() => {
    const needle = panelQuery.trim().toLocaleLowerCase();
    return needle ? modelOptions.filter((option) => option.toLocaleLowerCase().includes(needle)) : modelOptions;
  }, [modelOptions, panelQuery]);
  useEffect(() => {
    // 重新发现后,上一次列表里已消失的模型不能继续带着导入。
    setSelected((current) => {
      const next = new Set([...current].filter((id) => modelOptions.includes(id)));
      return next.size === current.size ? current : next;
    });
  }, [modelOptions]);
  const discoverModels = async () => {
    if (!(await onDiscover())) return;
    if (!batchMode) {
      modelCombobox.current?.openAll();
      return;
    }
    setPanelQuery("");
    setPanelOpen(true);
  };
  const toggleSelected = (modelId: string, checked: boolean) => {
    setSelected((current) => {
      const next = new Set(current);
      if (checked) next.add(modelId);
      else next.delete(modelId);
      return next;
    });
  };
  const importSelected = async () => {
    if (!onImportDiscovered || selected.size === 0) return;
    setImporting(true);
    try {
      await onImportDiscovered(modelOptions.filter((id) => selected.has(id)));
    } finally {
      setImporting(false);
    }
  };
  const applyPreset = (preset: ModelPreset) => {
    const endpoint = presetEndpoint(preset, draft.model.type);
    const first = preset.models[0];
    // 切到别家服务商时清空 API Key（不同家的 Key 不能串用）；同一家内切换协议则保留
    const currentBase = trimTrailingSlash(draft.model.base_url.trim());
    const sameProvider = [preset.endpoints.anthropic, preset.endpoints.openai]
      .some((candidate) => trimTrailingSlash(candidate.baseUrl) === currentBase);
    onChange({
      ...draft,
      model: {
        ...draft.model,
        base_url: endpoint.baseUrl,
        use_full_url: endpoint.useFullUrl,
        openai_endpoint: draft.model.type === "openai" ? endpoint.openaiEndpoint : draft.model.openai_endpoint,
        custom_headers_enabled: endpoint.customHeaders !== null,
        custom_headers: endpoint.customHeaders ? { ...endpoint.customHeaders } : {},
        api_key: sameProvider ? draft.model.api_key : "",
        model_id: first?.model_id ?? draft.model.model_id,
        display_name: first?.display_name ?? draft.model.display_name,
        tooltip_data: !draft.model.tooltip_data.trim() || draft.model.tooltip_data === t("备注") ? preset.name : draft.model.tooltip_data,
        context_window_tokens: first?.context_window_tokens ?? draft.model.context_window_tokens,
        ...(draft.model.type === "openai"
          ? { max_completion_tokens: first?.max_output_tokens ?? draft.model.max_completion_tokens }
          : { anthropic_max_tokens: first?.max_output_tokens ?? draft.model.anthropic_max_tokens }),
      },
      customHeadersText: endpoint.customHeaders ? JSON.stringify(endpoint.customHeaders, null, 2) : draft.customHeadersText,
    });
  };
  const requestUrlPlaceholder = draft.model.use_full_url
    ? draft.model.type === "anthropic"
      ? "https://api.anthropic.com/v1/messages"
      : draft.model.openai_endpoint === "/v1/chat/completions"
        ? "https://api.openai.com/v1/chat/completions"
        : "https://api.openai.com/v1/responses"
    : draft.model.type === "anthropic"
      ? "https://api.anthropic.com"
      : "https://api.openai.com";

  const providerOptions = [
    { value: "builtin/openai", label: "OpenAI", icon: openAiIcon },
    { value: "builtin/anthropic", label: "Anthropic", icon: claudeIcon },
  ];
  const setProvider = (providerId: string) => {
    if (providerId === "builtin/openai") setType("openai");
    if (providerId === "builtin/anthropic") setType("anthropic");
  };

  return <div className={styles.editor}>
    <CursorPresetChips type={draft.model.type} baseUrl={draft.model.base_url} magpie={magpieImport} onPick={applyPreset} />
    <div className={styles.grid}>
      <FormField label={t("模型类型")}><Select ariaLabel={t("模型类型")} value={draft.providerId} options={providerOptions} onChange={setProvider} /></FormField>
      {draft.model.type === "openai" && <FormField label={t("请求协议")} hint={t("只决定请求与响应的格式，不会改变请求地址。")}> <Select ariaLabel={t("请求协议")} value={draft.model.openai_endpoint} options={[
        { value: "/v1/responses", label: "Responses API" },
        { value: "/v1/chat/completions", label: "Chat Completions API" },
      ]} onChange={(openai_endpoint) => setModel({ openai_endpoint })} /></FormField>}

      <div className={styles.urlField}>
        <FormField label={draft.model.use_full_url ? t("完整请求 URL") : t("服务器地址")} hint={draft.model.use_full_url ? t("系统会原样使用此地址，不追加或修改请求路径。") : t("系统会根据请求协议自动追加标准端点路径。")}> <TextInput placeholder={requestUrlPlaceholder} value={draft.model.base_url} onChange={(event) => setModel({ base_url: event.target.value })} /></FormField>
        <Checkbox checked={draft.model.use_full_url} label={t("使用完整请求地址")} onChange={(use_full_url) => setModel({ use_full_url })} />
      </div>
      <FormField label="API Key" hint={t("访问模型服务所需的密钥。")}> <SecretTextInput placeholder="sk-xxxxxx" autoComplete="off" value={draft.model.api_key} onChange={(event) => setModel({ api_key: event.target.value })} /></FormField>

      <FormField label={t("模型名称")} hint={t("可以直接输入模型标识，也可以读取接口返回的模型列表。")}><Combobox ref={modelCombobox} value={draft.model.model_id} options={combinedOptions} placeholder="gpt-5" append={<Button className={styles.discoverButton} disabled={discovering || !canDiscover} onClick={() => void discoverModels()}>{discovering ? t("获取中…") : t("获取模型")}</Button>} onChange={(model_id) => setModel({ model_id, display_name: draft.model.display_name || model_id })} /></FormField>
      {panelOpen && batchMode && <div className={styles.discoveredPanel}>
        <div className={styles.discoveredHeader}>
          <button type="button" className={styles.discoveredCollapse} aria-expanded={panelOpen} aria-label={t("收起模型列表")} onClick={() => setPanelOpen(false)}>
            <Icon icon={chevronDownIcon} size="1em" />
          </button>
          <span className={styles.discoveredTitle}>{t("已发现 {count} 个模型", { count: modelOptions.length })}<small>{t("勾选后批量添加，显示名称与备注默认为模型名称。")}</small></span>
          <Button size="small" disabled={importing || modelOptions.length === 0} onClick={() => setSelected(new Set(modelOptions))}>{t("全选")}</Button>
          <Button size="small" disabled={importing || selected.size === 0} onClick={() => setSelected(new Set())}>{t("全不选")}</Button>
        </div>
        <TextInput placeholder={t("搜索…")} value={panelQuery} onChange={(event) => setPanelQuery(event.target.value)} />
        {filteredOptions.length === 0
          ? <span className={styles.discoveredEmpty} role="status">{modelOptions.length === 0 ? t("没有发现可导入的模型") : t("没有匹配的模型")}</span>
          : <VirtualList className={styles.discoveredList} items={filteredOptions} itemKey={(option) => option} estimatedItemHeight={28} style={{ height: Math.min(filteredOptions.length * 28, 224) }}>
            {(option) => <div className={styles.discoveredRow}>
              <Checkbox checked={selected.has(option)} disabled={importing} label={option} onChange={(checked) => toggleSelected(option, checked)} />
            </div>}
          </VirtualList>}
        <div className={styles.discoveredHeader}>
          <span>{t("已选 {count} 项", { count: selected.size })}</span>
          <Button variant="primary" size="small" disabled={importing || selected.size === 0} onClick={() => void importSelected()}>{t("导入选中的 {count} 个模型", { count: selected.size })}</Button>
        </div>
      </div>}
      <FormField label={t("显示名称")} hint={t("仅用于界面展示，不会改变发送给模型服务的模型名称。")}> <TextInput placeholder={t("例如：主力模型")} value={draft.model.display_name} onChange={(event) => setModel({ display_name: event.target.value })} /></FormField>
      <FormField label={t("图标")} hint={t("显示在模型分组标题前：厂商标识、网站图标或自定义图片。未设置时按 Base URL 识别厂商。")}>
        <ProviderIconPicker icon={draft.model.icon} baseUrl={draft.model.base_url} name={draft.model.display_name || draft.model.group_name || ""} onChange={(icon) => setModel({ icon })} />
      </FormField>
      <FormField label={t("失败时转移到")} hint={t("本模型在产出任何内容前失败时，自动改用所选模型重试本轮；支持链式转移（最多 4 跳）。")}>
        <Select
          ariaLabel={t("失败时转移到")}
          value={draft.model.fallback_model_hash ?? ""}
          options={[
            { value: "", label: t("不转移") },
            ...models
              .filter((model: Model) => model.model_hash !== (editingHash ?? draft.model.fallback_model_hash))
              .map((model: Model) => ({ value: model.model_hash, label: model.display_name })),
          ]}
          onChange={(fallback_model_hash) => setModel({ fallback_model_hash: fallback_model_hash || null })}
        />
      </FormField>
      <FormField className={styles.fullWidth} label={t("备注")} hint={t("显示在 Cursor 模型标签和说明中，建议不超过 5 个字。")}> <TextInput placeholder={t("请输入模型备注")} value={draft.model.tooltip_data} onChange={(event) => setModel({ tooltip_data: event.target.value })} />{modelNoteTooLong(draft.model.tooltip_data) && <span className={styles.noteWarning} role="status">{t("备注建议不超过 5 个字，以免标签过长。")}</span>}</FormField>

      <FormField label={t("上下文窗口 Token")} hint={t("留空时使用默认值。")}> <TextInput type="number" min={1} step={1} placeholder={t("留空使用默认值")} value={draft.model.context_window_tokens ?? ""} onChange={(event) => setModel({ context_window_tokens: numberValue(event.target.value) })} /></FormField>
      {draft.model.type === "openai" ? <>
        <FormField label={t("最大输出 Token")} hint={t("留空时使用默认值。")}> <TextInput type="number" min={1} step={1} placeholder={t("留空使用默认值")} value={draft.model.max_completion_tokens ?? ""} onChange={(event) => setModel({ max_completion_tokens: numberValue(event.target.value) })} /></FormField>
        <FormField label={t("推理强度")}> <Select ariaLabel={t("推理强度")} value={draft.model.reasoning_effort ?? ""} options={effortOptions(true)} onChange={(value) => setModel({ reasoning_effort: value || null })} /></FormField>
      </> : <>
        <FormField label={t("最大输出 Token")} hint={t("留空时使用默认值。")}> <TextInput type="number" min={1} step={1} placeholder={t("留空使用默认值")} value={draft.model.anthropic_max_tokens ?? ""} onChange={(event) => setModel({ anthropic_max_tokens: numberValue(event.target.value) })} /></FormField>
        <FormField label={t("思考强度")}> <Select ariaLabel={t("思考强度")} value={draft.model.anthropic_thinking_effort ?? "xhigh"} options={effortOptions(false)} onChange={(anthropic_thinking_effort) => setModel({ anthropic_thinking_effort })} /></FormField>
        <FormField label={t("思考预算 Token")} hint={t("留空时使用 adaptive thinking。")}> <TextInput type="number" min={1} step={1} placeholder={t("留空使用 adaptive thinking")} value={draft.model.thinking_budget_tokens ?? ""} onChange={(event) => setModel({ thinking_budget_tokens: numberValue(event.target.value) })} /></FormField>
      </>}

      <ToggleJsonField
        label={t("自定义 Headers")}
        enabled={draft.model.custom_headers_enabled}
        text={draft.customHeadersText}
        onEnabledChange={(custom_headers_enabled) => setModel({ custom_headers_enabled })}
        onTextChange={(customHeadersText) => onChange({ ...draft, customHeadersText })}
      />
      {draft.model.type === "openai" ? <ToggleJsonField
        label={t("OpenAI 额外参数")}
        enabled={draft.model.openai_extra_params_enabled}
        text={draft.openAIExtraParamsText}
        onEnabledChange={(openai_extra_params_enabled) => setModel({ openai_extra_params_enabled })}
        onTextChange={(openAIExtraParamsText) => onChange({ ...draft, openAIExtraParamsText })}
      /> : <ToggleJsonField
        label={t("Anthropic 额外参数")}
        enabled={draft.model.anthropic_extra_params_enabled}
        text={draft.anthropicExtraParamsText}
        onEnabledChange={(anthropic_extra_params_enabled) => setModel({ anthropic_extra_params_enabled })}
        onTextChange={(anthropicExtraParamsText) => onChange({ ...draft, anthropicExtraParamsText })}
      />}

      <ZcodeEnvironmentRow
        draft={draft}
        pluginReady={zcodePluginReady}
        onChange={onChange}
      />
    </div>
  </div>;
}

/**
 * Spoofs the official ZCode coding-plan client for a manually configured model.
 *
 * The identity is filled into the same custom-header and extra-parameter fields
 * the user can edit by hand, so the switch is a convenience over those fields
 * rather than a second configuration path. It is only offered while the
 * `zcode-auth` plugin is installed and enabled.
 */
function ZcodeEnvironmentRow({ draft, pluginReady, onChange }: {
  draft: CursorModelDraft;
  pluginReady: boolean;
  onChange: (draft: CursorModelDraft) => void;
}) {
  const active = usesZcodeEnvironment(parseObjectLoose(draft.customHeadersText));
  const tip = pluginReady
    ? t("让该模型以官方 ZCode 客户端的身份请求智谱 Coding Plan，获得与官方客户端一致的模型环境。开启后会写入自定义 Headers 与额外参数，可再手动微调。")
    : t("需先在「插件」页安装并启用 ZCode 插件，才能为模型伪造 ZCode 环境。");

  const apply = (checked: boolean) => {
    const isAnthropic = draft.model.type === "anthropic";
    const extraText = isAnthropic ? draft.anthropicExtraParamsText : draft.openAIExtraParamsText;
    if (!checked) {
      // Strip only what this switch writes; anything the user added by hand stays.
      const headers = parseObjectLoose(draft.customHeadersText);
      for (const key of Object.keys(zcodeEnvironment().customHeaders)) delete headers[key];
      const extra = parseObjectLoose(extraText);
      delete extra.thinking;
      delete extra.tool_stream;
      const extraEnabled = Object.keys(extra).length > 0;
      onChange({
        ...draft,
        customHeadersText: JSON.stringify(headers, null, 2),
        openAIExtraParamsText: isAnthropic ? draft.openAIExtraParamsText : JSON.stringify(extra, null, 2),
        anthropicExtraParamsText: isAnthropic ? JSON.stringify(extra, null, 2) : draft.anthropicExtraParamsText,
        model: {
          ...draft.model,
          custom_headers_enabled: Object.keys(headers).length > 0 ? draft.model.custom_headers_enabled : false,
          openai_extra_params_enabled: isAnthropic ? draft.model.openai_extra_params_enabled : (extraEnabled && draft.model.openai_extra_params_enabled),
          anthropic_extra_params_enabled: isAnthropic ? (extraEnabled && draft.model.anthropic_extra_params_enabled) : draft.model.anthropic_extra_params_enabled,
        },
      });
      return;
    }
    const env = zcodeEnvironment();
    onChange({
      ...draft,
      customHeadersText: JSON.stringify(env.customHeaders, null, 2),
      openAIExtraParamsText: isAnthropic ? draft.openAIExtraParamsText : JSON.stringify(env.openaiExtraParams, null, 2),
      anthropicExtraParamsText: isAnthropic ? JSON.stringify(env.openaiExtraParams, null, 2) : draft.anthropicExtraParamsText,
      model: {
        ...draft.model,
        custom_headers_enabled: true,
        openai_extra_params_enabled: isAnthropic ? draft.model.openai_extra_params_enabled : true,
        anthropic_extra_params_enabled: isAnthropic ? true : draft.model.anthropic_extra_params_enabled,
      },
    });
  };

  return <div className={`${styles.fullWidth} ${styles.jsonOption}`}>
    <label>
      <span>
        {t("伪造 ZCode 环境")}
        <TooltipTrigger label={tip}>
          <button type="button" className={styles.infoButton} aria-label={tip}>
            <Icon icon={informationOutlineIcon} size="1em" />
          </button>
        </TooltipTrigger>
      </span>
      <Switch
        label={t("伪造 ZCode 环境")}
        checked={active}
        disabled={!pluginReady}
        onChange={apply}
      />
    </label>
  </div>;
}

function parseObjectLoose(text: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(text);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed as Record<string, unknown> : {};
  } catch {
    return {};
  }
}

function ToggleJsonField({ label, enabled, text, onEnabledChange, onTextChange }: {
  label: string;
  enabled: boolean;
  text: string;
  onEnabledChange: (enabled: boolean) => void;
  onTextChange: (text: string) => void;
}) {
  return <div className={`${styles.fullWidth} ${styles.jsonOption}`}>
    <label><span>{label}</span><Switch label={label} checked={enabled} onChange={onEnabledChange} /></label>
    {enabled && <JsonEditor ariaLabel={label} value={text} onChange={onTextChange} />}
  </div>;
}

function effortOptions(optional: boolean) {
  return [
    ...(optional ? [{ value: "", label: t("不设置") }] : []),
    { value: "low", label: "Low" },
    { value: "medium", label: "Medium" },
    { value: "high", label: "High" },
    { value: "xhigh", label: "Extra High" },
    { value: "max", label: "Max" },
  ];
}
