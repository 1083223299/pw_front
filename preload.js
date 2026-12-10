const { contextBridge, ipcRenderer } = require('electron');

// 仅暴露桌面端所需能力，渲染进程不直接访问 Node.js。
contextBridge.exposeInMainWorld('windowControls', {
  minimize: () => ipcRenderer.send('window:minimize'),
  toggleMaximize: () => ipcRenderer.send('window:toggle-maximize'),
  close: () => ipcRenderer.send('window:close'),
  onMaximizeChange: (callback) => {
    const listener = (_event, isMaximized) => callback(isMaximized);
    ipcRenderer.on('window:maximize-change', listener);
    return () => ipcRenderer.removeListener('window:maximize-change', listener);
  },
});

contextBridge.exposeInMainWorld('appInfo', {
  // 渲染进程据此区分 macOS / Windows 的窗口外观（macOS 走系统原生红黄绿按钮）
  platform: process.platform,
  reportEnv: (info) => ipcRenderer.send('app:report-env', info),
  openLogsDir: () => ipcRenderer.invoke('app:open-logs-dir'),
  openUserData: () => ipcRenderer.invoke('app:open-userdata'),
  clearCache: () => ipcRenderer.invoke('app:clear-cache'),
});

// 设置桥接：开机自启、自动更新偏好和版本检查。
contextBridge.exposeInMainWorld('settingsBridge', {
  getState: () => ipcRenderer.invoke('settings:get-state'),
  setAutoLaunch: (enable) => ipcRenderer.invoke('settings:set-auto-launch', enable),
  setAutoUpdate: (enable) => ipcRenderer.invoke('settings:set-auto-update', enable),
  checkUpdate: () => ipcRenderer.invoke('settings:check-update'),
  downloadUpdate: () => ipcRenderer.invoke('settings:download-update'),
  quitAndInstall: () => ipcRenderer.invoke('settings:quit-and-install'),
  onUpdateStatus: (callback) => {
    const listener = (_event, payload) => callback(payload || {});
    ipcRenderer.on('settings:update-status', listener);
    return () => ipcRenderer.removeListener('settings:update-status', listener);
  },
});

// 凭据加密桥：桌面端用系统级 safeStorage 加密「记住密码」，渲染进程只接触密文
contextBridge.exposeInMainWorld('secureStore', {
  encrypt: (text) => ipcRenderer.invoke('secure:encrypt', text),
  decrypt: (cipher) => ipcRenderer.invoke('secure:decrypt', cipher),
});

// 淘宝登录窗口只允许打开受限域名，并提供关闭窗口能力；不暴露 Cookie 或 session API。
async function openAuthorizationWindow(payload) {
  let capabilities;
  try {
    capabilities = await ipcRenderer.invoke('authorization:capabilities');
  } catch {
    throw new Error('桌面主进程版本过旧，请彻底退出充值中心（包括托盘进程）后重新启动');
  }
  if (!capabilities?.extractCredentials || !capabilities?.productAuthorization) {
    throw new Error('当前桌面端不支持完整授权功能，请彻底退出充值中心后重新启动');
  }
  return ipcRenderer.invoke('authorization:open-taobao-window', payload);
}

contextBridge.exposeInMainWorld('authorizationBrowser', {
  openAuthorizationWindow,
  openTaobaoWindow: openAuthorizationWindow,
  extractCredentials: (payload) => ipcRenderer.invoke('authorization:extract-taobao-credentials', payload),
  // 仅在页面确认已退回淘宝登录页时调用，清掉该分区的登录残留 Cookie
  clearTaobaoLogin: () => ipcRenderer.invoke('authorization:clear-taobao-login'),
  // 登录成功/登录页跳回后清缓存，让下一次读取重新探测登录态
  invalidateLoginState: () => ipcRenderer.invoke('authorization:invalidate-login-state'),
  getCompanyCredentials: (payload) => ipcRenderer.invoke('authorization:get-company-credentials', payload),
  hideWindow: () => ipcRenderer.invoke('authorization:hide-taobao-window'),
  setCompanyPoll: (payload) => ipcRenderer.invoke('authorization:set-company-poll', payload),
  refreshCompanyCredentials: (payload) => ipcRenderer.invoke('authorization:refresh-company-credentials', payload),
  reportCompanyRefreshResult: (result) => ipcRenderer.send('authorization:refresh-company-result', result),
  showCompanyCredentials: (payload) => ipcRenderer.invoke('authorization:show-company-credentials', payload),
  hideCompanyWindow: (payload) => ipcRenderer.invoke('authorization:hide-company-window', payload),
  getCompanyWindowStatus: (payload) => ipcRenderer.invoke('authorization:get-company-window-status', payload),
  closeWindow: () => ipcRenderer.invoke('authorization:close-taobao-window'),
  onNavigationCommand: (callback) => {
    const listeners = ['back', 'forward', 'reload', 'navigate', 'poll', 'refresh', 'cookie'].map((command) => {
      const channel = `authorization-browser:${command}`;
      const listener = (_event, payload) => callback(channel, payload);
      ipcRenderer.on(channel, listener);
      return { channel, listener };
    });
    return () => {
      for (const { channel, listener } of listeners) {
        ipcRenderer.removeListener(channel, listener);
      }
    };
  },
});

contextBridge.exposeInMainWorld('taobaoGoodsBrowser', {
  openPreview: (payload) => ipcRenderer.invoke('taobao-goods:open-preview', payload),
  submitPreview: (payload) => ipcRenderer.invoke('taobao-goods:preview-result', payload),
  failPreview: (message) => ipcRenderer.invoke('taobao-goods:preview-error', { message }),
});

// 通知中心与托盘桥接：主进程只接收规范化后的通知状态，不直接访问业务接口。
contextBridge.exposeInMainWorld('notifyBridge', {
  notifyIncoming: (payload) => ipcRenderer.send('notify:incoming', payload),
  clearFlash: () => ipcRenderer.send('notify:clear-flash'),
  setTrayBadge: (payload) => ipcRenderer.send('notify:tray-badge', payload),
  setTrayList: (payload) => ipcRenderer.send('notify:tray-list', payload),
  reportPageStatus: (isNotifyPage) => ipcRenderer.send('notify:page-status', !!isNotifyPage),
  onOpenNotify: (callback) => {
    const listener = (_event, payload) => callback(payload || {});
    ipcRenderer.on('notify:open-notify', listener);
    return () => ipcRenderer.removeListener('notify:open-notify', listener);
  },
});
