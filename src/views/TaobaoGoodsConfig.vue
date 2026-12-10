<template>
  <div class="config-page">
    <header class="page-head">
      <div>
        <div class="breadcrumb">
          <el-button link @click="goBack">淘宝商品中心</el-button>
          <el-icon><ArrowRight /></el-icon>
          <span>配置管理</span>
        </div>
        <h1>{{ product?.title || '淘宝商品' }} · 配置管理</h1>
        <p>商品 ID：{{ productId }}
          <el-tag v-if="product" size="small" :type="product.status === 1 ? 'success' : 'info'" effect="plain">
            {{ statusLabel(product.status) }}
          </el-tag>
        </p>
      </div>
      <div class="head-actions">
        <el-button class="app-back-btn" :icon="ArrowLeft" @click="goBack">返回</el-button>
        <el-button :loading="loading" :disabled="busy" @click="loadProduct">刷新列表</el-button>
        <el-button type="primary" :disabled="!product || busy || loading" @click="updateProduct">更新商品</el-button>
      </div>
    </header>

    <el-alert v-if="errorText" class="notice" :title="errorText" type="error" :closable="false" show-icon />
    <section class="config-panel">
      <div class="panel-head">
        <div>
          <h2>SKU 配置列表</h2>
          <p>配置 Code 用于上游下单；停用的 SKU 仍保留历史订单映射</p>
          <p>当前显示 {{ filteredConfigs.length }} / {{ configs.length }} 个配置</p>
        </div>
        <el-input v-model="keyword" class="config-search" placeholder="搜索规格 / SKU ID / 配置 Code" clearable :prefix-icon="Search" aria-label="搜索规格、SKU ID 或配置 Code" />
      </div>
      <el-table v-loading="loading" :data="filteredConfigs" class="config-table">
        <el-table-column label="商品 ID" min-width="150" show-overflow-tooltip>
          <template #default>{{ productId }}</template>
        </el-table-column>
        <el-table-column prop="skuName" label="规格" min-width="180" show-overflow-tooltip />
        <el-table-column prop="skuId" label="SKU ID" min-width="170" show-overflow-tooltip />
        <el-table-column label="价格（元）" min-width="110">
          <template #default="{ row }">{{ row.price === '' || row.price == null ? '-' : row.price }}</template>
        </el-table-column>
        <el-table-column label="配置 Code" min-width="230">
          <template #default="{ row }">
            <span class="code">{{ row.socCode || '-' }}</span>
            <el-tooltip v-if="row.socCode" content="复制配置 Code" placement="top">
              <el-button class="copy-code-btn" type="primary" link :aria-label="`复制配置 Code ${row.socCode}`" @click="copyCode(row.socCode)">
                <el-icon><CopyDocument /></el-icon>
              </el-button>
            </el-tooltip>
          </template>
        </el-table-column>
        <el-table-column label="状态" width="100">
          <template #default="{ row }">
            <el-tag :type="row.status === 1 ? 'success' : 'info'" effect="plain">{{ statusLabel(row.status) }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="90" align="right">
          <template #default="{ row }">
            <el-button v-if="row.status === 1" type="danger" link :disabled="busy || loading" @click="disableSku(row)">停用</el-button>
          </template>
        </el-table-column>
        <template #empty>
          <div class="empty-state">
            <div class="empty-icon"><el-icon><Collection /></el-icon></div>
            <strong>{{ errorText ? '无法加载 SKU 配置' : !product ? '未找到商品' : keyword.trim() ? '未找到匹配配置' : '暂无 SKU 配置' }}</strong>
            <span>{{ errorText ? '请检查提示后刷新列表' : !product ? '请返回商品中心检查商品 ID' : keyword.trim() ? '请调整或清除搜索条件' : '可尝试更新商品' }}</span>
          </div>
        </template>
      </el-table>
    </section>
  </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { ArrowLeft, ArrowRight, Collection, CopyDocument, Search } from '@element-plus/icons-vue'
import { deleteTaobaoSku, listTaobaoGoods, saveTaobaoGoods } from '@/api/taobaoGoods'
import { useAuthStore } from '@/stores/auth'

const route = useRoute()
const router = useRouter()
const productId = computed(() => String(route.params.productId || ''))
const product = ref(null)
const loading = ref(false)
const busy = ref(false)
const errorText = ref('')
const configs = computed(() => Array.isArray(product.value?.skus) ? product.value.skus : [])
const keyword = ref('')
const filteredConfigs = computed(() => {
  const query = keyword.value.trim().toLowerCase()
  return query ? configs.value.filter(sku =>
    [sku.skuName, sku.skuId, sku.socCode].some(value => String(value ?? '').toLowerCase().includes(query)),
  ) : configs.value
})
let requestVersion = 0

function goBack() {
  router.push({ name: 'TaobaoGoods' })
}

function statusLabel(status) {
  return status === 1 ? '在售' : status === 0 ? '已停用' : '未知'
}

function applyList(list, id) {
  product.value = list.find(item => String(item.itemId) === id) || null
  errorText.value = !product.value ? '商品不存在，请返回商品中心检查商品 ID' :
    !Array.isArray(product.value.skus) ? '商品接口未返回有效的 SKU 列表' : ''
}

async function loadProduct() {
  const id = productId.value
  const version = ++requestVersion
  if (!id) {
    product.value = null
    errorText.value = '缺少商品 ID'
    loading.value = false
    return
  }
  loading.value = true
  errorText.value = ''
  try {
    const result = await listTaobaoGoods()
    if (version === requestVersion) applyList(result.list, id)
  } catch (error) {
    if (version === requestVersion) {
      product.value = null
      errorText.value = error.message || '获取商品配置失败'
    }
  } finally {
    if (version === requestVersion) loading.value = false
  }
}

async function updateProduct() {
  if (!product.value || busy.value || loading.value) return
  const id = productId.value
  try {
    await ElMessageBox.confirm('更新会重新启用仍存在的 SKU，并停用已消失的 SKU；原有配置 Code 保持不变。', '更新商品', {
      type: 'warning', confirmButtonText: '确认更新', cancelButtonText: '取消',
    })
  } catch (error) {
    if (error === 'cancel' || error === 'close') return
    throw error
  }
  if (busy.value || loading.value || !product.value || id !== productId.value) return
  busy.value = true
  try {
    if (!window.taobaoGoodsBrowser?.openPreview) {
      throw new Error('当前环境不支持商品拉取，请在桌面端使用')
    }
    const result = await window.taobaoGoodsBrowser.openPreview({
      url: `https://detail.tmall.com/item.htm?id=${encodeURIComponent(id)}`,
      tenantId: useAuthStore().tenantId,
    })
    if (!result) return
    const missing = result.skus.filter(sku => !/^\d+(?:\.\d+)?$/.test(String(sku.price || '')))
    if (missing.length) {
      throw new Error(`有 ${missing.length} 个 SKU 缺价格，请返回商品中心拉取并逐条补价`)
    }
    await saveTaobaoGoods(result)
    const list = await listTaobaoGoods()
    if (id === productId.value) applyList(list.list, id)
    ElMessage.success('商品已更新，原有配置 Code 保持不变')
  } catch (error) {
    ElMessage.error(error.message || '更新商品失败')
  } finally {
    busy.value = false
  }
}

async function disableSku(sku) {
  if (busy.value || loading.value || sku.status !== 1) return
  const id = productId.value
  if (sku.id === undefined || sku.id === null) {
    ElMessage.error('该 SKU 缺少内部行 ID，无法停用')
    return
  }
  try {
    await ElMessageBox.confirm(`停用「${sku.skuName || sku.skuId}」？对应配置 Code 将不能再购买，历史订单映射仍保留。`, '停用 SKU', {
      type: 'warning', confirmButtonText: '确认停用', cancelButtonText: '取消',
    })
  } catch (error) {
    if (error === 'cancel' || error === 'close') return
    throw error
  }
  if (busy.value || loading.value || id !== productId.value) return
  busy.value = true
  try {
    const result = await deleteTaobaoSku(sku.id)
    if (id === productId.value) applyList(result.list, id)
    ElMessage.success('SKU 已停用')
  } catch (error) {
    ElMessage.error(error.message || '停用 SKU 失败')
  } finally {
    busy.value = false
  }
}

async function copyCode(code) {
  try {
    await navigator.clipboard.writeText(String(code))
    ElMessage.success('配置 Code 已复制')
  } catch {
    ElMessage.warning('复制失败，请手动复制')
  }
}

watch(productId, loadProduct, { immediate: true })
</script>

<style scoped>
.config-page { min-height: 100%; padding: 28px 30px 42px; color: var(--app-text-primary); }
.page-head, .head-actions, .breadcrumb { display: flex; align-items: center; gap: 12px; }
.page-head { justify-content: space-between; margin-bottom: 24px; }
.breadcrumb { gap: 6px; margin-bottom: 10px; color: var(--app-text-secondary); font-size: 12px; }
h1, h2, p { margin: 0; }
h1 { font-size: 24px; overflow-wrap: anywhere; }
h2 { font-size: 16px; }
.page-head p, .panel-head p { margin-top: 6px; color: var(--app-text-secondary); font-size: 12px; }
.page-head p .el-tag { margin-left: 8px; }
.head-actions { flex-shrink: 0; }
.head-actions .el-button + .el-button { margin-left: 0; }
.notice { margin-bottom: 20px; }
.config-panel { padding: 20px; border: 1px solid var(--app-border); border-radius: 16px; background: var(--app-bg-elevated); }
.panel-head { display: flex; align-items: center; justify-content: space-between; gap: 16px; margin-bottom: 18px; }
.config-search { width: 260px; max-width: 100%; }
.code { font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.copy-code-btn { margin-left: 4px; font-size: 15px; vertical-align: middle; }
.empty-state { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 9px; min-height: 260px; color: var(--app-text-secondary); text-align: center; }
.empty-icon { display: grid; width: 48px; height: 48px; margin-bottom: 4px; place-items: center; border-radius: 14px; color: var(--app-accent); background: var(--app-accent-soft); font-size: 23px; }
.empty-state strong { color: var(--app-text-primary); font-size: 13px; }
.empty-state span { font-size: 12px; }
@media (max-width: 700px) {
  .config-page { padding: 20px 16px 30px; }
  .page-head { align-items: flex-start; flex-direction: column; }
  .head-actions { flex-wrap: wrap; }
  .panel-head { align-items: flex-start; flex-direction: column; }
  .config-panel { padding: 16px; }
}
</style>
