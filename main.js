const { app, BrowserWindow, Tray, Menu, nativeImage, ipcMain, shell, screen, dialog, Notification, nativeTheme, safeStorage, session, net } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const packageMetadata = require('./package.json');

// 桌面端运行环境：开发/打包命令通过 VITE_APP_ENV 注入，安装包则从 extraMetadata 读取。
const APP_ENV = process.env.VITE_APP_ENV || packageMetadata.appEnvironment || 'prod';
const DEV_SERVER_URL = process.env.VITE_DEV_SERVER_URL;

// 打包后 package.json 内的 build 元数据会被剥离，appId 不能从 packageMetadata.build 读取。
const BASE_APP_ID = 'com.pwesports.recharge';
const APP_ID = APP_ENV === 'prod'
  ? BASE_APP_ID
  : `${BASE_APP_ID}.${APP_ENV}`;

// 非生产环境使用独立用户目录，避免窗口状态、缓存和日志相互影响。
if (APP_ENV !== 'prod') {
  app.setPath('userData', path.join(app.getPath('appData'), `pw-esports-recharge-${APP_ENV}`));
}

// macOS 程序坞 / 菜单栏显示中文“充值中心”：只改运行时应用名，
// 不动 Info.plist 的 CFBundleName（包名保持 ASCII，避免影响启动与签名校验）。
// setName 会把 userData 指向 “~/Library/Application Support/充值中心”，
// 所以紧接着把 userData 显式固定回 pwEsportsRecharge，升级后设置、日志、窗口状态都不丢。
if (process.platform === 'darwin' && APP_ENV === 'prod') {
  app.setName('充值中心');
  app.setPath('userData', path.join(app.getPath('appData'), 'pwEsportsRecharge'));
}

// 启动诊断：把启动进度追加到 userData/launch.log，用于定位“双击后立即意外退出”。
// 如果该文件里只有 start 一行，说明崩溃发生在主进程 JavaScript 之外（原生/签名层）。
const LAUNCH_LOG = path.join(app.getPath('userData'), 'launch.log');
const markLaunch = (stage) => {
  try {
    fs.appendFileSync(LAUNCH_LOG, `${new Date().toISOString()} ${stage}\n`);
  } catch (e) {
    // 诊断日志写不进去也不影响正常启动
  }
};
markLaunch('start');

const log = require('electron-log');
log.transports.file.level = 'info';
log.transports.file.maxSize = 10 * 1024 * 1024;
log.transports.file.fileName = 'main.log';
Object.assign(console, log.functions);

let mainWindow = null;
const authorizationWindows = new Map();
const authorizationWindowHosts = new Map();
let taobaoGoodsWindow = null;
const TAOBAO_SESSION_PARTITION_PREFIX = 'persist:taobao-auth';
let tray = null;
let trayNormalIcon = null;
let localServer = null;
let localServerUrl = null;
let saveWindowTimer = null;

// 本地应用设置：开机自启、自动更新偏好持久化到用户目录。
const SETTINGS_FILE = path.join(app.getPath('userData'), 'settings.json');
let settings = {
  autoLaunch: true,
  autoUpdate: true,
};

// 可选自动更新模块；未安装时设置面板仍可展示状态，但不执行检查下载。
let autoUpdater = null;
try {
  ({ autoUpdater } = require('electron-updater'));
} catch (error) {
  console.warn('[updater] electron-updater 未安装:', error.message);
}

let updateStatus = 'idle';
let updateVersion = null;
let updateError = null;
let updateProgress = null;
let quitFlowActive = false;
// macOS：从 DMG / 下载目录直接运行时，登录项会指向临时路径，标记为不注册开机自启。
let isRunningOutsideApplications = false;

// 通知托盘状态：未读列表、角标图片、闪动定时器和冒泡小窗。
let notifyItems = [];
let notifyUnread = 0;
let notifyBadgeImage = null;
let flashTimer = null;
let flashOn = false;
let notifyBubbleWindow = null;
let handledNotifyIds = new Set();
let isOnNotifyPage = false;

const WIN_STATE_FILE = path.join(app.getPath('userData'), 'win-state.json');

if (process.platform === 'win32') {
  app.setAppUserModelId(APP_ID);
}

/** 读取上次窗口位置和尺寸。 */
function readWindowState() {
  try {
    const state = JSON.parse(fs.readFileSync(WIN_STATE_FILE, 'utf8'));
    if (Number.isFinite(state.width) && Number.isFinite(state.height)) return state;
  } catch {
    // 首次启动或文件损坏时使用默认窗口尺寸。
  }
  return null;
}

/** 保存普通窗口边界，最大化时不会覆盖还原前的尺寸。 */
function saveWindowState() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  try {
    const bounds = mainWindow.getNormalBounds();
    fs.writeFileSync(WIN_STATE_FILE, JSON.stringify({
      x: bounds.x,
      y: bounds.y,
      width: bounds.width,
      height: bounds.height,
      isMaximized: mainWindow.isMaximized(),
    }));
  } catch (error) {
    console.warn('[win-state] 保存失败:', error.message);
  }
}

function scheduleSaveWindowState() {
  clearTimeout(saveWindowTimer);
  saveWindowTimer = setTimeout(saveWindowState, 300);
}

/** 读取本地设置；文件不存在时使用默认值并落盘。 */
function readSettings() {
  try {
    const raw = fs.readFileSync(SETTINGS_FILE, 'utf8');
    const saved = JSON.parse(raw);
    if (saved && typeof saved === 'object') {
      settings = {
        autoLaunch: saved.autoLaunch !== undefined ? !!saved.autoLaunch : true,
        autoUpdate: saved.autoUpdate !== undefined ? !!saved.autoUpdate : true,
        // 记录上次已成功写入系统的自启状态；用于避免 macOS 每次启动重复注册登录项
        autoLaunchApplied:
          saved.autoLaunchApplied === undefined ? null : !!saved.autoLaunchApplied,
      };
    }
  } catch {
    /* 首次启动或配置损坏时使用默认设置 */
  }
  return settings;
}

/** 局部合并并写入本地设置。 */
function writeSettings(patch) {
  settings = Object.assign({}, settings, patch);
  try {
    fs.writeFileSync(SETTINGS_FILE, JSON.stringify(settings, null, 2), 'utf8');
  } catch (error) {
    console.error('[settings] 保存设置失败:', error.message);
  }
  return settings;
}

/** 应用开机自启系统设置。force=false 表示启动时的同步，仅在状态不一致时才写入。 */
function applyAutoLaunch(enable, options = {}) {
  const force = !!options.force;
  try {
    if (process.platform === 'win32') {
      const loginOptions = { openAtLogin: enable, args: ['--hidden'] };
      if (!app.isPackaged) {
        loginOptions.path = process.execPath;
        loginOptions.args = ['--hidden', app.getAppPath()];
      }
      app.setLoginItemSettings(loginOptions);
      writeSettings({ autoLaunchApplied: enable });
    } else if (process.platform === 'darwin') {
      // 未安装到「应用程序」文件夹时（例如直接从 DMG 打开），登录项会落到临时挂载路径，
      // 重启后即失效，还会在系统设置里留下无效条目；这里直接跳过注册。
      if (isRunningOutsideApplications && enable) {
        console.warn('[settings] 应用未安装到「应用程序」文件夹，跳过登录项注册');
        return;
      }
      // macOS 13+ 每次调用 setLoginItemSettings 都会重新注册登录项，
      // 系统随之弹出“登录项已添加”通知。因此这里先读当前状态：
      // 1) 系统已是目标状态，直接跳过；
      // 2) 非用户主动操作时，若上次已写过同一状态就不再重复写（防止每次启动都弹）。
      const current = app.getLoginItemSettings().openAtLogin;
      if (current === enable) {
        if (settings.autoLaunchApplied !== enable) writeSettings({ autoLaunchApplied: enable });
        return;
      }
      if (!force && settings.autoLaunchApplied === enable) return;
      // openAsHidden 在 macOS 13+ 已失效，不再传
      app.setLoginItemSettings({ openAtLogin: enable });
      writeSettings({ autoLaunchApplied: enable });
    }
  } catch (error) {
    console.error('[settings] 设置开机自启失败:', error.message);
  }
}

function initSettings() {
  readSettings();
  if (!fs.existsSync(SETTINGS_FILE)) writeSettings(settings);
  applyAutoLaunch(settings.autoLaunch);
}

/** 向渲染进程推送更新状态。 */
function pushUpdateStatus(status, version, extra) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('settings:update-status', {
      status,
      version: version || null,
      extra: extra || null,
    });
  }
}

/** 当前设置与更新状态快照。 */
function getSettingsState() {
  return {
    version: app.getVersion(),
    autoLaunch: !!settings.autoLaunch,
    autoUpdate: !!settings.autoUpdate,
    canManageAutoLaunch: true,
    canManageAutoUpdate: true,
    updateStatus,
    updateVersion,
    updateError,
    updateProgress,
    isPackaged: app.isPackaged,
    updateReady: !!autoUpdater && app.isPackaged,
  };
}

/** 更新源：优先取环境变量 UPDATE_SERVER_URL；未设置时使用打包资源内的 app-update.yml。 */
function configureUpdateFeed() {
  if (!autoUpdater) return;
  const url = process.env.UPDATE_SERVER_URL;
  if (url) {
    autoUpdater.setFeedURL({ provider: 'generic', url });
    console.log('[updater] 使用环境变量更新源:', url);
  }
}

/** 注册自动更新事件；未安装 electron-updater 时保持 disabled 状态。 */
function setupAutoUpdater() {
  if (!autoUpdater) return;
  configureUpdateFeed();
  // 发现新版本后先弹窗确认，用户点击“立即更新”再下载；下载完成后再询问是否重启安装。
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = true;

  autoUpdater.on('checking-for-update', () => {
    updateStatus = 'checking';
    pushUpdateStatus('checking');
  });
  autoUpdater.on('update-available', (info) => {
    // 再次锁定手动下载：发现新版本只推送给弹窗，等待用户确认后再下载。
    autoUpdater.autoDownload = false;
    updateStatus = 'available';
    updateVersion = info && info.version;
    updateError = null;
    pushUpdateStatus('available', updateVersion);
  });
  autoUpdater.on('update-not-available', () => {
    updateStatus = 'not-available';
    updateError = null;
    pushUpdateStatus('not-available');
  });
  autoUpdater.on('download-progress', (progress) => {
    updateStatus = 'downloading';
    updateProgress = progress && progress.percent;
    pushUpdateStatus('downloading', updateVersion, { percent: updateProgress });
  });
  autoUpdater.on('update-downloaded', (info) => {
    updateStatus = 'downloaded';
    updateVersion = info && info.version;
    updateProgress = 100;
    pushUpdateStatus('downloaded', updateVersion);
  });
  autoUpdater.on('error', (error) => {
    updateStatus = 'error';
    updateError = String((error && error.message) || error);
    pushUpdateStatus('error', null, updateError);
  });
}

/** 启动后延迟自动检查更新；仅打包版且用户开启自动更新时执行。 */
function scheduleAutoCheck() {
  if (!app.isPackaged || !autoUpdater || !settings.autoUpdate) return;
  setTimeout(() => {
    autoUpdater.checkForUpdates().catch((error) => {
      updateStatus = 'error';
      updateError = String((error && error.message) || error);
      pushUpdateStatus('error', null, updateError);
    });
  }, 10 * 1000);
}

/** 设置面板 IPC：开机自启、自动更新偏好、版本检查。 */
function setupSettingsIpc() {
  ipcMain.handle('settings:get-state', () => getSettingsState());

  ipcMain.handle('settings:set-auto-launch', (_event, enable) => {
    const enabled = !!enable;
    writeSettings({ autoLaunch: enabled });
    // 用户主动切换，允许强制写入系统登录项
    applyAutoLaunch(enabled, { force: true });
    return getSettingsState();
  });

  ipcMain.handle('settings:set-auto-update', (_event, enable) => {
    const enabled = !!enable;
    writeSettings({ autoUpdate: enabled });
    // 自动更新开关只控制启动后是否自动检查新版本；下载仍由更新弹窗确认。
    if (autoUpdater) autoUpdater.autoDownload = false;
    return getSettingsState();
  });

  ipcMain.handle('settings:check-update', async () => {
    if (!autoUpdater) {
      updateStatus = 'disabled';
      updateError = '自动更新组件未安装';
      pushUpdateStatus('disabled', null, updateError);
      return getSettingsState();
    }

    if (!app.isPackaged) {
      updateStatus = 'dev';
      updateError = null;
      pushUpdateStatus('dev');
      return getSettingsState();
    }

    configureUpdateFeed();
    autoUpdater.autoDownload = false;
    try {
      await autoUpdater.checkForUpdates();
    } catch (error) {
      updateStatus = 'error';
      updateError = String((error && error.message) || error);
      pushUpdateStatus('error', null, updateError);
    }
    return getSettingsState();
  });

  ipcMain.handle('settings:download-update', async () => {
    if (autoUpdater && updateStatus === 'available') {
      try {
        autoUpdater.autoDownload = false;
        await autoUpdater.downloadUpdate();
      } catch (error) {
        updateStatus = 'error';
        updateError = String((error && error.message) || error);
        pushUpdateStatus('error', null, updateError);
      }
    }
    return getSettingsState();
  });

  ipcMain.handle('settings:quit-and-install', () => {
    if (autoUpdater && updateStatus === 'downloaded') {
      autoUpdater.quitAndInstall(false, true);
    }
    return getSettingsState();
  });
}

function finishQuit() {
  app.isQuitting = true;
  app.quit();
}

function showQuitDialog(options) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    return dialog.showMessageBox(mainWindow, options);
  }
  return dialog.showMessageBox(options);
}

function resumeAfterCancelledQuit() {
  quitFlowActive = false;
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.show();
    mainWindow.focus();
  }
}

/** 托盘退出前检查更新；无更新直接退出，有更新则由用户选择下载安装或直接退出。 */
async function requestQuitWithUpdateCheck() {
  if (quitFlowActive) return;
  quitFlowActive = true;

  if (!app.isPackaged || !autoUpdater) {
    finishQuit();
    return;
  }

  try {
    if (updateStatus !== 'available' && updateStatus !== 'downloaded') {
      const result = await autoUpdater.checkForUpdates();
      if (!result || !result.isUpdateAvailable) {
        finishQuit();
        return;
      }
      updateVersion = result.updateInfo && result.updateInfo.version;
    }

    const versionLabel = updateVersion ? ` v${updateVersion}` : '';
    const response = await showQuitDialog({
      type: 'info',
      title: '发现新版本',
      message: `发现新版本${versionLabel}`,
      detail: '是否下载并安装更新后退出？',
      buttons: ['下载并安装', '暂不更新，直接退出', '取消退出'],
      defaultId: 0,
      cancelId: 2,
    });

    if (response.response === 1) {
      finishQuit();
      return;
    }
    if (response.response !== 0) {
      resumeAfterCancelledQuit();
      return;
    }

    if (updateStatus !== 'downloaded') {
      updateStatus = 'downloading';
      pushUpdateStatus('downloading', updateVersion);
      await autoUpdater.downloadUpdate();
    }
    autoUpdater.quitAndInstall(false, true);
  } catch (error) {
    const errorMessage = String((error && error.message) || error);
    console.error('[updater] 退出前检查或安装更新失败:', errorMessage);
    // macOS 更新产物尚未发布时（例如找不到 latest-mac.yml），不应让退出被更新检查失败打断；
    // 错误已进日志，Windows 仍保留原有的显式提示与选择。
    if (process.platform === 'darwin') {
      finishQuit();
      return;
    }
    const response = await showQuitDialog({
      type: 'warning',
      title: '更新失败',
      message: '检查或下载更新失败',
      detail: `${errorMessage}\n\n是否仍然退出软件？`,
      buttons: ['仍然退出', '取消退出'],
      defaultId: 0,
      cancelId: 1,
    });
    if (response.response === 0) finishQuit();
    else resumeAfterCancelledQuit();
  }
}

function showMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createWindow();
    return;
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function createWindow() {
  const savedState = readWindowState();
  const isMac = process.platform === 'darwin';
  const options = {
    width: 1440,
    height: 900,
    minWidth: 1100,
    minHeight: 720,
    frame: false,
    resizable: true,
    show: true,
    transparent: true,
    icon: path.join(__dirname, 'src', 'assets', 'images', 'logo32.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: false,
      backgroundThrottling: false,
    },
  };

  if (isMac) {
    // macOS：窗口圆角、投影和左上角红黄绿按钮都交给系统绘制，
    // 只隐藏标题栏背景，内容依然铺满整窗，业务侧的 36px 标题栏继续自绘。
    options.frame = true;
    options.transparent = false;
    options.titleBarStyle = 'hiddenInset';
    options.trafficLightPosition = { x: 16, y: 12 };
    options.backgroundColor = nativeTheme.shouldUseDarkColors ? '#1c1d21' : '#f2f3f5';
  }

  if (savedState) {
    options.x = savedState.x;
    options.y = savedState.y;
    options.width = savedState.width;
    options.height = savedState.height;
  }

  mainWindow = new BrowserWindow(options);
  if (savedState?.isMaximized) mainWindow.maximize();

  mainWindow.setMenuBarVisibility(false);
  mainWindow.setAutoHideMenuBar(true);

  const sendMaximizeState = () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('window:maximize-change', mainWindow.isMaximized());
    }
  };
  mainWindow.on('maximize', sendMaximizeState);
  mainWindow.on('unmaximize', sendMaximizeState);
  mainWindow.on('resize', scheduleSaveWindowState);
  mainWindow.on('move', scheduleSaveWindowState);
  mainWindow.on('maximize', scheduleSaveWindowState);
  mainWindow.on('unmaximize', scheduleSaveWindowState);
  mainWindow.on('focus', stopTrayFlash);

  // 外部链接统一交给系统浏览器，不在应用内打开新窗口。
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL) => {
    if (errorCode === -3) return;
    console.error('[did-fail-load]', errorCode, errorDescription, validatedURL);
  });

  // F12 仅开发服务器环境可用；打包版不允许用户随意打开 DevTools。
  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (!DEV_SERVER_URL) return;
    if (input.type === 'keyDown' && input.key === 'F12') {
      event.preventDefault();
      mainWindow.webContents.toggleDevTools();
    }
  });

  if (DEV_SERVER_URL) {
    mainWindow.loadURL(DEV_SERVER_URL);
    mainWindow.webContents.openDevTools({ mode: 'detach' });
  } else {
    mainWindow.loadURL(localServerUrl);
  }

  // 与参考项目一致：关闭主窗口时驻留托盘，托盘菜单中的“退出”才会真正退出。
  mainWindow.on('close', (event) => {
    saveWindowState();
    if (!app.isQuitting) {
      event.preventDefault();
      mainWindow.hide();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function isMainWindowSender(event) {
  return mainWindow && !mainWindow.isDestroyed() && event.sender === mainWindow.webContents;
}

// 淘宝会话默认进入首页；配置其他站点时保留原地址。
function isTaobaoDomain(value) {
  try {
    const host = new URL(String(value || '')).hostname.toLowerCase();
    return host === 'taobao.com' || host.endsWith('.taobao.com');
  } catch {
    return false;
  }
}

// 只校验是否为合法 HTTPS 地址，不再限定域名，与前端保持一致；
// 需要收紧时可在此处按域名再做判断。
function getAllowedTaobaoUrl(value) {
  let url;
  try {
    url = new URL(String(value || ''));
  } catch {
    throw new Error('登录链接格式无效');
  }
  if (url.protocol !== 'https:' || !url.hostname) {
    throw new Error('仅允许打开 HTTPS 登录页面');
  }
  return url.href;
}

function getAllowedAuthorizationUrl(value, provider = 'taobao', allowedHosts = []) {
  if (provider === 'taobao') return getAllowedTaobaoUrl(value);
  let url;
  try {
    url = new URL(String(value || ''));
  } catch {
    throw new Error('商品登录链接格式无效');
  }
  const host = url.hostname.toLowerCase();
  if (url.protocol !== 'https:' || !host) {
    throw new Error('商品登录链接必须使用 HTTPS 官方域名');
  }
  if (!Array.isArray(allowedHosts) || allowedHosts.length === 0) return url.href;
  const allowed = allowedHosts.some((domain) =>
    host === String(domain).toLowerCase() || host.endsWith(`.${String(domain).toLowerCase()}`)
  );
  if (!allowed) throw new Error('商品登录链接不属于当前平台官方域名');
  return url.href;
}

function isAllowedAuthorizationNavigation(value, provider = 'taobao', allowedHosts = []) {
  try {
    getAllowedAuthorizationUrl(value, provider, allowedHosts);
    return true;
  } catch {
    return false;
  }
}

function openTaobaoLinkInSession(contents, host, url) {
  if (!host || host.provider !== 'taobao') return false;
  const parsed = new URL(url);
  if (/(^|\.)(login|passport|oauth|auth)(\.|$)/i.test(parsed.hostname)) return false;
  const hostContents = contents.hostWebContents;
  if (!hostContents || hostContents.isDestroyed()) {
    console.warn('无法在授权会话中打开链接：授权窗口已关闭');
    return true;
  }
  hostContents.send('authorization-browser:navigate', url);
  return true;
}

function getAuthorizationPartition(provider, tenantId, targetId) {
  const tenant = String(tenantId || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  const target = String(targetId || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  return `${TAOBAO_SESSION_PARTITION_PREFIX}:${provider}:${tenant}:${target}`;
}

// 全应用统一的 User-Agent：接口请求、淘宝登录窗口、登录态探测都用这一个。
// 1) Electron 默认 UA 带 "Electron/23.x" 标识，淘宝风控会当成非标准客户端，会话保不住；
// 2) 统一之后所有请求头一致，不会出现「同一台设备多个 UA」被判定环境异常。
const UNIFIED_USER_AGENT = require('./user-agent.cjs');

// 给某个 session 固定 UA：
// - setUserAgent 同时影响 navigator.userAgent 与后续请求；
// - webRequest 再兜一层，确保接口请求头里的 User-Agent 一定是这个值。
function applyUnifiedUserAgent(targetSession) {
  if (!targetSession) return;
  try {
    targetSession.setUserAgent(UNIFIED_USER_AGENT, 'zh-CN,zh;q=0.9');
  } catch (error) {
    console.warn('设置会话 UA 失败:', error);
  }
  try {
    targetSession.webRequest.onBeforeSendHeaders({ urls: ['<all_urls>'] }, (details, callback) => {
      const requestHeaders = { ...details.requestHeaders };
      // 头部键大小写不统一，先删掉所有变体再写入唯一值
      for (const key of Object.keys(requestHeaders)) {
        if (key.toLowerCase() === 'user-agent') delete requestHeaders[key];
      }
      requestHeaders['User-Agent'] = UNIFIED_USER_AGENT;
      callback({ requestHeaders });
    });
  } catch (error) {
    console.warn('注册 UA 请求头失败:', error);
  }
}

// 给授权分区统一下发 UA 与语言，避免每次导航都换指纹
function applyAuthorizationUserAgent(partition) {
  try {
    applyUnifiedUserAgent(session.fromPartition(partition));
  } catch (error) {
    console.warn('设置授权窗口 UA 失败:', error);
  }
}

function mergeAuthorizationCookies(cookieLists) {
  const seen = new Set();
  const merged = [];
  for (const list of cookieLists) {
    if (!Array.isArray(list)) continue;
    for (const cookie of list) {
      if (!cookie?.name) continue;
      const key = `${cookie.domain || ''}|${cookie.path || '/'}|${cookie.name}`;
      if (seen.has(key)) continue;
      seen.add(key);
      merged.push({
        name: cookie.name,
        value: cookie.value ?? '',
        domain: cookie.domain ?? '',
        path: cookie.path ?? '/',
        secure: Boolean(cookie.secure),
        httpOnly: Boolean(cookie.httpOnly),
        sameSite: cookie.sameSite ?? 'unspecified',
        expirationDate: cookie.expirationDate ?? null,
      });
    }
  }
  return merged;
}

function formatAuthorizationCookieHeader(cookies) {
  const seen = new Set();
  const pairs = [];
  for (const cookie of cookies) {
    if (!cookie?.name || seen.has(cookie.name)) continue;
    seen.add(cookie.name);
    pairs.push(`${cookie.name}=${cookie.value ?? ''}`);
  }
  return pairs.join('; ');
}

// 用当前授权会话请求「我的淘宝」做真实登录态探测：
// Cookie（包括 unb、tracknick、_nk_）会长期残留，只有服务端是否跳登录页才能说明当前是否已登录。
// 返回 true=已登录，false=未登录，null=网络异常等无法确认。
function probeTaobaoLoginAlive(credentialSession, targetUrl = 'https://i.taobao.com/my_taobao.htm', depth = 0) {
  return new Promise((resolve) => {
    let settled = false;
    let request;
    const done = (alive) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { request?.abort(); } catch (_) { /* 请求可能已结束 */ }
      resolve(alive);
    };
    const timer = setTimeout(() => done(null), 3000);
    try {
      request = net.request({
        method: 'GET',
        url: targetUrl,
        session: credentialSession,
        redirect: 'manual',
      });
      request.setHeader('User-Agent', UNIFIED_USER_AGENT);
      request.setHeader('Accept', 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8');
      request.on('response', (response) => {
        const status = response.statusCode;
        const rawLocation = response.headers?.location;
        const location = Array.isArray(rawLocation) ? String(rawLocation[0] || '') : String(rawLocation || '');
        if ([301, 302, 303, 307, 308].includes(status)) {
          // 跳登录/通行证页即未登录；其它跳转最多跟随两次
          if (/login|passport/i.test(location)) return done(false);
          if (location && depth < 2) {
            try {
              const nextUrl = new URL(location, targetUrl).href;
              probeTaobaoLoginAlive(credentialSession, nextUrl, depth + 1).then(done);
            } catch (_) {
              done(null);
            }
            return;
          }
          return done(null);
        }
        if (status !== 200) return done(null);
        let body = '';
        const judge = () => {
          const notLogin = /密码登录|请重新登录|login\.taobao\.com\/member\/login/i.test(body);
          done(!notLogin);
        };
        response.on('data', (chunk) => {
          body += chunk.toString('utf8');
          // 只需判断是否含登录提示，读够就结束，避免整页资源拖慢读取
          if (body.length > 60000) judge();
        });
        response.on('end', judge);
        response.on('error', () => done(null));
      });
      request.on('error', () => done(null));
      request.end();
    } catch (_) {
      done(null);
    }
  });
}

// 登录态探测有明显网络开销，按授权分区缓存结果，避免每点一次读取都等一次请求：
// 已登录缓存 60 秒；未登录只缓存 8 秒，用户登录完再点就立即重新校验。
const TAOBAO_LOGIN_CACHE = { alive: 60 * 1000, expired: 8 * 1000 };
const taobaoLoginStateCache = new Map();

function rememberTaobaoLoginState(partition, alive) {
  if (alive !== true && alive !== false) return;
  taobaoLoginStateCache.set(partition, {
    alive,
    at: Date.now(),
    ttl: alive ? TAOBAO_LOGIN_CACHE.alive : TAOBAO_LOGIN_CACHE.expired,
  });
}

function getCachedTaobaoLoginState(partition) {
  const item = taobaoLoginStateCache.get(partition);
  if (!item) return undefined;
  if (Date.now() - item.at >= item.ttl) {
    taobaoLoginStateCache.delete(partition);
    return undefined;
  }
  return item.alive;
}

// 读取登录态优先用缓存，命中时读取凭证是毫秒级；未命中才发起一次在线探测
async function resolveTaobaoLoginAlive(partition, credentialSession) {
  const cached = getCachedTaobaoLoginState(partition);
  if (cached !== undefined) return cached;
  const alive = await probeTaobaoLoginAlive(credentialSession);
  rememberTaobaoLoginState(partition, alive);
  return alive;
}

// 登录态已失效时清掉该授权分区的淘宝 Cookie：
// unb/tracknick/_nk_ 等会长期残留，不清掉就会一直「看起来像登录着」，把过期 CK 上报给服务端。
// 只清淘宝 / 天猫 / 支付宝相关域，不动其它站点的数据。
async function clearTaobaoLoginCookies(credentialSession) {
  const allowedDomains = ['taobao.com', 'tmall.com', 'alipay.com'];
  let allCookies = [];
  try {
    allCookies = await credentialSession.cookies.get({});
  } catch (_) {
    return 0;
  }
  let removed = 0;
  for (const cookie of allCookies) {
    const domain = String(cookie.domain || '').replace(/^\./, '');
    if (!allowedDomains.some(item => domain === item || domain.endsWith(`.${item}`))) continue;
    try {
      // Electron 该版本只支持 (url, name) 两个位置参数，传对象会报参数不足
      await credentialSession.cookies.remove(
        `${cookie.secure ? 'https' : 'http'}://${domain}${cookie.path || '/'}`,
        cookie.name,
      );
      removed += 1;
    } catch (_) {
      // 单个 Cookie 删除失败不影响其它清理
    }
  }
  // 兜底清一遍存储，避免分区里残留登录态
  return removed;
}

async function readAuthorizationCredentials(host, payload = {}) {
  const tenantId = String(host.tenantId || payload.tenantId || '').trim();
  const partition = getAuthorizationPartition(host.provider, tenantId, host.targetId);
  const credentialSession = session.fromPartition(partition);
  const urls = host.provider === 'taobao'
    ? [
        'https://www.taobao.com/',
        'https://world.taobao.com/',
        'https://login.taobao.com/',
        'https://www.tmall.com/',
        'https://www.alipay.com/',
      ]
    : [];
  // 登录态探测有网络开销，和 Cookie 读取并行发起，避免串行等待让按钮一直转圈
  const loginAliveTask = host.provider === 'taobao'
    ? resolveTaobaoLoginAlive(partition, credentialSession)
    : Promise.resolve(null);
  const allCookies = await credentialSession.cookies.get({});
  const lists = [allCookies, ...(await Promise.all(urls.map(url => credentialSession.cookies.get({ url }))))];  const cookies = mergeAuthorizationCookies(lists);
  // 读到 Cookie 立即写盘：Electron 的 Cookie 是延迟落盘的，
  // 用户登录完马上关窗口或退出应用时可能还没写下去，下次打开就会表现为「登录失效」
  credentialSession.cookies.flushStore().catch(() => {});
  if (cookies.length === 0) throw new Error('当前会话未读取到 Cookie，请先打开登录窗口并完成登录');

  const cookieHeader = formatAuthorizationCookieHeader(cookies);
  const loginCookieNames = new Set(['cookie2', 'unb', 'lgc', 'tracknick', '_nk_', 'uc1', 'uc3']);
  const hasLoginMarker = cookies.some(cookie =>
    loginCookieNames.has(String(cookie.name || '').toLowerCase()) &&
    String(cookie.value || '').trim()
  );
  if (host.provider === 'taobao' && !hasLoginMarker) {
    throw new Error('当前淘宝会话没有有效登录标记，请重新登录后再查看 Cookie');
  }

  // 淘宝账号身份：unb 是淘宝用户唯一 ID，作为服务端存储 CK 的主键之一；
  // tracknick / _nk_ 只是昵称，可能带 URL 编码，仅作展示用。
  const readCookieValue = names => {
    for (const name of names) {
      const matched = cookies.find(cookie =>
        String(cookie.name || '').toLowerCase() === name && String(cookie.value || '').trim()
      );
      if (matched) return String(matched.value).trim();
    }
    return '';
  };
  const taobaoUserId = host.provider === 'taobao' ? readCookieValue(['unb']) : '';
  const rawTaobaoNick = host.provider === 'taobao' ? readCookieValue(['tracknick', '_nk_']) : '';
  // 昵称可能带 URL 编码（%E5%BC%A0）或 JS 转义（\u5F20\u4E09），统一解码后再展示
  let taobaoNick = rawTaobaoNick;
  if (rawTaobaoNick) {
    if (rawTaobaoNick.includes('\\u')) {
      try {
        taobaoNick = rawTaobaoNick.replace(/\\u([0-9a-fA-F]{4})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
      } catch (_) {
        taobaoNick = rawTaobaoNick;
      }
    }
    try {
      taobaoNick = decodeURIComponent(taobaoNick);
    } catch (_) {
      // URL 解码失败（可能本就是普通文本）时保留上一步结果
    }
  }

  // 真实登录态：由服务端是否跳登录页判定，避免残留 Cookie 被当成已登录
  const loginAlive = host.provider === 'taobao' ? await loginAliveTask : null;
  // 注意：这里不再直接删 Cookie。
  // 主动探测可能被淘宝风控误判成未登录，误删会让本来有效的登录真的掉线，
  // 所以只回报状态用于拦截上报；确认真需要清理时由页面检测（确实停在登录页）再单独调用清除。
  const cookiesCleared = 0;

  return {
    provider: host.provider,
    targetId: host.targetId,
    tenantId,
    taobaoUserId,
    taobaoNick,
    loginAlive,
    cookiesCleared,
    currentUrl: String(payload.currentUrl || '').trim(),
    cookieHeader,
    cookies,
    cookieCount: cookies.length,
    fingerprint: crypto.createHash('sha256').update(cookieHeader).digest('hex'),
    extractedAt: new Date().toISOString(),
  };
}

function setupAuthorizationBrowserIpc() {
  ipcMain.handle('taobao-goods:open-preview', async (event, payload = {}) => {
    if (!isMainWindowSender(event)) throw new Error('无权打开商品窗口');
    if (taobaoGoodsWindow && !taobaoGoodsWindow.isDestroyed()) throw new Error('商品窗口已打开，请先完成或关闭当前窗口');
    const tenantId = String(payload.tenantId || '').trim();
    if (!tenantId || tenantId.length > 128) throw new Error('缺少有效的租户信息');
    let url;
    try { url = new URL(String(payload.url || '')); } catch { throw new Error('商品链接格式无效'); }
    if (!['http:', 'https:'].includes(url.protocol) || !url.hostname || url.username || url.password) {
      throw new Error('请输入有效的 HTTP 或 HTTPS 商品链接');
    }
    const productUrl = url.href;
    const targetSku = payload.targetSku && /^\d+$/.test(String(payload.targetSku.skuId || '')) ? {
      skuId: String(payload.targetSku.skuId),
      skuName: String(payload.targetSku.skuName || '').slice(0, 300),
    } : null;
    // 已配置过的商品：把后台保存的 SKU 价格带进拉取流程，页面没下发价格时用它回填
    const knownSkus = Array.isArray(payload.knownSkus)
      ? payload.knownSkus
        .filter(sku => sku && /^\d+$/.test(String(sku.skuId || '')))
        .slice(0, 200)
        .map(sku => ({
          skuId: String(sku.skuId),
          price: /^\d+(?:\.\d+)?$/.test(String(sku.price || '')) ? String(sku.price) : '',
        }))
      : [];
    const partition = getAuthorizationPartition('goods', tenantId, 'preview');
    applyAuthorizationUserAgent(partition);
    const browserWindow = new BrowserWindow({
      width: 1120, height: 820, minWidth: 760, minHeight: 560,
      title: '淘宝商品拉取', show: false, autoHideMenuBar: true,
      icon: path.join(__dirname, 'src', 'assets', 'images', 'logo32.png'),
      backgroundColor: '#ffffff',
      parent: process.platform === 'darwin' ? undefined : mainWindow,
      webPreferences: {
        preload: path.join(__dirname, 'preload.js'), nodeIntegration: false,
        contextIsolation: true, sandbox: false, webviewTag: true, backgroundThrottling: false,
      },
    });
    taobaoGoodsWindow = browserWindow;
    const hostId = browserWindow.webContents.id;
    authorizationWindowHosts.set(hostId, { provider: 'product', tenantId, targetId: 'preview', allowedHosts: [], partition, goodsPreview: true });
    browserWindow.webContents.on('will-attach-webview', (attachEvent, preferences, params) => {
      delete preferences.preload;
      preferences.nodeIntegration = false;
      preferences.contextIsolation = true;
      preferences.backgroundThrottling = false;
      params.partition = partition;
      params.useragent = UNIFIED_USER_AGENT;
      if (params.src !== productUrl) attachEvent.preventDefault();
    });
    browserWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    browserWindow.on('page-title-updated', event => event.preventDefault());
    browserWindow.once('ready-to-show', () => {
      if (!targetSku) browserWindow.show();
    });
    const appUrl = new URL(mainWindow.webContents.getURL());
    appUrl.hash = `/taobao-goods-browser?url=${encodeURIComponent(productUrl)}&targetSku=${encodeURIComponent(JSON.stringify(targetSku))}&knownSkus=${encodeURIComponent(JSON.stringify(knownSkus))}`;
    return new Promise((resolve, reject) => {
      let completed = false;
      const finish = (result) => {
        if (completed) return;
        completed = true;
        resolve(result);
        if (!browserWindow.isDestroyed()) browserWindow.destroy();
      };
      browserWindow.once('closed', () => {
        session.fromPartition(partition).cookies.flushStore().catch(error => {
          console.warn('保存商品窗口登录状态失败:', error);
        });
        authorizationWindowHosts.delete(hostId);
        if (taobaoGoodsWindow === browserWindow) taobaoGoodsWindow = null;
        if (!completed) { completed = true; resolve(null); }
      });
      browserWindow.webContents.once('destroyed', () => authorizationWindowHosts.delete(hostId));
      browserWindow.goodsPreviewFinish = finish;
      browserWindow.goodsPreviewError = message => {
        if (completed) return;
        completed = true;
        reject(new Error(String(message || '拉取商品失败')));
        if (!browserWindow.isDestroyed()) browserWindow.destroy();
      };
      browserWindow.loadURL(appUrl.href).catch(error => {
        console.error('打开商品窗口失败:', error);
        if (!completed) { completed = true; reject(new Error('打开商品窗口失败')); }
        if (!browserWindow.isDestroyed()) browserWindow.destroy();
      });
    });
  });

  ipcMain.handle('taobao-goods:preview-result', (event, payload = {}) => {
    const browserWindow = BrowserWindow.fromWebContents(event.sender);
    if (!browserWindow || browserWindow !== taobaoGoodsWindow || event.sender !== browserWindow.webContents) {
      throw new Error('无权提交商品预览');
    }
    // 只要求 SKU 编号和规格名有效；价格允许为空（淘宝部分规格价格要逐档点选才加载，
    // 前端已按「有 SKU 就放行」处理，价格留空由人工补）。
    const hasSkus = Array.isArray(payload.skus);
    const skuInvalid = hasSkus && payload.skus.some(sku => !sku ||
      typeof sku.skuId !== 'string' || !/^\d+$/.test(sku.skuId) ||
      typeof sku.skuName !== 'string' || !sku.skuName.trim() ||
      typeof sku.price !== 'string' ||
      (sku.price !== '' && !/^\d+(?:\.\d+)?$/.test(sku.price)));
    if (typeof payload.itemId !== 'string' || !/^\d+$/.test(payload.itemId) || typeof payload.title !== 'string' || !payload.title.trim() ||
        !hasSkus || payload.skus.length === 0 || payload.skus.length > 2000 || skuInvalid) {
      throw new Error('商品预览数据不完整');
    }
    // 页面展示价（「¥xx 起」）随预览回传，供补价时预填；不是每条 SKU 的真实价，不参与落库
    const pagePrice = /^\d+(?:\.\d+)?$/.test(String(payload.pagePrice ?? '')) ? String(payload.pagePrice) : ''
    setImmediate(() => browserWindow.goodsPreviewFinish({ itemId: payload.itemId, title: payload.title, skus: payload.skus, pagePrice }));
    return { accepted: true };
  });

  ipcMain.handle('taobao-goods:preview-error', (event, payload = {}) => {
    const browserWindow = BrowserWindow.fromWebContents(event.sender);
    if (!browserWindow || browserWindow !== taobaoGoodsWindow || event.sender !== browserWindow.webContents) {
      throw new Error('无权报告商品预览失败');
    }
    setImmediate(() => browserWindow.goodsPreviewError(String(payload.message || '拉取商品失败')));
    return { accepted: true };
  });

  ipcMain.handle('authorization:capabilities', () => ({
    version: 2,
    openWindow: true,
    extractCredentials: true,
    productAuthorization: true,
  }));

  ipcMain.handle('authorization:open-taobao-window', async (event, payload = {}) => {
    if (!isMainWindowSender(event)) throw new Error('无权打开淘宝登录窗口');
    const requestedProvider = String(payload.provider || 'taobao');
    const provider = requestedProvider === 'product' ? 'product' : 'taobao';
    const allowedHosts = Array.isArray(payload.allowedHosts) ? payload.allowedHosts : [];
    const url = getAllowedAuthorizationUrl(payload.url, provider, allowedHosts);
    const tenantId = String(payload.tenantId || '').trim();
    const targetId = String(payload.targetId || payload.companyId || '').trim();
    if (!targetId || targetId.length > 128) throw new Error('授权对象编号无效');
    const targetName = String(payload.targetName || payload.companyName || targetId).trim().slice(0, 60);
    const windowKey = `${provider}:${tenantId}:${targetId}`;
    const partition = getAuthorizationPartition(provider, tenantId, targetId);
    // 必须在 webview 首次加载前就设好 UA，否则首屏请求仍会带 Electron 标识
    applyAuthorizationUserAgent(partition);
    let initialUrl = url;
    let hasSavedTaobaoLogin = false;
    const openTaobaoHome = provider === 'taobao' && payload.forceLogin !== true && isTaobaoDomain(url);
    if (openTaobaoHome) {
      initialUrl = 'https://www.taobao.com/';
    } else if (provider === 'taobao' && payload.forceLogin !== true) {
      const savedSession = session.fromPartition(partition);
      const cookies = await savedSession.cookies.get({});
      const loginCookieNames = new Set(['cookie2', 'unb', 'lgc', 'tracknick', '_nk_', 'uc1', 'uc3']);
      hasSavedTaobaoLogin = cookies.some(cookie =>
        loginCookieNames.has(String(cookie.name || '').toLowerCase()) &&
        String(cookie.value || '').trim()
      );
      if (hasSavedTaobaoLogin) {
        const loginAlive = await resolveTaobaoLoginAlive(partition, savedSession);
        if (loginAlive === false) {
          hasSavedTaobaoLogin = false;
        }
      }
    }

    const existing = authorizationWindows.get(windowKey);
    if (existing && !existing.isDestroyed()) {
      if (payload.forceLogin === true || openTaobaoHome || hasSavedTaobaoLogin) {
        existing.webContents.send('authorization-browser:navigate', initialUrl);
      }
      existing.webContents.send('authorization-browser:poll', Number(payload.pollMinutes) || 0);
      existing.show();
      existing.focus();
      return { opened: true, reused: true };
    }

    const isMacHost = process.platform === 'darwin';
    const browserWindow = new BrowserWindow({
      width: 1120,
      height: 820,
      minWidth: 760,
      minHeight: 560,
      title: `${provider === 'product' ? '商品' : '淘宝'}人工登录 · ${targetName}`,
      icon: path.join(__dirname, 'src', 'assets', 'images', 'logo32.png'),
      // macOS 不挂父子窗口：NSWindow 的 child window 会与主窗口同步最小化状态，
      // 导致最小化登录窗口时主窗口一起最小化、打开时又一起被带出来。
      // Windows 保留父子关系，便于归属主应用且不会产生该联动。
      parent: isMacHost ? undefined : mainWindow,
      show: false,
      autoHideMenuBar: true,
      webPreferences: {
        preload: path.join(__dirname, 'preload.js'),
        nodeIntegration: false,
        contextIsolation: true,
        sandbox: false,
        webviewTag: true,
        backgroundThrottling: false,
      },
    });
    authorizationWindows.set(windowKey, browserWindow);
    authorizationWindowHosts.set(browserWindow.webContents.id, {
      provider,
      targetId,
      tenantId,
      allowedHosts,
    });
    browserWindow.webContents.on('will-attach-webview', (attachEvent, webPreferences, params) => {
      delete webPreferences.preload;
      webPreferences.nodeIntegration = false;
      webPreferences.contextIsolation = true;
      webPreferences.backgroundThrottling = false;
      params.partition = partition;
      // webview 的 useragent 优先级高于 session，这里也要覆盖，避免渲染层仍暴露 Electron
      params.useragent = UNIFIED_USER_AGENT;
      try {
        params.src = getAllowedAuthorizationUrl(params.src, provider, allowedHosts);
      } catch {
        attachEvent.preventDefault();
      }
    });
    browserWindow.setMenu(Menu.buildFromTemplate([
      {
        label: '浏览',
        submenu: [
          { label: '后退', accelerator: 'Alt+Left', click: () => browserWindow.webContents.send('authorization-browser:back') },
          { label: '前进', accelerator: 'Alt+Right', click: () => browserWindow.webContents.send('authorization-browser:forward') },
          { type: 'separator' },
          { label: '刷新页面', accelerator: 'Ctrl+R', click: () => browserWindow.webContents.send('authorization-browser:reload') },
        ],
      },
    ]));
    browserWindow.setMenuBarVisibility(false);
    browserWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    browserWindow.once('ready-to-show', () => browserWindow.show());
    browserWindow.on('close', (closeEvent) => {
      if (!browserWindow.isDestroyed()) {
        closeEvent.preventDefault();
        // 关窗前把该分区的 Cookie 写盘，避免下次打开掉登录
        try {
          session.fromPartition(partition).cookies.flushStore().catch(() => {});
        } catch (_) {}
        browserWindow.hide();
      }
    });
    browserWindow.on('closed', () => {
      authorizationWindowHosts.delete(browserWindow.webContents.id);
      if (authorizationWindows.get(windowKey) === browserWindow) authorizationWindows.delete(windowKey);
    });

    const appUrl = new URL(mainWindow.webContents.getURL());
    appUrl.hash = `/authorization-browser?url=${encodeURIComponent(initialUrl)}&provider=${provider}&target=${encodeURIComponent(targetName)}&targetId=${encodeURIComponent(targetId)}&companyId=${encodeURIComponent(payload.companyId || '')}&tenantId=${encodeURIComponent(tenantId)}&poll=${encodeURIComponent(payload.pollMinutes ?? 0)}&allowedHosts=${encodeURIComponent(JSON.stringify(allowedHosts))}`;
    try {
      await browserWindow.loadURL(appUrl.href);
    } catch (error) {
      authorizationWindows.delete(windowKey);
      if (!browserWindow.isDestroyed()) browserWindow.destroy();
      console.error('打开淘宝人工登录窗口失败:', error);
      throw new Error('打开淘宝人工登录窗口失败');
    }
    return { opened: true, reused: false };
  });

  ipcMain.handle('authorization:extract-taobao-credentials', async (event, payload = {}) => {
    const browserWindow = BrowserWindow.fromWebContents(event.sender);
    if (!browserWindow || browserWindow.isDestroyed()) throw new Error('登录窗口无效');
    const host = authorizationWindowHosts.get(browserWindow.webContents.id);
    if (!host?.targetId) throw new Error('无法识别当前授权对象');
    return readAuthorizationCredentials(host, payload);
  });

  // 清除当前授权分区的淘宝登录 Cookie：
  // 只有页面确实停在淘宝登录页时才由渲染层调用，避免仅凭接口探测误删有效登录。
  ipcMain.handle('authorization:clear-taobao-login', async (event) => {
    const browserWindow = BrowserWindow.fromWebContents(event.sender);
    if (!browserWindow || browserWindow.isDestroyed()) throw new Error('登录窗口无效');
    const host = authorizationWindowHosts.get(browserWindow.webContents.id);
    if (!host?.targetId) throw new Error('无法识别当前授权对象');
    const partition = getAuthorizationPartition(host.provider, host.tenantId, host.targetId);
    const credentialSession = session.fromPartition(partition);
    const removed = await clearTaobaoLoginCookies(credentialSession);
    taobaoLoginStateCache.delete(partition);
    rememberTaobaoLoginState(partition, false);
    return { cleared: removed };
  });

  // 丢掉缓存的登录态：登录成功或登录页跳回后调用，保证下一次读取重新探测真实状态
  ipcMain.handle('authorization:invalidate-login-state', (event) => {
    const browserWindow = BrowserWindow.fromWebContents(event.sender);
    if (!browserWindow || browserWindow.isDestroyed()) throw new Error('登录窗口无效');
    const host = authorizationWindowHosts.get(browserWindow.webContents.id);
    if (!host?.targetId) throw new Error('无法识别当前授权对象');
    taobaoLoginStateCache.delete(getAuthorizationPartition(host.provider, host.tenantId, host.targetId));
    return { invalidated: true };
  });

  ipcMain.handle('authorization:get-company-credentials', async (event, payload = {}) => {
    if (!isMainWindowSender(event)) throw new Error('无权读取授权凭证');
    const provider = String(payload.provider || 'taobao');
    if (!['taobao', 'product'].includes(provider)) throw new Error('授权平台无效');
    const tenantId = String(payload.tenantId || '').trim();
    const targetId = String(payload.targetId || '').trim();
    if (!targetId || targetId.length > 128) throw new Error('授权对象编号无效');
    return readAuthorizationCredentials({ provider, tenantId, targetId }, payload);
  });

  ipcMain.handle('authorization:close-taobao-window', (event) => {
    const browserWindow = BrowserWindow.fromWebContents(event.sender);
    if (!browserWindow || browserWindow.isDestroyed()) return { closed: false };
    const isAuthorizationWindow = [...authorizationWindows.values()].includes(browserWindow);
    if (!isAuthorizationWindow) throw new Error('无权关闭此窗口');
    browserWindow.hide();
    return { closed: true };
  });

  ipcMain.handle('authorization:hide-taobao-window', (event) => {
    const browserWindow = BrowserWindow.fromWebContents(event.sender);
    if (!browserWindow || browserWindow.isDestroyed()) return { hidden: false };
    if (![...authorizationWindows.values()].includes(browserWindow)) throw new Error('无权隐藏此窗口');
    browserWindow.hide();
    return { hidden: true };
  });

  ipcMain.handle('authorization:set-company-poll', (event, payload = {}) => {
    if (!isMainWindowSender(event)) throw new Error('无权设置授权定时');
    const provider = String(payload.provider || 'taobao');
    const tenantId = String(payload.tenantId || '').trim();
    const targetId = String(payload.targetId || '').trim();
    const minutes = Math.max(0, Math.min(1440, Number(payload.minutes) || 0));
    if (!targetId) throw new Error('授权对象编号无效');
    const browserWindow = authorizationWindows.get(`${provider}:${tenantId}:${targetId}`);
    if (browserWindow && !browserWindow.isDestroyed()) {
      browserWindow.webContents.send('authorization-browser:poll', minutes);
    }
    return { updated: true, minutes };
  });

  ipcMain.handle('authorization:refresh-company-credentials', (event, payload = {}) => {
    if (!isMainWindowSender(event)) throw new Error('无权刷新授权凭证');
    const provider = String(payload.provider || 'taobao');
    const tenantId = String(payload.tenantId || '').trim();
    const targetId = String(payload.targetId || '').trim();
    const browserWindow = authorizationWindows.get(`${provider}:${tenantId}:${targetId}`);
    if (!browserWindow || browserWindow.isDestroyed()) throw new Error('请先唤起登录窗口');
    // 刷新是静默动作：用户关掉窗口后不能再把它弹出来。
    // 之前这里无条件 show()，导致「打开会话后 3 秒自动刷新 CK」在用户关窗后又把窗口带出来。
    if (browserWindow.isVisible()) browserWindow.focus();
    return new Promise((resolve, reject) => {
      const requestId = crypto.randomUUID();
      const contents = browserWindow.webContents;
      const cleanup = () => {
        clearTimeout(timer);
        ipcMain.removeListener('authorization:refresh-company-result', onResult);
        contents.removeListener('destroyed', onDestroyed);
      };
      const onResult = (replyEvent, result = {}) => {
        if (replyEvent.sender !== contents || result.requestId !== requestId) return;
        cleanup();
        if (result.error) reject(new Error(String(result.error)));
        else resolve({ refreshed: true, uploaded: result.uploaded === true });
      };
      const onDestroyed = () => {
        cleanup();
        reject(new Error('授权窗口已关闭，无法完成刷新'));
      };
      const timer = setTimeout(() => {
        cleanup();
        reject(new Error('刷新超时，请检查授权窗口后重试'));
      }, 150000);
      ipcMain.on('authorization:refresh-company-result', onResult);
      contents.once('destroyed', onDestroyed);
      try {
        contents.send('authorization-browser:refresh', { requestId });
      } catch (error) {
        cleanup();
        reject(error);
      }
    });
  });

  ipcMain.handle('authorization:show-company-credentials', (event, payload = {}) => {
    if (!isMainWindowSender(event)) throw new Error('无权查看授权凭证');
    const provider = String(payload.provider || 'taobao');
    const tenantId = String(payload.tenantId || '').trim();
    const targetId = String(payload.targetId || '').trim();
    const browserWindow = authorizationWindows.get(`${provider}:${tenantId}:${targetId}`);
    if (!browserWindow || browserWindow.isDestroyed()) throw new Error('请先唤起登录窗口');
    browserWindow.show();
    browserWindow.focus();
    browserWindow.webContents.send('authorization-browser:cookie');
    return { opened: true };
  });

  ipcMain.handle('authorization:hide-company-window', (event, payload = {}) => {
    if (!isMainWindowSender(event)) throw new Error('无权隐藏授权窗口');
    const provider = String(payload.provider || 'taobao');
    const tenantId = String(payload.tenantId || '').trim();
    const targetId = String(payload.targetId || '').trim();
    const browserWindow = authorizationWindows.get(`${provider}:${tenantId}:${targetId}`);
    if (browserWindow && !browserWindow.isDestroyed()) browserWindow.hide();
    return { hidden: true };
  });

  ipcMain.handle('authorization:get-company-window-status', (event, payload = {}) => {
    if (!isMainWindowSender(event)) throw new Error('无权读取授权窗口状态');
    const provider = String(payload.provider || 'taobao');
    const tenantId = String(payload.tenantId || '').trim();
    const targetId = String(payload.targetId || '').trim();
    if (!targetId) throw new Error('授权对象编号无效');
    const browserWindow = authorizationWindows.get(`${provider}:${tenantId}:${targetId}`);
    const opened = Boolean(browserWindow && !browserWindow.isDestroyed());
    return {
      opened,
      visible: opened && browserWindow.isVisible(),
    };
  });

  app.on('web-contents-created', (_event, contents) => {
    if (contents.getType() !== 'webview') return;
    const isAllowedNavigation = (targetUrl, host) => {
      if (!host?.goodsPreview) return isAllowedAuthorizationNavigation(targetUrl, host?.provider || 'taobao', host?.allowedHosts || []);
      try {
        const url = new URL(targetUrl);
        return ['http:', 'https:'].includes(url.protocol) && Boolean(url.hostname) && !url.username && !url.password;
      } catch {
        return false;
      }
    };
    contents.on('will-navigate', (navigationEvent, targetUrl) => {
      const host = authorizationWindowHosts.get(contents.hostWebContents?.id);
      if (host && !isAllowedNavigation(targetUrl, host)) navigationEvent.preventDefault();
    });
    contents.on('will-redirect', (navigationEvent, targetUrl) => {
      const host = authorizationWindowHosts.get(contents.hostWebContents?.id);
      if (host && !isAllowedNavigation(targetUrl, host)) navigationEvent.preventDefault();
    });
    contents.setWindowOpenHandler(({ url }) => {
      const hostId = contents.hostWebContents?.id;
      const host = hostId ? authorizationWindowHosts.get(hostId) : null;
      if (!isAllowedNavigation(url, host)) return { action: 'deny' };
      if (openTaobaoLinkInSession(contents, host, url)) return { action: 'deny' };
      const partition = host
        ? (host.partition || getAuthorizationPartition(host.provider, host.tenantId, host.targetId))
        : `${TAOBAO_SESSION_PARTITION_PREFIX}:unknown`;
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 960,
          height: 720,
          webPreferences: {
            nodeIntegration: false,
            contextIsolation: true,
            sandbox: true,
            partition,
          },
        },
      };
    });
  });
}

/* ============================ 通知托盘与冒泡小窗 ============================ */

function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** 主进程生命周期内按通知 ID 去重，避免重连/重复 IPC 再次闪托盘或弹旧消息。 */
function rememberNotifyId(id) {
  const key = String(id || '');
  if (!key) return true;
  if (handledNotifyIds.has(key)) return false;
  handledNotifyIds.add(key);
  if (handledNotifyIds.size > 500) {
    const oldest = handledNotifyIds.values().next().value;
    handledNotifyIds.delete(oldest);
  }
  return true;
}

function applyTrayIcon() {
  if (!tray) return;
  // macOS 菜单栏统一走单色模板图，随系统深浅色自动反色；
  // 不叠加彩色红点，未读条数交给 Dock 数字角标和 tooltip，这符合 Mac 应用惯例。
  const isMac = process.platform === 'darwin';
  if (isMac) {
    if (trayNormalIcon) tray.setImage(normalizeTrayImage(trayNormalIcon));
  } else {
    const badgeImage = notifyBadgeImage && !notifyBadgeImage.isEmpty() ? notifyBadgeImage : null;
    if (badgeImage) {
      // Windows：闪动阶段在"正常图标 / 红点图标"之间交替，图标始终存在，不会切到空图消失
      tray.setImage(flashTimer && !flashOn ? trayNormalIcon : badgeImage);
    } else if (trayNormalIcon) {
      tray.setImage(trayNormalIcon);
    }
  }
  tray.setToolTip(notifyUnread > 0 ? `充值中心（${notifyUnread} 条未读）` : '充值中心');
}

function startTrayFlash() {
  if (!tray || flashTimer) return;
  flashOn = false;
  flashTimer = setInterval(() => {
    flashOn = !flashOn;
    applyTrayIcon();
  }, 500);
}

function stopTrayFlash() {
  if (flashTimer) {
    clearInterval(flashTimer);
    flashTimer = null;
  }
  flashOn = false;
  applyTrayIcon();
}

/** macOS 程序坞未读角标；其他平台没有 dock 概念，直接忽略。 */
function setDockBadge(count) {
  if (process.platform !== 'darwin' || !app.dock) return;
  const n = Math.max(0, Number(count) || 0);
  app.dock.setBadge(n > 0 ? (n > 99 ? '99+' : String(n)) : '');
}

/** macOS 系统通知横幅，点击跳转通知页；Windows 沿用自定义冒泡窗。 */
function showSystemNotify(item, withSound) {
  if (process.platform !== 'darwin' || !Notification.isSupported()) return;
  const notification = new Notification({
    title: item.title || '系统通知',
    body: item.content || item.body || '',
    silent: !withSound,
  });
  notification.on('click', () => {
    // 系统通知横幅被点击时应用可能仍在后台，先激活到前台再打开通知页。
    app.focus({ steal: true });
    openNotifyPage(item);
  });
  notification.show();
}

function notifySceneClass(item) {
  const scene = `${item.scene || ''} ${item.type || ''} ${item.sceneLabel || ''}`.toLowerCase();
  if (scene.includes('alipay') || scene.includes('balance') || scene.includes('warn')) return 'icon-warn';
  if (scene.includes('abnormal') || scene.includes('order')) return 'icon-abnormal';
  return 'icon-system';
}

function renderNotifyBubbleHtml() {
  const rows = notifyItems.slice(0, 5).map((item) => {
    const meta = [item.sceneLabel, item.orderNo || item.orderId || item.subOrderId]
      .filter(Boolean)
      .join(' · ');
    const shortLabel = item.sceneLabel ? String(item.sceneLabel).slice(0, 1) : '告';

    return `
    <div class="notify-row" data-id="${escapeHtml(item.id)}">
      <div class="notify-icon ${notifySceneClass(item)}">${escapeHtml(shortLabel)}</div>
      <div class="notify-body">
        <div class="notify-head">
          <strong>${escapeHtml(item.title || '系统通知')}</strong>
          <span>${escapeHtml(item.time || '')}</span>
        </div>
        <p>${escapeHtml(item.content || '')}</p>
        ${meta ? `<div class="notify-meta">${escapeHtml(meta)}</div>` : ''}
      </div>
    </div>`;
  }).join('');

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<style>
  * { box-sizing: border-box; }
  body {
    margin: 0;
    padding: 14px;
    font-family: "Microsoft YaHei", Arial, sans-serif;
    background: linear-gradient(160deg, #131c2e 0%, #0b1120 100%);
    color: #e5e7eb;
  }
  .bubble-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 2px 2px 13px;
    border-bottom: 1px solid rgba(255, 255, 255, 0.08);
    margin-bottom: 12px;
  }
  .head-title { display: flex; align-items: center; gap: 10px; min-width: 0; }
  .head-dot {
    flex: 0 0 10px;
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background: #f97316;
    box-shadow: 0 0 12px rgba(249, 115, 22, 0.65);
  }
  .bubble-title { font-size: 15px; font-weight: 700; color: #f8fafc; letter-spacing: 0.2px; }
  .bubble-sub { margin-top: 2px; font-size: 11px; color: #8b9bb8; }
  .close {
    width: 28px;
    height: 28px;
    border: 0;
    border-radius: 10px;
    background: rgba(255, 255, 255, 0.06);
    color: #cbd5e1;
    font-size: 16px;
    cursor: pointer;
    transition: background 0.16s ease, color 0.16s ease;
  }
  .close:hover { background: rgba(255, 255, 255, 0.12); color: #ffffff; }
  .notify-list {
    display: flex;
    flex-direction: column;
    gap: 9px;
    max-height: 326px;
    overflow-y: auto;
  }
  .notify-list::-webkit-scrollbar { width: 5px; }
  .notify-list::-webkit-scrollbar-thumb { border-radius: 10px; background: rgba(255, 255, 255, 0.14); }
  .notify-row {
    display: flex;
    gap: 11px;
    padding: 12px;
    border-radius: 14px;
    background: rgba(255, 255, 255, 0.045);
    border: 1px solid rgba(255, 255, 255, 0.06);
    cursor: pointer;
    transition: transform 0.16s ease, background 0.16s ease, border-color 0.16s ease;
  }
  .notify-row:hover {
    background: rgba(255, 255, 255, 0.09);
    border-color: rgba(96, 165, 250, 0.28);
    transform: translateY(-1px);
  }
  .notify-icon {
    flex: 0 0 36px;
    height: 36px;
    border-radius: 12px;
    display: flex;
    align-items: center;
    justify-content: center;
    color: #ffffff;
    font-size: 14px;
    font-weight: 700;
  }
  .icon-warn { background: linear-gradient(135deg, #f97316, #ef4444); box-shadow: 0 6px 14px rgba(239, 68, 68, 0.25); }
  .icon-abnormal { background: linear-gradient(135deg, #3b82f6, #8b5cf6); box-shadow: 0 6px 14px rgba(99, 102, 241, 0.25); }
  .icon-system { background: linear-gradient(135deg, #64748b, #94a3b8); }
  .notify-body { flex: 1; min-width: 0; }
  .notify-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
  .notify-head strong {
    min-width: 0;
    font-size: 13px;
    color: #f1f5f9;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .notify-head span { flex: 0 0 auto; font-size: 11px; color: #8b9bb8; white-space: nowrap; }
  p {
    margin: 5px 0 0;
    font-size: 12px;
    line-height: 1.6;
    color: #cbd5e1;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
    word-break: break-all;
  }
  .notify-meta { margin-top: 6px; font-size: 11px; color: #7c8aa5; word-break: break-all; }
  .empty { padding: 42px 0; text-align: center; color: #8b9bb8; font-size: 13px; }
</style>
</head>
<body>
  <div class="bubble-head">
    <div class="head-title">
      <span class="head-dot"></span>
      <div>
        <div class="bubble-title">消息通知</div>
        <div class="bubble-sub">实时订单异常提醒</div>
      </div>
    </div>
    <button class="close" id="bubble-close" title="关闭">×</button>
  </div>
  <div class="notify-list">
    ${rows || '<div class="empty">暂无未读消息</div>'}
  </div>
  <script>
    const bridge = window.bubbleBridge;
    document.getElementById('bubble-close').addEventListener('click', () => bridge.close());
    document.querySelectorAll('.notify-row').forEach((row) => {
      row.addEventListener('click', () => bridge.jump(row.dataset.id));
    });
  </script>
</body>
</html>`;
}

function closeNotifyBubble() {
  if (notifyBubbleWindow && !notifyBubbleWindow.isDestroyed()) {
    notifyBubbleWindow.hide();
  }
}

function showNotifyBubble() {
  if (!notifyItems.length) {
    closeNotifyBubble();
    return;
  }

  if (!notifyBubbleWindow || notifyBubbleWindow.isDestroyed()) {
    notifyBubbleWindow = new BrowserWindow({
      width: 380,
      height: 420,
      frame: false,
      resizable: false,
      alwaysOnTop: true,
      show: false,
      skipTaskbar: true,
      webPreferences: {
        preload: path.join(__dirname, 'notifyBubblePreload.js'),
        nodeIntegration: false,
        contextIsolation: true,
        sandbox: false,
      },
    });

    notifyBubbleWindow.on('closed', () => {
      notifyBubbleWindow = null;
    });
  }

  const display = screen.getPrimaryDisplay().workArea;
  const popupWidth = 380;
  const popupHeight = 420;
  notifyBubbleWindow.setBounds({ width: popupWidth, height: popupHeight });
  // macOS Dock 在底部，冒泡窗贴右上角避开 Dock；Windows 仍贴右下角。
  const popupX = display.width - popupWidth - 20;
  const popupY = process.platform === 'darwin'
    ? display.y + 20
    : Math.max(80, display.height - popupHeight - 24);
  notifyBubbleWindow.setPosition(popupX, popupY);
  notifyBubbleWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(renderNotifyBubbleHtml())}`);
  notifyBubbleWindow.showInactive();
}

function refreshNotifyBubble() {
  if (!notifyBubbleWindow || notifyBubbleWindow.isDestroyed() || !notifyBubbleWindow.isVisible()) return;
  if (notifyItems.length) {
    notifyBubbleWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(renderNotifyBubbleHtml())}`);
  } else {
    closeNotifyBubble();
  }
}

function openNotifyPage(payload = {}) {
  showMainWindow();
  stopTrayFlash();
  closeNotifyBubble();
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('notify:open-notify', {
      path: payload.path || payload.jumpTarget || '/admin/notify',
      notificationId: payload.notificationId || payload.id || '',
      orderId: payload.orderId || '',
      subOrderId: payload.subOrderId || '',
      orderNo: payload.orderNo || payload.merchantOrderNo || '',
    });
  }
}

function setupNotifyIpc() {
  ipcMain.on('notify:incoming', (_event, payload) => {
    if (!payload || typeof payload !== 'object') return;
    if (!rememberNotifyId(payload.id)) return;

    const item = {
      id: payload.id || `nt-${Date.now()}`,
      type: payload.type || 'system',
      title: payload.title || '系统通知',
      content: payload.body || payload.content || '',
      time: payload.time || '',
      mentions: Array.isArray(payload.mentions) ? payload.mentions : [],
      scene: payload.scene || '',
      sceneLabel: payload.sceneLabel || '',
      jumpTarget: payload.jumpTarget || '',
      orderId: payload.orderId || '',
      subOrderId: payload.subOrderId || '',
      orderNo: payload.orderNo || '',
      thirdOrderNo: payload.thirdOrderNo || '',
      applicationId: payload.applicationId || '',
      playerId: payload.playerId || '',
      playerName: payload.playerName || '',
      phone: payload.phone || '',
    };

    const index = notifyItems.findIndex((entry) => String(entry.id) === String(item.id));
    if (index > -1) notifyItems[index] = item;
    else notifyItems.unshift(item);
    notifyItems = notifyItems.slice(0, 50);

    // 是否需要闪托盘：
    // - 不在通知页 → 闪；
    // - 在通知页但主窗口已最小化/隐藏到托盘 → 人不在看，也要闪；
    // - 在通知页且窗口正常可见 → 不闪，但提示音和冒泡弹窗照常。
    const windowVisible = mainWindow
      && !mainWindow.isDestroyed()
      && mainWindow.isVisible()
      && !mainWindow.isMinimized();
    if (payload.flash !== false && (!isOnNotifyPage || !windowVisible)) {
      startTrayFlash();
    }
    if (payload.showBubble !== false) {
      // macOS 走系统通知横幅（含横幅/系统音/通知中心），其他平台沿用自研冒泡窗。
      if (process.platform === 'darwin') {
        showSystemNotify(item, payload.sound !== false);
      } else {
        showNotifyBubble();
      }
    }
  });

  ipcMain.on('notify:tray-badge', (_event, payload) => {
    const count = Number(payload?.count) || 0;
    notifyUnread = count;
    setDockBadge(count);

    if (count > 0 && payload?.dataUrl) {
      try {
        notifyBadgeImage = nativeImage.createFromDataURL(payload.dataUrl);
      } catch {
        notifyBadgeImage = null;
      }
      applyTrayIcon();
    } else {
      notifyBadgeImage = null;
      stopTrayFlash();
      applyTrayIcon();
    }
  });

  ipcMain.on('notify:tray-list', (_event, payload) => {
    const items = Array.isArray(payload?.items) ? payload.items : [];
    // 空列表且未 force：视为渲染进程尚未同步刚推送的新消息，保留现有冒泡避免一闪而过。
    if (!items.length && !payload.force) return;
    notifyItems = items;
    if (payload?.force && notifyItems.length === 0) {
      handledNotifyIds = new Set();
      closeNotifyBubble();
    } else {
      refreshNotifyBubble();
    }
  });

  ipcMain.on('notify:clear-flash', stopTrayFlash);

  ipcMain.on('notify:page-status', (_event, status) => {
    isOnNotifyPage = !!status;
    if (status) stopTrayFlash();
  });

  ipcMain.on('notify:bubble-close', closeNotifyBubble);

  ipcMain.on('notify:bubble-jump', (_event, id) => {
    const item = notifyItems.find((entry) => String(entry.id) === String(id));
    openNotifyPage({
      path: item?.jumpTarget || '',
      notificationId: id,
      orderId: item?.orderId || '',
      subOrderId: item?.subOrderId || '',
      orderNo: item?.orderNo || item?.merchantOrderNo || '',
    });
  });
}

/**
 * macOS：从 DMG 挂载卷或下载目录直接启动时，登录项会指向临时路径，
 * 自动更新也可能写到只读卷。这里只做检测并跳过登录项注册，提示等主窗口就绪后再弹。
 */
function checkMacInstallLocation() {
  if (process.platform !== 'darwin' || !app.isPackaged) return false;
  try {
    if (app.isInApplicationsFolder()) return false;
  } catch (error) {
    console.warn('[startup] 检测应用安装位置失败:', error.message);
    return false;
  }

  isRunningOutsideApplications = true;
  return true;
}

/** 复用项目统一的对话框封装，保证与主窗口的模态关系、按钮与文案风格一致。 */
async function promptMacInstallLocation() {
  try {
    const response = await showQuitDialog({
      type: 'info',
      title: '建议移到「应用程序」文件夹',
      message: '充值中心当前未安装到「应用程序」文件夹',
      detail: '从安装包或下载目录直接运行时，开机自启与自动更新可能无法正常工作。建议移到「应用程序」文件夹后重新打开。',
      buttons: ['移到应用程序文件夹', '稍后处理'],
      defaultId: 0,
      cancelId: 1,
    });
    if (response.response !== 0) return;
    app.moveToApplicationsFolder();
  } catch (error) {
    console.warn('[startup] 安装位置提示或移动失败:', error.message);
  }
}

/**
 * macOS 顶部菜单栏：补齐系统惯例的「应用菜单 / 编辑菜单 / 窗口菜单」。
 * Windows 不设置，保持原有的无菜单条（Alt 也不唤出）行为。
 */
function setupMacApplicationMenu() {
  if (process.platform !== 'darwin') return;
  const template = [
    {
      label: '充值中心',
      submenu: [
        { role: 'about', label: '关于充值中心' },
        { type: 'separator' },
        { role: 'hide', label: '隐藏充值中心' },
        { role: 'hideOthers', label: '隐藏其他' },
        { role: 'unhide', label: '全部显示' },
        { type: 'separator' },
        {
          label: '退出充值中心',
          accelerator: 'Command+Q',
          // 走与托盘退出相同的流程，保证 Cmd+Q 也会先检查/安装更新。
          click: () => requestQuitWithUpdateCheck(),
        },
      ],
    },
    {
      label: '文件',
      submenu: [{ role: 'close', label: '关闭窗口' }],
    },
    { role: 'editMenu' },
    { role: 'windowMenu' },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function setupIpc() {
  ipcMain.on('window:minimize', (event) => {
    if (isMainWindowSender(event)) mainWindow.minimize();
  });
  ipcMain.on('window:toggle-maximize', (event) => {
    if (!isMainWindowSender(event)) return;
    if (mainWindow.isMaximized()) mainWindow.unmaximize();
    else mainWindow.maximize();
  });
  ipcMain.on('window:close', (event) => {
    if (isMainWindowSender(event)) mainWindow.close();
  });
  ipcMain.on('app:report-env', (_event, info) => {
    console.log('[ENV] 当前环境:', info.env, `(${info.name})`);
    console.log('[ENV] 版本:', info.version);
    console.log('[ENV] API 地址:', info.baseURL);
    console.log('[ENV] 工具 API 地址:', info.toolsBaseURL);
  });
  ipcMain.handle('app:open-logs-dir', async () => {
    const directory = path.join(app.getPath('userData'), 'logs');
    await fs.promises.mkdir(directory, { recursive: true });
    const error = await shell.openPath(directory);
    return { ok: !error, dir: directory, error };
  });
  ipcMain.handle('app:open-userdata', async () => {
    const error = await shell.openPath(app.getPath('userData'));
    return { ok: !error, dir: app.getPath('userData'), error };
  });
  ipcMain.handle('app:clear-cache', async () => {
    if (!mainWindow || mainWindow.isDestroyed()) return { ok: false };
    await mainWindow.webContents.session.clearCache();
    return { ok: true };
  });

  // 登录「记住密码」：用系统级凭据加密（Windows DPAPI / macOS Keychain）保存密码。
  // 渲染进程只拿到密文，解密也只能在本机当前用户下完成。
  ipcMain.handle('secure:encrypt', (_event, text) => {
    try {
      if (!safeStorage.isEncryptionAvailable()) return { ok: false, error: 'encryption-unavailable' };
      return { ok: true, data: safeStorage.encryptString(String(text)).toString('base64') };
    } catch (error) {
      return { ok: false, error: String(error?.message || error) };
    }
  });
  ipcMain.handle('secure:decrypt', (_event, cipher) => {
    try {
      if (!safeStorage.isEncryptionAvailable()) return { ok: false, error: 'encryption-unavailable' };
      return { ok: true, data: safeStorage.decryptString(Buffer.from(String(cipher), 'base64')) };
    } catch (error) {
      return { ok: false, error: String(error?.message || error) };
    }
  });

  setupNotifyIpc();
  setupSettingsIpc();
  setupAuthorizationBrowserIpc();
}

// macOS 菜单栏图标固定 16pt（@2x 为 32px）。素材 logo-template.png 是 96×96，
// Electron 会按图片原始像素绘制，结果在菜单栏里显示得明显比旁边的图标大一圈，
// 所以这里统一缩到 16pt 再交给 Tray。
const MAC_TRAY_SIZE = 16;

/** macOS 菜单栏图标统一缩放到 16pt；其它平台原样返回。 */
function normalizeTrayImage(image) {
  if (!image || image.isEmpty()) return image;
  if (process.platform !== 'darwin') return image;
  const { width } = image.getSize();
  if (width <= MAC_TRAY_SIZE) return image;
  const resized = image.resize({ width: MAC_TRAY_SIZE, height: MAC_TRAY_SIZE, quality: 'best' });
  resized.setTemplateImage(true);
  return resized;
}

function createTray() {
  // Windows 用 32px 彩色图（16px 源图放到托盘尺寸边缘会发虚）；
  // macOS 菜单栏用单色模板图，由系统按深浅色自动反色，深色菜单栏才看得清。
  const isMac = process.platform === 'darwin';
  const iconPath = path.join(
    __dirname,
    'src',
    'assets',
    'images',
    isMac ? 'logo-template.png' : 'logo32.png'
  );
  trayNormalIcon = nativeImage.createFromPath(iconPath);
  if (isMac) {
    trayNormalIcon = normalizeTrayImage(trayNormalIcon);
    trayNormalIcon.setTemplateImage(true);
  }
  tray = new Tray(trayNormalIcon);
  tray.setToolTip('充值中心');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: '显示主界面', click: showMainWindow },
    { label: '消息通知', click: () => openNotifyPage() },
    { label: '隐藏主界面', click: () => mainWindow?.hide() },
    { type: 'separator' },
    {
      label: '退出',
      click: () => requestQuitWithUpdateCheck(),
    },
  ]));
  tray.on('click', () => {
    if (flashTimer) openNotifyPage();
    else showMainWindow();
  });
  tray.on('double-click', showMainWindow);
}

const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
} else {
  app.on('second-instance', showMainWindow);

  app.whenReady().then(async () => {
    markLaunch('ready');
    // 主窗口接口请求走默认会话，先固定 UA 再开始任何请求
    applyUnifiedUserAgent(session.defaultSession);
    // 先同步检测，标志位要赶在 initSettings() 注册登录项之前生效。
    const needsInstallPrompt = checkMacInstallLocation();
    if (!DEV_SERVER_URL) {
      const { startLocalServer } = require('./localServer');
      const local = await startLocalServer({
        root: path.join(__dirname, 'dist'),
        apiTarget: require('./api-target.cjs'),
      });
      localServer = local.server;
      localServerUrl = local.url;
    }

    initSettings();
    setupAutoUpdater();
    scheduleAutoCheck();
    setupIpc();
    setupMacApplicationMenu();
    createWindow();
    createTray();
    markLaunch('tray');

    // 主窗口已就绪后按项目统一的对话框封装提示，避免出现无父窗口的孤立弹框。
    if (needsInstallPrompt) void promptMacInstallLocation();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
      else showMainWindow();
    });
  }).catch((error) => {
    console.error('[startup] 应用启动失败:', error);
    app.quit();
  });
}

app.on('before-quit', () => {
  app.isQuitting = true;
});

app.on('will-quit', () => {
  clearTimeout(saveWindowTimer);
  stopTrayFlash();
  closeNotifyBubble();
  if (localServer) localServer.close();
  // 退出前把各授权分区的 Cookie 落盘，避免刚登录完就退出导致登录态丢失
  for (const host of authorizationWindowHosts.values()) {
    try {
      session.fromPartition(host.partition || getAuthorizationPartition(host.provider, host.tenantId, host.targetId))
        .cookies.flushStore()
        .catch(() => {});
    } catch (_) {}
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin' && !tray) app.quit();
});

app.on('render-process-gone', (_event, webContents, details) => {
  console.error('[render-process-gone]', details);
  if (mainWindow && webContents === mainWindow.webContents && !mainWindow.isDestroyed()) {
    mainWindow.reload();
  }
});

process.on('uncaughtException', (error) => {
  console.error('[uncaughtException]', error);
});
process.on('unhandledRejection', (reason) => {
  console.error('[unhandledRejection]', reason);
});
