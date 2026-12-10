<template>
  <div class="authorization-page">
    <header class="page-heading">
      <div>
        <div class="eyebrow">AUTHORIZATION MANAGEMENT</div>
        <h1>授权管理</h1>
        <p>查看上游公司对应设备组，并在独立窗口进行淘宝人工登录</p>
      </div>
      <div class="heading-actions">
        <el-button :icon="Refresh" :loading="loading" @click="loadData">刷新</el-button>
        <el-button type="primary" plain :loading="syncing" @click="syncCompanies">同步公司</el-button>
      </div>
    </header>

    <div class="security-note">
      <el-icon><InfoFilled /></el-icon>
      <span>淘宝登录在新窗口中由人工完成。读取后可查看或复制凭证；需要时再单独上传淘宝 CK，下单时由服务端直接读取。</span>
    </div>

    <section class="workflow-steps" aria-label="授权流程">
      <div><b>1</b><span>选择公司</span><small>确认绑定的设备组</small></div>
      <i />
      <div><b>2</b><span>人工登录</span><small>独立窗口完成淘宝登录</small></div>
      <i />
      <div><b>3</b><span>读取凭证</span><small>查看或复制登录 Cookie</small></div>
      <i />
      <div><b>4</b><span>上报 CK</span><small>可选上传，服务端下单读取</small></div>
    </section>

    <section class="summary-grid">
      <article class="summary-card">
        <span>公司总数</span>
        <strong>{{ companies.length }}</strong>
      </article>
      <article class="summary-card">
        <span>已绑定分组</span>
        <strong>{{ boundCompanyCount }}</strong>
      </article>
      <article class="summary-card">
        <span>组内设备</span>
        <strong>{{ boundDeviceCount }}</strong>
      </article>
      <article class="summary-card" title="仅统计本机读取过 Cookie 的公司数量，不代表当前登录仍然有效">
        <span>本地凭证记录</span>
        <strong>{{ authorizedCompanyCount }}</strong>
      </article>
    </section>

    <section class="company-panel">
      <div class="panel-toolbar">
        <div>
          <h2>公司列表</h2>
          <span>公司与本地组一对一绑定，组内设备随绑定关系参与派单</span>
        </div>
        <el-input
          v-model="keyword"
          :prefix-icon="Search"
          clearable
          placeholder="搜索公司名称、编号或分组"
          class="company-search"
        />
      </div>

      <el-table
        v-loading="loading"
        :data="filteredCompanies"
        stripe
        empty-text="暂无公司，请先同步公司"
        class="company-table"
      >
        <el-table-column label="公司编号" min-width="110">
          <template #default="{ row }">
            <strong class="mono">{{ row.companyId || '-' }}</strong>
          </template>
        </el-table-column>
        <el-table-column label="公司名称" min-width="190" show-overflow-tooltip>
          <template #default="{ row }">{{ row.companyName || '-' }}</template>
        </el-table-column>
        <el-table-column label="公司状态" min-width="90">
          <template #default="{ row }">
            <el-tag :type="row.statusType" effect="plain" size="small">{{ row.statusText }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="绑定设备组" min-width="145">
          <template #default="{ row }">
            <span v-if="row.group" class="group-pill">{{ row.group }}</span>
            <el-tag v-else type="info" effect="plain" size="small">未绑定</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="组内设备" min-width="145">
          <template #default="{ row }">
            <template v-if="row.group">
              <span class="device-count">{{ countDevices(row.group) }}</span>
              <span class="device-count-note">
                台设备 · {{ countOnlineDevices(row.group) }} 台在线
              </span>
            </template>
            <span v-else class="muted">先绑定设备组</span>
          </template>
        </el-table-column>
        <el-table-column label="淘宝凭证" min-width="215">
          <template #default="{ row }">
            <!-- 本地已确认退出登录时优先：服务端不会因本地退出而自动删 CK，此时不能显示「可用」 -->
            <el-tooltip v-if="localLoggedOut(row.authProfile)" :content="loggedOutDetail(row)" placement="top">
              <div class="credential-status">
                <el-tag type="warning" effect="plain" size="small">本地已退出登录</el-tag>
                <span class="ck-account-name">{{ ckAccountLabel(row) || '待重新登录' }}</span>
              </div>
            </el-tooltip>
            <div v-else-if="row.ckAccountsError" class="credential-status">
              <el-tag type="warning" effect="plain" size="small">服务端状态查询失败</el-tag>
              <span>请点击刷新重试</span>
            </div>
            <el-tooltip v-else-if="row.ckAccounts?.length" :content="ckAccountDetail(row)" placement="top">
              <div class="credential-status">
                <el-tag :type="ckAccountState(row).type" effect="plain" size="small">
                  {{ ckAccountState(row).text }}
                </el-tag>
                <span class="ck-account-name">{{ ckAccountLabel(row) }}</span>
              </div>
            </el-tooltip>
            <div v-else-if="row.authProfile" class="credential-status">
              <el-tag :type="localCkUploaded(row.authProfile) ? 'success' : 'warning'" size="small">
                {{ localCkUploaded(row.authProfile) ? '已上报 CK' : '已读取未上报' }}
              </el-tag>
              <span>{{ row.authProfile.cookieCount }} 条 · {{ formatDate(row.authProfile.extractedAt) }}</span>
            </div>
            <el-tag v-else type="info" effect="plain" size="small">未登录</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="运行与定时" min-width="185">
          <template #default="{ row }">
            <div class="row-runtime">
              <el-tag
                :type="row.windowStatus?.opened ? (row.windowStatus.visible ? 'warning' : 'success') : 'info'"
                size="small"
                effect="plain"
              >
                {{ row.windowStatus?.opened
                  ? (row.windowStatus.visible ? '窗口运行中' : '后台保活中')
                  : '未打开'
                }}
              </el-tag>
              <div class="row-poll">
                <el-input-number
                  v-model="row.pollMinutes"
                  :min="0"
                  :max="1440"
                  :step="5"
                  size="small"
                  controls-position="right"
                  @change="minutes => saveCompanyPoll(row, minutes)"
                />
                <span>分</span>
              </div>
              <span class="row-poll-hint">自动读取</span>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="公司同步" min-width="165" show-overflow-tooltip>
          <template #default="{ row }">{{ formatDate(row.syncedAt) }}</template>
        </el-table-column>
        <el-table-column label="操作" min-width="400" fixed="right" align="center">
          <template #default="{ row }">
            <div class="row-actions">
              <el-button size="small" type="primary" plain @click="openGroupDialog(row)">绑组</el-button>
              <el-button
                size="small"
                type="warning"
                plain
                title="打开淘宝首页；未登录时可在页面中登录"
                :loading="openingLogin && selectedCompany?.companyId === row.companyId"
                :disabled="openingLogin && selectedCompany?.companyId !== row.companyId"
                @click="openCompanyWindow(row)"
              >
                打开会话
              </el-button>
              <el-button size="small" plain @click="openLoginDialog(row)">配置链接</el-button>
              <el-button
                size="small"
                plain
                :loading="isCompanyRefreshing(row)"
                :disabled="!row.windowStatus?.opened"
                @click="refreshCompany(row)"
              >
                刷新提取
              </el-button>
              <el-button size="small" :disabled="!row.authProfile" @click="showCompanyCookie(row)">查看 Cookie</el-button>
            </div>
          </template>
        </el-table-column>
      </el-table>

      <div v-if="!tenantId" class="panel-footnote warning-note">
        当前登录信息没有租户编号，暂时无法读取组内设备数量；公司列表和淘宝登录入口仍可使用。
      </div>
      <div v-else class="panel-footnote">
        当前租户共 {{ devices.length }} 台设备（在线 {{ onlineDeviceCount }} 台）；上方数量仅统计公司已绑定组内的设备。设备与分组关系可在「链接管控」中维护。
      </div>
    </section>

    <el-dialog
      v-model="credentialDialogVisible"
      :title="credentialDialogCompany ? `${credentialDialogCompany.companyName || credentialDialogCompany.companyId} · Cookie 明细` : 'Cookie 明细'"
      width="min(920px, calc(100vw - 32px))"
      align-center
      append-to-body
      destroy-on-close
      :close-on-click-modal="true"
      :close-on-press-escape="true"
      class="credential-dialog"
      @closed="clearCredentialDialog"
    >
      <div v-if="credentialData" class="credential-dialog-content">
        <div class="credential-dialog-toolbar">
          <div class="credential-dialog-summary">
            <div class="credential-dialog-count">
              <strong>{{ credentialData.cookies.length }}</strong>
              <span>条 Cookie</span>
            </div>
            <div class="credential-dialog-summary-copy">
              <strong>最近读取</strong>
              <span>{{ formatDate(credentialData.extractedAt) }}</span>
            </div>
          </div>
          <div class="credential-dialog-actions">
            <el-input
                v-model="credentialCookieSearch"
                class="credential-cookie-search"
                placeholder="搜索 Key / Value / 域名"
                clearable
            >
              <template #prefix><el-icon><Search /></el-icon></template>
            </el-input>
            <el-button @click="copyCredentialText(credentialData.cookieHeader, '全部 Cookie')">复制全部 Cookie</el-button>
            <el-button type="primary" @click="copyCredentialText(JSON.stringify(credentialData.cookies, null, 2), 'Cookie JSON')">
              复制完整 JSON
            </el-button>
          </div>
        </div>
        <div class="credential-table-wrap">
          <el-table
              class="credential-cookie-table"
              :data="filteredCredentialCookies"
              max-height="min(52vh, 470px)"
              stripe
              empty-text="没有匹配的 Cookie"
          >
            <el-table-column label="Key" width="190">
              <template #default="{ row }">
                <span class="credential-cookie-key" :title="`${row.domain}${row.path}`">{{ row.name }}</span>
              </template>
            </el-table-column>
            <el-table-column label="Value" min-width="300">
              <template #default="{ row }">
                <span class="credential-cookie-value" :title="row.value">{{ row.value }}</span>
              </template>
            </el-table-column>
            <el-table-column label="操作" width="82" align="right">
              <template #default="{ row }">
                <el-button class="credential-cookie-copy" size="small" text type="primary" @click="copyCredentialText(row.value, row.name)">
                  复制
                </el-button>
              </template>
            </el-table-column>
          </el-table>
        </div>
      </div>
      <el-skeleton v-else-if="credentialLoading" :rows="6" animated />
      <template #footer>
        <el-button @click="credentialDialogVisible = false">关闭</el-button>
      </template>
    </el-dialog>

    <el-dialog
      v-model="groupDialogVisible"
      title="绑定公司设备组"
      width="440px"
      append-to-body
      :close-on-click-modal="true"
    >
      <div v-if="editingCompany" class="dialog-company">
        <span>公司</span>
        <strong>{{ editingCompany.companyName || editingCompany.companyId }}</strong>
      </div>
      <p class="dialog-hint">该公司将使用所选组内设备。一个本地组只能绑定一家上游公司。</p>
      <el-select
        v-model="editingGroup"
        clearable
        filterable
        placeholder="选择本地设备组"
        class="full-width"
      >
        <el-option
          v-for="group in availableGroups"
          :key="group"
          :label="group"
          :value="group"
        />
      </el-select>
      <div v-if="availableGroups.length === 0" class="dialog-hint warning-note">
        当前没有可选设备组，请先在链接管控中创建分组。
      </div>
      <template #footer>
        <el-button v-if="editingCompany?.group" type="danger" plain :loading="savingGroup" @click="unbindGroup">
          解绑
        </el-button>
        <el-button @click="groupDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="savingGroup" :disabled="!editingGroup" @click="saveGroup">
          保存绑定
        </el-button>
      </template>
    </el-dialog>

    <el-dialog
      v-model="loginDialogVisible"
      title="淘宝授权（人工登录）"
      width="500px"
      append-to-body
      :close-on-click-modal="true"
      :close-on-press-escape="true"
      :show-close="true"
    >
      <div v-if="selectedCompany" class="login-company">
        <span class="login-company-label">当前公司</span>
        <strong>{{ selectedCompany.companyName || selectedCompany.companyId }}</strong>
        <span v-if="selectedCompany.group" class="group-pill">{{ selectedCompany.group }}</span>
        <el-tag v-else type="warning" effect="plain" size="small">尚未绑定设备组</el-tag>
      </div>
      <div class="login-link-field">
        <label for="taobao-login-url">会话地址</label>
        <el-input
          id="taobao-login-url"
          v-model="urlDraft"
          placeholder="请输入 HTTPS 地址"
          clearable
          @keyup.enter="saveLoginUrl"
        />
        <span class="field-help">默认打开淘宝首页；可配置其他 HTTPS 地址，链接保存在当前电脑。</span>
      </div>
      <div class="login-safety">
        <el-icon><Lock /></el-icon>
        <span>请在打开的淘宝页面中自行登录。登录完成后可直接查看、复制凭证；上传淘宝 CK 不会作为使用其他功能的前置条件。</span>
      </div>
      <div class="authorization-targets">
        <div><span>目标设备组</span><strong>{{ selectedCompany?.group || '未绑定' }}</strong></div>
        <div><span>组内设备</span><strong>{{ selectedCompany?.group ? `${countDevices(selectedCompany.group)} 台设备` : '先绑定设备组' }}</strong></div>
      </div>
      <template #footer>
        <el-button @click="loginDialogVisible = false">关闭</el-button>
        <el-button :icon="Check" :disabled="!isValidTaobaoUrl" @click="saveLoginUrl">保存链接</el-button>
        <el-button
          type="primary"
          :icon="Link"
          :disabled="!isValidTaobaoUrl || openingLogin"
          :loading="openingLogin"
          @click="openTaobaoLoginWindow({ forceLogin: true })"
        >
          打开独立登录窗口
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Check, InfoFilled, Link, Lock, Refresh, Search } from '@element-plus/icons-vue'
import { useAuthStore } from '@/stores/auth'
import {
  androidDeviceList,
  androidGroupList,
  taobaoAuthorizationList,
  upstreamCompanyBindGroup,
  upstreamCompanyList,
  upstreamCompanySync,
} from '@/api/api.js'

const TAOBAO_URL_KEY = 'authorization_taobao_login_url'
const TAOBAO_HOME_URL = 'https://www.taobao.com/'
const authStore = useAuthStore()
const tenantId = String(authStore.tenantId || '')
const companies = ref([])
const devices = ref([])
const groups = ref([])
const keyword = ref('')
const loading = ref(false)
const syncing = ref(false)
const openingLogin = ref(false)
// 正在「刷新提取」的公司编号集合：按行独立 loading，互不影响
const refreshingCompanyIds = ref([])
function isCompanyRefreshing(company) {
  return refreshingCompanyIds.value.includes(String(company?.companyId || ''))
}
const groupDialogVisible = ref(false)
const editingCompany = ref(null)
const editingGroup = ref('')
const savingGroup = ref(false)
const credentialDialogVisible = ref(false)
const credentialDialogCompany = ref(null)
const credentialData = ref(null)
const credentialLoading = ref(false)
const credentialCookieSearch = ref('')
const loginDialogVisible = ref(false)
const selectedCompany = ref(null)
const savedUrl = ref(readSavedUrl())
const urlDraft = ref(savedUrl.value)
let windowStatusTimer = null

const filteredCompanies = computed(() => {
  const query = keyword.value.trim().toLowerCase()
  if (!query) return companies.value
  return companies.value.filter(company =>
    [company.companyId, company.companyName, company.group]
      .some(value => String(value || '').toLowerCase().includes(query))
  )
})

const filteredCredentialCookies = computed(() => {
  const list = credentialData.value?.cookies || []
  const query = credentialCookieSearch.value.trim().toLowerCase()
  if (!query) return list
  return list.filter(cookie =>
    [cookie.name, cookie.value, cookie.domain, cookie.path]
      .some(value => String(value ?? '').toLowerCase().includes(query))
  )
})

const availableGroups = computed(() => {
  const occupied = new Set(
    companies.value
      .filter(company => company.companyId !== editingCompany.value?.companyId && company.group)
      .map(company => company.group)
  )
  return groups.value.filter(group => !occupied.has(group) || group === editingCompany.value?.group)
})

const boundCompanyCount = computed(() => companies.value.filter(company => company.group).length)
const authorizedCompanyCount = computed(() => companies.value.filter(company => company.authProfile).length)
const onlineDeviceCount = computed(() => devices.value.filter(device => device.online).length)
const boundDeviceCount = computed(() =>
  companies.value.reduce((sum, company) => sum + countDevices(company.group), 0)
)
const isValidTaobaoUrl = computed(() => isTaobaoUrl(urlDraft.value))

// 只校验是否为合法的 HTTPS 地址，不再限定具体域名，
// 便于后续接入淘宝/天猫/支付宝以外的登录页，避免把可用链接拦截在前端。
function isTaobaoUrl(value) {
  try {
    const url = new URL(String(value || '').trim())
    return url.protocol === 'https:' && Boolean(url.hostname)
  } catch {
    return false
  }
}

function readSavedUrl() {
  try {
    const value = localStorage.getItem(TAOBAO_URL_KEY)
    return isTaobaoUrl(value) ? value : TAOBAO_HOME_URL
  } catch (error) {
    console.warn('读取淘宝登录链接失败:', error)
    return TAOBAO_HOME_URL
  }
}

function normalizeCompanyStatus(raw) {
  if (String(raw ?? '') === '1') return { text: '启用', type: 'success' }
  if (String(raw ?? '') === '0') return { text: '停用', type: 'info' }
  return { text: raw === null || raw === undefined || raw === '' ? '-' : String(raw), type: 'info' }
}

function readCompanyProfile(companyId) {
  try {
    const raw = localStorage.getItem(`authorization_profile:taobao:${tenantId}:${companyId}`)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

function readCompanyPoll(companyId) {
  try {
    const stored = Number(localStorage.getItem(`authorization_poll_minutes:taobao:${tenantId}:${companyId}`) || 0)
    return Number.isFinite(stored) ? Math.max(0, Math.min(1440, stored)) : 0
  } catch {
    return 0
  }
}

async function saveCompanyPoll(company, minutes) {
  const value = Math.max(0, Math.min(1440, Number(minutes) || 0))
  try {
    localStorage.setItem(`authorization_poll_minutes:taobao:${tenantId}:${company.companyId}`, String(value))
    if (window.authorizationBrowser?.setCompanyPoll) {
      await window.authorizationBrowser.setCompanyPoll({
        provider: 'taobao',
        tenantId,
        targetId: company.companyId,
        minutes: value,
      })
    }
    company.pollMinutes = value
  } catch (error) {
    console.error('设置公司 Cookie 自动读取失败:', error)
    company.pollMinutes = readCompanyPoll(company.companyId)
    ElMessage.error(error?.message || '设置定时读取失败')
  }
}

async function openCompanyWindow(company) {
  selectedCompany.value = company
  urlDraft.value = savedUrl.value
  if (!isTaobaoUrl(urlDraft.value)) {
    loginDialogVisible.value = true
    return
  }
  await openTaobaoLoginWindow({
    ...company,
    pollMinutes: readCompanyPoll(company.companyId),
  })
  await refreshCompanyWindowStatuses()
  // 打开会话后自动刷新一次 CK：等页面加载稳定再静默读取并上报，
  // 保证服务端存的是最新 Cookie；未登录时读取流程内部会拦截，不会误报
  setTimeout(() => {
    silentRefreshCompany(company)
  }, 3000)
}

// 静默刷新：不弹错误、不打断当前操作，只把结果写回列表状态
async function silentRefreshCompany(company) {
  try {
    await window.authorizationBrowser?.refreshCompanyCredentials?.({
      provider: 'taobao',
      tenantId,
      targetId: company.companyId,
    })
    await refreshCompanyCkAccounts()
  } catch (error) {
    console.warn(`打开会话后自动刷新公司 ${company.companyId} CK 失败:`, error)
  }
}

async function refreshCompany(company) {
  const companyKey = String(company?.companyId || '')
  // 正在刷新的行不再响应重复点击，loading 会一直持续到读取+上报+状态回拉全部结束
  if (!companyKey || isCompanyRefreshing(company)) return
  if (!window.authorizationBrowser?.refreshCompanyCredentials) {
    ElMessage.error('当前环境不支持授权窗口操作')
    return
  }
  refreshingCompanyIds.value = [...refreshingCompanyIds.value, companyKey]
  try {
    const result = await window.authorizationBrowser.refreshCompanyCredentials({
      provider: 'taobao',
      tenantId,
      targetId: company.companyId,
    })
    if (result?.uploaded !== true) throw new Error('未确认 CK 上报结果，请重启桌面端后重试')
    await refreshCompanyCkAccounts()
    await refreshCompanyWindowStatuses()
    ElMessage.success('Cookie 已重新读取并上报 CK')
  } catch (error) {
    ElMessage.error(error?.message || '登录窗口未打开，请先唤起登录')
  } finally {
    refreshingCompanyIds.value = refreshingCompanyIds.value.filter(id => id !== companyKey)
  }
}

async function showCompanyCookie(company) {
  credentialDialogCompany.value = company
  credentialData.value = null
  credentialCookieSearch.value = ''
  credentialDialogVisible.value = true
  credentialLoading.value = true
  try {
    if (!window.authorizationBrowser?.getCompanyCredentials) {
      throw new Error('当前环境不支持授权窗口操作')
    }
    credentialData.value = await window.authorizationBrowser.getCompanyCredentials({
      provider: 'taobao',
      tenantId,
      targetId: company.companyId,
    })
  } catch (error) {
    console.error('读取公司 Cookie 明细失败:', error)
    ElMessage.error(error?.message || '读取 Cookie 失败')
    credentialDialogVisible.value = false
  } finally {
    credentialLoading.value = false
  }
}

async function copyCredentialText(text, label) {
  if (!text) return
  try {
    await navigator.clipboard.writeText(text)
    ElMessage.success(`已复制${label}`)
  } catch (error) {
    console.error('复制 Cookie 失败:', error)
    ElMessage.error('复制失败，请检查剪贴板权限')
  }
}

function clearCredentialDialog() {
  credentialData.value = null
  credentialDialogCompany.value = null
  credentialCookieSearch.value = ''
}

async function refreshCompanyWindowStatuses() {
  const getStatus = window.authorizationBrowser?.getCompanyWindowStatus
  if (!getStatus) return
  await Promise.all(companies.value.map(async company => {
    try {
      company.windowStatus = await getStatus({
        provider: 'taobao',
        tenantId,
        targetId: company.companyId,
      })
    } catch (error) {
      console.error(`读取公司 ${company.companyId} 授权窗口状态失败:`, error)
    }
  }))
}

// 拉取各公司已上报的淘宝账号 CK 状态：一账号一条（主键 租户+公司+淘宝用户ID），重报覆盖
async function refreshCompanyCkAccounts() {
  if (!companies.value.length) return
  await Promise.all(companies.value.map(async company => {
    try {
      const result = await taobaoAuthorizationList({ companyId: company.companyId })
      const list = Array.isArray(result?.list) ? result.list : (Array.isArray(result) ? result : [])
      company.ckAccounts = list.map(item => ({
        taobaoUserId: String(item.taobaoUserId || ''),
        taobaoNick: String(item.taobaoNick || ''),
        status: Number(item.status ?? 0),
        hasCk: typeof item.hasCk === 'boolean' ? item.hasCk : null,
        updateTime: item.updateTime || '',
      }))
      company.ckAccountsError = false
    } catch (error) {
      console.error(`读取公司 ${company.companyId} 淘宝账号状态失败:`, error)
      company.ckAccountsError = true
    }
  }))
}

// 公司行展示的淘宝账号摘要：优先昵称，多账号时带数量
function ckAccountLabel(company) {
  const accounts = company.ckAccounts || []
  if (!accounts.length) return ''
  const first = accounts[0]
  const name = first.taobaoNick || first.taobaoUserId || '未知账号'
  return accounts.length > 1 ? `${name} 等 ${accounts.length} 个账号` : name
}

function ckAccountState(company) {
  const accounts = company.ckAccounts || []
  if (accounts.some(account => account.hasCk === true)) return { type: 'success', text: '已保存 CK' }
  if (accounts.some(account => account.hasCk === null)) return { type: 'warning', text: 'CK 状态未知' }
  return { type: 'info', text: '未保存 CK' }
}

// 本地读取记录是否已上报过 CK；'synced' 为旧版同步流程的历史值，一并视为已上报
function localCkUploaded(profile) {
  return profile?.syncStatus === 'uploaded' || profile?.syncStatus === 'synced'
}

// 本地是否已确认淘宝登录失效（读取时探测到未登录并清理过残留 Cookie）
function localLoggedOut(profile) {
  return profile?.syncStatus === 'logged_out'
}

// 本地退出后，服务端仍保留旧 CK，这里说明差异，避免误判成还能下单
function loggedOutDetail(company) {
  const lines = ['本机淘宝登录已失效，请重新登录后再上报 CK']
  const accounts = company.ckAccounts || []
  if (accounts.length) {
    lines.push(`服务端仍保留：${accounts.map(item => item.taobaoNick || item.taobaoUserId || '未知账号').join('、')}`)
  }
  lines.push('服务端不会因本地退出自动删除，需要后端提供删除接口才能真正作废')
  return lines.join('\n')
}

// 悬停展示每个账号的可用状态与上报时间
function ckAccountDetail(company) {
  return (company.ckAccounts || []).map(account => {
    const name = account.taobaoNick || account.taobaoUserId || '未知账号'
    const state = account.hasCk === true ? '已保存 CK（有效性未验证）' : account.hasCk === false ? '未保存 CK' : 'CK 状态未知'
    return `${name} · ${state}${account.updateTime ? ` · ${formatDate(account.updateTime)}` : ''}`
  }).join('\n')
}

async function loadData() {
  loading.value = true
  try {
    const companyResult = await upstreamCompanyList()
    const list = Array.isArray(companyResult?.list)
      ? companyResult.list
      : Array.isArray(companyResult) ? companyResult : []
    companies.value = list.map(item => {
      const status = normalizeCompanyStatus(item.status)
      return {
        companyId: String(item.companyId || item.id || ''),
        companyName: String(item.companyName || item.name || ''),
        statusText: status.text,
        statusType: status.type,
        group: String(item.group || ''),
        syncedAt: item.syncedAt || '',
        authProfile: readCompanyProfile(String(item.companyId || item.id || '')),
        pollMinutes: readCompanyPoll(String(item.companyId || item.id || '')),
        windowStatus: { opened: false, visible: false },
        // 服务端已上报的淘宝账号（CK 状态），一账号一条，重报覆盖
        ckAccounts: [],
        ckAccountsError: false,
      }
    })

    // 先补服务端淘宝账号状态，再拉设备数据，避免公司行长时间空着
    await refreshCompanyCkAccounts()

    if (!tenantId) {
      devices.value = []
      groups.value = []
      return
    }

    const [groupResult, deviceResult] = await Promise.all([
      androidGroupList({ tenantId }),
      androidDeviceList({ tenantId }),
    ])
    const groupList = Array.isArray(groupResult?.groups) ? groupResult.groups : []
    groups.value = groupList
      .map(group => typeof group === 'string' ? group : String(group?.name || ''))
      .filter(Boolean)

    const deviceList = Array.isArray(deviceResult?.list)
      ? deviceResult.list
      : Array.isArray(deviceResult) ? deviceResult : []
    devices.value = deviceList.map(device => ({
      group: String(device.group || ''),
      online: Boolean(device.online),
    }))
    await refreshCompanyWindowStatuses()
  } catch (error) {
    console.error('获取授权管理数据失败:', error)
    ElMessage.error(error?.message || '获取授权管理数据失败')
  } finally {
    loading.value = false
  }
}

async function syncCompanies() {
  if (syncing.value) return
  syncing.value = true
  try {
    await upstreamCompanySync()
    ElMessage.success('公司同步完成')
    await loadData()
  } catch (error) {
    console.error('同步公司失败:', error)
    ElMessage.error(error?.message || '同步公司失败')
  } finally {
    syncing.value = false
  }
}

function countDevices(group) {
  if (!group) return 0
  return devices.value.filter(device => device.group === group).length
}

function countOnlineDevices(group) {
  if (!group) return 0
  return devices.value.filter(device => device.group === group && device.online).length
}

function formatDate(value) {
  if (!value) return '-'
  const timestamp = Number(value)
  if (Number.isFinite(timestamp) && timestamp > 0) {
    return new Date(timestamp < 1e12 ? timestamp * 1000 : timestamp)
      .toLocaleString('zh-CN', { hour12: false })
  }
  return String(value)
}

function openGroupDialog(company) {
  editingCompany.value = company
  editingGroup.value = company.group
  groupDialogVisible.value = true
}

async function saveGroup() {
  const company = editingCompany.value
  const group = editingGroup.value.trim()
  if (!company || !group || savingGroup.value) return
  const occupiedCompany = companies.value.find(item =>
    item.companyId !== company.companyId && item.group === group
  )
  if (occupiedCompany) {
    ElMessage.warning(`分组「${group}」已绑定公司「${occupiedCompany.companyName || occupiedCompany.companyId}」`)
    return
  }

  savingGroup.value = true
  try {
    await upstreamCompanyBindGroup({ companyId: company.companyId, group })
    ElMessage.success('公司设备组已绑定')
    groupDialogVisible.value = false
    await loadData()
  } catch (error) {
    console.error('绑定公司设备组失败:', error)
    ElMessage.error(error?.message || '绑定公司设备组失败')
  } finally {
    savingGroup.value = false
  }
}

async function unbindGroup() {
  const company = editingCompany.value
  if (!company?.group || savingGroup.value) return
  try {
    await ElMessageBox.confirm(
      `确定解绑公司「${company.companyName || company.companyId}」与分组「${company.group}」吗？`,
      '解绑设备组',
      { confirmButtonText: '确认解绑', cancelButtonText: '取消', type: 'warning' }
    )
  } catch {
    return
  }

  savingGroup.value = true
  try {
    await upstreamCompanyBindGroup({ companyId: company.companyId, group: '' })
    ElMessage.success('公司设备组已解绑')
    groupDialogVisible.value = false
    await loadData()
  } catch (error) {
    console.error('解绑公司设备组失败:', error)
    ElMessage.error(error?.message || '解绑公司设备组失败')
  } finally {
    savingGroup.value = false
  }
}

function openLoginDialog(company) {
  selectedCompany.value = company
  urlDraft.value = savedUrl.value
  loginDialogVisible.value = true
}

function saveLoginUrl() {
  const value = urlDraft.value.trim()
  if (!isTaobaoUrl(value)) {
    ElMessage.warning('请输入合法的 HTTPS 登录链接')
    return false
  }
  try {
    localStorage.setItem(TAOBAO_URL_KEY, value)
    savedUrl.value = value
    urlDraft.value = value
    ElMessage.success('淘宝登录链接已保存到当前电脑')
    return true
  } catch (error) {
    console.error('保存淘宝登录链接失败:', error)
    ElMessage.error('保存淘宝登录链接失败，请检查本机存储权限')
    return false
  }
}

async function openTaobaoLoginWindow(options = null) {
  if (!isTaobaoUrl(urlDraft.value)) {
    ElMessage.warning('请输入合法的 HTTPS 登录链接')
    return
  }
  if (!window.authorizationBrowser?.openTaobaoWindow) {
    ElMessage.warning('独立登录窗口仅支持桌面端')
    return
  }
  if (urlDraft.value.trim() !== savedUrl.value && !saveLoginUrl()) return

  openingLogin.value = true
  try {
    await window.authorizationBrowser.openTaobaoWindow({
      url: savedUrl.value,
      tenantId,
      companyId: selectedCompany.value?.companyId,
      companyName: selectedCompany.value?.companyName,
      targetId: selectedCompany.value?.companyId,
      targetName: selectedCompany.value?.companyName,
      pollMinutes: Number(options?.pollMinutes ?? readCompanyPoll(selectedCompany.value?.companyId)),
      forceLogin: options?.forceLogin === true,
    })
    loginDialogVisible.value = false
    await refreshCompanyWindowStatuses()
  } catch (error) {
    console.error('打开淘宝登录窗口失败:', error)
    const message = String(error?.message || '')
    if (message.includes("No handler registered for 'authorization:open-taobao-window'")) {
      ElMessage.error('桌面主进程版本较旧，请完全退出应用（包括托盘进程）后重新启动；安装版需重新打包并安装新版')
    } else {
      ElMessage.error(message || '打开淘宝登录窗口失败')
    }
  } finally {
    openingLogin.value = false
  }
}

function refreshLocalProfiles() {
  companies.value = companies.value.map(company => ({
    ...company,
    authProfile: readCompanyProfile(company.companyId),
  }))
}

onMounted(() => {
  loadData()
  windowStatusTimer = setInterval(refreshCompanyWindowStatuses, 3000)
  window.addEventListener('storage', refreshLocalProfiles)
})

onUnmounted(() => {
  if (windowStatusTimer) clearInterval(windowStatusTimer)
  window.removeEventListener('storage', refreshLocalProfiles)
})
</script>

<style scoped>
.authorization-page {
  min-height: 100%;
  padding: 28px 30px 42px;
  color: var(--app-text-primary);
}

.page-heading,
.heading-actions,
.panel-toolbar,
.row-actions,
.login-company {
  display: flex;
  align-items: center;
}

.row-actions {
  flex-wrap: wrap;
  justify-content: center;
  min-width: 390px;
  gap: 4px;
  row-gap: 6px;
  line-height: 1;
  padding: 2px 0;
}

.row-actions .el-button + .el-button {
  margin-left: 0;
}

.page-heading,
.panel-toolbar {
  justify-content: space-between;
  gap: 20px;
}

.eyebrow {
  margin-bottom: 8px;
  color: var(--app-accent);
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 1.8px;
}

.page-heading h1 {
  margin: 0;
  font-size: 26px;
}

.page-heading p,
.panel-toolbar span {
  margin: 7px 0 0;
  color: var(--app-text-secondary);
  font-size: 12px;
}

.heading-actions {
  gap: 8px;
}

.security-note,
.login-safety {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  padding: 12px 14px;
  border: 1px solid var(--app-accent-border);
  border-radius: 10px;
  color: var(--app-text-secondary);
  background: var(--app-accent-subtle);
  font-size: 12px;
  line-height: 1.6;
}

.security-note {
  margin-top: 20px;
}

.security-note .el-icon,
.login-safety .el-icon {
  flex: 0 0 auto;
  margin-top: 2px;
  color: var(--app-accent);
}

.summary-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 14px;
  margin: 16px 0;
}

.workflow-steps {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 16px 0;
  padding: 15px 18px;
  border: 1px solid var(--app-border);
  border-radius: 14px;
  background: var(--app-bg-elevated);
}

.workflow-steps > div {
  display: grid;
  min-width: 120px;
  grid-template-columns: 28px 1fr;
  column-gap: 9px;
}

.workflow-steps b {
  display: grid;
  width: 28px;
  height: 28px;
  grid-row: 1 / 3;
  place-items: center;
  border-radius: 50%;
  color: #17120a;
  background: var(--app-accent);
  font-size: 12px;
}

.workflow-steps span {
  font-size: 12px;
  font-weight: 700;
}

.workflow-steps small {
  margin-top: 3px;
  color: var(--app-text-secondary);
  font-size: 10px;
}

.workflow-steps > i {
  height: 1px;
  flex: 1;
  min-width: 12px;
  background: var(--app-border);
}

.authorization-targets {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
  margin-top: 12px;
}

.authorization-targets div {
  padding: 11px 12px;
  border: 1px solid var(--app-border);
  border-radius: 10px;
  background: var(--app-bg);
}

.authorization-targets span,
.authorization-targets strong {
  display: block;
}

.authorization-targets span {
  margin-bottom: 5px;
  color: var(--app-text-secondary);
  font-size: 11px;
}

.authorization-targets strong {
  font-size: 12px;
}

.summary-card,
.company-panel {
  border: 1px solid var(--app-border);
  border-radius: 14px;
  background: var(--app-bg-elevated);
}

.summary-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 72px;
  padding: 14px 18px;
}

.summary-card span,
.muted {
  color: var(--app-text-secondary);
  font-size: 12px;
}

.summary-card strong {
  font-size: 24px;
  font-variant-numeric: tabular-nums;
}

.company-panel {
  padding: 18px;
}

.panel-toolbar {
  margin-bottom: 16px;
}

.panel-toolbar h2 {
  margin: 0;
  font-size: 16px;
}

.company-search {
  width: min(320px, 42%);
}

.company-table {
  width: 100%;
}

.mono {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-variant-numeric: tabular-nums;
}

.group-pill {
  display: inline-flex;
  align-items: center;
  max-width: 100%;
  padding: 4px 9px;
  border: 1px solid var(--app-accent-border);
  border-radius: 999px;
  color: var(--app-accent-strong);
  background: var(--app-accent-soft);
  font-size: 11px;
}

.device-count {
  margin-right: 5px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.device-count-note,
.panel-footnote {
  color: var(--app-text-secondary);
  font-size: 11px;
}

.credential-status {
  display: flex;
  align-items: flex-start;
  flex-direction: column;
  gap: 5px;
}

.credential-status span {
  color: var(--app-text-secondary);
  font-size: 10px;
}

/* 淘宝账号名可能较长，单行省略，完整信息走 tooltip */
.credential-status .ck-account-name {
  max-width: 180px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.credential-dialog-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  margin-bottom: 14px;
  padding: 12px 14px;
  background: var(--app-bg-subtle);
  border: 1px solid var(--app-border-light);
  border-radius: 12px;
}

.credential-dialog-summary {
  display: flex;
  align-items: center;
  gap: 16px;
  min-width: 0;
}

.credential-dialog-count {
  display: flex;
  align-items: baseline;
  gap: 6px;
  padding-right: 16px;
  border-right: 1px solid var(--app-border);
}

.credential-dialog-count strong {
  color: var(--app-accent-strong);
  font-size: 22px;
  font-weight: 700;
  line-height: 1;
}

.credential-dialog-count span {
  color: var(--app-text-secondary);
  font-size: 12px;
}

.credential-dialog-summary-copy {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.credential-dialog-summary-copy strong {
  color: var(--app-text-secondary);
  font-size: 11px;
  font-weight: 500;
}

.credential-dialog-summary-copy span {
  color: var(--app-text-primary);
  font-size: 12px;
  overflow-wrap: anywhere;
}

.credential-dialog-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.credential-cookie-search {
  width: 208px;
}

.credential-dialog-actions .el-button + .el-button {
  margin-left: 0;
}

.credential-dialog-actions :deep(.el-button--primary) {
  height: 32px !important;
  border: 0 !important;
  border-radius: 9px !important;
  background: linear-gradient(135deg, var(--app-accent), var(--app-accent-strong)) !important;
  color: var(--app-accent-contrast) !important;
  font-weight: 600;
  box-shadow: 0 3px 10px rgba(230, 126, 34, .18);
}

.credential-dialog-actions :deep(.el-button--primary:hover) {
  filter: brightness(1.06);
}

.credential-table-wrap {
  overflow: hidden;
  border: 1px solid var(--app-border-light);
  border-radius: 12px;
}

.credential-cookie-table {
  --el-table-border-color: var(--app-border-light);
  --el-table-header-bg-color: var(--app-bg-subtle);
  --el-table-header-text-color: var(--app-text-secondary);
  --el-table-text-color: var(--app-text-regular);
  --el-table-row-hover-bg-color: var(--app-bg-hover);
  --el-table-striped-bg-color: var(--app-bg-subtle);
}

.credential-cookie-table :deep(th.el-table__cell) {
  height: 36px;
  padding: 0;
  background: var(--app-bg-subtle);
  color: var(--app-text-secondary);
  font-size: 12px;
  font-weight: 600;
}

.credential-cookie-table :deep(td.el-table__cell) {
  padding: 5px 0;
}

.credential-cookie-table :deep(.cell) {
  padding: 0 12px;
}

.credential-cookie-key,
.credential-cookie-value {
  display: block;
  overflow: hidden;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.credential-cookie-key {
  color: var(--app-text-primary);
  font-weight: 600;
}

.credential-cookie-value {
  color: var(--app-text-secondary);
}

.credential-cookie-copy {
  padding: 4px 6px;
  font-size: 12px;
}

.row-runtime,
.row-poll {
  display: flex;
  align-items: flex-start;
  flex-direction: column;
  gap: 6px;
}

.row-poll {
  align-items: center;
  flex-direction: row;
  gap: 4px;
  color: var(--app-text-secondary);
  font-size: 10px;
  white-space: nowrap;
}

.row-poll .el-input-number {
  /* 控件在右侧堆叠约占 24px，容器留到 88px 才能让输入区容下三位数 */
  width: 88px;
  flex-shrink: 0;
}

/* 说明文字另起一行，避免整行被右侧固定列遮挡 */
.row-poll-hint {
  color: var(--app-text-secondary);
  font-size: 10px;
  line-height: 1;
  white-space: nowrap;
}

.panel-footnote {
  margin-top: 14px;
  line-height: 1.6;
}

.warning-note {
  color: var(--el-color-warning);
}

.dialog-company {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 10px;
}

.dialog-company span,
.login-company-label {
  color: var(--app-text-secondary);
}

.dialog-hint,
.field-help {
  display: block;
  margin: 0 0 12px;
  color: var(--app-text-secondary);
  font-size: 12px;
  line-height: 1.6;
}

.full-width {
  width: 100%;
}

.login-company {
  flex-wrap: wrap;
  gap: 9px;
  margin-bottom: 20px;
}

.login-link-field label {
  display: block;
  margin-bottom: 8px;
  font-size: 13px;
  font-weight: 600;
}

.field-help {
  margin: 7px 0 14px;
  font-size: 11px;
}

.login-safety {
  margin-top: 16px;
}

@media (max-width: 700px) {
  .authorization-page {
    padding: 18px 14px 30px;
  }

  .page-heading,
  .panel-toolbar {
    align-items: flex-start;
    flex-direction: column;
  }

  .heading-actions {
    width: 100%;
  }

  .heading-actions .el-button {
    flex: 1;
  }

  .summary-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
  }

  .workflow-steps {
    display: grid;
    grid-template-columns: 1fr 1fr;
  }

  .workflow-steps > i {
    display: none;
  }

  .summary-card {
    align-items: flex-start;
    flex-direction: column;
    gap: 8px;
    min-height: 72px;
    padding: 12px;
  }

  .summary-card strong {
    font-size: 20px;
  }

  .company-panel {
    padding: 14px 10px;
  }

  .company-search {
    width: 100%;
  }

  .credential-dialog-toolbar {
    align-items: stretch;
    flex-direction: column;
  }

  .credential-dialog-actions,
  .credential-cookie-search {
    width: 100%;
  }

  .credential-cookie-search {
    flex: 1 1 auto;
  }
}
</style>

<!-- Cookie 明细弹窗被 teleport 到 body，el-dialog 根节点不带组件作用域属性，壳层样式必须全局写 -->
<style>
.credential-dialog .el-dialog__header {
  margin-right: 0;
  padding: 17px 22px 14px !important;
  border-bottom: 1px solid var(--app-border-light);
}

.credential-dialog .el-dialog__title {
  color: var(--app-text-primary);
  font-size: 15px;
  font-weight: 650;
}

.credential-dialog .el-dialog__headerbtn {
  top: 15px;
  right: 18px;
}

.credential-dialog .el-dialog__body {
  padding: 18px 22px 4px !important;
}

.credential-dialog .el-dialog__footer {
  padding: 12px 22px 18px !important;
  border-top: 1px solid var(--app-border-light);
}

/* 深色下全局把 primary 文字设成近黑（给实心金按钮用），文字型复制按钮需改回金色 */
html.dark .credential-dialog .credential-cookie-copy.el-button--primary.is-text {
  color: var(--app-accent-strong);
}

html.dark .credential-dialog .credential-cookie-copy.el-button--primary.is-text:hover {
  color: var(--app-accent);
  background: var(--app-accent-soft);
}
</style>
