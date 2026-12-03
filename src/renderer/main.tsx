import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import SettingsWindow from './SettingsWindow';
import './styles.css';

// 渲染前先按上次的主题铺底色，避免深色模式启动时闪白
try {
  const saved = window.localStorage.getItem('packetpal:theme') || 'system';
  const dark = saved === 'dark' || (saved === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
} catch {
  /* 读取失败时用默认浅色 */
}

// 同一个渲染入口服务两种窗口：默认工作台，?view=settings 为独立设置窗口
const view = new URLSearchParams(window.location.search).get('view');
const Root = view === 'settings' ? SettingsWindow : App;

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <Root />
  </React.StrictMode>,
);
