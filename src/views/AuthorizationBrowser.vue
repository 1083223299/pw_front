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
      <el-button size="small" :loading="refreshing" plain @click="refreshAndExtract(false)">
        刷新提取
      </el-button>
      <el-button size="small" :loading="extracting" type="primary" @click="extractCredentials(false, true)">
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
        <!-- 未登录时主进程会清掉残留 Cookie，这里的明细只是清理前的快照 -->
        <p v-if="credential.cookiesCleared > 0" class="credential-cleared">
          检测到登录态已失效，已清除 {{ credential.cookiesCleared }} 条历史残留 Cookie（下方为清理前快照），请重新登录
        </p>
        <div class="credential-actions">
          <el-button size="small" :disabled="!credential.cookieHeader" @click="copyText(credential.cookieHeader, '全部凭证')">
            复制全部 Cookie
          </el-button>
          <el-button
            v-if="provider === 'taobao'"
            size="small"
            type="primary"
            :loading="uploading"
            @click="uploadTaobaoCk"
          >
            上传淘宝 CK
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
        : '登录后可直接查看、复制凭证；上传淘宝 CK 后由服务端在下单时读取并校验有效性'
      }}</span>
    </footer>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { ElMessage } from 'element-plus'
import { ArrowLeft, ArrowRight, Lock, Refresh } from '@element-plus/icons-vue'
import { taobaoAuthorizationUpload } from '@/api/api.js'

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
    const domains = provider.value === 'taobao' ? [] : allowedHosts.value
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
  // 只有接口与页面双重确认失效才记成 logged_out；
  // 单纯接口探测失败（可能被风控误判）不算退出，避免列表误显示「本地已退出登录」
  const loggedOut = provider.value === 'taobao' &&
    result?.loginAlive === false &&
    result?.pageLoginAlive === false
  localStorage.setItem(key, JSON.stringify({
    cookieCount: result.cookieCount,
    fingerprint: result.fingerprint,
    extractedAt: result.extractedAt,
    currentUrl: result.currentUrl,
    syncStatus: loggedOut ? 'logged_out' : 'local',
  }))
}

let removeNavigationListener = null
let removeWebviewListeners = null
let autoExtractTimer = null
let autoExtractAttempts = 0
// 登录后自动重试计数：判定未登录时允许补读几次，避免登录刚完成就读不到
let autoLoginRetries = 0
// 是否刚从登录页跳回淘宝页面：用于延长首次读取的等待时间，让 Cookie 先落盘
let loginJustCompleted = false
let autoExtracted = false
let pollTimer = null
let extractPromise = null
// 读取凭证成功后自动上报 CK；460 重试内部再次读取时临时关闭，避免「上报→重读→再上报」递归
let suppressAutoUpload = false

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
      refreshAndExtract(true).catch(error => {
        console.warn('定时读取或上报 Cookie 失败:', error)
        autoStatus.value = error?.message || '定时读取或上报 Cookie 失败'
      })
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
  if (!['taobao', 'product'].includes(provider.value) || !autoExtractEnabled.value) return
  if (!isLoggedInTaobaoUrl(url)) {
    stopAutoExtract()
    // 停在登录页时标记一下：下一次跳回淘宝页面就是刚登录完，读取要多等一会儿
    if (!loginJustCompleted) {
      autoExtracted = false
      autoExtractAttempts = 0
      autoLoginRetries = 0
    }
    loginJustCompleted = true
    autoStatus.value = '等待扫码登录'
    return
  }
  if (autoExtracted) return
  stopAutoExtract()
  autoStatus.value = loginJustCompleted ? '登录完成，正在自动读取并上报 CK' : '检测到登录状态，正在读取凭证'
  // 刚登录完要丢掉旧的登录态缓存，否则读取时会沿用「未登录」结论而不上报
  invalidateLoginStateCache()
  autoExtractTimer = setTimeout(() => attemptAutoExtract(), loginJustCompleted ? 2000 : 1200)
}

// 清掉主进程里缓存的淘宝登录态，强制下一次读取重新探测
async function invalidateLoginStateCache() {
  try {
    await window.authorizationBrowser?.invalidateLoginState?.()
  } catch (error) {
    console.warn('清除登录态缓存失败:', error)
  }
}

async function attemptAutoExtract() {
  if (autoExtracted || ++autoExtractAttempts > 30) {
    if (!autoExtracted) autoStatus.value = '未检测到登录凭证，可手动读取'
    return
  }
  try {
    const result = await extractCredentials(true)
    // 自动读取时若仍判定未登录，多半是登录刚完成、Cookie 或登录态尚未稳定：
    // 清掉登录态缓存后短延迟重试，最多 5 次，保证登录成功后一定能补上读取与上报
    const needRetry = provider.value === 'taobao' && !autoExtracted && result
    if (needRetry && autoLoginRetries < 5) {
      autoLoginRetries += 1
      autoStatus.value = isTaobaoLoginConfirmed(result)
        ? 'CK 上报未完成，即将自动重试'
        : '等待淘宝登录态生效，即将自动重新读取'
      invalidateLoginStateCache()
      autoExtractTimer = setTimeout(() => attemptAutoExtract(), 2000)
      return
    }
    if (needRetry) autoStatus.value = '自动读取或上报未完成，请手动刷新提取'
  } catch {
    if (autoExtractAttempts < 30) autoExtractTimer = setTimeout(() => attemptAutoExtract(), 1500)
    else autoStatus.value = '自动读取失败，请手动刷新提取'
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
  // 按钮点击会传 event，这里统一归一化，避免被当成静默调用
  silent = silent === true
  if (!webviewRef.value || !window.authorizationBrowser?.extractCredentials) {
    throw new Error('授权窗口尚未准备好，请稍后重试')
  }
  refreshing.value = true
  try {
    const result = await extractCredentials(true, !silent)
    if (provider.value === 'taobao' && !result.ckUploaded) {
      throw new Error(isTaobaoLoginConfirmed(result)
        ? 'Cookie 已读取，但 CK 上报未完成，请检查网络或重试'
        : 'Cookie 已读取，但淘宝登录状态未确认，请先完成登录')
    }
    if (!silent) ElMessage.success(result?.ckUploaded ? 'Cookie 已重新读取并上报 CK' : 'Cookie 已重新读取')
    return result
  } catch (error) {
    if (!silent) ElMessage.error(error?.message || '刷新并读取 Cookie 失败')
    if (silent) throw error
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
    // 淘宝页面重定向会中断上一次导航，报 ERR_ABORTED（-3）属于正常现象，不当成打开失败
    const code = Number(error?.errno ?? error?.code ?? 0)
    const message = String(error?.message || '')
    if (code === -3 || message.includes('ERR_ABORTED')) return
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

function extractCredentials(silent = false, reveal = true) {
  if (extractPromise) return extractPromise
  extractPromise = extractCredentialsImpl(silent, reveal).finally(() => {
    extractPromise = null
  })
  return extractPromise
}

async function extractCredentialsImpl(silent = false, reveal = true) {
  silent = silent === true
  if (!window.authorizationBrowser?.extractCredentials) {
    if (!silent) ElMessage.warning('当前环境不支持读取登录凭证，请使用桌面端')
    throw new Error('当前环境不支持读取登录凭证')
    return
  }
  extracting.value = true
  // 读取会顺带校验收登录态，过程中先给个进行中文案，避免顶部一直空白
  if (!silent && provider.value === 'taobao') autoStatus.value = '正在读取并校验登录状态'
  try {
    const result = await window.authorizationBrowser.extractCredentials({
      tenantId: tenantId.value,
      currentUrl: currentUrl.value || targetUrl.value,
    })
    credential.value = result
    // 补齐淘宝账号身份：主进程旧版只返回 Cookie 明细，这里自己从 Cookie 里兜底解析
    if (provider.value === 'taobao') {
      const identity = resolveTaobaoIdentity(result)
      result.taobaoUserId = identity.userId
      result.taobaoNick = identity.nick
      // Cookie 可能整包残留，必须再看当前页面是否已经退回登录页
      result.pageLoginAlive = await detectTaobaoPageLoginAlive()
      // 双重确认（接口判定未登录 + 页面确实停在登录页）才清 Cookie：
      // 只凭接口结论可能是风控误判，误删会让本来有效的登录真的掉线
      if (result.loginAlive === false && result.pageLoginAlive === false && window.authorizationBrowser?.clearTaobaoLogin) {
        try {
          const cleared = await window.authorizationBrowser.clearTaobaoLogin()
          result.cookiesCleared = Number(cleared?.cleared || 0)
        } catch (error) {
          console.warn('清除淘宝残留 Cookie 失败:', error)
        }
      }
    }
    if (reveal) credentialDrawerOpen.value = true
    saveLocalCredentialSummary(result)
    // 读取成功且确认已登录才自动上报：手动读取、刷新提取、定时自动读取、登录后自动读取走同一条链路
    const loggedIn = provider.value === 'product' || isTaobaoLoginConfirmed(result)
    autoStatus.value = provider.value === 'product'
      ? 'Cookie 已读取，登录状态未验证'
      : loggedIn
        ? '登录凭证已自动读取'
        : '登录凭证已读取，登录态待确认'
    // 判定未登录时不要结束自动读取：刚登录完 Cookie 落盘有延迟，保持可重试才能补上上报
    if (provider.value === 'product') {
      autoExtracted = true
      stopAutoExtract()
    }
    if (provider.value === 'taobao' && !loggedIn) {
      autoStatus.value = result.loginAlive === false
        ? '服务端校验：当前未登录淘宝'
        : result.pageLoginAlive === false
          ? '当前页面已退回淘宝登录页'
          : '未检测到有效淘宝登录'
    }
    if (!suppressAutoUpload && provider.value === 'taobao' && result?.taobaoUserId && loggedIn) {
      result.ckUploaded = await uploadTaobaoCk({ silent: true })
      if (result.ckUploaded) {
        autoExtracted = true
        loginJustCompleted = false
        stopAutoExtract()
      } else {
        autoStatus.value = 'Cookie 已读取，但 CK 上报未完成'
      }
    }
    if (!silent) {
      if (provider.value === 'product') {
        ElMessage.info(`检测到 ${result.cookieCount} 条商品 Cookie；登录状态未验证，可查看和复制`)
      } else if (result.ckUploaded) {
        ElMessage.success(`已读取 ${result.cookieCount} 条登录凭证，并已上报 CK`)
      } else if (result.loginAlive === false) {
        const cleared = Number(result.cookiesCleared || 0)
        autoStatus.value = cleared > 0 ? `已清除 ${cleared} 条失效 Cookie，请重新登录` : '服务端校验：当前未登录淘宝'
        ElMessage.warning(cleared > 0
          ? `服务端校验当前未登录淘宝，已清除 ${cleared} 条历史残留 Cookie，请重新登录后读取`
          : '服务端校验当前未登录淘宝，Cookie 未上报，请完成登录后重新读取')
      } else if (result.pageLoginAlive === false) {
        ElMessage.warning('当前页面已退回淘宝登录页，历史 Cookie 不会上报，请完成登录后重新读取')
      } else if (!loggedIn) {
        ElMessage.warning(`已读取 ${result.cookieCount} 条 Cookie，但当前未检测到有效淘宝登录，请登录后重新读取`)
      } else {
        ElMessage.warning(`已读取 ${result.cookieCount} 条登录凭证，但 CK 上报失败，请点击「刷新提取」重试`)
      }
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

// 从 Cookie 明细或完整 CK 文本里兜底取某个 Cookie 值：
// 兼容主进程未升级（旧版不返回 taobaoUserId / taobaoNick）的情况
function pickCookieValue(result, names) {
  const cookieList = Array.isArray(result?.cookies) ? result.cookies : []
  for (const name of names) {
    const hit = cookieList.find(
      item => String(item?.name || '').toLowerCase() === name && String(item?.value || '').trim()
    )
    if (hit) return String(hit.value).trim()
  }
  const header = String(result?.cookieHeader || '')
  for (const name of names) {
    const matched = header.match(new RegExp(`(?:^|;)\\s*${name}=([^;]*)`))
    if (matched && matched[1].trim()) {
      try {
        return decodeURIComponent(matched[1].trim())
      } catch {
        return matched[1].trim()
      }
    }
  }
  return ''
}

// 昵称可能是 URL 编码（%E5%BC%A0）或 JS 转义（\u5F20），统一解码后再展示
function decodeCookieText(value) {
  let text = String(value || '')
  if (text.includes('\\u')) {
    try {
      text = text.replace(/\\u([0-9a-fA-F]{4})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    } catch {
      // 转义替换失败时保留原值
    }
  }
  try {
    return decodeURIComponent(text)
  } catch {
    return text
  }
}

// 淘宝账号身份：优先用主进程解析好的字段，取不到再自己从 Cookie 里找
function resolveTaobaoIdentity(result) {
  const rawNick = String(result?.taobaoNick || '').trim() || pickCookieValue(result, ['tracknick', '_nk_'])
  return {
    userId: String(result?.taobaoUserId || '').trim() || pickCookieValue(result, ['unb']),
    nick: rawNick ? decodeCookieText(rawNick) : '',
  }
}

// 直接检测 webview 当前页面是否处于登录页：页面已跳回登录页时，Cookie 再全也说明登录态已失效
async function detectTaobaoPageLoginAlive() {
  if (provider.value !== 'taobao') return true
  const webview = webviewRef.value
  if (!webview?.executeJavaScript) return null
  try {
    const page = await webview.executeJavaScript(`(() => {
      const text = document.body ? document.body.innerText : ''
      const hasLoginForm = !!document.querySelector('input[type="password"]')
      // 淘宝首页的登录弹窗通常嵌在跨域 iframe 里，主文档读不到表单，只能看 iframe 地址
      const frameSrcs = [...document.querySelectorAll('iframe')].map(f => f.src || '')
      return {
        url: location.href,
        title: document.title,
        hasLoginForm,
        needLogin: /请重新登录|密码登录|短信登录|扫码登录/.test(text),
        hasLoginFrame: frameSrcs.some(src => /login\\.taobao\\.com|passport/i.test(src))
      }
    })()`)
    const onLoginPage = /login\.taobao\.com|passport/i.test(String(page?.url || ''))
    // 页面本身就在登录页（login.taobao.com 等）时直接判定未登录，不必依赖文案匹配
    if (onLoginPage) return false
    // 登录表单 + 登录提示文案同时出现，才认定是登录页，避免误伤普通页面里的登录入口
    if (page?.hasLoginForm && page?.needLogin) return false
    // 页面内嵌了淘宝登录 iframe，基本就是登录弹窗已弹出
    if (page?.hasLoginFrame) return false
    return true
  } catch (error) {
    console.warn('检测淘宝页面登录态失败:', error)
    return null
  }
}

// 淘宝登录后才会下发昵称 Cookie（_nk_ / tracknick）；只有 cookie2/unb 通常说明是历史残留
// cookies 明细与完整 CK 文本都查一遍，兼容主进程旧版明细缺字段的情况
function hasTaobaoLoginCookie(result) {
  return Boolean(pickCookieValue(result, ['_nk_', 'tracknick']))
}

// 综合判定当前是否真的已登录：
// 主进程在线探测（loginAlive）优先；旧主进程没有该字段时，用昵称 Cookie + 页面状态双重兜底。
function isTaobaoLoginConfirmed(result) {
  if (!resolveTaobaoIdentity(result).userId) return false
  if (result?.pageLoginAlive === false) return false
  if (result?.loginAlive === true) return true
  if (result?.loginAlive === false) return false
  return hasTaobaoLoginCookie(result) && result?.pageLoginAlive !== false
}

// options.silent：定时自动读取/后台自动检测时静默上报，不弹提示，状态只写到顶部标题栏
async function uploadTaobaoCk(options = {}) {
  const silent = options.silent === true
  if (!credential.value) {
    if (!silent) ElMessage.warning('请先读取登录凭证')
    return false
  }
  // 上一次上报还没结束就不叠加，避免定时与手动同时触发；返回 null 表示本次跳过
  if (uploading.value) return null
  uploading.value = true
  try {
    const result = credential.value
    const identity = resolveTaobaoIdentity(result)
    if (provider.value === 'taobao') {
      if (!identity.userId) {
        if (!silent) ElMessage.warning('未读取到淘宝用户 ID（unb），请确认已在窗口中完成淘宝登录后重新读取')
        return false
      }
      // 主进程在线探测明确表示未登录：直接拦截，Cookie 再全也不上报
      if (result.loginAlive === false) {
        autoStatus.value = '服务端校验：当前未登录淘宝'
        if (!silent) ElMessage.warning('服务端校验当前未登录淘宝，请先完成登录再重新读取')
        return false
      }
      // 页面已经退回登录页（含登录弹窗 iframe）时，Cookie 再全也是失效状态，禁止上报
      if (result.pageLoginAlive === false) {
        autoStatus.value = '当前页面已退回淘宝登录页'
        if (!silent) ElMessage.warning('当前页面是淘宝登录页，说明登录态已失效，请先完成登录再重新读取')
        return false
      }
      // 主进程不支持在线探测时，至少要求有登录昵称 Cookie，避免把历史残留 CK 报上去
      if (result.loginAlive !== true && !hasTaobaoLoginCookie(result)) {
        autoStatus.value = '未检测到有效淘宝登录'
        if (!silent) ElMessage.warning('当前未检测到有效淘宝登录（缺少登录昵称 Cookie），请先在窗口中登录淘宝，再重新读取凭证')
        return false
      }
    }
    await taobaoAuthorizationUpload({
      // 上报字段对齐后端契约：companyId / taobaoUserId(unb) / taobaoNick / ck；
      // tenantId 为唯一键成分之一，后端也可从 JWT 解出，这里一并带上。
      tenantId: tenantId.value,
      companyId: companyId.value,
      taobaoUserId: identity.userId,
      taobaoNick: identity.nick,
      ck: result.cookieHeader,
    })
    // 下单链路已改为服务端按 (公司, unb) 直接取 CK，前端不再需要把 Cookie 下发到设备组
    const key = `authorization_profile:taobao:${tenantId.value}:${targetId.value}`
    localStorage.setItem(key, JSON.stringify({
      cookieCount: result.cookieCount,
      fingerprint: result.fingerprint,
      extractedAt: result.extractedAt,
      currentUrl: result.currentUrl,
      syncStatus: 'uploaded',
      syncedAt: new Date().toISOString(),
    }))
    // 上报成功只代表服务端已存下这条 CK，是否真的可用要等服务端下单时校验（失效回 460）
    autoStatus.value = 'CK 已上报'
    if (!silent) ElMessage.success('淘宝 CK 已上报，服务端下单时校验有效性')
    return true
  } catch (error) {
    console.error('上传淘宝 CK 失败:', error)
    // 后端约定 460 = 淘宝 CK 已失效：重新读取当前登录 Cookie 后再上报一次
    if (error?.code === 460) {
      autoStatus.value = 'CK 已失效，请重新登录淘宝'
      if (!silent) ElMessage.warning(error.message || '淘宝 CK 已失效，正在重新读取登录 Cookie')
      try {
        suppressAutoUpload = true
        const latest = await extractCredentialsImpl(true, false)
        if (latest && latest.cookieHeader) {
          const latestIdentity = resolveTaobaoIdentity(latest)
          // 重抓后仍未通过登录态校验就直接终止，不能把残留 Cookie 再报一遍
          if (!isTaobaoLoginConfirmed(latest)) {
            autoStatus.value = '未检测到有效淘宝登录'
            if (!silent) ElMessage.error('当前未登录淘宝，请先完成登录后再读取上报')
            return false
          }
          await taobaoAuthorizationUpload({
            tenantId: tenantId.value,
            companyId: companyId.value,
            taobaoUserId: latestIdentity.userId,
            taobaoNick: latestIdentity.nick,
            ck: latest.cookieHeader,
          })
          const key = `authorization_profile:taobao:${tenantId.value}:${targetId.value}`
          localStorage.setItem(key, JSON.stringify({
            cookieCount: latest.cookieCount,
            fingerprint: latest.fingerprint,
            extractedAt: latest.extractedAt,
            currentUrl: latest.currentUrl,
            syncStatus: 'uploaded',
            syncedAt: new Date().toISOString(),
          }))
          autoStatus.value = 'CK 已重新上报'
          if (!silent) ElMessage.success('已重新读取 Cookie 并重新上报淘宝账号')
          return true
        }
      } catch (retryError) {
        console.error('淘宝 CK 失效后重新上报失败:', retryError)
      } finally {
        suppressAutoUpload = false
      }
      if (!silent) ElMessage.error('淘宝 CK 已失效，请在窗口中重新登录淘宝后点「读取凭证」再上报')
      return false
    }
    if (!silent) ElMessage.error(error?.message || '上传淘宝 CK 失败')
    return false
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
      if (command === 'authorization-browser:refresh') {
        refreshAndExtract(true).then(result => {
          window.authorizationBrowser.reportCompanyRefreshResult({
            requestId: payload?.requestId,
            uploaded: result?.ckUploaded === true,
          })
        }).catch(error => {
          window.authorizationBrowser.reportCompanyRefreshResult({
            requestId: payload?.requestId,
            error: error?.message || '刷新并读取 Cookie 失败',
          })
        })
      }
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

/* 残留 Cookie 已清除提示：仅本窗口局部样式，颜色取深浅色都可读的中间值 */
.credential-cleared {
  margin: 0;
  padding: 8px 12px;
  border-bottom: 1px solid var(--app-border);
  background: rgba(230, 162, 60, 0.12);
  color: #a87a26;
  font-size: 12px;
  line-height: 1.5;
}

/* 深色模式提亮提示文字，保持可读性 */
html.dark .credential-cleared {
  background: rgba(230, 162, 60, 0.16);
  color: #e8c079;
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
