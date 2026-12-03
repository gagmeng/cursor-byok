//! 管理 Cursor 模型设置、编辑草稿及管理接口调用。
import { useEffect, useMemo, useReducer, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, configuredPluginModels, type Model, type ModelBadgeSettings, type ModelInput } from "../../shared/api";
import { CursorBadgeSettings, DEFAULT_MODEL_BADGE_SETTINGS } from "./CursorBadgeSettings";
import { CursorCaGate, CursorCaProvider, CursorModelGate, CursorModelProvider } from "./CursorGates";
import { CursorModelCards } from "./CursorModelCards";
import { createCursorGroupingState, cursorGroupingReducer, cursorModelGroups, cursorPluginGroups, cursorGroupIsOpen, cursorAllGroupsExpanded, type CursorModelGroup } from "./cursorModelGrouping";
import { CursorModelEditor, emptyCursorModelDraft, type CursorModelDraft } from "./CursorModelEditor";
import { CursorModelTestResult, type CursorModelTestState } from "./CursorModelTestResult";
import { discoveredModelInputs } from "./discoveredModels";
import { CursorSystemPromptSettings } from "./CursorSystemPromptSettings";
import { INITIAL_CURSOR_SYSTEM_PROMPT_EDITOR, cursorSystemPromptEditorReducer, modelSystemPromptStatus } from "./cursorSystemPrompt";
import styles from "./CursorSettings.module.scss";
import { PageContent } from "../../shell/layout/PageContent";
import { LegacyModelImport } from "./LegacyModelImport";
import { MagpieModelImportDialog, useMagpieModelImport } from "./MagpieModelImport";
import { ProviderIconPicker } from "./ProviderIconPicker";
import { RemoteSshHelp } from "./RemoteSshHelp";
import { ConfirmDialog } from "../../shared/ui/ConfirmDialog";
import { FormField, SecretTextInput, TextInput } from "../../shared/ui/FormControls";
import controls from "../../shared/ui/Controls.module.scss";
import { Icon } from "../../shared/ui/Icon";
import { Modal } from "../../shared/ui/Modal";
import { Switch } from "../../shared/ui/Switch";
import { TooltipTrigger } from "../../shared/ui/TooltipTrigger";
import { addIcon, collapseAllIcon, displaySettingsIcon, expandAllIcon, flatViewIcon, flaskIcon, providerViewIcon, stopIcon, typeViewIcon } from "../../shared/ui/icons";
import { useMessage } from "../../shared/ui/message";
import { PageActions } from "../../shell/PageActions";
import { appStore, useAppStore } from "../../shared/store/appStore";
import { isZcodePluginReady } from "../../shared/utils/zcodeEnvironment";

export function CursorSettingsPage() {
  const { models, cursorHarness, cursorBusy, plugins } = useAppStore();
  const navigate = useNavigate();
  const message = useMessage();
  const [draft, setDraft] = useState<CursorModelDraft | null>(null);
  const [editing, setEditing] = useState<Model | null>(null);
  const [modelOptions, setModelOptions] = useState<string[]>([]);
  const [discovering, setDiscovering] = useState(false);
  const [caCommand, setCaCommand] = useState<string | null>(null);
  const [waitingForCaRefresh, setWaitingForCaRefresh] = useState(false);
  const [deleting, setDeleting] = useState<Model | null>(null);
  const [deletingGroup, setDeletingGroup] = useState<CursorModelGroup | null>(null);
  const [confirmDisableTakeover, setConfirmDisableTakeover] = useState(false);
  const [remoteSshHelpOpen, setRemoteSshHelpOpen] = useState(false);
  const [testingModelHashes, setTestingModelHashes] = useState<Set<string>>(() => new Set());
  const [modelTestResults, setModelTestResults] = useState<Map<string, CursorModelTestState>>(() => new Map());
  const [savingAndTesting, setSavingAndTesting] = useState(false);
  const [batchTesting, setBatchTesting] = useState(false);
  const [groupState, dispatchGrouping] = useReducer(cursorGroupingReducer, null, createCursorGroupingState);
  const { grouping } = groupState;
  const [settingsGroup, setSettingsGroup] = useState<CursorModelGroup | null>(null);
  const [groupNameDraft, setGroupNameDraft] = useState("");
  const [groupBaseUrlDraft, setGroupBaseUrlDraft] = useState("");
  const [groupApiKeyDraft, setGroupApiKeyDraft] = useState("");
  const [groupIconDraft, setGroupIconDraft] = useState<string | null>(null);
  const [magpieGroupAddress, setMagpieGroupAddress] = useState<string | null>(null);
  const groupSettingsSession = useRef(0);
  const [groupSettingsBusy, setGroupSettingsBusy] = useState(false);
  const magpieImport = useMagpieModelImport();
  const [badgeSettings, setBadgeSettings] = useState<ModelBadgeSettings | null>(null);
  const [badgeDraft, setBadgeDraft] = useState<ModelBadgeSettings>(DEFAULT_MODEL_BADGE_SETTINGS);
  const [badgeOpen, setBadgeOpen] = useState(false);
  const [badgeBusy, setBadgeBusy] = useState(false);
  const [systemPromptEditor, dispatchSystemPrompt] = useReducer(cursorSystemPromptEditorReducer, INITIAL_CURSOR_SYSTEM_PROMPT_EDITOR);
  const systemPromptSession = useRef(0);
  const activeModelTests = useRef(new Map<string, { testId: string; controller: AbortController; cancelling: boolean }>());
  const caReady = cursorHarness?.ca === "ready";
  const cursorTakenOver = cursorHarness?.settings_applied ?? false;
  const takeoverLabel = cursorTakenOver ? t("关闭本地接管Cursor") : t("开启本地接管Cursor");
  const pluginModels = useMemo(() => configuredPluginModels(plugins), [plugins]);
  const testTargets = [
    ...models.map((model) => ({ model_hash: model.model_hash, display_name: model.display_name })),
    ...pluginModels.map((model) => ({ model_hash: model.id, display_name: model.displayName })),
  ];
  const activeGroups = useMemo(() => grouping === "flat" ? [] : cursorModelGroups(models, grouping), [models, grouping]);
  const pluginGroups = useMemo(() => cursorPluginGroups(pluginModels, grouping), [pluginModels, grouping]);
  const groupIds = useMemo(() => caReady ? [...activeGroups.map((group) => group.id), ...pluginGroups.map((group) => group.id)] : [], [activeGroups, pluginGroups, caReady]);
  const openGroupIds = new Set(groupIds.filter((id) => cursorGroupIsOpen(groupState, id)));
  const allExpanded = cursorAllGroupsExpanded(groupState, groupIds);
  const bulkGroupLabel = allExpanded ? t("一键折叠") : t("一键展开");
  const batchTestLabel = batchTesting ? t("取消全部测试") : t("一键测试");

  // 消失的分组必须丢弃旧选择；仍存在的分组在模型刷新时保持展开状态。
  useEffect(() => {
    dispatchGrouping({ type: "retain-groups", grouping, ids: groupIds });
  }, [grouping, groupIds]);

  useEffect(() => {
    if (caCommand) void api.copyCursorText(caCommand);
  }, [caCommand]);

  useEffect(() => {
    void api.modelBadgeSettings()
      .then((settings) => setBadgeSettings(settings))
      .catch(() => setBadgeSettings(DEFAULT_MODEL_BADGE_SETTINGS));
  }, []);

  const initializeCa = async () => {
    const status = await appStore.initializeCursorCa();
    if (status?.ca === "untrusted" && status.ca_install_command) setCaCommand(status.ca_install_command);
  };
  const openNew = () => {
    const next = emptyCursorModelDraft();
    next.model.sort_order = models.length + 1;
    setEditing(null);
    setModelOptions([]);
    setDraft(next);
  };
  // 导入弹窗是独立模态:先收起模型编辑器,避免两层模态叠加争抢 Escape 与焦点。
  const openMagpieImport = () => {
    setDraft(null);
    setEditing(null);
    magpieImport.start();
  };
  const openEdit = async (listed: Model) => {
    let model: Model;
    try { model = await api.model(listed.model_hash); }
    catch (cause) { message(errorText(cause)); return; }
    setEditing(model);
    setModelOptions([model.model_id]);
    setDraft({
      providerId: `builtin/${model.type}`,
      model: modelInput(model),
      openAIExtraParamsText: JSON.stringify(model.openai_extra_params, null, 2),
      customHeadersText: JSON.stringify(model.custom_headers, null, 2),
      anthropicExtraParamsText: JSON.stringify(model.anthropic_extra_params, null, 2),
    });
  };
  const discover = async (): Promise<boolean> => {
    if (!draft) return false;
    setDiscovering(true);
    try {
      const custom_headers = parseHeaders(draft.customHeadersText);
      const result = await api.discoverModels({
        type: draft.model.type,
        base_url: draft.model.base_url.trim(),
        api_key: draft.model.api_key.trim(),
        custom_headers_enabled: draft.model.custom_headers_enabled,
        custom_headers,
      });
      setModelOptions([...new Set(result.models)]);
      return true;
    } catch (cause) {
      message(errorText(cause));
      return false;
    } finally {
      setDiscovering(false);
    }
  };
  const importDiscovered = async (modelIds: string[]): Promise<boolean> => {
    if (!draft) return false;
    try {
      const inputs = discoveredModelInputs(draft, modelIds, models.length + 1);
      const result = await appStore.importDiscoveredModels(inputs);
      if (!result) {
        const error = appStore.getSnapshot().error;
        if (error) message(error);
        return false;
      }
      setDraft(null);
      setEditing(null);
      message(result.imported > 0
        ? t("导入完成：新增 {imported} 个模型，跳过 {skipped} 个已存在模型", { imported: result.imported, skipped: result.skipped })
        : t("选中的 {count} 个模型均已存在，无需重复导入", { count: result.skipped }));
      return true;
    } catch (cause) {
      message(errorText(cause));
      return false;
    }
  };
  const persist = async (): Promise<Model | null> => {
    if (!draft) return null;
    const input = draftInput(draft);
    if (editing) return appStore.updateCursorModel(editing.model_hash, input);
    return (await appStore.createModels([input]))?.[0] ?? null;
  };
  const save = async () => {
    try {
      if (await persist()) {
        setDraft(null);
        setEditing(null);
      }
    } catch (cause) {
      message(errorText(cause));
    }
  };
  const cancelModelTest = async (modelHash: string) => {
    const active = activeModelTests.current.get(modelHash);
    if (!active || active.cancelling) return;
    active.cancelling = true;
    active.controller.abort();
    try {
      await api.cancelModelTest(modelHash, active.testId);
    } catch (cause) {
      message(t("取消测试失败：{error}", { error: errorText(cause) }), { duration: 5000 });
    }
  };
  const cancelAllModelTests = async () => {
    await Promise.all([...activeModelTests.current.keys()].map((modelHash) => cancelModelTest(modelHash)));
  };
  const testModel = async (model: { model_hash: string; display_name: string }, notify = true): Promise<"success" | "failure" | "cancelled"> => {
    if (activeModelTests.current.has(model.model_hash)) {
      await cancelModelTest(model.model_hash);
      return "cancelled";
    }
    const active = { testId: crypto.randomUUID(), controller: new AbortController(), cancelling: false };
    activeModelTests.current.set(model.model_hash, active);
    setTestingModelHashes((current) => new Set(current).add(model.model_hash));
    try {
      const result = await api.testModel(model.model_hash, active.testId, active.controller.signal);
      setModelTestResults((current) => new Map(current).set(model.model_hash, { status: "success", result }));
      if (notify) message(t("模型 {model} 连通性测试成功（{duration} ms）", { model: model.display_name, duration: result.duration_ms }));
      return "success";
    } catch (cause) {
      if (active.cancelling || active.controller.signal.aborted) {
        setModelTestResults((current) => new Map(current).set(model.model_hash, { status: "cancelled" }));
        return "cancelled";
      }
      const error = errorText(cause);
      setModelTestResults((current) => new Map(current).set(model.model_hash, { status: "error", error }));
      if (notify) message(t("连通性测试失败：{error}", { error }), { duration: 5000 });
      return "failure";
    } finally {
      if (activeModelTests.current.get(model.model_hash) === active) activeModelTests.current.delete(model.model_hash);
      setTestingModelHashes((current) => {
        const next = new Set(current);
        next.delete(model.model_hash);
        return next;
      });
    }
  };
  const saveAndTest = async () => {
    setSavingAndTesting(true);
    let saved: Model | null = null;
    try {
      saved = await persist();
    } catch (cause) {
      message(errorText(cause));
    } finally {
      setSavingAndTesting(false);
    }
    if (!saved) return;
    setEditing(saved);
    await testModel(saved);
    await appStore.refresh();
  };
  const testAllModels = async () => {
    if (!testTargets.length || batchTesting) return;
    setBatchTesting(true);
    try {
      const results = await Promise.all(testTargets.map((model) => testModel(model, false)));
      const successful = results.filter((result) => result === "success").length;
      const failed = results.filter((result) => result === "failure").length;
      const cancelled = results.filter((result) => result === "cancelled").length;
      message(cancelled > 0
        ? t("连通性测试已取消：成功 {successful}，失败 {failed}", { successful, failed })
        : failed === 0
          ? t("全部 {count} 个模型连通性测试成功", { count: testTargets.length })
          : t("连通性测试完成：成功 {successful}，失败 {failed}", { successful, failed }),
      { duration: failed === 0 && cancelled === 0 ? 2400 : 5000 });
    } finally {
      setBatchTesting(false);
    }
  };
  const duplicateModel = async (listed: Model) => {
    let model: Model;
    try { model = await api.model(listed.model_hash); }
    catch (cause) { message(errorText(cause)); return; }
    const names = new Set(models.map((item) => item.display_name));
    const baseName = t("{name} 副本", { name: model.display_name });
    let displayName = baseName;
    let suffix = 2;
    while (names.has(displayName)) {
      displayName = `${baseName} ${suffix}`;
      suffix += 1;
    }
    const created = await appStore.createModels([{
      ...modelInput(model),
      sort_order: models.length + 1,
      display_name: displayName,
    }]);
    if (created) message(t("模型已复制"));
  };
  const openGroupSettings = (group: CursorModelGroup) => {
    setGroupNameDraft(group.models.find((model) => model.group_name?.trim())?.group_name?.trim() ?? "");
    setGroupBaseUrlDraft(sharedValue(group.models.map((model) => model.base_url)) ?? "");
    setGroupApiKeyDraft("");
    setGroupIconDraft(group.models.find((model) => model.icon)?.icon ?? null);
    setSettingsGroup(group);
    setMagpieGroupAddress(null);
    const session = ++groupSettingsSession.current;
    void Promise.all(group.models.map(model => api.model(model.model_hash))).then(models => {
      if (session !== groupSettingsSession.current) return;
      const magpie = models.find(model => model.tooltip_data === "magpie" || model.api_key === "magpie-cursor-byok");
      if (magpie) setMagpieGroupAddress(new URL(magpie.base_url).host);
    }).catch(cause => message(errorText(cause)));
  };
  const deleteGroup = async (group: CursorModelGroup) => {
    setDeletingGroup(null);
    try {
      await api.deleteModels(group.models.map(model => model.model_hash));
      await appStore.refresh();
    } catch (cause) {
      message(errorText(cause));
      await appStore.refresh();
      return;
    }
    message(t("已删除分组「{name}」的 {count} 个模型", { name: group.label, count: group.models.length }));
  };
  const saveGroupSettings = async () => {
    if (!settingsGroup) return;
    const group_name = groupNameDraft.trim() || null;
    const base_url = groupBaseUrlDraft.trim();
    const api_key = groupApiKeyDraft.trim();
    const icon = groupIconDraft;
    setGroupSettingsBusy(true);
    try {
      const updates = [];
      for (const listed of settingsGroup.models) {
        const model = await api.model(listed.model_hash);
        const input: ModelInput = {
          ...modelInput(model),
          group_name,
          icon,
          ...(base_url ? { base_url } : {}),
          ...(api_key ? { api_key } : {}),
        };
        if (input.group_name === (model.group_name ?? null)
          && input.icon === (model.icon ?? null)
          && input.base_url === model.base_url
          && input.api_key === model.api_key) continue;
        updates.push({model_hash: model.model_hash, config: input});
      }
      if (updates.length) await api.updateModels(updates);
      await appStore.refresh();
      setSettingsGroup(null);
    } catch (cause) {
      message(errorText(cause));
    } finally {
      setGroupSettingsBusy(false);
    }
  };
  const openBadgeSettings = () => {
    setBadgeDraft(badgeSettings ?? DEFAULT_MODEL_BADGE_SETTINGS);
    setBadgeOpen(true);
  };
  const saveBadgeSettings = async () => {
    setBadgeBusy(true);
    try {
      const saved = await api.setModelBadgeSettings(badgeDraft);
      setBadgeSettings(saved);
      setBadgeDraft(saved);
      setBadgeOpen(false);
    } catch (cause) {
      message(errorText(cause));
    } finally {
      setBadgeBusy(false);
    }
  };
  const openSystemPrompt = async (modelId: string, displayName: string) => {
    const sessionId = ++systemPromptSession.current;
    dispatchSystemPrompt({ type: "open", sessionId, target: { modelId, displayName } });
    try {
      const settings = await api.modelSystemPrompt(modelId);
      dispatchSystemPrompt({ type: "loaded", sessionId, settings });
    } catch (cause) {
      dispatchSystemPrompt({ type: "load-failed", sessionId, message: errorText(cause) });
    }
  };
  const saveSystemPrompt = async () => {
    const { target, loaded, draft: promptDraft, loading, saving, sessionId } = systemPromptEditor;
    if (!target || !loaded || loading || saving || modelSystemPromptStatus(promptDraft).error) return;
    dispatchSystemPrompt({ type: "save-started", sessionId });
    try {
      const settings = await api.setModelSystemPrompt(target.modelId, promptDraft);
      dispatchSystemPrompt({ type: "saved", sessionId, settings });
    } catch (cause) {
      dispatchSystemPrompt({ type: "save-failed", sessionId, message: errorText(cause) });
    }
  };
  const list = <CursorModelCards
    models={models}
    groups={activeGroups}
    pluginGroups={pluginGroups}
    grouping={grouping}
    openGroupIds={openGroupIds}
    onToggleGroup={(id) => dispatchGrouping({ type: "toggle-one", grouping, id })}
    disabled={cursorBusy}
    testingModelHashes={testingModelHashes}
    testResults={modelTestResults}
    onTest={(model) => void testModel(model)}
    onEdit={openEdit}
    onDuplicate={(model) => void duplicateModel(model)}
    onDelete={setDeleting}
    onTestPluginModel={(model) => void testModel({ model_hash: model.id, display_name: model.displayName })}
    onPluginSettings={() => navigate("/plugins")}
    onSystemPrompt={(modelId, displayName) => void openSystemPrompt(modelId, displayName)}
    onGroupSettings={openGroupSettings}
    onGroupDelete={setDeletingGroup}
  />;

  const refreshCa = async () => {
    await appStore.refresh();
    if (appStore.getSnapshot().cursorHarness?.ca !== "ready") setWaitingForCaRefresh(false);
  };
  const openCaTerminal = () => {
    if (caCommand) void api.openCursorCaInstallTerminal(caCommand).catch((cause) => message(errorText(cause)));
    setCaCommand(null);
    setWaitingForCaRefresh(true);
  };
  const content = <CursorCaProvider><CursorCaGate busy={cursorBusy} waitingForRefresh={waitingForCaRefresh} onInitialize={() => void initializeCa()} onRefresh={() => void refreshCa()}>
    <div className={styles.page}>
      <LegacyModelImport>{({ busy: importingLegacyModels, previewing, open }) =>
        <CursorModelProvider><CursorModelGate busy={cursorBusy || importingLegacyModels} previewingImport={previewing} onAdd={openNew} onImport={open}>{list}</CursorModelGate></CursorModelProvider>
      }</LegacyModelImport>
    </div>
  </CursorCaGate></CursorCaProvider>;

  const systemPromptStatus = modelSystemPromptStatus(systemPromptEditor.draft);
  const editorTestState = editing ? modelTestResults.get(editing.model_hash) : undefined;
  const editorTesting = Boolean(editing && testingModelHashes.has(editing.model_hash));
  const pluginSectionHeight = pluginModels.length > 0 ? 60 + cardRows(pluginModels.length) * 196 : 0;
  // 两种视图都是三列卡片网格:平铺只是一张无分组头的"网格"。
  const estimatedModelHeight = grouping === "flat"
    ? Math.max(380, (cardRows(models.length) + cardRows(pluginModels.length)) * 196)
    : Math.max(380, activeGroups.reduce((height, group) => height + 60 + cardRows(group.models.length) * 196, 0) + Math.max(0, activeGroups.length - 1) * 20 + pluginSectionHeight);

  return <>
    <PageActions position="left">
      <div className={styles.takeoverActions}>
        <TooltipTrigger label={t("仅表示本机代理配置，不验证 Remote SSH 连接。")}>
          <span className={styles.takeoverStatus}>{cursorTakenOver ? t("本地已接管") : t("本地未接管")}</span>
        </TooltipTrigger>
        <TooltipTrigger label={takeoverLabel}>
          <Switch
            checked={cursorTakenOver}
            disabled={cursorBusy || (!cursorTakenOver && !caReady)}
            label={takeoverLabel}
            onChange={(enabled) => {
              if (enabled) void appStore.setCursorEnabled(true);
              else setConfirmDisableTakeover(true);
            }}
          />
        </TooltipTrigger>
        <div className={styles.groupActions} role="group" aria-label={t("操作")}>
          <TooltipTrigger label={t("默认平铺")}>
            <button type="button" className={`${controls.iconButton} ${styles.groupCommand}`} aria-pressed={grouping === "flat"} aria-label={t("默认平铺")} onClick={() => dispatchGrouping({ type: "change-view", grouping: "flat" })}><Icon icon={flatViewIcon} size="1.1em" /></button>
          </TooltipTrigger>
          <TooltipTrigger label={bulkGroupLabel}>
            <button type="button" className={`${controls.iconButton} ${styles.groupCommand}`} aria-label={bulkGroupLabel} disabled={grouping === "flat" || groupIds.length === 0} onClick={() => dispatchGrouping({ type: "toggle-all", grouping, ids: groupIds })}>
              <Icon icon={allExpanded ? collapseAllIcon : expandAllIcon} size="1.1em" />
            </button>
          </TooltipTrigger>
          <TooltipTrigger label={t("按供应商")}>
            <button type="button" className={`${controls.iconButton} ${styles.groupCommand}`} aria-pressed={grouping === "provider"} aria-label={t("按供应商")} onClick={() => dispatchGrouping({ type: "change-view", grouping: "provider" })}><Icon icon={providerViewIcon} size="1.1em" /></button>
          </TooltipTrigger>
          <TooltipTrigger label={t("按类型")}>
            <button type="button" className={`${controls.iconButton} ${styles.groupCommand}`} aria-pressed={grouping === "type"} aria-label={t("按类型")} onClick={() => dispatchGrouping({ type: "change-view", grouping: "type" })}><Icon icon={typeViewIcon} size="1.1em" /></button>
          </TooltipTrigger>
          {testTargets.length > 0 && <>
            <TooltipTrigger label={t("显示设置")}>
              <button type="button" className={`${controls.iconButton} ${styles.groupCommand}`} aria-label={t("显示设置")} disabled={cursorBusy} onClick={openBadgeSettings}><Icon icon={displaySettingsIcon} size="1.1em" /></button>
            </TooltipTrigger>
            <TooltipTrigger label={`${batchTestLabel}（${t("仅验证连通性，不包含工具调用轮次的兼容性")}）`}>
              <button type="button" className={`${controls.iconButton} ${styles.groupCommand}`} aria-label={batchTestLabel} disabled={cursorBusy || (!batchTesting && testingModelHashes.size > 0)} onClick={() => void (batchTesting ? cancelAllModelTests() : testAllModels())}><Icon icon={batchTesting ? stopIcon : flaskIcon} size="1.1em" /></button>
            </TooltipTrigger>
          </>}
        </div>
      </div>
    </PageActions>
    <PageActions>
      <button type="button" className={controls.secondary} aria-haspopup="dialog" onClick={() => setRemoteSshHelpOpen(true)}>{t("Remote SSH 指南")}</button>
      <TooltipTrigger label={caReady ? t("添加模型") : t("请先初始化 CA")}><button className={controls.iconButton} aria-label={t("添加模型")} disabled={!caReady || cursorBusy} onClick={openNew}><Icon icon={addIcon} size="1.1em" /></button></TooltipTrigger>
    </PageActions>
    {remoteSshHelpOpen && <RemoteSshHelp onClose={() => setRemoteSshHelpOpen(false)} />}
    <MagpieModelImportDialog state={magpieImport} />
    <PageContent title="Cursor" sections={[{ key: "cursor-settings", estimatedHeight: estimatedModelHeight, content }]} />
    <ConfirmDialog
      open={confirmDisableTakeover}
      title={t("关闭接管Cursor？")}
      cancelLabel={t("取消")}
      confirmLabel={t("关闭接管")}
      onCancel={() => setConfirmDisableTakeover(false)}
      onConfirm={() => {
        setConfirmDisableTakeover(false);
        void appStore.setCursorEnabled(false);
      }}
    >
      <p>{t("关闭后将移除 Cursor 本地代理配置。如果你需要登陆官方账号，通常不需要关闭操作，推荐直接登陆你的账号即可(byok模型与官方账号的模型已支持无缝衔接)，是否继续关闭并清理代理？")}</p>
    </ConfirmDialog>
    <Modal fullHeight open={draft !== null} title={editing ? t("编辑模型") : t("添加模型")} banner={draft && (editorTesting || editorTestState) ? <CursorModelTestResult state={editorTestState} testing={editorTesting} /> : undefined} busy={cursorBusy || savingAndTesting} onClose={() => { if (editing && editorTesting) void cancelModelTest(editing.model_hash); setDraft(null); setEditing(null); }} onSubmit={() => void save()} submitLabel={t("保存")} secondaryAction={<button type="button" className={controls.secondary} disabled={cursorBusy || savingAndTesting} onClick={() => void (editorTesting && editing ? cancelModelTest(editing.model_hash) : saveAndTest())}>{savingAndTesting ? t("处理中…") : editorTesting ? t("取消测试") : t("保存并测试")}</button>}>
      {draft && <>
        <CursorModelEditor draft={draft} modelOptions={modelOptions} discovering={discovering} zcodePluginReady={isZcodePluginReady(plugins)} editingHash={editing?.model_hash ?? null} magpieImport={{ busy: magpieImport.busy, onPick: openMagpieImport }} onChange={setDraft} onDiscover={discover} onImportDiscovered={importDiscovered} />
      </>}
    </Modal>
    <ConfirmDialog open={caCommand !== null} title={t("安装本地 CA")} cancelLabel={t("关闭")} confirmLabel={t("打开终端")} onCancel={() => setCaCommand(null)} onConfirm={openCaTerminal}>
      <div className={styles.editor}><strong>{t("需要授权安装证书")}</strong><span>{t("安装命令已自动复制。点击“打开终端”，将命令粘贴到终端中执行，并按提示输入密码。")}</span><pre className={styles.command}>{caCommand}</pre></div>
    </ConfirmDialog>
    <Modal
      open={systemPromptEditor.target !== null}
      title={t("系统提示词")}
      wide
      fullHeight
      busy={systemPromptEditor.saving}
      submitDisabled={!systemPromptEditor.loaded || systemPromptEditor.loading || systemPromptStatus.error !== null}
      onClose={() => dispatchSystemPrompt({ type: "close" })}
      onSubmit={() => void saveSystemPrompt()}
      submitLabel={t("保存")}
      banner={systemPromptEditor.loading
        ? <span role="status">{t("加载中…")}</span>
        : systemPromptEditor.error && <span role="alert">{systemPromptEditor.error.operation === "load"
          ? t("加载系统提示词失败：{error}", { error: systemPromptEditor.error.message })
          : t("保存系统提示词失败：{error}", { error: systemPromptEditor.error.message })}</span>}
      secondaryAction={systemPromptEditor.error?.operation === "load" && systemPromptEditor.target && <button
        type="button"
        className={controls.secondary}
        onClick={() => {
          const target = systemPromptEditor.target;
          if (target) void openSystemPrompt(target.modelId, target.displayName);
        }}
      >{t("重试")}</button>}
    >
      {systemPromptEditor.target && <CursorSystemPromptSettings
        modelName={systemPromptEditor.target.displayName}
        settings={systemPromptEditor.draft}
        disabled={!systemPromptEditor.loaded || systemPromptEditor.loading || systemPromptEditor.saving}
        onChange={(settings) => dispatchSystemPrompt({ type: "change", settings })}
      />}
    </Modal>
    <Modal open={badgeOpen} title={t("模型显示设置")} busy={badgeBusy} onClose={() => setBadgeOpen(false)} onSubmit={() => void saveBadgeSettings()} submitLabel={t("保存")}>
      <CursorBadgeSettings settings={badgeDraft} sample={models[0] ?? null} onChange={setBadgeDraft} />
    </Modal>
    <Modal open={settingsGroup !== null} title={t("分组设置")} busy={groupSettingsBusy || cursorBusy} onClose={() => {groupSettingsSession.current += 1; setSettingsGroup(null);}} onSubmit={() => void saveGroupSettings()} submitLabel={t("保存")} secondaryAction={magpieGroupAddress && <button
      type="button" className={controls.secondary} disabled={groupSettingsBusy || magpieImport.busy}
      onClick={() => {
        groupSettingsSession.current += 1;
        setSettingsGroup(null);
        magpieImport.start(magpieGroupAddress);
      }}
    >{t("同步模型")}</button>}>
      {settingsGroup && <div className={styles.editor}>
        <FormField label={t("分组名称")} hint={t("应用于该分组下的全部模型，并作为 Cursor 模型选择器中的徽章标签；清空则恢复显示服务器域名。")}>
          <TextInput placeholder={settingsGroup.key} value={groupNameDraft} onChange={(event) => setGroupNameDraft(event.target.value)} />
        </FormField>
        <FormField label={t("图标")} hint={t("显示在模型分组标题前：厂商标识、网站图标或自定义图片。未设置时按 Base URL 识别厂商。")}>
          <ProviderIconPicker icon={groupIconDraft} baseUrl={groupBaseUrlDraft || settingsGroup.models[0]?.base_url || ""} name={groupNameDraft.trim() || settingsGroup.label} disabled={groupSettingsBusy} onChange={setGroupIconDraft} />
        </FormField>
        <FormField label={t("服务器地址")} hint={t("修改后应用于该分组下的全部模型；留空保持各模型现有配置不变。")}>
          <TextInput placeholder={t("留空保持不变")} value={groupBaseUrlDraft} onChange={(event) => setGroupBaseUrlDraft(event.target.value)} />
        </FormField>
        <FormField label="API Key" hint={t("修改后应用于该分组下的全部模型；留空保持各模型现有配置不变。")}>
          <SecretTextInput placeholder={t("留空保持不变")} autoComplete="off" value={groupApiKeyDraft} onChange={(event) => setGroupApiKeyDraft(event.target.value)} />
        </FormField>
      </div>}
    </Modal>
    <ConfirmDialog open={deleting !== null} title={t("删除模型")} cancelLabel={t("取消")} confirmLabel={t("删除")} onCancel={() => setDeleting(null)} onConfirm={() => { if (deleting) void appStore.deleteModel(deleting.model_hash); setDeleting(null); }}><p>{t("确定删除这个模型吗？")}</p></ConfirmDialog>
    <ConfirmDialog
      open={deletingGroup !== null}
      title={t("删除分组")}
      cancelLabel={t("取消")}
      confirmLabel={t("删除")}
      onCancel={() => setDeletingGroup(null)}
      onConfirm={() => { if (deletingGroup) void deleteGroup(deletingGroup); }}
    >
      <p>{deletingGroup ? t("确定删除分组「{name}」及其 {count} 个模型吗？此操作不可撤销。", { name: deletingGroup.label, count: deletingGroup.models.length }) : ""}</p>
    </ConfirmDialog>
  </>;
}

/** 与 .modelGrid 的最小列宽一致:virtual 分节只需按最窄情况估算行数。 */
function cardRows(count: number): number {
  return Math.ceil(count / 2);
}

function modelInput(model: Model): ModelInput {
  const { model_hash: _hash, created_at_ms: _created, updated_at_ms: _updated, ...input } = model;
  return input;
}

/** 组内所有模型取值一致时返回该值,否则返回 null(表单留空表示保持不变)。 */
function sharedValue(values: string[]): string | null {
  const [first, ...rest] = values;
  if (first === undefined) return null;
  return rest.every((value) => value === first) ? first : null;
}

function draftInput(draft: CursorModelDraft): ModelInput {
  const model = {
    ...draft.model,
    display_name: draft.model.display_name.trim(),
    base_url: draft.model.base_url.trim(),
    api_key: draft.model.api_key.trim(),
    tooltip_data: draft.model.tooltip_data.trim(),
    model_id: draft.model.model_id.trim(),
    openai_extra_params: parseObject(draft.openAIExtraParamsText, t("OpenAI 额外参数")),
    custom_headers: parseHeaders(draft.customHeadersText),
    anthropic_extra_params: parseObject(draft.anthropicExtraParamsText, t("Anthropic 额外参数")),
  };
  if (!model.display_name || !model.base_url || !model.api_key || !model.tooltip_data || !model.model_id) throw new Error(t("服务器地址或完整请求 URL、API Key、模型名称、显示名称和备注不能为空"));
  for (const [label, value] of [[t("上下文窗口 Token"), model.context_window_tokens], [t("最大输出 Token"), model.type === "openai" ? model.max_completion_tokens : model.anthropic_max_tokens], [t("思考预算 Token"), model.thinking_budget_tokens]] as const) {
    if (value !== null && (!Number.isSafeInteger(value) || value <= 0)) throw new Error(t("{label} 必须是大于 0 的整数", { label }));
  }
  return model;
}

function parseHeaders(text: string): Record<string, string> {
  const parsed = parseObject(text, t("自定义 Headers"));
  if (Object.values(parsed).some((value) => typeof value !== "string")) throw new Error(t("自定义 Headers 的值必须都是字符串"));
  return parsed as Record<string, string>;
}

function parseObject(text: string, label: string): Record<string, unknown> {
  let parsed: unknown;
  try { parsed = JSON.parse(text || "{}"); } catch { throw new Error(t("{label} 必须是有效 JSON", { label })); }
  if (!parsed || Array.isArray(parsed) || typeof parsed !== "object") throw new Error(t("{label} 必须是 JSON 对象", { label }));
  return parsed as Record<string, unknown>;
}

function errorText(cause: unknown) {
  return cause instanceof Error ? cause.message : String(cause);
}
