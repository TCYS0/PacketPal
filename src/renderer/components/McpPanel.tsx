import { useState } from 'react';
import type { AppInfo, McpStatus, Settings } from '../types';
import { DirPicker } from './DirPicker';
import { t } from '../i18n';

type ToolInfo = { name: string; description: string; inputSchema: unknown };

type Props = {
  status: McpStatus;
  appInfo: AppInfo | null;
  tools: ToolInfo[];
  settings: Settings;
  onSettingsChange: (settings: Partial<Settings>) => void;
  onStart: (port: number) => Promise<void>;
  onStop: () => Promise<void>;
  onToast: (message: string) => void;
};

export function McpSettings({ status, appInfo, tools, settings, onSettingsChange, onStart, onStop, onToast }: Props) {
  const [port, setPort] = useState(String(settings.mcpPort));
  const [busy, setBusy] = useState(false);
  const [expandedTool, setExpandedTool] = useState<string | null>(null);
  const [screenshotDir, setScreenshotDir] = useState(settings.screenshotDir || '');
  const [dirPickerOpen, setDirPickerOpen] = useState(false);

  const effectiveDir = screenshotDir.trim() || `${appInfo?.dataDir || '~'}/screenshots`;

  const saveScreenshotDir = async (value: string) => {
    setScreenshotDir(value);
    await onSettingsChange({ screenshotDir: value });
  };

  const httpConfig = JSON.stringify(
    { mcpServers: { packetpal: { url: `http://127.0.0.1:${status.port || port}/mcp` } } },
    null,
    2,
  );
  const stdioConfig = JSON.stringify(
    {
      mcpServers: {
        packetpal: {
          command: 'node',
          args: [appInfo?.mcpScript || t('<项目目录>/src/main/mcp-stdio.cjs')],
          env: { PACKETPAL_DATA_DIR: appInfo?.dataDir || t('<数据目录>') },
        },
      },
    },
    null,
    2,
  );

  const copy = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      onToast(t('复制失败'));
      return;
    }
    onToast(t`${label}已复制`);
  };

  // 自动启停开关：开启后立刻拉起服务（若当前未运行）
  const toggleAutoStart = async () => {
    const next = !settings.mcpAutoStart;
    await onSettingsChange({ mcpAutoStart: next });
    onToast(next ? t('已开启：MCP 随软件自动启停') : t('已关闭：软件启动时不再自动开启 MCP'));
    if (!next || status.running) return;
    const value = Number(port) || settings.mcpPort;
    if (!value || value < 1 || value > 65535) {
      onToast(t('端口必须是 1-65535 的数字'));
      return;
    }
    setBusy(true);
    try {
      await onStart(value);
      onSettingsChange({ mcpHttpEnabled: true });
    } catch (error) {
      onToast(t`启动失败：${(error as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  const toggle = async () => {
    setBusy(true);
    try {
      const value = Number(port);
      if (!value || value < 1 || value > 65535) {
        onToast(t('端口必须是 1-65535 的数字'));
        return;
      }
      if (status.running) {
        await onStop();
        onSettingsChange({ mcpHttpEnabled: false, mcpPort: value });
        onToast(t('MCP 服务已停止'));
      } else {
        await onStart(value);
        onSettingsChange({ mcpHttpEnabled: true, mcpPort: value });
        onToast(t('MCP 服务已启动'));
      }
    } catch (error) {
      onToast(t`操作失败：${(error as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="settings-stack">
      <div className="settings-status-line">
        <span className={status.running ? 'status-badge running' : 'status-badge'}>
          <span className="badge-dot" /> {status.running ? t('运行中') : t('未运行')}
        </span>
        <span className="endpoint">
          {status.running ? status.endpoint : t`启动后：http://127.0.0.1:${port || 3333}/mcp`}
        </span>
      </div>

      <section className="panel-card">
        <div className="card-title">{t('HTTP 传输（Streamable HTTP）')}</div>
        <p className="hint">
          {t('在应用内启动 MCP Server，AI 客户端通过本地 HTTP 连接。适合 Claude Desktop、Cursor、WorkBuddy 等。')}
        </p>

        <div className="lifecycle-row">
          <div className="lifecycle-text">
            <div className="lifecycle-title">{t('随软件自动开启 / 关闭')}</div>
            <p className="hint">
              {settings.mcpAutoStart
                ? t('PacketPal 启动时自动开启 MCP，退出时自动关闭；默认端口被占用会自动顺延。')
                : t('已关闭：软件启动时不再自动开启 MCP，需要时可在此手动启动。')}
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.mcpAutoStart}
            className={`switch${settings.mcpAutoStart ? ' on' : ''}`}
            onClick={toggleAutoStart}
            data-tip={settings.mcpAutoStart ? t('点击关闭自动启动') : t('点击开启自动启动')}
          >
            <span className="switch-knob" />
          </button>
        </div>

        <div className="mcp-control-row">
          <label>
            {t('端口')}
            <input type="number" value={port} min={1} max={65535} onChange={(e) => setPort(e.target.value)} />
          </label>
          <button className={status.running ? 'danger-btn' : 'primary-btn'} onClick={toggle} disabled={busy}>
            {busy ? t('处理中…') : status.running ? t('停止服务') : t('启动服务')}
          </button>
          <span className="endpoint">
            {status.running ? status.endpoint : t`启动后：http://127.0.0.1:${port || 3333}/mcp`}
          </span>
        </div>
        {status.error && <p className="error-text">{status.error}</p>}
      </section>

      <div className="config-grid">
        <section className="panel-card">
          <div className="card-title-row">
            <div className="card-title">{t('客户端配置 · HTTP')}</div>
            <button className="ghost-btn small" onClick={() => copy(httpConfig, t('HTTP 配置'))}>
              {t('复制')}
            </button>
          </div>
          <p className="hint">{t('支持远程 MCP 的客户端可直接填写 URL：')}</p>
          <pre className="code-block compact">{httpConfig}</pre>
        </section>
        <section className="panel-card">
          <div className="card-title-row">
            <div className="card-title">{t('客户端配置 · stdio')}</div>
            <button className="ghost-btn small" onClick={() => copy(stdioConfig, t('stdio 配置'))}>
              {t('复制')}
            </button>
          </div>
          <p className="hint">{t('无需启动软件，独立进程直接读写同一份数据：')}</p>
          <pre className="code-block compact">{stdioConfig}</pre>
        </section>
      </div>

      <section className="panel-card">
        <div className="card-title-row">
          <div className="card-title">{t`已暴露的工具（${tools.length}）`}</div>
        </div>
        <div className="tool-list">
          {tools.map((tool) => (
            <div key={tool.name} className="tool-item">
              <button
                className="tool-head"
                onClick={() => setExpandedTool(expandedTool === tool.name ? null : tool.name)}
              >
                <code>{tool.name}</code>
                <span>{tool.description}</span>
                <span className="chevron">{expandedTool === tool.name ? '▾' : '▸'}</span>
              </button>
              {expandedTool === tool.name && (
                <pre className="code-block compact">{JSON.stringify(tool.inputSchema, null, 2)}</pre>
              )}
            </div>
          ))}
        </div>
      </section>

      <section className="panel-card">
        <div className="card-title-row">
          <div className="card-title">{t('截图保存目录')}</div>
        </div>
        <p className="hint">
          {t('MCP 的')} <code>screenshot</code> {t('工具截图默认保存到此目录；调用时传入')} <code>path</code>{' '}
          {t('参数（完整文件路径或目录）可覆盖此设置。')}
        </p>
        <div className="setting-row">
          <input
            className="field-input"
            value={screenshotDir}
            placeholder={t`留空使用默认：${appInfo?.dataDir || '~'}/screenshots`}
            onChange={(e) => setScreenshotDir(e.target.value)}
            onBlur={(e) => saveScreenshotDir(e.target.value)}
            spellCheck={false}
          />
          <button className="ghost-btn small" onClick={() => setDirPickerOpen(true)}>
            {t('浏览目录…')}
          </button>
          <button
            className="ghost-btn small"
            onClick={async () => {
              const err = await window.api.openPath(effectiveDir);
              if (err) onToast(t`打开失败：${err}`);
            }}
          >
            {t('打开目录')}
          </button>
        </div>
        <p className="hint">
          {t('当前生效：')}
          <code>{effectiveDir}</code>
        </p>
      </section>

      <section className="panel-card data-card">
        <div className="card-title">{t('数据存储')}</div>
        <p className="hint">{t('集合、历史与环境保存在本机，MCP 工具与应用共享此文件：')}</p>
        <div className="data-row">
          <code>{appInfo?.dataFile || t('加载中…')}</code>
          <button className="ghost-btn small" onClick={() => window.api.openDataDir()}>
            {t('打开目录')}
          </button>
        </div>
      </section>

      {dirPickerOpen && (
        <DirPicker
          title={t('选择截图保存目录')}
          initialPath={effectiveDir}
          onClose={() => setDirPickerOpen(false)}
          onSelect={async (picked) => {
            setDirPickerOpen(false);
            await saveScreenshotDir(picked);
            onToast(t('截图保存目录已更新'));
          }}
        />
      )}
    </div>
  );
}
