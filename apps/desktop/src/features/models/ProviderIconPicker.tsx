//! 分组图标选择器:品牌 / 符号 / Emoji / 自定义图片,以及按 Base URL 抓取网站图标。
import { autoUpdate, computePosition, flip, offset, shift, size } from "@floating-ui/dom";
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { ModelInput } from "../../shared/api";
import { api } from "../../shared/api";
import { BRAND_ICONS, EMOJI_ICONS, PICKER_UI_ICONS, SYMBOL_ICONS } from "../../shared/utils/providerIcons";
import { Icon } from "../../shared/ui/Icon";
import { ProviderIcon } from "../../shared/ui/ProviderIcon";
import { TooltipTrigger } from "../../shared/ui/TooltipTrigger";
import { useMessage } from "../../shared/ui/message";
import controls from "../../shared/ui/Controls.module.scss";
import styles from "./ProviderIconPicker.module.scss";

type PickerTab = "emoji" | "icon" | "brand" | "custom";

/** 受控图标选择器;值直接写回 ModelInput 的 `icon` 字段(NULL 表示自动识别)。 */
export function ProviderIconPicker({ icon, baseUrl, name, disabled, onChange }: {
  icon: string | null;
  baseUrl: string;
  name: string;
  disabled?: boolean;
  onChange: (nextIcon: ModelInput["icon"]) => void;
}) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const popoverId = useId();
  const message = useMessage();

  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<PickerTab>("brand");
  const [query, setQuery] = useState("");
  const [dragging, setDragging] = useState(false);
  const [fetching, setFetching] = useState(false);
  const [position, setPosition] = useState({ left: 0, top: 0, maxHeight: 380 });

  useLayoutEffect(() => {
    if (!open || !triggerRef.current || !popoverRef.current) return;
    return autoUpdate(triggerRef.current, popoverRef.current, () => {
      void computePosition(triggerRef.current!, popoverRef.current!, {
        placement: "bottom-end",
        middleware: [
          offset(6),
          flip({ padding: 12 }),
          shift({ padding: 12 }),
          size({
            padding: 12,
            apply: ({ availableHeight }) => {
              setPosition((current) => ({
                ...current,
                maxHeight: Math.max(240, Math.min(420, availableHeight)),
              }));
            },
          }),
        ],
      }).then(({ x, y }) => setPosition((current) => ({ ...current, left: x, top: y })));
    });
  }, [open]);

  const close = useCallback(() => {
    setOpen(false);
    triggerRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!triggerRef.current?.contains(target) && !popoverRef.current?.contains(target)) setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  const needle = query.trim().toLocaleLowerCase();
  const filteredBrands = useMemo(
    () => !needle ? BRAND_ICONS : BRAND_ICONS.filter((item) => (
      item.id.includes(needle)
      || item.label.toLocaleLowerCase().includes(needle)
      || item.keywords.some((keyword) => keyword.toLocaleLowerCase().includes(needle))
    )),
    [needle],
  );
  const filteredSymbols = useMemo(
    () => !needle ? SYMBOL_ICONS : SYMBOL_ICONS.filter((item) => (
      item.id.includes(needle)
      || item.label.toLocaleLowerCase().includes(needle)
      || item.keywords.some((keyword) => keyword.toLocaleLowerCase().includes(needle))
    )),
    [needle],
  );
  const filteredEmojis = useMemo(
    () => !needle ? EMOJI_ICONS : EMOJI_ICONS.filter((item) => (
      item.emoji.includes(needle)
      || item.keywords.some((keyword) => keyword.toLocaleLowerCase().includes(needle))
    )),
    [needle],
  );

  const selectAndClose = (value: string) => {
    onChange(value || null);
    close();
  };

  const pickRandom = () => {
    const pool = tab === "emoji"
      ? filteredEmojis.map((item) => `emoji:${item.emoji}`)
      : tab === "icon"
        ? filteredSymbols.map((item) => `icon:${item.id}`)
        : filteredBrands.map((item) => `brand:${item.id}`);
    if (pool.length) onChange(pool[Math.floor(Math.random() * pool.length)]);
  };

  const handleImageFile = async (file: File) => {
    try {
      onChange(await encodeIconFile(file));
      close();
    } catch (cause) {
      message(cause instanceof Error ? cause.message : String(cause), { duration: 4000 });
    }
  };

  const handleFetchFavicon = async () => {
    const trimmed = baseUrl.trim();
    if (!trimmed) {
      message(t("请先填写服务器地址，再获取网站图标"));
      return;
    }
    setFetching(true);
    try {
      onChange((await api.fetchModelFavicon(trimmed)).icon);
      message(t("已获取网站图标"));
      close();
    } catch (cause) {
      message(t("获取网站图标失败：{error}", { error: cause instanceof Error ? cause.message : String(cause) }), { duration: 5000 });
    } finally {
      setFetching(false);
    }
  };

  return <>
    <div className={styles.triggerRow}>
      <button ref={triggerRef} type="button" className={`${controls.secondary} ${controls.small}`} disabled={disabled}
        aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? popoverId : undefined}
        onClick={() => setOpen((current) => !current)}>
        <ProviderIcon icon={icon} baseUrl={baseUrl} name={name || baseUrl} size="sm" />
        {iconLabel(icon)}
      </button>
      {icon && <button type="button" className={styles.resetButton} disabled={disabled} onClick={() => onChange(null)}>{t("自动")}</button>}
    </div>

    {open && createPortal(<div
      id={popoverId}
      ref={popoverRef}
      role="dialog"
      aria-label={t("选择供应商图标")}
      className={`${styles.popover} ${dragging ? styles.popoverDragging : ""}`}
      style={{ left: position.left, top: position.top, maxHeight: position.maxHeight }}
      onPointerDown={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          close();
        }
      }}
      onPaste={(event) => {
        for (const item of event.clipboardData?.items ?? []) {
          const file = item.type.startsWith("image/") ? item.getAsFile() : null;
          if (file) {
            event.preventDefault();
            void handleImageFile(file);
            break;
          }
        }
      }}
      onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
      onDragLeave={() => setDragging(false)}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        const file = event.dataTransfer.files[0];
        if (file) void handleImageFile(file);
      }}
    >
      <div className={styles.tabs} role="tablist">
        {([["emoji", "Emoji"], ["icon", t("图标")], ["brand", t("品牌")], ["custom", t("自定义")]] as const).map(([key, label]) =>
          <button key={key} type="button" role="tab" aria-selected={tab === key}
            className={`${styles.tab} ${tab === key ? styles.tabActive : ""}`}
            onClick={() => setTab(key)}>{label}</button>)}
        {icon && <button type="button" className={styles.resetButton} title={t("恢复按 Base URL 自动识别")} onClick={() => selectAndClose("")}>{t("自动")}</button>}
      </div>

      <div className={styles.searchRow}>
        <div className={styles.searchBox}>
          <Icon icon={PICKER_UI_ICONS.search} size="1.05em" className={styles.searchIcon} />
          <input type="text" className={styles.searchInput} placeholder={t("搜索…")} value={query} onChange={(event) => setQuery(event.target.value)} />
        </div>
        <TooltipTrigger label={t("随机图标")}>
          <button type="button" className={styles.shuffleButton} aria-label={t("随机图标")} onClick={pickRandom}>
            <Icon icon={PICKER_UI_ICONS.shuffle} size="1.15em" />
          </button>
        </TooltipTrigger>
      </div>

      <div className={styles.body}>
        {tab === "emoji" && <>
          <div className={styles.sectionLabel}>Emoji</div>
          <div className={styles.grid}>{filteredEmojis.map((item) => <button key={item.emoji} type="button"
            className={`${styles.cell} ${icon === `emoji:${item.emoji}` ? styles.cellActive : ""}`}
            onClick={() => selectAndClose(`emoji:${item.emoji}`)}>
            <span className={styles.emojiGlyph}>{item.emoji}</span>
          </button>)}</div>
        </>}

        {tab === "icon" && <>
          <div className={styles.sectionLabel}>{t("图标")}</div>
          <div className={styles.grid}>{filteredSymbols.map((item) => <button key={item.id} type="button" title={item.label}
            className={`${styles.cell} ${icon === `icon:${item.id}` ? styles.cellActive : ""}`}
            onClick={() => selectAndClose(`icon:${item.id}`)}>
            <Icon icon={item.icon} size="1.35em" />
          </button>)}</div>
        </>}

        {tab === "brand" && <>
          <div className={styles.sectionLabel}>{t("品牌")}</div>
          <div className={styles.grid}>{filteredBrands.map((item) => <button key={item.id} type="button" title={item.label}
            className={`${styles.cell} ${icon === `brand:${item.id}` ? styles.cellActive : ""}`}
            onClick={() => selectAndClose(`brand:${item.id}`)}>
            <Icon icon={item.icon} size="1.35em" />
          </button>)}</div>
        </>}

        {tab === "custom" && <div className={styles.customPanel}>
          <div className={styles.sectionLabel}>{t("已上传")}</div>
          <div className={styles.customActions}>
            {icon?.startsWith("data:image/") && <div className={`${styles.customTile} ${styles.cellActive}`}>
              <img src={icon} alt="" className={styles.customThumb} />
            </div>}
            <TooltipTrigger label={t("上传本地图片")}>
              <button type="button" className={styles.customTile} aria-label={t("上传本地图片")} onClick={() => fileInputRef.current?.click()}>
                <Icon icon={PICKER_UI_ICONS.plus} size="1.35em" />
              </button>
            </TooltipTrigger>
            <TooltipTrigger label={t("从 Base URL 获取网站图标")}>
              <button type="button" className={styles.customTile} aria-label={t("从 Base URL 获取网站图标")}
                disabled={fetching} onClick={() => void handleFetchFavicon()}>
                <Icon icon={PICKER_UI_ICONS.globe} size="1.35em" />
              </button>
            </TooltipTrigger>
          </div>
          <input ref={fileInputRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml,image/x-icon" className={styles.hiddenInput}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) void handleImageFile(file);
            }} />
        </div>}
      </div>

      {tab === "custom" && <div className={styles.customFooter}>{t("上传、拖入或粘贴图片：PNG、JPG、WebP、GIF、SVG…")}</div>}
    </div>, document.body)}
  </>;
}

/** 触发按钮上当前图标的文字说明;品牌与符号用目录里的中文名。 */
function iconLabel(icon: string | null): string {
  const value = icon ?? "";
  if (value.startsWith("brand:")) {
    return BRAND_ICONS.find((item) => item.id === value.slice("brand:".length))?.label ?? t("厂商标识");
  }
  if (value.startsWith("icon:")) {
    return SYMBOL_ICONS.find((item) => item.id === value.slice("icon:".length))?.label ?? t("符号");
  }
  if (value.startsWith("emoji:")) return value.slice("emoji:".length) || "Emoji";
  if (value.startsWith("data:image/")) return t("自定义图片");
  return t("自动识别");
}

async function encodeIconFile(file: File): Promise<string> {
  if (!file.type.startsWith("image/") && !/\.(png|jpe?g|webp|gif|svg|ico)$/i.test(file.name)) {
    throw new Error(t("请选择 PNG、JPG、WebP、GIF 或 SVG 图片"));
  }
  const rawUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error(t("读取图片失败")));
    reader.readAsDataURL(file);
  });
  if (!rawUrl.startsWith("data:image/")) throw new Error(t("请选择图片文件"));
  if (file.type === "image/svg+xml" || file.name.toLowerCase().endsWith(".svg")) {
    if (rawUrl.length > 90 * 1024) throw new Error(t("SVG 图标过大（超过 64 KB）"));
    return rawUrl;
  }
  // 位图统一缩到 96px 再编码:同一分组里每个模型都存一份,原图会白白放大数据库。
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error(t("图片解码失败")));
      element.src = rawUrl;
    });
    const maxDim = 96;
    const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
    const width = Math.max(1, Math.round((img.width || maxDim) * scale));
    const height = Math.max(1, Math.round((img.height || maxDim) * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) return bounded(rawUrl);
    context.drawImage(img, 0, 0, width, height);
    return bounded(canvas.toDataURL("image/png"));
  } catch {
    return bounded(rawUrl);
  }
}

function bounded(dataUrl: string): string {
  if (dataUrl.length > 120 * 1024) throw new Error(t("图片体积过大，请选择更小的图片"));
  return dataUrl;
}
