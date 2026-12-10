<template>
  <div class="taobao-goods-page">
    <header class="page-head">
      <div>
        <div class="eyebrow">TAOBAO GOODS</div>
        <h1>淘宝商品中心</h1>
        <p>查看淘宝商品，并管理各商品的 SKU 配置</p>
      </div>
      <div class="head-actions">
        <el-button class="app-back-btn" :icon="ArrowLeft" @click="router.push({ name: 'Parameter' })">返回</el-button>
        <el-button :loading="loading" :disabled="busy" @click="loadProducts">刷新列表</el-button>
        <el-button type="primary" :icon="Plus" :disabled="busy || loading" @click="importVisible = true">导入商品</el-button>
      </div>
    </header>

    <el-alert v-if="errorText" class="integration-notice" :title="errorText" type="error" :closable="false" show-icon />

    <section class="goods-panel">
      <div class="panel-head">
        <div>
          <h2>商品列表</h2>
          <p>选择商品进入配置管理；停用的商品仍可查看历史配置</p>
        </div>
        <div class="view-controls">
          <el-input v-model="keyword" class="goods-search" placeholder="搜索商品名称 / ID" clearable :prefix-icon="Search" aria-label="搜索商品名称或 ID" />
          <el-button-group aria-label="商品展示方式">
            <el-button :type="view === 'card' ? 'primary' : ''" :aria-pressed="view === 'card'" @click="view = 'card'">卡片</el-button>
            <el-button :type="view === 'table' ? 'primary' : ''" :aria-pressed="view === 'table'" @click="view = 'table'">表格</el-button>
          </el-button-group>
          <span>当前显示 {{ filteredProducts.length }} 件</span>
        </div>
      </div>

      <div v-if="view === 'card'" v-loading="loading" class="cards-container">
        <div v-if="!filteredProducts.length" class="empty-state">
          <div class="empty-icon"><el-icon><Goods /></el-icon></div>
          <strong>{{ errorText && !products.length ? '商品加载失败' : keyword.trim() ? '未找到匹配商品' : '暂无淘宝商品' }}</strong>
          <span>{{ errorText && !products.length ? '请检查网络或登录状态后刷新列表' : keyword.trim() ? '请调整或清除搜索条件' : '输入商品链接导入商品及全部 SKU' }}</span>
        </div>
        <div v-else class="goods-grid">
          <article v-for="product in filteredProducts" :key="product.itemId" class="goods-card">
            <div class="card-heading">
              <h3 :title="product.title">{{ product.title || '未命名商品' }}</h3>
              <el-tag :type="product.status === 1 ? 'success' : 'info'" effect="plain">
                {{ product.status === 1 ? '在售' : product.status === 0 ? '已停用' : '未知' }}
              </el-tag>
            </div>
            <dl class="card-meta">
              <div><dt>商品 ID</dt><dd>{{ product.itemId }}</dd></div>
              <div><dt>SKU 数量</dt><dd>{{ Array.isArray(product.skus) ? product.skus.length : '-' }}</dd></div>
            </dl>
            <div class="card-actions">
              <el-button type="primary" @click="openConfig(product)">配置管理</el-button>
              <el-button :disabled="busy || loading" @click="updateProduct(product)">更新</el-button>
              <el-button v-if="product.status === 1" type="danger" link :disabled="busy || loading" @click="disableProduct(product)">停用</el-button>
            </div>
          </article>
        </div>
      </div>
      <el-table v-else v-loading="loading" :data="filteredProducts" class="goods-table">
        <el-table-column label="商品信息" min-width="250">
          <template #default="{ row }">
            <div class="goods-name">{{ row.title }}</div>
          </template>
        </el-table-column>
        <el-table-column prop="itemId" label="商品 ID" min-width="180" show-overflow-tooltip />
        <el-table-column label="SKU 数量" width="110">
          <template #default="{ row }">{{ Array.isArray(row.skus) ? row.skus.length : '-' }}</template>
        </el-table-column>
        <el-table-column label="状态" width="110">
          <template #default="{ row }">
            <el-tag :type="row.status === 1 ? 'success' : 'info'" effect="plain">
              {{ row.status === 1 ? '在售' : row.status === 0 ? '已停用' : '未知' }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="220" align="right">
          <template #default="{ row }">
            <el-button link type="primary" @click="openConfig(row)">配置管理</el-button>
            <el-button link type="primary" :disabled="busy || loading" @click="updateProduct(row)">更新</el-button>
            <el-button v-if="row.status === 1" link type="danger" :disabled="busy || loading" @click="disableProduct(row)">停用</el-button>
          </template>
        </el-table-column>
        <template #empty>
          <div class="empty-state">
            <div class="empty-icon"><el-icon><Goods /></el-icon></div>
            <strong>{{ errorText && !products.length ? '商品加载失败' : keyword.trim() ? '未找到匹配商品' : '暂无淘宝商品' }}</strong>
            <span>{{ errorText && !products.length ? '请检查网络或登录状态后刷新列表' : keyword.trim() ? '请调整或清除搜索条件' : '输入商品链接导入商品及全部 SKU' }}</span>
          </div>
        </template>
      </el-table>
    </section>

    <el-dialog v-model="importVisible" title="导入淘宝商品" width="min(1080px, 96vw)" align-center :close-on-click-modal="!busy && !previewLoading" :close-on-press-escape="!busy && !previewLoading" :show-close="!busy && !previewLoading" @closed="resetImport">
      <p class="import-hint">输入淘宝或天猫商品链接，在商品窗口拉取规格，确认后导入全部 SKU。拉取不会保存商品。</p>
      <el-form label-position="top" @submit.prevent="loadPreview">
        <el-form-item label="淘宝商品链接">
          <div class="preview-search">
            <el-input v-model="itemUrl" placeholder="请输入淘宝或天猫商品详情链接" clearable :disabled="busy || previewLoading" @input="clearPreview" />
            <el-button type="primary" native-type="submit" :loading="previewLoading" :disabled="busy">
              {{ preview ? '重新拉取' : '打开并拉取' }}
            </el-button>
          </div>
        </el-form-item>
      </el-form>
      <div class="preview-panel" v-loading="previewLoading">
        <p class="preview-status" :class="`is-${previewStatus.type}`">{{ previewStatus.text }}</p>
        <template v-if="preview">
          <div class="preview-heading">
            <div>
              <strong>{{ preview.title }}</strong>
              <span>商品 ID：{{ preview.itemId }}</span>
            </div>
            <span class="preview-count">共 {{ preview.skus.length }} 个 SKU</span>
          </div>
          <el-table :data="preview.skus" max-height="320" class="preview-table">
            <el-table-column label="商品 ID" min-width="150" show-overflow-tooltip>
              <template #default>{{ preview.itemId }}</template>
            </el-table-column>
            <el-table-column prop="skuName" label="规格" min-width="150" show-overflow-tooltip />
            <el-table-column prop="skuId" label="SKU ID" min-width="150" show-overflow-tooltip />
            <el-table-column label="价格（元）" min-width="120">
              <template #default="{ row }">
                <div class="price-cell">
                  <span>{{ hasValidPrice(row.price) ? row.price : '-' }}</span>
                  <el-button
                    v-if="!hasValidPrice(row.price)"
                    link
                    type="primary"
                    :loading="fillingSkuId === String(row.skuId)"
                    :disabled="busy || previewLoading"
                    @click="fillPrice(row)"
                  >补价</el-button>
                </div>
              </template>
            </el-table-column>
            <el-table-column label="已有配置 Code" min-width="180" show-overflow-tooltip>
              <template #default="{ row }">{{ row.socCode || '导入后生成' }}</template>
            </el-table-column>
            <template #empty>未查询到 SKU，无法导入</template>
          </el-table>
          <p class="preview-note">确认后将保存上方拉取到的商品和全部 SKU，保存时不会重新访问淘宝。已有商品的更新结果以保存后列表为准。</p>
        </template>
        <div v-else class="preview-placeholder">
          <strong>查询结果</strong>
          <span>输入商品链接并打开商品窗口，在这里确认商品与 SKU</span>
        </div>
      </div>
      <template #footer>
        <el-button :disabled="busy || previewLoading" @click="importVisible = false">取消</el-button>
        <el-button type="primary" :loading="busy" :disabled="!canImport || previewLoading" @click="submitImport">确认导入</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { ArrowLeft, Goods, Plus, Search } from '@element-plus/icons-vue'
import { deleteTaobaoGoods, saveTaobaoGoods, listTaobaoGoods } from '@/api/taobaoGoods'
import { useAuthStore } from '@/stores/auth'
import { parseTaobaoProductUrl } from '@/utils/taobaoProduct'

const router = useRouter()
const products = ref([])
const keyword = ref('')
const filteredProducts = computed(() => {
  const query = keyword.value.trim().toLowerCase()
  return query ? products.value.filter(product =>
    [product.title, product.itemId].some(value => String(value ?? '').toLowerCase().includes(query)),
  ) : products.value
})
const VIEW_STORAGE_KEY = 'taobao_goods_view'
function readViewPreference() {
  try {
    return localStorage.getItem(VIEW_STORAGE_KEY) === 'card' ? 'card' : 'table'
  } catch (error) {
    console.warn('无法读取淘宝商品视图偏好', error)
    return 'table'
  }
}
const view = ref(readViewPreference())
watch(view, value => {
  try {
    localStorage.setItem(VIEW_STORAGE_KEY, value)
  } catch (error) {
    console.warn('无法保存淘宝商品视图偏好', error)
  }
})
const loading = ref(false)
const busy = ref(false)
const errorText = ref('')
const importVisible = ref(false)
const itemUrl = ref('')
const preview = ref(null)
const previewLoading = ref(false)
const previewUrl = ref('')
function hasValidPrice(value) {
  const price = typeof value === 'string'
    ? value.replace(/[¥￥,\s]/g, '')
    : String(value ?? '')
  return /^\d+(?:\.\d+)?$/.test(price)
}
const canImport = computed(() => preview.value && previewUrl.value === itemUrl.value.trim() &&
  preview.value.skus.length > 0 && preview.value.skus.every(sku => hasValidPrice(sku.price)))
// 缺价条数：后端保存要求每条 SKU 都有有效价格，缺价时禁止导入并提示补价
const missingPriceCount = computed(() => (preview.value ? preview.value.skus.filter(sku => !hasValidPrice(sku.price)).length : 0))
const fillingSkuId = ref('')
// 弹窗里的进度提示：让用户一眼看到卡在哪一步（读取中 / 需要登录 / 缺几条价 / 可导入）
const previewTip = ref('')
const previewStatus = computed(() => {
  if (previewLoading.value) return { type: 'reading', text: '正在读取商品…商品窗口读完会自动关闭，请先别关掉这个弹窗' }
  if (previewTip.value) return { type: 'warn', text: previewTip.value }
  if (!preview.value) return { type: 'idle', text: '还没有读取结果：粘贴商品链接后点「打开并拉取」' }
  if (missingPriceCount.value) {
    return { type: 'warn', text: `共 ${preview.value.skus.length} 个规格，其中 ${missingPriceCount.value} 个没有价格，点「补价」补齐后再导入` }
  }
  return { type: 'ok', text: `共 ${preview.value.skus.length} 个规格，价格已读全，可以导入` }
})

async function fillPrice(row) {
  if (fillingSkuId.value || busy.value || previewLoading.value || !preview.value) return
  let link
  try {
    link = parseTaobaoProductUrl(itemUrl.value)
  } catch (error) {
    ElMessage.warning(error.message)
    return
  }
  fillingSkuId.value = String(row.skuId)
  try {
    const result = await window.taobaoGoodsBrowser.openPreview({
      url: link.url,
      tenantId: useAuthStore().tenantId,
      targetSku: { skuId: String(row.skuId), skuName: row.skuName },
    })
    const matched = result?.skus?.find(sku => String(sku.skuId) === String(row.skuId))
    if (!matched || !hasValidPrice(matched.price)) {
      ElMessage.warning('未获取到该 SKU 的价格，请稍后重试')
      return
    }
    row.price = String(matched.price).replace(/[¥￥,\s]/g, '')
    ElMessage.success(`已补全价格：${matched.price} 元`)
  } catch (error) {
    ElMessage.error(error.message || '补价失败，请重试')
  } finally {
    fillingSkuId.value = ''
  }
}

function clearPreview() {
  preview.value = null
  previewUrl.value = ''
  fillingSkuId.value = ''
  previewTip.value = ''
}

function resetImport() {
  itemUrl.value = ''
  clearPreview()
}

async function loadPreview() {
  if (busy.value || loading.value || previewLoading.value) return
  clearPreview()
  let link
  try {
    link = parseTaobaoProductUrl(itemUrl.value)
  } catch (error) {
    ElMessage.warning(error.message)
    return
  }
  if (!window.taobaoGoodsBrowser?.openPreview) {
    ElMessage.error('当前环境不支持商品窗口，请在桌面端使用并确保客户端已更新')
    return
  }
  const enteredUrl = itemUrl.value.trim()
  // 已配置过的商品：把后台保存的 SKU 价格带进拉取窗口，页面没下发价格时用它回填
  const parsedItemId = link.url.match(/[?&]id=(\d+)/i)?.[1] || ''
  const existingTarget = products.value.find(product => String(product.itemId) === parsedItemId)
  const knownSkus = (existingTarget?.skus || []).map(sku => ({
    skuId: String(sku.skuId || ''),
    price: String(sku.price || ''),
  }))
  previewLoading.value = true
  previewTip.value = ''
  try {
    const result = await window.taobaoGoodsBrowser.openPreview({
      url: link.url,
      tenantId: useAuthStore().tenantId,
      knownSkus,
    })
    if (result && itemUrl.value.trim() === enteredUrl) {
      const existing = products.value.find(product => String(product.itemId) === result.itemId)
      const codes = new Map((existing?.skus || []).map(sku => [String(sku.skuId), sku.socCode]))
      preview.value = { ...result, skus: result.skus.map(sku => ({ ...sku, socCode: codes.get(sku.skuId) || '' })) }
      previewUrl.value = enteredUrl
    } else if (!result) {
      // 窗口没返回结果：多半是卡在登录页或页面没加载完，直接告诉用户下一步怎么做
      previewTip.value = '没拿到结果：如果商品窗口停在登录页，请先在窗口里登录淘宝，再回来重新拉取一次'
    }
  } catch (error) {
    const text = String(error?.message || '')
    const humanized = /登录/.test(text) ? '淘宝登录可能已失效，请先在商品窗口完成登录后再试'
      : text || '查询商品失败，请重新拉取'
    previewTip.value = humanized
    ElMessage.error(humanized)
  } finally {
    previewLoading.value = false
  }
}

function openConfig(product) {
  router.push({
    name: 'TaobaoGoodsConfig',
    params: { productId: product.itemId },
  })
}

async function loadProducts() {
  if (loading.value || busy.value) return
  loading.value = true
  errorText.value = ''
  try {
    products.value = (await listTaobaoGoods()).list
  } catch (error) {
    errorText.value = error.message || '获取淘宝商品失败'
  } finally {
    loading.value = false
  }
}

async function submitImport() {
  if (busy.value || loading.value || previewLoading.value) return
  if (!canImport.value) {
    ElMessage.warning('请先查询并确认商品 SKU')
    return
  }
  busy.value = true
  try {
    await saveTaobaoGoods(preview.value)
    importVisible.value = false
    errorText.value = ''
    try {
      products.value = (await listTaobaoGoods()).list
      ElMessage.success('商品已导入')
    } catch (error) {
      errorText.value = `商品已保存，但刷新列表失败：${error.message || '请稍后重试'}`
      ElMessage.warning(errorText.value)
    }
  } catch (error) {
    ElMessage.error(error.message || '导入商品失败')
  } finally {
    busy.value = false
  }
}

async function updateProduct(product) {
  if (busy.value || loading.value) return
  try {
    await ElMessageBox.confirm('更新会重新启用仍存在的 SKU，并停用已消失的 SKU；原有配置 Code 保持不变。', '更新商品', {
      type: 'warning', confirmButtonText: '确认更新', cancelButtonText: '取消',
    })
  } catch (error) {
    if (error === 'cancel' || error === 'close') return
    throw error
  }
  if (busy.value || loading.value) return
  busy.value = true
  try {
    const url = `https://detail.tmall.com/item.htm?id=${encodeURIComponent(String(product.itemId))}`
    const result = await window.taobaoGoodsBrowser.openPreview({
      url,
      tenantId: useAuthStore().tenantId,
      knownSkus: (product.skus || []).map(sku => ({
        skuId: String(sku.skuId || ''),
        price: String(sku.price || ''),
      })),
    })
    if (!result) return
    const missing = result.skus.filter(sku => !hasValidPrice(sku.price))
    if (missing.length) {
      itemUrl.value = url
      previewUrl.value = url
      const codes = new Map((product.skus || []).map(sku => [String(sku.skuId), sku.socCode]))
      preview.value = {
        ...result,
        skus: result.skus.map(sku => ({ ...sku, socCode: codes.get(String(sku.skuId)) || '' })),
      }
      importVisible.value = true
      ElMessage.warning(`有 ${missing.length} 个 SKU 缺价格，请先点补价后确认导入`)
      return
    }
    await saveTaobaoGoods(result)
    products.value = (await listTaobaoGoods()).list
    errorText.value = ''
    ElMessage.success('商品已更新，原有配置 Code 保持不变')
  } catch (error) {
    ElMessage.error(error.message || '更新商品失败')
  } finally {
    busy.value = false
  }
}

async function disableProduct(product) {
  if (busy.value || loading.value) return
  try {
    await ElMessageBox.confirm(`停用「${product.title || product.itemId}」及其全部 SKU？已有订单仍保留映射。`, '停用商品', {
      type: 'warning', confirmButtonText: '确认停用', cancelButtonText: '取消',
    })
  } catch (error) {
    if (error === 'cancel' || error === 'close') return
    throw error
  }
  if (busy.value || loading.value) return
  busy.value = true
  try {
    products.value = (await deleteTaobaoGoods(String(product.itemId))).list
    errorText.value = ''
    ElMessage.success('商品及其 SKU 已停用')
  } catch (error) {
    ElMessage.error(error.message || '停用商品失败')
  } finally {
    busy.value = false
  }
}

onMounted(loadProducts)
</script>

<style scoped>
.taobao-goods-page {
  min-height: 100%;
  padding: 28px 30px 42px;
  color: var(--app-text-primary);
}

.page-head,
.panel-head,
.head-actions {
  display: flex;
  align-items: center;
  gap: 12px;
}

.page-head,
.panel-head {
  justify-content: space-between;
}

.page-head {
  margin-bottom: 24px;
}

.eyebrow {
  margin-bottom: 6px;
  color: var(--app-accent);
  font-size: 10px;
  font-weight: 700;
  letter-spacing: .14em;
}

h1,
h2,
p {
  margin: 0;
}

h1 {
  font-size: 24px;
}

h2 {
  font-size: 16px;
}

.page-head p,
.panel-head p {
  margin-top: 6px;
  color: var(--app-text-secondary);
  font-size: 12px;
}

.head-actions {
  flex-shrink: 0;
}

.head-actions .el-button + .el-button {
  margin-left: 0;
}

.integration-notice {
  margin-bottom: 20px;
}

.import-hint {
  margin: 16px 0;
  color: var(--app-text-secondary);
  font-size: 13px;
  line-height: 1.6;
}

.preview-search {
  display: flex;
  width: 100%;
  gap: 10px;
}

.preview-search .el-input {
  flex: 1;
}

.preview-panel {
  min-height: 150px;
  padding: 16px;
  border: 1px solid var(--app-border);
  border-radius: 12px;
}

.preview-heading {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 12px;
}

.preview-heading strong,
.preview-heading span {
  display: block;
}

.preview-heading strong {
  overflow-wrap: anywhere;
}

.preview-heading span,
.preview-note,
.preview-placeholder span {
  color: var(--app-text-secondary);
  font-size: 12px;
}

.preview-heading span {
  margin-top: 6px;
}

.preview-count {
  flex-shrink: 0;
}

.preview-note {
  margin-top: 12px;
  line-height: 1.6;
}

.price-cell {
  display: flex;
  align-items: center;
  gap: 8px;
}

/* 弹窗进度提示：默认灰字，警示橙、完成绿，一眼能看出卡在哪一步 */
.preview-status {
  margin: 0 0 10px;
  font-size: 12px;
  line-height: 1.6;
  color: var(--app-text-secondary);
}

.preview-status.is-warn {
  color: #e6a23c;
}

.preview-status.is-ok {
  color: #67c23a;
}

.preview-placeholder {
  display: flex;
  min-height: 116px;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  text-align: center;
}

.goods-panel {
  padding: 20px;
  border: 1px solid var(--app-border);
  border-radius: 16px;
  background: var(--app-bg-elevated);
}

.panel-head {
  margin-bottom: 18px;
}

.view-controls {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  justify-content: flex-end;
}

.goods-search {
  width: 240px;
  max-width: 100%;
}

.view-controls > span {
  color: var(--app-text-secondary);
  font-size: 12px;
  white-space: nowrap;
}

.cards-container {
  min-height: 200px;
}

.goods-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 300px), 1fr));
  gap: 14px;
}

.goods-card {
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: 18px;
  padding: 18px;
  border: 1px solid var(--app-border);
  border-radius: 12px;
  background: var(--app-bg-elevated);
  transition: border-color .2s, transform .2s;
}

.goods-card:hover {
  border-color: var(--app-accent);
  transform: translateY(-2px);
}

.card-heading {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 12px;
}

.card-heading h3 {
  margin: 0;
  font-size: 15px;
  line-height: 1.5;
  overflow-wrap: anywhere;
}

.card-heading .el-tag {
  flex-shrink: 0;
}

.card-meta {
  display: grid;
  gap: 10px;
  margin: 0;
  font-size: 13px;
}

.card-meta div {
  display: flex;
  justify-content: space-between;
  gap: 12px;
}

.card-meta dt {
  color: var(--app-text-secondary);
  flex-shrink: 0;
}

.card-meta dd {
  margin: 0;
  text-align: right;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}

.card-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: auto;
  padding-top: 14px;
  border-top: 1px solid var(--app-border);
}

.card-actions .el-button + .el-button {
  margin-left: 0;
}

.empty-state {
  display: flex;
  min-height: 260px;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 9px;
  color: var(--app-text-secondary);
}

.empty-icon {
  display: grid;
  width: 48px;
  height: 48px;
  margin-bottom: 4px;
  place-items: center;
  border-radius: 14px;
  color: var(--app-accent);
  background: var(--app-accent-soft);
  font-size: 23px;
}

.empty-state strong {
  color: var(--app-text-primary);
  font-size: 14px;
}

.empty-state span {
  font-size: 12px;
}

@media (max-width: 700px) {
  .taobao-goods-page {
    padding: 20px 16px 30px;
  }

  .page-head {
    align-items: flex-start;
    flex-direction: column;
  }

  .head-actions {
    flex-wrap: wrap;
  }

  .panel-head {
    align-items: flex-start;
    flex-direction: column;
  }

  .view-controls {
    justify-content: flex-start;
  }

  .goods-panel {
    padding: 16px;
  }
}
</style>
