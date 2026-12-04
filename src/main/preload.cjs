'use strict';

const { contextBridge, ipcRenderer } = require('electron');

const invoke = (channel, ...args) => ipcRenderer.invoke(channel, ...args);

contextBridge.exposeInMainWorld('api', {
  getStore: () => invoke('store:get'),
  getAppInfo: () => invoke('app:info'),
  sendRequest: (request, variables) => invoke('request:send', request, variables),
  resolveUrl: (url, variables) => invoke('request:resolve-url', url, variables),
  listResponses: (key) => invoke('responses:list', key),
  addResponse: (entry) => invoke('responses:add', entry),
  clearResponses: (key) => invoke('responses:clear', key),
  createCollection: (name, parentId) => invoke('collection:create', name, parentId),
  renameCollection: (id, name) => invoke('collection:rename', id, name),
  setCollectionColor: (id, color) => invoke('collection:color', id, color),
  deleteCollection: (id) => invoke('collection:delete', id),
  saveRequest: (collectionId, request) => invoke('request:save', collectionId, request),
  updateRequest: (collectionId, requestId, request) => invoke('request:update', collectionId, requestId, request),
  renameRequest: (collectionId, requestId, name) => invoke('request:rename', collectionId, requestId, name),
  deleteRequest: (collectionId, requestId) => invoke('request:delete', collectionId, requestId),
  moveRequest: (fromCollectionId, requestId, toCollectionId) =>
    invoke('request:move', fromCollectionId, requestId, toCollectionId),
  moveCollection: (id, parentId) => invoke('collection:move', id, parentId),
  reorderRequest: (fromCollectionId, requestId, toCollectionId, beforeRequestId) =>
    invoke('request:reorder', fromCollectionId, requestId, toCollectionId, beforeRequestId),
  reorderCollection: (id, parentId, beforeCollectionId) =>
    invoke('collection:reorder', id, parentId, beforeCollectionId),
  clearHistory: () => invoke('history:clear'),
  createEnvironment: (name) => invoke('environment:create', name),
  deleteEnvironment: (id) => invoke('environment:delete', id),
  updateEnvironment: (environment) => invoke('environment:update', environment),
  updateConfigVariables: (variables) => invoke('config:update-variables', variables),
  updateSettings: (settings) => invoke('settings:update', settings),
  applyTheme: (theme) => invoke('theme:apply', theme),
  openSettings: () => invoke('window:open-settings'),
  getMcpTools: () => invoke('mcp:tools'),
  openDataDir: () => invoke('app:open-data-dir'),
  exportRequests: (options) => invoke('transfer:export', options),
  importRequests: () => invoke('transfer:import'),
  listDir: (target) => invoke('app:list-dir', target),
  openPath: (target) => invoke('app:open-path', target),
  mcpStatus: () => invoke('mcp:status'),
  mcpStart: (port) => invoke('mcp:start', port),
  mcpStop: () => invoke('mcp:stop'),
  onMcpStatus: (callback) => {
    const listener = (_event, status) => callback(status);
    ipcRenderer.on('mcp:status', listener);
    return () => ipcRenderer.removeListener('mcp:status', listener);
  },
  onStoreChanged: (callback) => {
    const listener = (_event, data) => callback(data);
    ipcRenderer.on('store:changed', listener);
    return () => ipcRenderer.removeListener('store:changed', listener);
  },
});
