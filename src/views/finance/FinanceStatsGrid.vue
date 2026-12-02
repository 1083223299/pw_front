<template>
  <section class="sg-grid">
    <div
        v-for="card in cards"
        :key="card.key"
        class="sg-card"
        :class="`sg-${card.tone}`"
    >
      <div class="sg-top">
        <div class="sg-icon">
          <el-icon><component :is="card.icon" /></el-icon>
        </div>
        <span class="sg-label">{{ card.label }}</span>
        <el-tooltip v-if="card.tip" :content="card.tip" placement="top" :show-after="200">
          <span class="sg-help"><el-icon><QuestionFilled /></el-icon></span>
        </el-tooltip>
        <span v-if="card.badge" class="sg-badge" :class="`sg-badge-${card.direction}`">{{ card.badge }}</span>
      </div>

      <div class="sg-value" :class="[card.valueClass, { 'sg-value-diff': card.key === 'diff' }]">
        <span v-if="card.currency" class="sg-currency">¥</span><span v-if="card.sign" class="sg-sign">{{ card.sign }}</span>{{ card.value }}
      </div>

      <div class="sg-footer">
        <span class="sg-bar" />
        <span>{{ card.hint }}</span>
      </div>
    </div>
  </section>
</template>

<script setup>
import { computed } from 'vue'
import { ElTooltip } from 'element-plus'
import { Document, Wallet, Coin, Tickets, Iphone, QuestionFilled } from '@element-plus/icons-vue'
import { formatNumber, formatInteger, getDiffClass } from './format.js'

const props = defineProps({
  summary: { type: Object, required: true }
})

// 原来模板里 5 张卡是 5 段重复 HTML；改为数据驱动，新增/改文案只动这一处。
const cards = computed(() => {
  const s = props.summary || {}
  const diff = Number(s.difference || 0)
  const absDiff = Math.abs(diff)

  // 「总差额」是唯一带方向的指标。只给一个孤零零的负号 + 红色，用户无法判断
  // 是亏了、多付了还是数据不对；这里把方向、结论、口径一次性补齐。
  const diffDirection = diff < 0 ? 'less' : diff > 0 ? 'more' : 'flat'
  const diffBadge = diff < 0 ? '实付偏高' : diff > 0 ? '实付偏低' : '持平'
  const diffHint = diff === 0
    ? '订单金额与实付一致'
    : `实付${diff < 0 ? '高于' : '低于'}订单 ¥${formatNumber(absDiff)} · 待核对`
  const diffTip = '汇总口径：所选时间范围内的「平台订单金额 − 实际充值金额」，由统计接口返回。支付未成功的订单是否计入由后端决定，与下方列表当前分页可见行没有加总关系；盈亏判断还需结合允许亏损金额。'

  return [
    {
      key: 'order', label: '平台订单总额', tone: 'blue', icon: Document,
      currency: true, value: formatNumber(s.orderAmount),
      hint: '所选时间范围内的订单金额'
    },
    {
      key: 'pay', label: '实际充值总额', tone: 'green', icon: Wallet,
      currency: true, value: formatNumber(s.payAmount),
      hint: '手机支付宝实际支付金额'
    },
    {
      key: 'diff', label: '总差额', tone: 'orange', icon: Coin,
      direction: diffDirection, badge: diffBadge, tip: diffTip,
      currency: true, sign: diff > 0 ? '+' : diff < 0 ? '-' : '',
      value: formatNumber(Math.abs(diff)), valueClass: getDiffClass(diff),
      hint: diffHint
    },
    {
      key: 'count', label: '成功充值笔数', tone: 'purple', icon: Tickets,
      value: formatInteger(s.totalCount),
      hint: '所选时间范围内的成功充值笔数'
    },
    {
      key: 'device', label: '充值设备数', tone: 'cyan', icon: Iphone,
      value: formatInteger(s.deviceCount),
      hint: '参与充值的手机设备数量'
    }
  ]
})
</script>

<style scoped>
.sg-grid {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 14px;
  margin-bottom: 20px;
}

.sg-card {
  position: relative;
  min-width: 0;
  padding: 18px 18px 15px;
  border: 1px solid var(--app-border);
  border-radius: 15px;
  background: var(--app-bg-elevated);
  overflow: hidden;
  transition: transform .2s ease, box-shadow .2s ease, border-color .2s ease;
}

.sg-card::before {
  content: '';
  position: absolute;
  inset: 0 0 auto 0;
  height: 3px;
  background: var(--sg-accent, var(--app-accent));
  opacity: .85;
}

.sg-card:hover {
  transform: translateY(-3px);
  box-shadow: 0 12px 30px rgba(31, 45, 61, .09);
  border-color: var(--sg-accent, var(--app-accent-border));
}

.sg-blue    { --sg-accent: #4b8bf5; --sg-soft: #eaf2ff; }
.sg-green   { --sg-accent: #2fb37f; --sg-soft: #e7f8f0; }
.sg-orange  { --sg-accent: #e8933a; --sg-soft: #fff3e4; }
.sg-purple  { --sg-accent: #8b6ad8; --sg-soft: #f2ecff; }
.sg-cyan    { --sg-accent: #2fa8b8; --sg-soft: #e5f7fa; }

.sg-top {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 14px;
}

.sg-icon {
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  flex: 0 0 34px;
  border-radius: 10px;
  font-size: 17px;
  color: var(--sg-accent);
  background: var(--sg-soft);
}

/* 深色主题用半透明底，避免浅色块在深底上过亮（不用 color-mix，Electron 23 为 Chromium 110） */
html.dark .sg-blue .sg-icon { background: rgba(75, 139, 245, .18); }
html.dark .sg-green .sg-icon { background: rgba(47, 179, 127, .18); }
html.dark .sg-orange .sg-icon { background: rgba(232, 147, 58, .18); }
html.dark .sg-purple .sg-icon { background: rgba(139, 106, 216, .18); }
html.dark .sg-cyan .sg-icon { background: rgba(47, 168, 184, .18); }

.sg-label {
  font-size: 12px;
  font-weight: 600;
  color: var(--app-text-secondary);
  letter-spacing: .2px;
  white-space: nowrap;
}

.sg-help {
  display: inline-flex;
  align-items: center;
  flex: none;
  color: var(--app-text-muted);
  font-size: 13px;
  cursor: help;
  transition: color .18s;
}

.sg-help:hover { color: var(--app-accent-strong); }

/* 方向徽标：让红色数值有同色呼应，不再是橙卡里孤零零的一块红 */
.sg-badge {
  margin-left: auto;
  flex: none;
  padding: 2px 8px;
  border: 1px solid transparent;
  border-radius: 999px;
  font-size: 10px;
  font-weight: 600;
  line-height: 1.6;
  white-space: nowrap;
}

.sg-badge-flat {
  color: var(--app-text-muted);
  background: var(--app-bg-subtle);
  border-color: var(--app-border);
}

.sg-badge-more { color: #059669; background: #e7f8f0; }
.sg-badge-less { color: #ef4444; background: #fef0f0; }
html.dark .sg-badge-more { background: rgba(47, 179, 127, .18); }
html.dark .sg-badge-less { background: rgba(239, 68, 68, .16); }

.sg-value {
  font-size: 25px;
  font-weight: 700;
  line-height: 1.15;
  letter-spacing: -.5px;
  color: var(--app-text-primary);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.sg-currency {
  margin-right: 2px;
  font-size: 15px;
  font-weight: 600;
  color: var(--app-text-secondary);
}

.sg-sign { margin-right: 1px; }

/* 差额卡按「¥ + 正负号 + 数字」三段拼出 ¥-0.99（财务口径：符号在货币符号之后）。
   符号与货币跟随数值同色，避免一个金额里混两种颜色；¥ 后不留空隙。 */
.sg-value-diff .sg-sign { font-size: 16px; font-weight: 600; color: inherit; }
.sg-value-diff .sg-currency { color: inherit; opacity: .72; margin-right: 0; }

.sg-value.diff-positive { color: #2fb37f; }
.sg-value.diff-negative { color: var(--el-color-danger); }
.sg-value.diff-zero { color: var(--app-text-primary); }

.sg-footer {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 14px;
  padding-top: 11px;
  border-top: 1px dashed var(--app-border);
  font-size: 11px;
  line-height: 1.4;
  color: var(--app-text-muted);
}

.sg-bar {
  width: 3px;
  height: 12px;
  flex: none;
  border-radius: 2px;
  background: var(--sg-accent);
  opacity: .7;
}

@media (max-width: 1400px) {
  .sg-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
}

@media (max-width: 900px) {
  .sg-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
  .sg-value { font-size: 22px; }
}

@media (max-width: 700px) {
  .sg-grid { grid-template-columns: 1fr; }
  .sg-card { padding: 15px 16px 13px; }
  .sg-top { gap: 8px; }
}
</style>
