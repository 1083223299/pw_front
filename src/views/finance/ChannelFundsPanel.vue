<template>
  <div class="cf-panel">
    <!-- 口径说明 + 主操作：压成一行，避免多层说明条与常驻表单叠高 -->
    <div class="cf-notice">
      <span class="cf-notice-dot" />
      <span class="cf-notice-text">
        渠道资金扣减<strong>支付宝账号余额</strong>，与「租户余额 / 人工加款」相互独立，不参与上方统计卡与 Excel 导出。
      </span>
      <span class="cf-notice-tag">按登录租户</span>
      <el-button type="primary" :icon="Plus" :disabled="!hasTenant" @click="openCreateDialog">新建人工充值单</el-button>
    </div>

    <!-- 支付宝账号余额：紧凑横条 -->
    <section class="cf-card cf-card-compact">
      <div class="cf-card-head">
        <div class="cf-card-title"><span class="cf-dot" />支付宝账号余额</div>
        <div class="cf-card-actions">
          <span class="cf-tenant-hint">租户 {{ tenantLabel }}</span>
          <el-button size="small" :icon="Refresh" :loading="accountsLoading" @click="loadAccounts">刷新</el-button>
        </div>
      </div>

      <div v-loading="accountsLoading" class="cf-account-strip">
        <div
            v-for="acc in accounts"
            :key="acc.alipayAccount"
            class="cf-account"
            :class="{ 'is-low': acc.belowThreshold }"
        >
          <span class="cf-account-label">{{ acc.alipayAccount }}</span>
          <strong class="cf-account-value">{{ acc.balance === null ? '暂未获取' : '¥' + formatMoney(acc.balance) }}</strong>
          <span v-if="acc.belowThreshold" class="cf-low-badge">低于预警阈值</span>
          <span v-else class="cf-account-meta">{{ acc.hasPassword ? '已设密码' : '未设密码' }}</span>
        </div>
        <div v-if="!accounts.length && !accountsLoading" class="cf-account-empty">
          {{ hasTenant ? '当前租户暂无支付宝账号，请先在「链接管控 → 支付宝与设备管理」中新增账号。' : '当前登录账号未绑定租户，无法查询支付宝账号。' }}
        </div>
      </div>
    </section>

    <!-- 渠道流水：视图切换属于「当前在看什么」，与标题同侧左对齐，
         避免视线在卡片头左右横跳；右侧留白，操作区在下方工具栏 -->
    <section class="cf-card">
      <div class="cf-card-head cf-card-head-switch">
        <div class="cf-card-title"><span class="cf-dot cf-dot-accent" />渠道流水</div>
        <span class="cf-head-divider" />
        <div class="cf-segmented">
          <button type="button" :class="{ active: view === 'orders' }" @click="switchView('orders')">人工充值单</button>
          <button type="button" :class="{ active: view === 'ledger' }" @click="switchView('ledger')">支付宝扣除流水</button>
        </div>
      </div>

      <div v-if="view === 'orders'" class="cf-toolbar">
        <el-input v-model="rechargeFilters.alipayAccount" :prefix-icon="Search" placeholder="支付宝账号" clearable class="cf-input" />
        <el-input v-model="rechargeFilters.deviceId" placeholder="设备号" clearable class="cf-input" />
        <el-date-picker
            v-model="rechargeFilters.dateRange"
            type="daterange"
            range-separator="至"
            start-placeholder="开始日期"
            end-placeholder="结束日期"
            value-format="YYYY-MM-DD"
            format="YYYY-MM-DD"
            class="cf-date-range"
        />
        <div class="cf-toolbar-actions">
          <el-button type="primary" :icon="Search" @click="searchRecharge">查询</el-button>
          <el-button :icon="Refresh" @click="resetRechargeFilters">重置</el-button>
        </div>
      </div>

      <div v-else class="cf-toolbar">
        <el-input v-model="ledgerFilters.alipayAccount" :prefix-icon="Search" placeholder="支付宝账号" clearable class="cf-input" />
        <el-select v-model="ledgerFilters.changeType" placeholder="变动类型" class="cf-type-select">
          <el-option label="全部类型" value="" />
          <el-option label="人工扣款" value="manual_deduct" />
        </el-select>
        <el-date-picker
            v-model="ledgerFilters.dateRange"
            type="daterange"
            range-separator="至"
            start-placeholder="开始日期"
            end-placeholder="结束日期"
            value-format="YYYY-MM-DD"
            format="YYYY-MM-DD"
            class="cf-date-range"
        />
        <div class="cf-toolbar-actions">
          <el-button type="primary" :icon="Search" @click="searchLedger">查询</el-button>
          <el-button :icon="Refresh" @click="resetLedgerFilters">重置</el-button>
        </div>
      </div>

      <el-table
          v-if="view === 'orders'"
          :data="orders"
          v-loading="ordersLoading"
          max-height="460"
          stripe
          empty-text="暂无人工充值单"
          class="cf-table"
      >
        <el-table-column label="人工单号" min-width="175"><template #default="{ row }"><span class="cf-mono">{{ row.rechargeNo || '-' }}</span></template></el-table-column>
        <el-table-column label="支付宝账号" min-width="160"><template #default="{ row }"><strong class="cf-strong">{{ row.alipayAccount || '-' }}</strong></template></el-table-column>
        <el-table-column label="金额" min-width="105" align="right"><template #default="{ row }"><span class="cf-amount">¥{{ formatMoney(row.amount) }}</span></template></el-table-column>
        <el-table-column label="扣前 / 扣后" min-width="165">
          <template #default="{ row }">
            <div class="cf-pair">
              <span v-if="row.beforeBalance == null && row.afterBalance == null" class="cf-unknown">暂未获取</span>
              <template v-else>
                <span :class="{ 'cf-unknown': row.beforeBalance == null }">{{ formatBalance(row.beforeBalance) }}</span>
                <span class="cf-arrow">→</span>
                <span :class="{ 'cf-unknown': row.afterBalance == null }">{{ formatBalance(row.afterBalance) }}</span>
              </template>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="设备号" min-width="150"><template #default="{ row }"><span class="cf-mono">{{ row.deviceId || '-' }}</span></template></el-table-column>
        <el-table-column label="备注" min-width="190" show-overflow-tooltip><template #default="{ row }">{{ row.remark || '-' }}</template></el-table-column>
        <el-table-column label="操作人" min-width="105"><template #default="{ row }">{{ row.operator || '-' }}</template></el-table-column>
        <el-table-column label="时间" min-width="170"><template #default="{ row }">{{ formatTime(row.createTime) }}</template></el-table-column>
      </el-table>

      <el-table
          v-else
          :data="ledger"
          v-loading="ledgerLoading"
          max-height="460"
          stripe
          empty-text="暂无扣除流水"
          class="cf-table"
      >
        <el-table-column label="关联单号" min-width="175"><template #default="{ row }"><span class="cf-mono">{{ row.refNo || '-' }}</span></template></el-table-column>
        <el-table-column label="支付宝账号" min-width="160"><template #default="{ row }"><strong class="cf-strong">{{ row.alipayAccount || '-' }}</strong></template></el-table-column>
        <el-table-column label="变动金额" min-width="115" align="right">
          <template #default="{ row }">
            <span :class="Number(row.amount) < 0 ? 'cf-amount-negative' : 'cf-amount'">
              {{ Number(row.amount) < 0 ? '¥-' + formatMoney(Math.abs(row.amount)) : '¥' + formatMoney(row.amount) }}
            </span>
          </template>
        </el-table-column>
        <el-table-column label="扣前 / 扣后" min-width="165">
          <template #default="{ row }">
            <div class="cf-pair">
              <span v-if="row.beforeBalance == null && row.afterBalance == null" class="cf-unknown">暂未获取</span>
              <template v-else>
                <span :class="{ 'cf-unknown': row.beforeBalance == null }">{{ formatBalance(row.beforeBalance) }}</span>
                <span class="cf-arrow">→</span>
                <span :class="{ 'cf-unknown': row.afterBalance == null }">{{ formatBalance(row.afterBalance) }}</span>
              </template>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="类型" min-width="110"><template #default="{ row }"><el-tag type="danger" effect="plain" size="small">{{ row.changeType === 'manual_deduct' ? '人工扣款' : (row.changeType || '-') }}</el-tag></template></el-table-column>
        <el-table-column label="备注" min-width="190" show-overflow-tooltip><template #default="{ row }">{{ row.remark || '-' }}</template></el-table-column>
        <el-table-column label="操作人" min-width="105"><template #default="{ row }">{{ row.operator || '-' }}</template></el-table-column>
        <el-table-column label="时间" min-width="170"><template #default="{ row }">{{ formatTime(row.createTime) }}</template></el-table-column>
      </el-table>

      <div v-if="view === 'orders'" class="cf-pagination">
        <span>共 {{ orderTotal }} 条</span>
        <el-pagination
            v-model:current-page="orderPagination.pageIndex"
            v-model:page-size="orderPagination.pageSize"
            :total="orderTotal"
            :page-sizes="[10, 20, 50]"
            layout="sizes, prev, pager, next"
            background
            @size-change="changeOrderPageSize"
            @current-change="loadOrders"
        />
      </div>
      <div v-else class="cf-pagination">
        <span>共 {{ ledgerTotal }} 条</span>
        <el-pagination
            v-model:current-page="ledgerPagination.pageIndex"
            v-model:page-size="ledgerPagination.pageSize"
            :total="ledgerTotal"
            :page-sizes="[10, 20, 50]"
            layout="sizes, prev, pager, next"
            background
            @size-change="changeLedgerPageSize"
            @current-change="loadLedger"
        />
      </div>

      <div class="cf-footnote">余额暂未获取时仍可记账，扣前 / 扣后显示「暂未获取」；余额不足会拒单。</div>
    </section>
    <!-- 新建人工充值单：弹窗，不再常驻撑高页面 -->
    <el-dialog
        v-model="dialogVisible"
        title="新建人工充值单"
        :width="dialogWidth"
        class="cf-dialog fixed-body-dialog"
        align-center
        append-to-body
        destroy-on-close
        :close-on-click-modal="!saving"
        :close-on-press-escape="!saving"
        :show-close="!saving"
        :before-close="beforeDialogClose"
        @closed="onDialogClosed"
    >
      <div class="cf-dialog-body">
        <template v-if="!result">
          <div class="cf-dialog-tip">
            <el-icon><InfoFilled /></el-icon>
            <span>手机人工支付完成后在此补记，按余额扣减所选支付宝账号；余额不足会拒单。</span>
          </div>
          <div class="cf-dialog-grid">
            <div class="cf-field">
              <span class="cf-field-label">支付宝账号 <i>*</i></span>
              <el-select v-model="form.alipayAccount" filterable clearable placeholder="选择付款支付宝账号" class="cf-field-control">
                <el-option
                    v-for="a in accounts"
                    :key="a.alipayAccount"
                    :label="`${a.alipayAccount}（${a.balanceText}）`"
                    :value="a.alipayAccount"
                />
              </el-select>
            </div>

            <div class="cf-field">
              <span class="cf-field-label">实付金额 <i>*</i></span>
              <el-input-number
                  v-model="form.amount"
                  :min="0"
                  :precision="2"
                  :step="10"
                  :controls="false"
                  placeholder="大于 0 的金额"
                  class="cf-field-control"
              />
            </div>

            <div class="cf-field">
              <span class="cf-field-label">设备号（可选）</span>
              <el-select v-model="form.deviceId" filterable allow-create default-first-option clearable placeholder="可留空，或选择 / 输入设备号" class="cf-field-control">
                <el-option v-for="d in devices" :key="d.deviceId" :label="d.deviceId" :value="d.deviceId" />
              </el-select>
            </div>

            <div class="cf-field">
              <span class="cf-field-label">备注 <i>*</i></span>
              <el-input v-model="form.remark" placeholder="如：手机人工支付，订单备注 xxx" maxlength="200" clearable @keyup.enter="submit" />
            </div>
          </div>
          <p v-if="!hasTenant" class="cf-dialog-warn">当前登录账号未绑定租户，无法记账</p>
        </template>

        <div v-else class="cf-result">
          <div class="cf-result-head">
            <span class="cf-result-icon"><el-icon><CircleCheckFilled /></el-icon></span>
            <div class="cf-result-title">
              <strong>记账成功</strong>
              <p>该笔已从所选支付宝账号余额中扣减，账号余额与两份流水已同步刷新。</p>
            </div>
          </div>
          <div class="cf-result-grid">
            <div class="cf-result-item">
              <span>人工单号</span>
              <strong class="cf-mono">{{ result.rechargeNo || '-' }}</strong>
            </div>
            <div class="cf-result-item">
              <span>扣前余额</span>
              <strong>{{ formatBalance(result.beforeBalance) }}</strong>
            </div>
            <div class="cf-result-item">
              <span>扣后余额</span>
              <strong>{{ formatBalance(result.afterBalance) }}</strong>
            </div>
          </div>
          <p v-if="result.beforeBalance == null" class="cf-result-note">余额暂未获取，仍可记账；本次不产生扣前 / 扣后金额。</p>
        </div>
      </div>

      <template #footer>
        <div class="cf-dialog-footer">
          <span class="cf-footer-note"><i>*</i> 为必填项 · 提交后不可撤销</span>
          <div class="cf-footer-buttons">
            <template v-if="!result">
              <el-button @click="dialogVisible = false">取消</el-button>
              <el-button type="primary" :icon="Check" :loading="saving" :disabled="!hasTenant" @click="submit">提交记账</el-button>
            </template>
            <template v-else>
              <el-button @click="startAnother">再记一单</el-button>
              <el-button type="primary" :icon="Check" @click="dialogVisible = false">完成</el-button>
            </template>
          </div>
        </div>
      </template>
    </el-dialog>


  </div>
</template>

<script setup>
import { ref, reactive, computed, watch, onMounted, onUnmounted } from 'vue'
import { ElMessage } from 'element-plus'
import { Search, Refresh, Plus, Check, InfoFilled, CircleCheckFilled } from '@element-plus/icons-vue'
import { useAuthStore } from '@/stores/auth'
import {
  alipayAccountList,
  androidDeviceList,
  createManualRecharge,
  getManualRechargeList,
  getAlipayBalanceLedger
} from '@/api/api.js'

/*
 * 本板块自带全部状态与接口调用，不读写 Finance.vue 的任何状态。
 * 记账 / 两份列表接口按登录 Token 推断租户（不传 tenantId）；
 * 只有 alipay_account/list 需要显式 tenantId，取自 authStore，
 * 与 Link.vue 抽屉里 configTenantId 的语义一致。
 */
const props = defineProps({
  /** 从「链接管控 → 支付宝账号 → 流水」跳转时带入的账号 */
  initialAccount: { type: String, default: '' }
})

const authStore = useAuthStore()
const tenantId = computed(() => String(authStore.tenantId || ''))
const hasTenant = computed(() => Boolean(tenantId.value))
const tenantLabel = computed(() => tenantId.value || '未绑定租户')

const accounts = ref([])
const devices = ref([])
const accountsLoading = ref(false)

const form = ref({ alipayAccount: '', amount: null, deviceId: '', remark: '' })
const saving = ref(false)
const result = ref(null)
const dialogVisible = ref(false)
const dialogWidth = ref('600px')
const view = ref('orders')

const orders = ref([])
const orderTotal = ref(0)
const ordersLoading = ref(false)
const orderPagination = reactive({ pageIndex: 1, pageSize: 20 })
const rechargeFilters = reactive({ alipayAccount: '', deviceId: '', dateRange: [] })

const ledger = ref([])
const ledgerTotal = ref(0)
const ledgerLoading = ref(false)
const ledgerPagination = reactive({ pageIndex: 1, pageSize: 20 })
const ledgerFilters = reactive({ alipayAccount: '', changeType: 'manual_deduct', dateRange: [] })

function formatMoney(value) {
  const num = Number(value)
  return Number.isFinite(num) ? num.toFixed(2) : '-'
}

/** 余额只接受有限数值；空串 / 非数值一律视为「暂未获取」，避免显示 ¥0.00 或 ¥NaN */
function parseBalance(raw) {
  if (raw === null || raw === undefined || raw === '') return null
  const num = Number(raw)
  return Number.isFinite(num) ? num : null
}

/** before/afterBalance 为 null 表示余额暂未获取，不能显示成 ¥0.00；
 *  非数值（NaN / 异常字符串）同样按「暂未获取」处理，避免渲染出 ¥NaN。 */
function formatBalance(value) {
  if (value === null || value === undefined || value === '') return '暂未获取'
  const num = Number(value)
  return Number.isFinite(num) ? `¥${num.toFixed(2)}` : '暂未获取'
}

function formatTime(value) {
  if (!value) return '-'
  const num = Number(value)
  if (Number.isFinite(num) && num > 0) {
    const ms = num < 1e12 ? num * 1000 : num
    return new Date(ms).toLocaleString('zh-CN', { hour12: false })
  }
  return String(value)
}

function buildTimeParams(range) {
  if (Array.isArray(range) && range.length === 2 && range[0] && range[1]) {
    return { startTime: `${range[0]} 00:00:00`, endTime: `${range[1]} 23:59:59` }
  }
  return { startTime: '', endTime: '' }
}

/** 兼容 data.list[] / 顶层数组两种响应；total 缺失时退回本页条数 */
function extractPagedList(res) {
  const list = Array.isArray(res?.list) ? res.list : (Array.isArray(res) ? res : [])
  const rawTotal = Number(res?.total ?? res?.count ?? list.length)
  return { list, total: Number.isFinite(rawTotal) ? rawTotal : list.length }
}

async function loadAccounts() {
  // 账号列表按 tenantId 查询（其余记账/流水接口由 Token 推断），没有租户时不发请求
  if (!tenantId.value) { accounts.value = []; return }
  accountsLoading.value = true
  try {
    const res = await alipayAccountList({ tenantId: tenantId.value })
    const list = Array.isArray(res?.list) ? res.list : (Array.isArray(res) ? res : [])
    accounts.value = list.map(item => {
      const balance = parseBalance(item.balance)
      return {
        alipayAccount: String(item.alipayAccount || ''),
        hasPassword: Boolean(item.hasPassword),
        balance,
        balanceText: String(item.balanceText || (balance === null ? '暂未获取' : `¥${balance.toFixed(2)}`)),
        belowThreshold: Boolean(item.belowThreshold)
      }
    })
  } catch (error) {
    console.error('获取支付宝账号列表失败:', error)
    ElMessage.error(error?.message || '获取支付宝账号列表失败')
  } finally { accountsLoading.value = false }
}

async function loadDevices() {
  if (!tenantId.value) { devices.value = []; return }
  try {
    const res = await androidDeviceList({ tenantId: tenantId.value })
    const list = Array.isArray(res?.list) ? res.list : (Array.isArray(res) ? res : [])
    devices.value = list
      .map(item => String(item.deviceId || ''))
      .filter(Boolean)
      .map(deviceId => ({ deviceId }))
  } catch (error) {
    console.error('获取安卓设备列表失败:', error)
    // 设备号是可选字段，拉取失败不阻断记账，仅提示可手动输入
    ElMessage.warning('获取设备列表失败，设备号仍可手动输入')
  }
}

function resetForm() {
  form.value = { alipayAccount: '', amount: null, deviceId: '', remark: '' }
  result.value = null
}

/** 打开弹窗前清掉上一次的结果与表单，避免上次记账的回执残留 */
function openCreateDialog() {
  resetForm()
  dialogVisible.value = true
}

/** 回执页点「再记一单」：留在弹窗里继续录下一笔 */
function startAnother() {
  resetForm()
}

/** 提交中禁止任何方式关闭弹窗，避免请求在途时状态错乱 */
function beforeDialogClose(done) {
  if (saving.value) return
  done()
}

/**
 * 点遮罩关闭的兜底判定。
 * Element Plus 的 close-on-click-modal 依赖 useSameTarget：只有 mousedown 与 mouseup
 * 都落在 .el-overlay-dialog 上才算一次点击，按下/抬起跨到弹窗面板、触控板轻点漂移
 * 都会漏掉，表现就是「点旁边没反应」。这里按最终点击目标再判一次：
 * 在遮罩层内、且不在弹窗面板内，才关闭。
 */
function handleMaskClick(event) {
  if (!dialogVisible.value || saving.value) return
  const target = event.target
  if (!(target instanceof Element)) return
  if (target.closest('.el-dialog')) return
  const overlay = target.closest('.el-overlay')
  if (!overlay || !overlay.querySelector('.cf-dialog')) return
  dialogVisible.value = false
}

/** 弹窗关闭后清掉回执，下次打开是干净表单 */
function onDialogClosed() {
  result.value = null
}

async function submit() {
  if (!hasTenant.value) return ElMessage.warning('当前登录账号未绑定租户，无法记账')
  const alipayAccount = form.value.alipayAccount
  if (!alipayAccount) return ElMessage.warning('请选择支付宝账号')
  const amount = Number(form.value.amount)
  if (!Number.isFinite(amount) || amount <= 0) return ElMessage.warning('请输入大于 0 的实付金额')
  const remark = form.value.remark.trim()
  if (!remark) return ElMessage.warning('备注必填')
  if (saving.value) return

  saving.value = true
  try {
    const payload = { alipayAccount, amount, remark }
    const deviceId = String(form.value.deviceId || '').trim()
    if (deviceId) payload.deviceId = deviceId
    const res = await createManualRecharge(payload)
    result.value = {
      rechargeNo: String(res?.rechargeNo || ''),
      beforeBalance: res?.beforeBalance ?? null,
      afterBalance: res?.afterBalance ?? null
    }
    ElMessage.success('人工充值单记账成功')
    // 成功后弹窗内展示回执，同时刷新该账号余额与两份列表（列表在弹窗背后，关掉即可看到）
    await Promise.all([loadAccounts(), loadOrders(), loadLedger()])
  } catch (error) {
    console.error('新建人工充值单失败:', error)
    ElMessage.error(error?.message || '新建人工充值单失败')
  } finally { saving.value = false }
}

async function loadOrders() {
  ordersLoading.value = true
  try {
    const res = await getManualRechargeList({
      alipayAccount: rechargeFilters.alipayAccount.trim(),
      deviceId: rechargeFilters.deviceId.trim(),
      ...buildTimeParams(rechargeFilters.dateRange),
      pageIndex: orderPagination.pageIndex,
      pageSize: orderPagination.pageSize
    })
    const { list, total } = extractPagedList(res)
    orders.value = list.map(item => ({
      rechargeNo: String(item.rechargeNo || ''),
      alipayAccount: String(item.alipayAccount || ''),
      deviceId: String(item.deviceId || ''),
      amount: item.amount ?? 0,
      beforeBalance: item.beforeBalance ?? null,
      afterBalance: item.afterBalance ?? null,
      remark: String(item.remark || ''),
      operator: String(item.operator || ''),
      createTime: item.createTime || ''
    }))
    orderTotal.value = total
  } catch (error) {
    console.error('读取人工充值单列表失败:', error)
    ElMessage.error(error?.message || '读取人工充值单列表失败')
  } finally { ordersLoading.value = false }
}

async function loadLedger() {
  ledgerLoading.value = true
  try {
    const res = await getAlipayBalanceLedger({
      alipayAccount: ledgerFilters.alipayAccount.trim(),
      changeType: ledgerFilters.changeType,
      ...buildTimeParams(ledgerFilters.dateRange),
      pageIndex: ledgerPagination.pageIndex,
      pageSize: ledgerPagination.pageSize
    })
    const { list, total } = extractPagedList(res)
    ledger.value = list.map(item => ({
      refNo: String(item.refNo || ''),
      alipayAccount: String(item.alipayAccount || ''),
      amount: Number(item.amount ?? 0),
      beforeBalance: item.beforeBalance ?? null,
      afterBalance: item.afterBalance ?? null,
      changeType: String(item.changeType || ''),
      remark: String(item.remark || ''),
      operator: String(item.operator || ''),
      createTime: item.createTime || ''
    }))
    ledgerTotal.value = total
  } catch (error) {
    console.error('读取支付宝余额流水失败:', error)
    ElMessage.error(error?.message || '读取支付宝余额流水失败')
  } finally { ledgerLoading.value = false }
}

function switchView(next) {
  if (view.value === next) return
  view.value = next
  if (next === 'orders') loadOrders()
  else loadLedger()
}

function searchRecharge() {
  orderPagination.pageIndex = 1
  loadOrders()
}

function resetRechargeFilters() {
  rechargeFilters.alipayAccount = ''
  rechargeFilters.deviceId = ''
  rechargeFilters.dateRange = []
  searchRecharge()
}

function searchLedger() {
  ledgerPagination.pageIndex = 1
  loadLedger()
}

function resetLedgerFilters() {
  ledgerFilters.alipayAccount = ''
  ledgerFilters.changeType = 'manual_deduct'
  ledgerFilters.dateRange = []
  searchLedger()
}

/** 改每页条数时回到第一页，否则会带着旧页码请求到空页。
 *  页号变化会触发 current-change 自行加载，已在第一页时才手动补一次，避免重复请求。 */
function changeOrderPageSize() {
  if (orderPagination.pageIndex !== 1) orderPagination.pageIndex = 1
  else loadOrders()
}

function changeLedgerPageSize() {
  if (ledgerPagination.pageIndex !== 1) ledgerPagination.pageIndex = 1
  else loadLedger()
}

function syncDialogWidth() {
  dialogWidth.value = window.innerWidth <= 700 ? 'calc(100vw - 24px)' : '600px'
}

/** 从「链接管控 → 流水」带入账号：落在扣除流水并预填筛选。
 *  reload=true 用于组件被复用（同名路由 query 变化）时重新拉列表。 */
function applyInitialAccount(account, reload = false) {
  const next = String(account || '').trim()
  if (!next) return
  ledgerFilters.alipayAccount = next
  view.value = 'ledger'
  ledgerPagination.pageIndex = 1
  if (reload) loadLedger()
}

onMounted(() => {
  syncDialogWidth()
  window.addEventListener('resize', syncDialogWidth)
  document.addEventListener('click', handleMaskClick)
  applyInitialAccount(props.initialAccount)
  loadAccounts()
  loadDevices()
  // 只拉当前视图对应的列表；另一份在切过去时由 switchView 触发，避免首屏双请求
  if (view.value === 'orders') loadOrders()
  else loadLedger()
})

// Vue Router 复用组件实例时 onMounted 不再触发，账号变化需单独同步
watch(() => props.initialAccount, (account) => applyInitialAccount(account, true))

onUnmounted(() => {
  window.removeEventListener('resize', syncDialogWidth)
  document.removeEventListener('click', handleMaskClick)
})
</script>

<style scoped>
.cf-panel {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 2px 0 8px;
}

/* 一行式口径说明 + 主操作 */
.cf-notice {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  padding: 9px 14px;
  border: 1px solid var(--app-accent-border);
  border-radius: 10px;
  background: var(--app-accent-soft);
  font-size: 12px;
  line-height: 1.6;
  color: var(--app-text-secondary);
}
.cf-notice-dot { width: 6px; height: 6px; flex: 0 0 6px; border-radius: 50%; background: var(--app-accent); }
.cf-notice-text { flex: 1; min-width: 200px; }
.cf-notice-text strong { color: var(--app-accent-strong); font-weight: 600; }
.cf-notice-tag {
  flex: none;
  padding: 3px 9px;
  border: 1px solid var(--app-accent-border);
  border-radius: 999px;
  background: var(--app-bg-elevated);
  color: var(--app-accent-strong);
  font-size: 11px;
  font-weight: 600;
}
.cf-notice .el-button,
.cf-notice :deep(.el-button) { margin-left: auto; }

/* 卡片 */
.cf-card {
  padding: 16px 18px 18px;
  border: 1px solid var(--app-border);
  border-radius: 14px;
  background: var(--app-bg-elevated);
  box-shadow: 0 2px 10px rgba(31, 45, 61, .03);
}
.cf-card-compact { padding: 13px 16px 15px; }

.cf-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  margin-bottom: 14px;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--app-border);
}
.cf-card-compact .cf-card-head { margin-bottom: 11px; padding-bottom: 9px; }

/* 渠道流水：视图切换是导航而非操作，跟标题同侧左对齐；
   竖分隔线把「卡片名」与「看哪份流水」分开，右侧留白给下方工具栏的操作区 */
.cf-card-head-switch { justify-content: flex-start; gap: 14px; }
.cf-head-divider {
  width: 1px;
  height: 18px;
  flex: none;
  background: var(--app-border);
}
.cf-card-head-switch .cf-segmented { flex: none; }

.cf-card-title {
  display: flex;
  align-items: center;
  gap: 9px;
  font-size: 14px;
  font-weight: 700;
  color: var(--app-text-primary);
}
.cf-dot { width: 4px; height: 14px; border-radius: 3px; background: var(--app-text-muted); }
.cf-dot-accent { background: var(--app-accent); }
.cf-card-sub { font-size: 11px; color: var(--app-text-muted); }
.cf-card-actions { display: flex; align-items: center; gap: 10px; }
.cf-tenant-hint { font-size: 11px; color: var(--app-text-muted); }

/* 账号余额：横向紧凑条 */
.cf-account-strip { display: flex; flex-wrap: wrap; gap: 9px; min-height: 42px; }
.cf-account {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 7px 12px;
  border: 1px solid var(--app-border);
  border-radius: 9px;
  background: var(--app-bg-subtle);
  transition: border-color .18s;
}
.cf-account:hover { border-color: var(--app-accent-border); }
.cf-account.is-low { border-color: var(--el-color-danger); background: var(--el-color-danger-light-9); }
.cf-account-label { font-size: 11px; color: var(--app-text-muted); word-break: break-all; }
.cf-account-value { font-size: 15px; font-weight: 700; color: var(--app-text-primary); font-variant-numeric: tabular-nums; }
.cf-account-meta, .cf-low-badge { font-size: 11px; color: var(--app-text-muted); }
.cf-low-badge { font-weight: 600; color: var(--el-color-danger); }
.cf-account-empty { padding: 8px 2px; font-size: 12px; color: var(--app-text-muted); }

/* 弹窗内的表单 */
.cf-dialog-body { padding-top: 0; }
.cf-dialog-tip {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  margin: 0 0 18px;
  padding: 10px 12px;
  border: 1px solid var(--app-accent-border);
  border-radius: 9px;
  background: var(--app-accent-soft);
  font-size: 12px;
  line-height: 1.65;
  color: var(--app-text-secondary);
}
.cf-dialog-tip .el-icon,
.cf-dialog-tip :deep(.el-icon) { flex: none; margin-top: 2px; font-size: 14px; color: var(--app-accent-strong); }

.cf-dialog-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px 14px; }
.cf-field { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
.cf-field-label { font-size: 12px; font-weight: 600; color: var(--app-text-primary); }
.cf-field-label i { font-style: normal; margin-left: 2px; color: var(--el-color-danger); }
.cf-field-control { width: 100%; }
/* el-select / el-input-number 的原始宽度由组件内部样式决定，
   弹窗内容 teleport 到 body，用 :deep() 保证 scoped 规则命中其根节点 */
.cf-dialog-body :deep(.el-select),
.cf-dialog-body :deep(.el-input-number) { width: 100%; }
.cf-dialog-warn { margin: 12px 0 0; font-size: 12px; font-weight: 600; color: var(--el-color-warning); }

/* 提交回执：完成态，不再是一行挤在一起的文字 */
.cf-result { padding: 2px 0 0; }
.cf-result-head { display: flex; align-items: center; gap: 12px; margin-bottom: 18px; }
.cf-result-icon {
  display: grid;
  place-items: center;
  width: 42px;
  height: 42px;
  flex: 0 0 42px;
  border-radius: 50%;
  background: var(--el-color-success-light-9);
  color: var(--el-color-success);
}
.cf-result-icon :deep(.el-icon) { font-size: 24px; }
.cf-result-title strong { display: block; font-size: 15px; font-weight: 700; color: var(--app-text-primary); }
.cf-result-title p { margin: 4px 0 0; font-size: 12px; line-height: 1.6; color: var(--app-text-secondary); }
.cf-result-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; }
.cf-result-item {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 11px 12px;
  border: 1px solid var(--app-border);
  border-radius: 9px;
  background: var(--app-bg-subtle);
}
.cf-result-item span { font-size: 11px; color: var(--app-text-muted); }
.cf-result-item strong { font-size: 13px; font-weight: 600; color: var(--app-text-primary); word-break: break-all; }
.cf-result-note { margin: 12px 0 0; font-size: 11px; color: var(--el-color-warning); }

/* 底部：左侧补一句必填说明，按钮组右对齐，避免大面积空白 */
.cf-dialog-footer { display: flex; align-items: center; justify-content: space-between; gap: 12px; width: 100%; }
.cf-footer-note { font-size: 11px; color: var(--app-text-muted); }
.cf-footer-note i { font-style: normal; color: var(--el-color-danger); }
.cf-footer-buttons { display: flex; align-items: center; gap: 8px; }
.cf-footer-buttons :deep(.el-button + .el-button) { margin-left: 0; }

.cf-mono { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 11px; }

/* 子视图切换 */
.cf-segmented {
  display: inline-flex;
  gap: 2px;
  padding: 3px;
  border: 1px solid var(--app-border);
  border-radius: 9px;
  background: var(--app-bg-subtle);
}
.cf-segmented button {
  appearance: none;
  padding: 6px 15px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  font: inherit;
  font-size: 12px;
  color: var(--app-text-secondary);
  cursor: pointer;
  transition: background .15s, color .15s;
}
.cf-segmented button:hover { color: var(--app-accent-strong); }
.cf-segmented button.active {
  background: var(--app-accent-soft);
  color: var(--app-accent-strong);
  font-weight: 600;
  box-shadow: inset 0 0 0 1px var(--app-accent-border);
}
.cf-segmented button:focus-visible { outline: 2px solid var(--app-accent); outline-offset: 1px; }

/* 工具栏 */
.cf-toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin-bottom: 14px; }
.cf-toolbar .cf-input { width: 190px; }
.cf-toolbar .cf-type-select { width: 150px; }
.cf-toolbar :deep(.el-date-editor.cf-date-range) { width: 280px; }
.cf-toolbar-actions { display: flex; align-items: center; gap: 8px; margin-left: auto; }
.cf-toolbar-actions :deep(.el-button + .el-button) { margin-left: 0; }

/* 表格 */
.cf-table { width: 100%; }
.cf-table :deep(th.el-table__cell) { background: var(--app-bg-subtle); font-weight: 600; }
.cf-table :deep(.el-table__cell) { padding: 8px 0; }
.cf-strong { font-weight: 600; color: var(--app-text-primary); }
.cf-amount { font-weight: 600; color: var(--app-text-primary); }
.cf-amount-negative { font-weight: 600; color: var(--el-color-danger); }
.cf-pair { display: flex; align-items: center; flex-wrap: wrap; gap: 5px; font-size: 11px; color: var(--app-text-secondary); }
.cf-arrow { color: var(--app-text-muted); }
.cf-unknown { color: var(--app-text-muted); }

.cf-pagination {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-top: 14px;
  font-size: 11px;
  color: var(--app-text-muted);
}
.cf-footnote {
  margin-top: 14px;
  padding-top: 10px;
  border-top: 1px dashed var(--app-border);
  font-size: 11px;
  line-height: 1.7;
  color: var(--app-text-muted);
}

@media (max-width: 900px) {
  .cf-notice-tag { display: none; }
  .cf-toolbar .cf-input { width: 100%; }
  .cf-toolbar :deep(.el-date-editor.cf-date-range) { width: 100%; }
  .cf-toolbar-actions { margin-left: 0; width: 100%; }
}

@media (max-width: 700px) {
  .cf-notice .el-button,
  .cf-notice :deep(.el-button) { margin-left: 0; width: 100%; }
  .cf-dialog-grid { grid-template-columns: 1fr; }
  .cf-result-grid { grid-template-columns: 1fr; }
  .cf-dialog-footer { flex-direction: column; align-items: stretch; }
  .cf-footer-buttons { justify-content: flex-end; }
  .cf-card { padding: 14px 13px 16px; }
  .cf-card-head { flex-direction: column; align-items: flex-start; }
  .cf-card-head-switch { gap: 10px; }
  .cf-head-divider { display: none; }
  .cf-pagination { flex-direction: column; align-items: flex-start; }
}
</style>

<!-- 弹窗内部 DOM 由 Element 生成并 teleport 到 body，scoped 样式命中不到；
     这里用 .cf-dialog 限定作用域，只影响本弹窗，不动项目全局弹窗规范 -->
<style>
.cf-dialog.fixed-body-dialog.el-dialog > .el-dialog__body {
  padding: 16px 22px 18px;
}
.cf-dialog.fixed-body-dialog.el-dialog > .el-dialog__footer {
  padding: 14px 22px 16px;
}
.cf-dialog .el-input__wrapper,
.cf-dialog .el-select__wrapper {
  min-height: 38px;
  border-radius: 10px;
}
.cf-dialog .el-input__inner,
.cf-dialog .el-select__placeholder {
  font-size: 13px;
}
@media (max-width: 700px) {
  .cf-dialog.fixed-body-dialog.el-dialog > .el-dialog__body,
  .cf-dialog.fixed-body-dialog.el-dialog > .el-dialog__footer {
    padding-left: 14px;
    padding-right: 14px;
  }
}
</style>
