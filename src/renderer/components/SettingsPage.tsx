import { useState } from 'react';
import type { AppInfo, Locale, McpStatus, Settings, StoreData, ThemeMode } from '../types';
import { BuiltinVarsTable } from './BuiltinVarsTable';
import { Select } from './Select';
import { McpSettings } from './McpPanel';
import { LANGUAGES, t } from '../i18n';

type SectionKey = 'appearance' | 'request' | 'variables' | 'data' | 'mcp' | 'about';

const SECTIONS: { key: SectionKey; label: string; glyph: string; desc: string }[] = [
  { key: 'appearance', label: '外观', glyph: '◐', desc: '界面主题、显示与标签页' },
  { key: 'request', label: '请求', glyph: '⇄', desc: '超时与发送行为' },
  { key: 'variables', label: '变量', glyph: 'Ⓥ', desc: '内置变量清单' },
  { key: 'data', label: '数据与历史', glyph: '🗂', desc: '导入导出、历史与存储' },
  { key: 'mcp', label: 'MCP 服务', glyph: '⌘', desc: 'AI 调用能力' },
  { key: 'about', label: '关于', glyph: 'ⓘ', desc: '版本与运行环境' },
];

const THEMES: { value: ThemeMode; label: string; desc: string }[] = [
  { value: 'system', label: '跟随系统', desc: '随 macOS 外观自动切换' },
  { value: 'light', label: '浅色', desc: '始终使用浅色界面' },
  { value: 'dark', label: '深色', desc: '始终使用深色界面' },
];

const HISTORY_OPTIONS = [
  { value: '1', label: '1 小时' },
  { value: '6', label: '6 小时' },
  { value: '12', label: '12 小时' },
  { value: '24', label: '1 天' },
  { value: '72', label: '3 天' },
  { value: '168', label: '7 天' },
  { value: '0', label: '永久保留' },
];

const TAB_LIMIT_OPTIONS = [
  { value: '5', label: '5 个' },
  { value: '8', label: '8 个' },
  { value: '10', label: '10 个' },
  { value: '15', label: '15 个' },
  { value: '20', label: '20 个' },
  { value: '30', label: '30 个' },
  { value: '0', label: '不限制' },
];

const RESPONSE_LIMIT_OPTIONS = [
  { value: '0', label: '不保存' },
  { value: '1', label: '1 条' },
  { value: '3', label: '3 条' },
  { value: '5', label: '5 条' },
  { value: '10', label: '10 条' },
  { value: '20', label: '20 条' },
  { value: '50', label: '50 条' },
];

type Props = {
  appInfo: AppInfo | null;
  data: StoreData;
  settings: Settings;
  mcpStatus: McpStatus;
  tools: { name: string; description: string; inputSchema: unknown }[];
  onSettingsChange: (patch: Partial<Settings>) => void;
  onMcpStart: (port: number) => Promise<void>;
  onMcpStop: () => Promise<void>;
  onClearHistory: () => Promise<void>;
  onToast: (message: string) => void;
};

export function SettingsPage({
  appInfo,
  data,
  settings,
  mcpStatus,
  tools,
  onSettingsChange,
  onMcpStart,
  onMcpStop,
  onClearHistory,
  onToast,
}: Props) {
  const [section, setSection] = useState<SectionKey>('appearance');
  const [timeoutText, setTimeoutText] = useState(String(settings.timeoutMs));
  // 导入/导出进行中：避免重复点开系统面板
  const [transferBusy, setTransferBusy] = useState(false);

  const exportRequests = async () => {
    if (transferBusy) return;
    setTransferBusy(true);
    try {
      const result = await window.api.exportRequests();
      if (result.canceled) return;
      onToast(t`已导出 ${result.collections} 个集合、${result.requests} 个请求`);
    } catch (error) {
      onToast(t`导出失败：${(error as Error).message}`);
    } finally {
      setTransferBusy(false);
    }
  };

  const importRequests = async () => {
    if (transferBusy) return;
    setTransferBusy(true);
    try {
      const result = await window.api.importRequests();
      if (result.canceled) return;
      const summary = result.summary || {
        collections: 0,
        requests: 0,
        environments: 0,
        mergedEnvironments: 0,
        variables: 0,
      };
      onToast(
        t`已导入 ${summary.collections} 个集合、${summary.requests} 个请求` +
          (summary.environments ? t`，新增 ${summary.environments} 个环境` : '') +
          (summary.mergedEnvironments ? t`，${summary.mergedEnvironments} 个同名环境已合并变量` : ''),
      );
    } catch (error) {
      onToast(t`导入失败：${(error as Error).message}`);
    } finally {
      setTransferBusy(false);
    }
  };

  const current = SECTIONS.find((item) => item.key === section) || SECTIONS[0];
  const historyCount = data.history.length;

  // 不用 useMemo：t() 依赖模块级 locale，缓存会导致切换语言后文案不更新
  const hit = HISTORY_OPTIONS.find((option) => option.value === String(settings.historyTtlHours));
  const ttlLabel = hit ? t(hit.label) : t`${settings.historyTtlHours} 小时`;

  const commitTimeout = () => {
    const value = Number(timeoutText);
    if (!Number.isFinite(value) || value < 1000 || value > 600000) {
      onToast(t('超时时间需在 1000 - 600000 毫秒之间'));
      setTimeoutText(String(settings.timeoutMs));
      return;
    }
    onSettingsChange({ timeoutMs: Math.round(value) });
    onToast(t('已保存超时时间'));
  };

  const copyBuiltin = async (token: string) => {
    try {
      await navigator.clipboard.writeText(token);
    } catch {
      onToast(t('复制失败'));
      return;
    }
    onToast(t`已复制 ${token}`);
  };

  return (
    <div className="settings-page">
      <aside className="settings-nav">
        {SECTIONS.map((item) => (
          <button
            key={item.key}
            className={item.key === section ? 'settings-nav-item active' : 'settings-nav-item'}
            onClick={() => setSection(item.key)}
          >
            <span className="nav-glyph">{item.glyph}</span>
            {t(item.label)}
          </button>
        ))}
      </aside>

      <div className="settings-body">
        <header className="settings-head">
          <h1>{t(current.label)}</h1>
          <p>{t(current.desc)}</p>
        </header>

        {section === 'appearance' && (
          <section className="settings-group">
            <div className="settings-group-title">{t('主题')}</div>
            <p className="settings-group-hint">{t('深色模式对全部界面生效，包括地址栏、代码区与弹窗。')}</p>
            <div className="theme-grid">
              {THEMES.map((theme) => (
                <button
                  key={theme.value}
                  className={settings.theme === theme.value ? 'theme-card active' : 'theme-card'}
                  onClick={() => onSettingsChange({ theme: theme.value })}
                >
                  <span className={`theme-preview ${theme.value}`}>
                    <i className="tp-side" />
                    <span className="tp-main">
                      <i />
                      <i />
                      <i />
                    </span>
                  </span>
                  <span className="theme-name">
                    {t(theme.label)}
                    {settings.theme === theme.value && <b className="theme-check">✓</b>}
                  </span>
                  <span className="theme-desc">{t(theme.desc)}</span>
                </button>
              ))}
            </div>
          </section>
        )}

        {section === 'appearance' && (
          <section className="settings-group">
            <div className="settings-group-title">{t('界面语言')}</div>
            <div className="settings-row">
              <div className="settings-row-text">
                <div className="settings-row-title">{t('界面语言')}</div>
                <p className="hint">{t('切换工作台与设置窗口的显示语言；偏好会保存到数据文件。')}</p>
              </div>
              <div className="settings-row-control">
                <Select
                  value={settings.language || 'zh-CN'}
                  options={LANGUAGES}
                  onChange={(value) => onSettingsChange({ language: value as Locale })}
                />
              </div>
            </div>
          </section>
        )}

        {section === 'appearance' && (
          <section className="settings-group">
            <div className="settings-group-title">{t('标签页')}</div>
            <div className="settings-row">
              <div className="settings-row-text">
                <div className="settings-row-title">{t('关闭未保存标签页时提醒')}</div>
                <p className="hint">{t('关闭有未保存修改的标签页前提醒；关闭提醒后仍可在下方重新开启。')}</p>
              </div>
              <div className="settings-row-control">
                <button
                  type="button"
                  role="switch"
                  aria-checked={settings.warnOnUnsavedClose !== false}
                  className={`switch${settings.warnOnUnsavedClose !== false ? ' on' : ''}`}
                  onClick={() => onSettingsChange({ warnOnUnsavedClose: settings.warnOnUnsavedClose === false })}
                >
                  <span className="switch-knob" />
                </button>
              </div>
            </div>
            <div className="settings-row">
              <div className="settings-row-text">
                <div className="settings-row-title">{t('同时打开上限')}</div>
                <p className="hint">
                  {t(
                    '达到上限后再打开请求，会自动关掉最久未用且没有未保存修改的标签；剩下的标签都有改动时会提示并停下，不会悄悄丢内容。',
                  )}
                </p>
              </div>
              <div className="settings-row-control">
                <Select
                  value={String(settings.maxOpenTabs)}
                  options={TAB_LIMIT_OPTIONS.map((option) => ({ ...option, label: t(option.label) }))}
                  onChange={(value) => {
                    onSettingsChange({ maxOpenTabs: Number(value) });
                    onToast(Number(value) === 0 ? t('标签页数量不限制') : t`最多同时打开 ${value} 个标签页`);
                  }}
                />
              </div>
            </div>
          </section>
        )}

        {section === 'request' && (
          <section className="settings-group">
            <div className="settings-group-title">{t('自动保存')}</div>
            <div className="settings-row">
              <div className="settings-row-text">
                <div className="settings-row-title">{t('默认开启自动保存')}</div>
                <p className="hint">
                  {t('已保存请求修改后自动更新；新请求仍需先手动保存一次。页面上的开关可随时临时开启或关闭。')}
                </p>
              </div>
              <div className="settings-row-control">
                <button
                  type="button"
                  role="switch"
                  aria-checked={settings.autoSave !== false}
                  className={`switch${settings.autoSave !== false ? ' on' : ''}`}
                  onClick={() => onSettingsChange({ autoSave: settings.autoSave === false })}
                >
                  <span className="switch-knob" />
                </button>
              </div>
            </div>
          </section>
        )}

        {section === 'request' && (
          <section className="settings-group">
            <div className="settings-group-title">{t('发送')}</div>
            <div className="settings-row">
              <div className="settings-row-text">
                <div className="settings-row-title">{t('请求超时')}</div>
                <p className="hint">{t('超过该时长未响应则判定为超时，单位毫秒（1000 - 600000）。')}</p>
              </div>
              <div className="settings-row-control">
                <input
                  className="field-input settings-number"
                  value={timeoutText}
                  onChange={(event) => setTimeoutText(event.target.value.replace(/[^\d]/g, ''))}
                  onBlur={commitTimeout}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') (event.target as HTMLInputElement).blur();
                  }}
                />
                <span className="settings-unit">ms</span>
              </div>
            </div>
          </section>
        )}

        {section === 'variables' && (
          <>
            <section className="settings-group">
              <div className="settings-group-title">{t('内置变量')}</div>
              <p className="settings-group-hint">
                {t('在地址、参数、Body 里直接用')} <code>{t('${$变量名}')}</code>
                {t('，发送时自动替换；同一次请求内同名变量取值一致。\n                输入')} <code>{'${'}</code>{' '}
                {t('会自动提示这些变量。')}
              </p>
              <BuiltinVarsTable onCopy={copyBuiltin} />
              <p className="settings-group-hint">{t('点击任意一行可复制该写法。')}</p>
            </section>
            <section className="settings-group">
              <div className="settings-group-title">{t('环境变量')}</div>
              <div className="settings-row">
                <div className="settings-row-text">
                  <div className="settings-row-title">{t('当前变量集')}</div>
                  <p className="hint">
                    {t('全局变量')} {data.configVariables.filter((item) => item.enabled && item.key.trim()).length}{' '}
                    {t('个 · 环境')} {data.environments.length} {t('个')}
                  </p>
                </div>
              </div>
            </section>
          </>
        )}

        {section === 'data' && (
          <>
            <section className="settings-group">
              <div className="settings-group-title">{t('导入导出')}</div>
              <div className="settings-row">
                <div className="settings-row-text">
                  <div className="settings-row-title">{t('导出请求')}</div>
                  <p className="hint">
                    {t(
                      '把集合、请求、环境变量与公共变量导出成一个 JSON 文件，别人在 PacketPal 里导入就能拿到同样的接口；不包含响应历史、截图与本地设置。环境变量的值会原样导出，含密钥时请注意接收方。',
                    )}
                  </p>
                </div>
                <div className="settings-row-control">
                  <button className="ghost-btn small" disabled={transferBusy} onClick={exportRequests}>
                    {transferBusy ? t('处理中…') : t('导出全部…')}
                  </button>
                </div>
              </div>
              <div className="settings-row">
                <div className="settings-row-text">
                  <div className="settings-row-title">{t('导入请求')}</div>
                  <p className="hint">
                    {t(
                      '支持 PacketPal 导出的文件，也能识别 Postman 集合（v2.0 / v2.1）。导入的集合追加到现有列表，不会覆盖已有请求；同名环境只补缺失的变量。',
                    )}
                  </p>
                </div>
                <div className="settings-row-control">
                  <button className="ghost-btn small" disabled={transferBusy} onClick={importRequests}>
                    {transferBusy ? t('处理中…') : t('选择文件…')}
                  </button>
                </div>
              </div>
            </section>

            <section className="settings-group">
              <div className="settings-group-title">{t('响应历史')}</div>
              <div className="settings-row">
                <div className="settings-row-text">
                  <div className="settings-row-title">{t('每个请求保留条数')}</div>
                  <p className="hint">
                    {t(
                      '每次发送都会把结果存进该请求的响应历史，在响应区右上角「历史」里可以回看；选「不保存」时只显示当前会话中的结果。',
                    )}
                  </p>
                </div>
                <div className="settings-row-control">
                  <Select
                    value={String(settings.responseHistoryLimit)}
                    options={RESPONSE_LIMIT_OPTIONS.map((option) => ({ ...option, label: t(option.label) }))}
                    onChange={(value) => {
                      onSettingsChange({ responseHistoryLimit: Number(value) });
                      onToast(Number(value) === 0 ? t('已关闭响应历史保存') : t`每个请求保留最近 ${value} 次响应`);
                    }}
                  />
                </div>
              </div>
            </section>

            <section className="settings-group">
              <div className="settings-group-title">{t('历史记录')}</div>
              <div className="settings-row">
                <div className="settings-row-text">
                  <div className="settings-row-title">{t('保留时长')}</div>
                  <p className="hint">
                    {t('当前保留')} {ttlLabel}
                    {t('，已记录')} {historyCount} {t('条；超出时长的记录会自动清理。')}
                  </p>
                </div>
                <div className="settings-row-control">
                  <Select
                    value={String(settings.historyTtlHours)}
                    options={HISTORY_OPTIONS.map((option) => ({ ...option, label: t(option.label) }))}
                    onChange={(value) => {
                      onSettingsChange({ historyTtlHours: Number(value) });
                      onToast(t('历史保留时长已更新'));
                    }}
                  />
                </div>
              </div>
              <div className="settings-row">
                <div className="settings-row-text">
                  <div className="settings-row-title">{t('清空历史')}</div>
                  <p className="hint">{t('立即删除全部历史记录，不可恢复。')}</p>
                </div>
                <div className="settings-row-control">
                  <button
                    className="danger-btn small"
                    onClick={async () => {
                      await onClearHistory();
                      onToast(t('历史记录已清空'));
                    }}
                  >
                    {t('清空历史')}
                  </button>
                </div>
              </div>
            </section>

            <section className="settings-group">
              <div className="settings-group-title">{t('存储')}</div>
              <div className="settings-row">
                <div className="settings-row-text">
                  <div className="settings-row-title">{t('数据文件')}</div>
                  <p className="hint">{t('集合、环境、历史与设置都存在这个文件里。')}</p>
                </div>
                <div className="settings-row-control">
                  <button className="ghost-btn small" onClick={() => window.api.openDataDir()}>
                    {t('打开目录')}
                  </button>
                </div>
              </div>
              <div className="settings-row">
                <code className="settings-path">{appInfo?.dataFile || t('加载中…')}</code>
              </div>
            </section>
          </>
        )}

        {section === 'mcp' && (
          <McpSettings
            status={mcpStatus}
            appInfo={appInfo}
            tools={tools}
            settings={settings}
            onSettingsChange={onSettingsChange}
            onStart={onMcpStart}
            onStop={onMcpStop}
            onToast={onToast}
          />
        )}

        {section === 'about' && (
          <section className="settings-group">
            <div className="settings-group-title">PacketPal</div>
            <div className="settings-row">
              <div className="settings-row-text">
                <div className="settings-row-title">{t('版本')}</div>
                <p className="hint">{t('macOS HTTP 测试工具，同时对外提供 MCP 能力。')}</p>
              </div>
              <div className="settings-row-control">
                <code className="settings-path">{appInfo?.version || '—'}</code>
              </div>
            </div>
            <div className="settings-row">
              <div className="settings-row-text">
                <div className="settings-row-title">{t('数据目录')}</div>
                <p className="hint">{t('可用环境变量 PACKETPAL_DATA_DIR 覆盖。')}</p>
              </div>
              <div className="settings-row-control">
                <code className="settings-path">{appInfo?.dataDir || '—'}</code>
              </div>
            </div>
            <div className="settings-row">
              <div className="settings-row-text">
                <div className="settings-row-title">{t('MCP 入口脚本')}</div>
                <p className="hint">{t('stdio 模式独立运行时可指向此脚本。')}</p>
              </div>
              <div className="settings-row-control">
                <code className="settings-path">{appInfo?.mcpScript || '—'}</code>
              </div>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
