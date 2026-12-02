/**
 * 财务页数值格式化工具。
 * 父组件 Finance.vue 与拆出的展示子组件共用，避免同一份展示逻辑被复制多遍。
 */

export function formatNumber(value) {
  return Number(value || 0).toLocaleString('zh-CN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })
}

export function formatInteger(value) {
  return Number(value || 0).toLocaleString('zh-CN')
}

export function getDiffClass(value) {
  if (value > 0) return 'diff-positive'
  if (value < 0) return 'diff-negative'
  return 'diff-zero'
}
