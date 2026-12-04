<template>
  <div class="nc-page">

    <!-- 页面头部：标题 + 返回 / 刷新 -->
    <div class="nc-head">
      <div class="nc-title">
        <h1>Nordcurrent 商品中心</h1>
        <p>查看 Nordcurrent 游戏商店全部商品、折扣与库存</p>
      </div>
      <div class="nc-actions">
        <el-button class="app-back-btn" :icon="ArrowLeft" @click="goBack">返回</el-button>
        <el-button type="primary" :loading="loading" @click="loadGoods">刷新商品</el-button>
      </div>
    </div>

    <!-- 概览统计 -->
    <div class="nc-stats">
      <div><span>商品总数</span><strong>{{ products.length }}</strong></div>
      <div><span>折扣商品</span><strong class="nc-accent">{{ discountCount }}</strong></div>
      <div><span>限时优惠</span><strong>{{ offerCount }}</strong></div>
      <div><span>库存商品</span><strong>{{ stockCount }}</strong></div>
    </div>

    <el-alert
        v-if="errorText"
        class="nc-alert"
        type="error"
        :closable="false"
        show-icon
        :title="errorText"
    />

    <!-- 筛选栏 -->
    <el-card shadow="never" class="nc-filter">
      <div class="nc-row">
        <el-radio-group v-model="category" class="nc-tabs">
          <el-radio-button value="全部">全部</el-radio-button>
          <el-radio-button v-for="p in projects" :key="p" :value="p">{{ p }}</el-radio-button>
        </el-radio-group>

        <el-input
            v-model="keyword"
            class="nc-search"
            clearable
            placeholder="搜索商品名称 / ID"
        />

        <el-button-group class="nc-view-switch">
          <el-button :type="view === 'card' ? 'primary' : ''" @click="view = 'card'">卡片</el-button>
          <el-button :type="view === 'table' ? 'primary' : ''" @click="view = 'table'">表格</el-button>
        </el-button-group>

        <span class="nc-muted">当前显示 {{ filtered.length }} 件</span>
      </div>
    </el-card>

    <!-- 商品列表 -->
    <el-card shadow="never" v-loading="loading">
      <el-empty
          v-if="!loading && !filtered.length"
          :description="errorText ? '暂无数据，请稍后重试' : '暂无商品，请刷新或调整筛选'"
      />

      <!-- 卡片视图 -->
      <div v-else-if="view === 'card'" class="nc-grid">
        <div
            v-for="p in filtered"
            :key="p.key"
            class="nc-product"
            @click="showDetail(p)"
        >
          <div class="nc-cover">
            <el-image v-if="p.cover" :src="p.cover" fit="contain" class="nc-image">
              <template #error>
                <div class="nc-image-error">🎮</div>
              </template>
            </el-image>
            <div v-else class="nc-image-error">🎮</div>

            <span v-if="p.discount > 0" class="nc-badge nc-badge-discount">-{{ p.discount }}%</span>
            <span v-if="p.offer" class="nc-badge nc-badge-offer">限时</span>
            <span v-if="p.stock !== null" class="nc-badge nc-badge-stock">库存 {{ p.stock }}</span>
          </div>

          <div class="nc-project">{{ p.project }}</div>
          <div class="nc-name" :title="p.name">{{ p.name }}</div>
          <div class="nc-price">
            <span class="nc-discounted">{{ money(p.discounted) }}</span>
            <del v-if="p.original > p.discounted" class="nc-original">{{ money(p.original) }}</del>
          </div>
        </div>
      </div>

      <!-- 表格视图 -->
      <el-table v-else :data="filtered" border stripe class="nc-table">
        <el-table-column label="封面" width="76">
          <template #default="{ row }">
            <el-image v-if="row.cover" :src="row.cover" fit="contain" class="nc-table-image" />
            <span v-else class="nc-muted">无</span>
          </template>
        </el-table-column>
        <el-table-column prop="project" label="项目" width="140" show-overflow-tooltip />
        <el-table-column prop="name" label="商品名称" min-width="220" show-overflow-tooltip />
        <el-table-column prop="id" label="商品 ID" min-width="220" show-overflow-tooltip />
        <el-table-column label="原价" width="100">
          <template #default="{ row }">{{ money(row.original) }}</template>
        </el-table-column>
        <el-table-column label="折后价" width="110">
          <template #default="{ row }">
            <strong class="nc-discounted">{{ money(row.discounted) }}</strong>
          </template>
        </el-table-column>
        <el-table-column label="折扣" width="86">
          <template #default="{ row }">
            <span v-if="row.discount > 0" class="nc-discount-tag">-{{ row.discount }}%</span>
            <span v-else class="nc-muted">-</span>
          </template>
        </el-table-column>
        <el-table-column label="库存" width="90">
          <template #default="{ row }">{{ row.stock === null ? '不限' : row.stock }}</template>
        </el-table-column>
        <el-table-column label="非消耗品" width="96">
          <template #default="{ row }">{{ row.nonConsumable ? '是' : '否' }}</template>
        </el-table-column>
        <el-table-column label="操作" width="96" fixed="right">
          <template #default="{ row }">
            <el-button link type="primary" @click="showDetail(row)">详情</el-button>
          </template>
        </el-table-column>
      </el-table>
    </el-card>

    <!-- 商品详情：ID 与折后价可直接点击复制 -->
    <el-dialog
        v-model="detailVisible"
        title="商品详情"
        width="620px"
        class="fixed-body-dialog nc-detail-dialog"
        align-center
        destroy-on-close
    >
      <template v-if="selected">
        <div class="nc-detail-head">
          <div class="nc-detail-cover">
            <el-image v-if="selected.cover" :src="selected.cover" fit="contain" class="nc-image">
              <template #error>
                <div class="nc-image-error">🎮</div>
              </template>
            </el-image>
            <div v-else class="nc-image-error">🎮</div>
          </div>

          <div class="nc-detail-info">
            <h3>{{ selected.name }}</h3>
            <div class="nc-detail-price">
              <span class="nc-discounted">{{ money(selected.discounted) }}</span>
              <del v-if="selected.original > selected.discounted" class="nc-original">
                {{ money(selected.original) }}
              </del>
              <span v-if="selected.discount > 0" class="nc-discount-tag">-{{ selected.discount }}%</span>
            </div>
            <div class="nc-detail-badges">
              <span class="nc-chip">{{ selected.project }}</span>
              <span v-if="selected.offer" class="nc-chip nc-chip-offer">限时优惠</span>
            </div>
          </div>
        </div>

        <!-- 关键字段：点击即复制 -->
        <div class="nc-copy-box" @click="copyText(selected.id, '商品 ID')">
          <span class="nc-copy-label">商品 ID</span>
          <span class="nc-copy-value">{{ selected.id || '-' }}</span>
          <span class="nc-copy-hint">点击复制</span>
        </div>

        <div class="nc-copy-box" @click="copyText(money(selected.discounted), '折后价')">
          <span class="nc-copy-label">折后价</span>
          <span class="nc-copy-value">{{ money(selected.discounted) }}</span>
          <span class="nc-copy-hint">点击复制</span>
        </div>

        <el-descriptions :column="2" border class="nc-descriptions">
          <el-descriptions-item label="项目">{{ selected.project }}</el-descriptions-item>
          <el-descriptions-item label="原价">{{ money(selected.original) }}</el-descriptions-item>
          <el-descriptions-item label="折扣">
            {{ selected.discount > 0 ? '-' + selected.discount + '%' : '无折扣' }}
          </el-descriptions-item>
          <el-descriptions-item label="库存">
            {{ selected.stock === null ? '不限' : selected.stock }}
          </el-descriptions-item>
          <el-descriptions-item label="非消耗品">
            {{ selected.nonConsumable ? '是' : '否' }}
          </el-descriptions-item>
          <el-descriptions-item label="限时优惠">
            {{ selected.offer ? selected.offer.start + ' ~ ' + selected.offer.end : '无' }}
          </el-descriptions-item>
        </el-descriptions>

        <div class="nc-description-title">商品说明</div>
        <div class="nc-description">{{ selected.description || '暂无描述' }}</div>

        <div class="nc-detail-actions">
          <el-button @click="copyText(selected.name, '商品名称')">复制商品名称</el-button>
        </div>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { ArrowLeft } from '@element-plus/icons-vue'
import { useRouter } from 'vue-router'
import { getNordcurrentGoods } from '@/api/nordcurrentGoods'

const router = useRouter()
function goBack() {
  router.back()
}

const loading = ref(false)
const errorText = ref('')
const products = ref([])
const category = ref('全部')
const keyword = ref('')

/* ------------------------------------------------------------------
 * 卡片 / 表格视图：记住上次选择
 * ------------------------------------------------------------------ */
const STORAGE_VIEW = 'nordcurrent_goods_view'

// 读取上次选择的视图；只接受 card / table，非法值或读取失败一律回退到卡片
function readViewPreference() {
  try {
    return localStorage.getItem(STORAGE_VIEW) === 'table' ? 'table' : 'card'
  } catch (error) {
    return 'card'
  }
}

// 写入视图选择；localStorage 不可用时只忽略，不影响页面切换
function saveViewPreference(value) {
  try {
    localStorage.setItem(STORAGE_VIEW, value === 'table' ? 'table' : 'card')
  } catch (error) {
    /* 忽略存储异常 */
  }
}

const view = ref(readViewPreference())
watch(view, value => saveViewPreference(value))

const detailVisible = ref(false)
const selected = ref(null)

/* ------------------------------------------------------------------
 * 数值与文案处理
 * ------------------------------------------------------------------ */
// 把后端可能返回的字符串/数字统一转成数字，无法解析时返回 null
function toNumber(value) {
  if (value === null || value === undefined || value === '') return null
  const num = Number(value)
  return Number.isFinite(num) ? num : null
}

// 金额统一显示为两位小数（Nordcurrent 商店以美元计价）
function money(value) {
  return value === null ? '-' : '$' + value.toFixed(2)
}

// 时间统一成可读样式，解析失败时原样返回
function formatTime(value) {
  if (!value) return ''
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString('zh-CN')
}

/* ------------------------------------------------------------------
 * 数据归一化：兼容后端可能使用的不同字段命名
 * ------------------------------------------------------------------ */
function normalizeProduct(raw, index) {
  const src = raw && typeof raw === 'object' ? raw : {}
  const id = String(src.id ?? src.product_id ?? src.productId ?? src.goods_id ?? src.goodsId ?? src.sku ?? '')
  const original = toNumber(src.price ?? src.original_price ?? src.originalPrice ?? src.unit_price ?? src.unitPrice)
  const discounted = toNumber(src.discounted_price ?? src.discountedPrice ?? src.sale_price ?? src.salePrice ?? src.price)
  let discount = toNumber(src.discount ?? src.discount_percent ?? src.discountPercent)
  // 后端没给折扣时，按原价与折后价折算，避免角标缺失
  if (discount === null && original && discounted && original > discounted) {
    discount = Math.round((1 - discounted / original) * 100)
  }
  const offerStart = src.offer?.start || src.offer_start
  const offerEnd = src.offer?.end || src.offer_end

  return {
    key: id || 'idx-' + index,
    id,
    name: String(src.name ?? src.title ?? src.goods_name ?? '未命名商品'),
    project: String(src.project ?? src.game ?? src.app ?? src.app_name ?? '未分组'),
    cover: String(src.cover ?? src.cover_url ?? src.coverUrl ?? src.icon ?? src.image ?? ''),
    original: original ?? 0,
    discounted: discounted ?? original ?? 0,
    discount: discount === null ? 0 : discount,
    stock: src.stock === undefined || src.stock === null || src.stock === '' ? null : toNumber(src.stock),
    nonConsumable: Boolean(src.non_consumable ?? src.nonConsumable),
    offer: offerStart && offerEnd
      ? { start: formatTime(offerStart), end: formatTime(offerEnd) }
      : null,
    description: String(src.description ?? '').trim(),
    raw: src,
  }
}

/* ------------------------------------------------------------------
 * 数据加载
 * ------------------------------------------------------------------ */
async function loadGoods() {
  loading.value = true
  errorText.value = ''
  try {
    const result = await getNordcurrentGoods()
    products.value = result.list.map((raw, index) => normalizeProduct(raw, index))
    if (!products.value.length) ElMessage.warning('接口未返回商品数据')
  } catch (error) {
    console.error('获取 Nordcurrent 商品失败:', error)
    products.value = []
    errorText.value = error?.message || '获取 Nordcurrent 商品失败'
  } finally {
    loading.value = false
  }
}

/* ------------------------------------------------------------------
 * 筛选与统计
 * ------------------------------------------------------------------ */
const projects = computed(() => {
  const set = new Set(products.value.map(p => p.project).filter(Boolean))
  return [...set].sort()
})

const filtered = computed(() => {
  let list = products.value
  if (category.value !== '全部') list = list.filter(p => p.project === category.value)
  const key = keyword.value.trim().toLowerCase()
  if (key) {
    list = list.filter(p =>
        p.name.toLowerCase().includes(key) || p.id.toLowerCase().includes(key))
  }
  return list
})

const discountCount = computed(() => products.value.filter(p => p.discount > 0).length)
const offerCount = computed(() => products.value.filter(p => p.offer).length)
const stockCount = computed(() => products.value.filter(p => p.stock !== null).length)

/* ------------------------------------------------------------------
 * 详情与复制
 * ------------------------------------------------------------------ */
function showDetail(product) {
  selected.value = product
  detailVisible.value = true
}

async function copyText(text, label) {
  const value = String(text ?? '').trim()
  if (!value || value === '-') return ElMessage.warning('暂无内容可复制')
  try {
    await navigator.clipboard.writeText(value)
    ElMessage.success('已复制' + label + '：' + value)
  } catch (error) {
    // Electron 里剪贴板权限异常时降级到 textarea 方案
    const textarea = document.createElement('textarea')
    textarea.value = value
    textarea.style.position = 'fixed'
    textarea.style.left = '-9999px'
    document.body.appendChild(textarea)
    textarea.select()
    try {
      document.execCommand('copy')
      ElMessage.success('已复制' + label + '：' + value)
    } catch (e) {
      ElMessage.warning('复制失败，请手动复制')
    }
    document.body.removeChild(textarea)
  }
}

onMounted(() => loadGoods())
</script>

<style scoped>
.nc-page {
  padding: 26px 30px 44px;
  background: var(--app-bg);
  min-height: 100%;
  color: var(--app-text-regular);
}

/* 头部 */
.nc-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 20px;
}

.nc-title h1 {
  margin: 0;
  font-size: 24px;
  font-weight: 600;
  color: var(--app-text-primary);
}

.nc-title p {
  margin: 6px 0 0;
  font-size: 13px;
  color: var(--app-text-muted);
}

.nc-actions {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-shrink: 0;
}

.nc-actions .el-button + .el-button {
  margin-left: 0;
}

/* 统计 */
.nc-stats {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 14px;
  margin-bottom: 16px;
}

.nc-stats > div {
  display: flex;
  flex-direction: column;
  gap: 9px;
  padding: 17px;
  background: var(--app-bg-elevated);
  border: 1px solid var(--app-border);
  border-radius: 9px;
}

.nc-stats span {
  font-size: 12px;
  color: var(--app-text-muted);
}

.nc-stats strong {
  font-size: 26px;
  color: var(--app-text-primary);
}

.nc-stats .nc-accent {
  color: var(--app-accent-strong);
}

.nc-alert {
  margin-bottom: 16px;
}

/* 筛选栏 */
.nc-filter {
  margin-bottom: 16px;
}

.nc-row {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}

.nc-tabs {
  flex-wrap: wrap;
}

.nc-search {
  width: 240px;
}

.nc-muted {
  color: var(--app-text-muted);
  font-size: 12px;
}

/* 卡片网格 */
.nc-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(178px, 1fr));
  gap: 15px;
}

.nc-product {
  padding: 12px;
  background: var(--app-bg-elevated);
  border: 1px solid var(--app-border);
  border-radius: 10px;
  cursor: pointer;
  transition: border-color .15s, box-shadow .15s;
}

.nc-product:hover {
  border-color: var(--app-accent);
  box-shadow: 0 5px 16px rgba(0, 0, 0, .07);
}

.nc-cover {
  position: relative;
}

.nc-image {
  width: 100%;
  height: 150px;
  border-radius: 8px;
  overflow: hidden;
}

.nc-image-error {
  height: 150px;
  display: grid;
  place-items: center;
  font-size: 30px;
  color: var(--app-text-muted);
  background: var(--app-bg-subtle);
  border-radius: 8px;
}

/* 角标：折扣 / 限时 / 库存 */
.nc-badge {
  position: absolute;
  top: 8px;
  padding: 2px 8px;
  font-size: 12px;
  line-height: 18px;
  border-radius: 999px;
  color: #fff;
}

.nc-badge-discount {
  left: 8px;
  background: #f56c6c;
  font-weight: 600;
}

.nc-badge-offer {
  right: 8px;
  background: var(--app-accent-strong);
}

.nc-badge-stock {
  left: 8px;
  bottom: 8px;
  top: auto;
  background: rgba(0, 0, 0, .62);
  font-weight: 500;
}

.nc-project {
  margin-top: 10px;
  font-size: 12px;
  color: var(--app-text-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.nc-name {
  min-height: 38px;
  margin-top: 4px;
  font-size: 13px;
  font-weight: 600;
  color: var(--app-text-primary);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.nc-price {
  display: flex;
  align-items: baseline;
  gap: 6px;
  margin-top: 9px;
}

.nc-discounted {
  font-size: 19px;
  font-weight: 700;
  color: #f56c6c;
}

.nc-original {
  font-size: 12px;
  color: var(--app-text-muted);
}

.nc-discount-tag {
  display: inline-flex;
  align-items: center;
  padding: 1px 8px;
  font-size: 12px;
  border-radius: 999px;
  color: #f56c6c;
  background: rgba(245, 108, 108, .12);
}

/* 表格 */
.nc-table-image {
  width: 46px;
  height: 46px;
  border-radius: 6px;
}

:deep(.nc-table .el-table__cell) {
  padding: 8px 0;
}

/* 详情弹窗 */
.nc-detail-head {
  display: flex;
  align-items: center;
  gap: 18px;
  margin-bottom: 18px;
  padding: 16px;
  background: var(--app-bg-subtle);
  border: 1px solid var(--app-border);
  border-radius: 16px;
}

.nc-detail-cover {
  width: 88px;
  height: 88px;
  flex: 0 0 88px;
  overflow: hidden;
  background: var(--app-bg-elevated);
  border: 1px solid var(--app-border);
  border-radius: 14px;
}

.nc-detail-cover .nc-image,
.nc-detail-cover .nc-image-error {
  width: 100%;
  height: 100%;
  border-radius: 0;
}

.nc-detail-info {
  min-width: 0;
}

.nc-detail-info h3 {
  margin: 0 0 8px;
  font-size: 18px;
  font-weight: 600;
  color: var(--app-text-primary);
}

.nc-detail-price {
  display: flex;
  align-items: baseline;
  gap: 8px;
  font-size: 22px;
}

.nc-detail-badges {
  display: flex;
  gap: 8px;
  margin-top: 10px;
}

.nc-chip {
  padding: 2px 10px;
  font-size: 12px;
  border-radius: 999px;
  color: var(--app-text-secondary);
  background: var(--app-bg-elevated);
  border: 1px solid var(--app-border);
}

.nc-chip-offer {
  color: var(--app-accent-strong);
  border-color: var(--app-accent-border);
}

/* 可点击复制的字段 */
.nc-copy-box {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 10px;
  padding: 12px 16px;
  cursor: pointer;
  background: var(--app-bg-subtle);
  border: 1px dashed var(--app-border);
  border-radius: 12px;
  transition: border-color .15s, background .15s;
}

.nc-copy-box:hover {
  border-color: var(--app-accent);
}

.nc-copy-label {
  flex-shrink: 0;
  font-size: 13px;
  color: var(--app-text-muted);
}

.nc-copy-value {
  flex: 1;
  min-width: 0;
  font-size: 14px;
  font-weight: 600;
  color: var(--app-text-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.nc-copy-hint {
  flex-shrink: 0;
  font-size: 12px;
  color: var(--app-accent-strong);
}

.nc-descriptions {
  margin-top: 4px;
  margin-bottom: 16px;
}

:deep(.nc-descriptions .el-descriptions__label) {
  width: 96px;
  background: var(--app-bg-subtle);
  color: var(--app-text-secondary);
  font-weight: 500;
}

.nc-description-title {
  margin: 0 0 10px;
  font-size: 14px;
  font-weight: 600;
  color: var(--app-text-primary);
}

.nc-description {
  padding: 14px 16px;
  margin-bottom: 16px;
  line-height: 1.75;
  white-space: pre-wrap;
  color: var(--app-text-regular);
  background: var(--app-bg-subtle);
  border: 1px solid var(--app-border);
  border-radius: 12px;
}

.nc-detail-actions {
  display: flex;
  justify-content: flex-end;
}

@media (max-width: 900px) {
  .nc-page {
    padding: 12px;
  }

  .nc-stats {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .nc-search {
    width: 100%;
  }
}
</style>
