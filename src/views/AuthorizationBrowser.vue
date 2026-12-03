<template>
  <div class="browser-page">
    <header class="browser-toolbar">
      <div class="toolbar-navigation">
        <button type="button" class="toolbar-button" :disabled="!canGoBack" title="后退" @click="goBack">
          <el-icon><ArrowLeft /></el-icon>
        </button>
        <button type="button" class="toolbar-button" :disabled="!canGoForward" title="前进" @click="goForward">
          <el-icon><ArrowRight /></el-icon>
        </button>
        <button type="button" class="toolbar-button" title="刷新页面" @click="reloadPage">
          <el-icon :class="{ spinning: loading }"><Refresh /></el-icon>
        </button>
      </div>
      <div class="browser-context">
        <strong>{{ companyName || (provider === 'product' ? '商品人工登录' : '淘宝人工登录') }}</strong>
        <span>{{ autoStatus || (loading ? '页面加载中' : '人工登录窗口') }}</span>
      </div>
      <div class="browser-url" :title="currentUrl">{{ currentUrl || targetUrl }}</div>
      <label class="poll-box" title="按间隔自动重新读取 Cookie，不会刷新淘宝页面">
        <span>定时</span>
        <el-input-number
          v-model="pollMinutes"
          :min="0"
          :max="1440"
          :step="1"
          size="small"
          controls-position="right"
          @change="savePollSetting"
        />
        <span>分</span>
      </label>
      <el-button size="small" :loading="refreshing" plain @click="refreshAndExtract">
        刷新提取
      </el-button>
      <el-button size="small" :loading="extracting" type="primary" @click="extractCredentials">
        {{ provider === 'product' ? '读取商品凭证' : '读取登录凭证' }}
      </el-button>
      <el-button size="small" plain :disabled="!credential" @click="credentialDrawerOpen = !credentialDrawerOpen">
        查看 Cookie ({{ credential?.cookieCount || 0 }})
      </el-button>
      <el-button size="small" @click="hideWindow">隐藏到后台</el-button>
    </header>

    <div v-if="errorMessage" class="browser-error">
      {{ errorMessage }}
      <el-button size="small" @click="reloadPage">重试</el-button>
    </div>

    <main class="browser-workspace">
      <webview
        v-if="targetUrl"
        ref="webviewRef"
        class="login-webview"
        :src="targetUrl"
        :partition="taobaoPartition"
        allowpopups
      />
      <aside v-if="credentialDrawerOpen && credential" class="credential-drawer">
        <div class="credential-head">
          <strong>{{ provider === 'product' ? `商品「${companyName}」Cookie（登录状态未验证）` : '已读取登录凭证' }}（{{ credential.cookieCount }} 条）</strong>
          <button type="button" class="credential-close" @click="credentialDrawerOpen = false">×</button>
        </div>
        <div class="credential-actions">
          <el-button size="small" :disabled="!credential.cookieHeader" @click="copyText(credential.cookieHeader, '全部凭证')">
            复制全部 Cookie
          </el-button>
          <el-button
            v-if="provider === 'taobao'"
            size="small"
            type="primary"
            :loading="uploading"
            @click="uploadAndSyncCredentials"
          >
            上传并同步设备
          </el-button>
        </div>
        <div class="credential-table-wrap">
          <table class="credential-table">
            <thead><tr><th>Key</th><th>Value</th><th>操作</th></tr></thead>
            <tbody>
              <tr v-for="item in credential.cookies" :key="`${item.domain}|${item.path}|${item.name}`">
                <td :title="`${item.name} (${item.domain}${item.path})`">{{ item.name }}</td>
                <td :title="item.value">{{ item.value }}</td>
                <td><el-button size="small" text @click="copyText(item.value, item.name)">复制</el-button></td>
              </tr>
            </tbody>
          </table>
        </div>
      </aside>
    </main>

    <footer class="browser-footer">
      <span class="secure-mark"><el-icon><Lock /></el-icon> 独立登录窗口</span>
      <span>{{ provider === 'product'
        ? `商品「${companyName}」｜登录地址：${targetUrl}｜凭证仅属于此商品，可查看或复制`
        : '登录后可直接查看、复制凭证；上传并同步到绑定设备为独立操作'
      }}</span>
    </footer>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { ElMessage } from 'element-plus'
import { ArrowLeft, ArrowRight, Lock, Refresh } from '@element-plus/icons-vue'
import { taobaoAuthorizationSync, taobaoAuthorizationUpload } from '@/api/api.js'

const route = useRoute()
const webviewRef = ref(null)
const loading = ref(true)
const currentUrl = ref('')
const errorMessage = ref('')
const canGoBack = ref(false)
const canGoForward = ref(false)
const extracting = ref(false)
const uploading = ref(false)
const credential = ref(null)
const credentialDrawerOpen = ref(false)
const refreshing = ref(false)
const pollMinutes = ref(0)
const autoStatus = ref('等待人工登录')
const autoExtractEnabled = ref(true)
const provider = computed(() => String(route.query.provider || 'taobao'))
const companyName = computed(() => String(route.query.target || route.query.company || ''))
const companyId = computed(() => String(route.query.companyId || ''))
const targetId = computed(() => String(route.query.targetId || route.query.companyId || ''))
const tenantId = computed(() => String(route.query.tenantId || ''))
const allowedHosts = computed(() => {
  try {
    const parsed = JSON.parse(String(route.query.allowedHosts || '[]'))
    return Array.isArray(parsed) ? parsed.map(String) : []
  } catch {
    return []
  }
})
const taobaoPartition = computed(() => {
  const tenant = tenantId.value.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128)
  const target = targetId.value.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128)
  return `persist:taobao-auth:${provider.value}:${tenant}:${target}`
})
const targetUrl = computed(() => {
  return normalizeTaobaoUrl(route.query.url)
})

function normalizeTaobaoUrl(value) {
  try {
    const url = new URL(String(value || ''))
    const domains = provider.value === 'taobao'
      ? ['taobao.com', 'tmall.com', 'alipay.com']
      : allowedHosts.value
    const allowed = domains.length
      ? domains.some(domain => url.hostname === domain || url.hostname.endsWith(`.${domain}`))
      : Boolean(url.hostname)
    return url.protocol === 'https:' && allowed ? url.href : ''
  } catch {
    return ''
  }
}

function saveLocalCredentialSummary(result) {
  const key = `authorization_profile:${provider.value}:${tenantId.value}:${targetId.value}`
  localStorage.setItem(key, JSON.stringify({
    cookieCount: result.cookieCount,
    fingerprint: result.fingerprint,
    extractedAt: result.extractedAt,
    currentUrl: result.currentUrl,
    syncStatus: 'local',
  }))
}

let removeNavigationListener = null
let removeWebviewListeners = null
let autoExtractTimer = null
let autoExtractAttempts = 0
let autoExtracted = false
let pollTimer = null

function syncNavigationState(url) {
  if (url) currentUrl.value = url
  const webview = webviewRef.value
  if (webview) {
    canGoBack.value = webview.canGoBack()
    canGoForward.value = webview.canGoForward()
  }
  if (url) scheduleAutoExtract(url)
}

function isLoggedInTaobaoUrl(url) {
  try {
    const parsed = new URL(url)
    const host = parsed.hostname.toLowerCase()
    const allowed = provider.value === 'taobao'
      ? ['taobao.com', 'tmall.com', 'alipay.com'].some(
          domain => host === domain || host.endsWith(`.${domain}`)
        )
      : allowedHosts.value.length
        ? allowedHosts.value.some(domain => host === domain || host.endsWith(`.${domain}`))
        : true
    const loginHost = /(login|passport|auth|oauth)/i.test(host)
    const loginPath = /(login|passport|auth|oauth)/i.test(parsed.pathname)
    return allowed && !loginHost && !loginPath
  } catch {
    return false
  }
}

function stopAutoExtract() {
  if (autoExtractTimer) clearTimeout(autoExtractTimer)
  autoExtractTimer = null
}

function pollStorageKey() {
  return `authorization_poll_minutes:${provider.value}:${tenantId.value}:${targetId.value}`
}

function savePollSetting() {
  const minutes = Math.max(0, Math.min(1440, Number(pollMinutes.value) || 0))
  pollMinutes.value = minutes
  localStorage.setItem(pollStorageKey(), String(minutes))
  if (pollTimer) {
    clearInterval(pollTimer)
    pollTimer = null
  }
  if (minutes > 0) {
    pollTimer = setInterval(() => {
      refreshAndExtract(true)
    }, minutes * 60 * 1000)
    autoStatus.value = `每 ${minutes} 分钟自动读取 Cookie`
  } else {
    autoStatus.value = '定时刷新已关闭'
  }
}

function loadPollSetting() {
  const routePoll = Number(route.query.poll || 0)
  const stored = routePoll > 0
    ? routePoll
    : Number(localStorage.getItem(pollStorageKey()) || 0)
  pollMinutes.value = Number.isFinite(stored) ? Math.max(0, Math.min(1440, stored)) : 0
  if (pollMinutes.value > 0) savePollSetting()
}

function scheduleAutoExtract(url) {
  if (!['taobao', 'product'].includes(provider.value) || !autoExtractEnabled.value || autoExtracted) return
  if (!isLoggedInTaobaoUrl(url)) {
    autoStatus.value = '等待扫码登录'
    return
  }
  stopAutoExtract()
  autoStatus.value = '检测到登录状态，正在读取凭证'
  autoExtractTimer = setTimeout(() => attemptAutoExtract(), 1200)
}

async function attemptAutoExtract() {
  if (autoExtracted || ++autoExtractAttempts > 30) {
    if (!autoExtracted) autoStatus.value = '未检测到登录凭证，可手动读取'
    return
  }
  try {
    await extractCredentials(true)
  } catch {
    autoExtractTimer = setTimeout(() => attemptAutoExtract(), 1500)
  }
}

function goBack() {
  if (canGoBack.value) webviewRef.value?.goBack()
}

function goForward() {
  if (canGoForward.value) webviewRef.value?.goForward()
}

function reloadPage() {
  errorMessage.value = ''
  webviewRef.value?.reload()
}

async function refreshAndExtract(silent = false) {
  if (!webviewRef.value || !window.authorizationBrowser?.extractCredentials) return
  refreshing.value = true
  try {
    await extractCredentials(true, !silent)
    if (!silent) ElMessage.success('Cookie 已重新读取')
  } catch (error) {
    if (!silent) ElMessage.error(error?.message || '刷新并读取 Cookie 失败')
  } finally {
    refreshing.value = false
  }
}

async function hideWindow() {
  try {
    await window.authorizationBrowser?.hideWindow()
  } catch (error) {
    ElMessage.error(error?.message || '隐藏窗口失败')
  }
}

function navigateTo(url) {
  const safeUrl = normalizeTaobaoUrl(url)
  if (!safeUrl) {
    errorMessage.value = provider.value === 'product'
      ? '商品登录链接不属于当前平台，请返回商品授权重新设置'
      : '淘宝登录链接无效，请返回授权管理重新设置'
    return
  }
  errorMessage.value = ''
  webviewRef.value?.loadURL(safeUrl).catch(error => {
    console.error('跳转淘宝登录链接失败:', error)
    errorMessage.value = '打开淘宝登录链接失败，请重试'
  })
}

async function copyText(text, label) {
  if (!text) return
  try {
    await navigator.clipboard.writeText(text)
    ElMessage.success(`已复制${label}`)
  } catch {
    ElMessage.error('复制失败，请检查剪贴板权限')
  }
}

async function extractCredentials(silent = false, reveal = true) {
  silent = silent === true
  if (!window.authorizationBrowser?.extractCredentials) {
    if (!silent) ElMessage.warning('当前环境不支持读取登录凭证，请使用桌面端')
    throw new Error('当前环境不支持读取登录凭证')
    return
  }
  extracting.value = true
  try {
    const result = await window.authorizationBrowser.extractCredentials({
      tenantId: tenantId.value,
      currentUrl: currentUrl.value || targetUrl.value,
    })
    credential.value = result
    if (reveal) credentialDrawerOpen.value = true
    saveLocalCredentialSummary(result)
    autoExtracted = true
    autoStatus.value = provider.value === 'product'
      ? 'Cookie 已读取，登录状态未验证'
      : '登录凭证已自动读取'
    stopAutoExtract()
    if (!silent) {
      const message = provider.value === 'product'
        ? `检测到 ${result.cookieCount} 条商品 Cookie；登录状态未验证，可查看和复制`
        : `已读取 ${result.cookieCount} 条登录凭证，可查看和复制`
      if (provider.value === 'product') ElMessage.info(message)
      else ElMessage.success(message)
    }
    return result
  } catch (error) {
    console.error('读取淘宝登录凭证失败:', error)
    const message = String(error?.message || '')
    if (!silent && message.includes('No handler registered')) {
      ElMessage.error('桌面主进程仍是旧版本，请完全退出充值中心（包括托盘进程）后重新启动，再打开本窗口')
    } else if (!silent) {
      ElMessage.error(message || '读取登录凭证失败')
    }
    throw error
  } finally {
    extracting.value = false
  }
}

async function uploadAndSyncCredentials() {
  if (!credential.value) {
    ElMessage.warning('请先读取登录凭证')
    return
  }
  uploading.value = true
  try {
    const result = credential.value
    await taobaoAuthorizationUpload({
      tenantId: tenantId.value,
      companyId: companyId.value,
      platform: 'taobao',
      loginUrl: targetUrl.value,
      currentUrl: result.currentUrl,
      cookieHeader: result.cookieHeader,
      cookies: result.cookies,
      cookieCount: result.cookieCount,
      fingerprint: result.fingerprint,
      extractedAt: result.extractedAt,
    })
    const syncResult = await taobaoAuthorizationSync({
      tenantId: tenantId.value,
      companyId: companyId.value,
    })
    const key = `authorization_profile:taobao:${tenantId.value}:${targetId.value}`
    localStorage.setItem(key, JSON.stringify({
      cookieCount: result.cookieCount,
      fingerprint: result.fingerprint,
      extractedAt: result.extractedAt,
      currentUrl: result.currentUrl,
      syncStatus: 'synced',
      syncedAt: new Date().toISOString(),
    }))
    ElMessage.success(syncResult?.message || '登录凭证已保存，并已同步到公司绑定设备')
  } catch (error) {
    console.error('上传并同步淘宝登录凭证失败:', error)
    ElMessage.error(error?.message || '上传并同步登录凭证失败')
  } finally {
    uploading.value = false
  }
}

async function closeWindow() {
  try {
    await window.authorizationBrowser?.hideWindow()
  } catch (error) {
    console.error('关闭淘宝登录窗口失败:', error)
    ElMessage.error(error?.message || '关闭窗口失败')
  }
}

onMounted(() => {
  loadPollSetting()
  if (!targetUrl.value) {
    errorMessage.value = provider.value === 'product'
      ? '商品登录地址无效，请返回商品授权重新设置'
      : '淘宝登录链接无效，请返回授权管理重新设置'
    loading.value = false
    return
  }

  const webview = webviewRef.value
  if (!webview) {
    errorMessage.value = '当前环境不支持独立登录窗口，请使用桌面端'
    loading.value = false
    return
  }
  const onStart = () => {
    loading.value = true
  }
  const onStop = () => {
    loading.value = false
    try {
      syncNavigationState(webview.getURL())
    } catch (error) {
      console.warn('读取淘宝页面地址失败:', error)
    }
  }
  const onNavigate = event => syncNavigationState(event.url)
  const onFailLoad = event => {
    // 淘宝资源偶发 404 不影响登录会话；这里不再把资源错误转成页面弹窗。
    void event
  }

  webview.addEventListener('did-start-loading', onStart)
  webview.addEventListener('did-stop-loading', onStop)
  webview.addEventListener('did-navigate', onNavigate)
  webview.addEventListener('did-navigate-in-page', onNavigate)
  webview.addEventListener('did-fail-load', onFailLoad)

  if (window.authorizationBrowser?.onNavigationCommand) {
    removeNavigationListener = window.authorizationBrowser.onNavigationCommand((command, payload) => {
      if (command === 'authorization-browser:back') goBack()
      if (command === 'authorization-browser:forward') goForward()
      if (command === 'authorization-browser:reload') reloadPage()
      if (command === 'authorization-browser:navigate') navigateTo(payload)
      if (command === 'authorization-browser:poll') {
        pollMinutes.value = Math.max(0, Math.min(1440, Number(payload) || 0))
        savePollSetting()
      }
      if (command === 'authorization-browser:refresh') refreshAndExtract(true)
      if (command === 'authorization-browser:cookie') {
        if (credential.value) {
          credentialDrawerOpen.value = true
        } else {
          extractCredentials(false).catch(() => {})
        }
      }
    })
  }

  removeWebviewListeners = () => {
    webview.removeEventListener('did-start-loading', onStart)
    webview.removeEventListener('did-stop-loading', onStop)
    webview.removeEventListener('did-navigate', onNavigate)
    webview.removeEventListener('did-navigate-in-page', onNavigate)
    webview.removeEventListener('did-fail-load', onFailLoad)
  }
})

onBeforeUnmount(() => {
  stopAutoExtract()
  if (pollTimer) clearInterval(pollTimer)
  if (removeWebviewListeners) removeWebviewListeners()
  if (removeNavigationListener) removeNavigationListener()
})
</script>

<style scoped>
.browser-page {
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100vh;
  min-height: 0;
  color: var(--app-text-primary);
  background: var(--app-bg);
}

.browser-toolbar {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 58px;
  padding: 8px 14px;
  border-bottom: 1px solid var(--app-border);
  background: var(--app-bg-elevated);
}

.toolbar-navigation {
  display: flex;
  gap: 6px;
}

.poll-box {
  display: flex;
  align-items: center;
  gap: 6px;
  color: var(--app-text-secondary);
  font-size: 11px;
  white-space: nowrap;
}

.poll-box .el-input-number {
  width: 82px;
}

.toolbar-button {
  display: grid;
  width: 34px;
  height: 34px;
  place-items: center;
  border: 1px solid var(--app-border);
  border-radius: 9px;
  color: var(--app-text-primary);
  background: var(--app-bg);
  cursor: pointer;
}

.toolbar-button:hover:not(:disabled) {
  border-color: var(--app-accent-border);
  color: var(--app-accent-strong);
}

.toolbar-button:disabled {
  opacity: .45;
  cursor: not-allowed;
}

.browser-context {
  display: flex;
  flex-direction: column;
  flex: 0 0 auto;
  min-width: 100px;
  gap: 3px;
}

.browser-context strong {
  overflow: hidden;
  max-width: 180px;
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.browser-context span,
.browser-footer {
  color: var(--app-text-secondary);
  font-size: 10px;
}

.browser-url {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  padding: 9px 12px;
  border: 1px solid var(--app-border);
  border-radius: 9px;
  color: var(--app-text-secondary);
  background: var(--app-bg);
  font-size: 11px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.login-webview {
  flex: 1;
  width: 100%;
  min-height: 0;
  background: #fff;
}

.browser-workspace {
  display: flex;
  flex: 1;
  min-height: 0;
}

.credential-drawer {
  width: 410px;
  min-width: 340px;
  overflow: hidden;
  border-left: 1px solid var(--app-border);
  background: var(--app-bg-elevated);
}

.credential-head,
.credential-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 12px;
  border-bottom: 1px solid var(--app-border);
  font-size: 12px;
}

.credential-actions {
  justify-content: flex-start;
  gap: 8px;
}

.credential-close {
  border: 0;
  color: var(--app-text-secondary);
  background: transparent;
  font-size: 20px;
  cursor: pointer;
}

.credential-table-wrap {
  height: calc(100% - 86px);
  overflow: auto;
}

.credential-table {
  width: 100%;
  border-collapse: collapse;
  table-layout: fixed;
  font-size: 11px;
}

.credential-table th,
.credential-table td {
  overflow: hidden;
  padding: 8px;
  border-bottom: 1px solid var(--app-border);
  text-align: left;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.credential-table th:nth-child(1),
.credential-table td:nth-child(1) { width: 30%; }
.credential-table th:nth-child(2),
.credential-table td:nth-child(2) { width: 52%; }
.credential-table th:nth-child(3),
.credential-table td:nth-child(3) { width: 18%; text-align: center; }

.browser-footer {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  padding: 8px 14px;
  border-top: 1px solid var(--app-border);
  background: var(--app-bg-elevated);
}

.secure-mark {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: var(--app-text-secondary);
  white-space: nowrap;
}

.secure-mark .el-icon {
  color: var(--app-accent);
}

.browser-error {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12px;
  padding: 14px;
  color: var(--el-color-danger);
  font-size: 12px;
}

.spinning {
  animation: spin 1s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

@media (max-width: 640px) {
  .browser-toolbar {
    flex-wrap: wrap;
  }

  .browser-url {
    order: 2;
    flex-basis: 100%;
  }

  .browser-footer {
    flex-direction: column;
    gap: 4px;
  }
}
</style>
