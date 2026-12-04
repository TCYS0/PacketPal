import { useCallback, useEffect, useRef, useState } from 'react';
import type { AppInfo, McpStatus, Settings, StoreData } from './types';
import { SettingsPage } from './components/SettingsPage';
import { TooltipLayer } from './components/Tooltip';
import { setLocale, t, useLocale } from './i18n';

// 设置窗口的独立入口：只渲染设置页，不带集合/历史侧栏
function writePref(key: string, value: string) {
  try {
    window.localStorage.setItem(`packetpal:${key}`, value);
  } catch {
    /* 忽略隐私模式下的写入失败 */
  }
}

export default function SettingsWindow() {
  // 与工作台共享语言偏好：设置页改语言，两个窗口同时更新
  const locale = useLocale();
  const [data, setData] = useState<StoreData | null>(null);
  const [appInfo, setAppInfo] = useState<AppInfo | null>(null);
  const [mcpStatus, setMcpStatus] = useState<McpStatus>({ running: false, port: 3333, endpoint: '' });
  const [tools, setTools] = useState<{ name: string; description: string; inputSchema: unknown }[]>([]);
  const [toast, setToast] = useState('');
  const [systemDark, setSystemDark] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches,
  );

  const toastTimer = useRef<number | undefined>(undefined);
  const notify = useCallback((message: string) => {
    setToast(message);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(''), 2400);
  }, []);
  useEffect(() => () => window.clearTimeout(toastTimer.current), []);

  // 窗口标题（Dock / 窗口切换器里能区分设置与工作台）
  useEffect(() => {
    document.title = t('PacketPal 设置');
    document.documentElement.lang = locale;
  }, [locale]);

  const reload = useCallback(async () => {
    const store = await window.api.getStore();
    setData(store);
    return store;
  }, []);

  useEffect(() => {
    setLocale(data?.settings.language || 'zh-CN');
  }, [data?.settings.language]);

  useEffect(() => {
    Promise.all([reload(), window.api.getAppInfo(), window.api.mcpStatus(), window.api.getMcpTools()])
      .then(([, info, status, toolList]) => {
        setAppInfo(info);
        setMcpStatus(status);
        setTools(toolList);
      })
      .catch((error) => notify(t`加载失败：${error.message}`));
    return window.api.onMcpStatus(setMcpStatus);
  }, [notify, reload]);

  // 工作台 / MCP 进程写数据后同步过来，设置页的数字与状态保持最新
  useEffect(() => {
    return window.api.onStoreChanged((store) => {
      setData((current) => (JSON.stringify(current) === JSON.stringify(store) ? current : store));
    });
  }, []);

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = (event: MediaQueryListEvent) => setSystemDark(event.matches);
    media.addEventListener('change', handler);
    return () => media.removeEventListener('change', handler);
  }, []);

  const themeMode = data?.settings.theme || 'system';
  const isDark = themeMode === 'dark' || (themeMode === 'system' && systemDark);
  useEffect(() => {
    document.documentElement.dataset.theme = isDark ? 'dark' : 'light';
    writePref('theme', themeMode);
    void window.api.applyTheme(themeMode);
  }, [isDark, themeMode]);

  if (!data) return <div className="loading-screen">{t('正在加载设置…')}</div>;

  const updateSettings = async (patch: Partial<Settings>) => {
    await window.api.updateSettings({ ...data.settings, ...patch });
    await reload();
  };

  return (
    <div className="settings-window">
      <div className="settings-titlebar">
        <span className="settings-titlebar-app">PacketPal</span>
        <span className="settings-titlebar-sep">/</span>
        <span className="settings-titlebar-name">{t('设置')}</span>
      </div>
      <SettingsPage
        appInfo={appInfo}
        data={data}
        settings={data.settings}
        mcpStatus={mcpStatus}
        tools={tools}
        onSettingsChange={updateSettings}
        onMcpStart={async (port) => {
          await window.api.mcpStart(port);
        }}
        onMcpStop={async () => {
          await window.api.mcpStop();
        }}
        onClearHistory={async () => {
          await window.api.clearHistory();
          await reload();
        }}
        onToast={notify}
      />
      {toast && <div className="toast">{toast}</div>}
      <TooltipLayer />
    </div>
  );
}
