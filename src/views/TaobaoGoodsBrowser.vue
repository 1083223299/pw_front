<template>
  <div class="browser">
    <header class="toolbar">
      <div class="heading">
        <strong>淘宝商品拉取</strong>
        <span>{{ status }}</span>
      </div>
      <button type="button" class="browser-button" :disabled="loading || extracting" @click="returnToProduct">返回商品</button>
      <button type="button" class="browser-button primary" :disabled="loading || extracting" @click="extractProduct(true)">{{ extracting ? '拉取中…' : '重新拉取商品' }}</button>
    </header>
    <div v-if="message" class="message">
      {{ message }}
    </div>
    <webview ref="webviewRef" class="product-webview" :src="productUrl" allowpopups />
    <footer>使用独立淘宝会话。拉取不会保存商品，请返回后确认导入。</footer>
  </div>
</template>

<script setup>
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { normalizeTaobaoProduct, readTaobaoProductData, readTaobaoSkuPrice } from '@/utils/taobaoProduct'

const route = useRoute()
const productUrl = String(route.query.url || '')
let targetSku = null
try {
  targetSku = JSON.parse(String(route.query.targetSku || 'null'))
} catch (error) {
  console.warn('无法读取补价 SKU', error)
}
// 已配置商品的已知价格：页面没下发价格时用它回填，避免同一商品每次拉取都要求补价
let knownSkus = []
try {
  const value = JSON.parse(String(route.query.knownSkus || '[]'))
  if (Array.isArray(value)) knownSkus = value
} catch (error) {
  console.warn('无法读取已有 SKU 价格', error)
}
const webviewRef = ref(null)
const loading = ref(true)
const extracting = ref(false)
const status = ref('正在打开商品页面')
const message = ref('')
let timer = null
let generation = 0
let submitted = false
let loadFailed = false
let autoRetryCount = 0

async function returnToProduct() {
  try {
    await webviewRef.value.loadURL(productUrl)
  } catch (error) {
    message.value = error.message || '打开商品页面失败，请检查网络'
  }
}

async function extractProduct(manual = false) {
  if (extracting.value || loading.value || submitted) return
  if (manual) {
    clearTimeout(timer)
    autoRetryCount = 0
    message.value = ''
  }
  const webview = webviewRef.value
  const url = webview.getURL()
  let pageUrl
  try { pageUrl = new URL(url) } catch { pageUrl = null }
  const host = pageUrl?.hostname || ''
  if (/(^|\.)(login|passport)(\.|$)/i.test(host)) {
    if (targetSku && window.taobaoGoodsBrowser?.failPreview) {
      await window.taobaoGoodsBrowser.failPreview('淘宝登录已失效，请先重新打开商品并登录后再补价')
      return
    }
    message.value = '当前是淘宝登录页，请先完成登录；登录后回到商品页面再点击“拉取商品”。'
    status.value = '等待登录'
    return
  }
  if (!pageUrl || !['http:', 'https:'].includes(pageUrl.protocol)) {
    message.value = '当前页面无法读取商品，请点击“返回商品”后重试。'
    status.value = '等待商品页面'
    return
  }
  const version = generation
  let data = null
  let product = null
  extracting.value = true
  status.value = '正在读取商品'
  try {
    data = await webview.executeJavaScript(`(${readTaobaoProductData.toString()})()`)
    if (version !== generation) return
    const ids = pageUrl.pathname === '/item.htm' ? pageUrl.searchParams.getAll('id') : []
    const expectedId = ids.length === 1 && /^\d+$/.test(ids[0]) ? ids[0] : ''
    product = normalizeTaobaoProduct(data, expectedId, knownSkus)
    if (targetSku) {
      const row = product.skus.find(sku => String(sku.skuId) === String(targetSku.skuId))
      if (!row) throw new Error('页面上没找到这个规格，请刷新商品页后再试')
      const price = await webview.executeJavaScript(`(${readTaobaoSkuPrice.toString()})(${JSON.stringify(targetSku)})`)
      if (!price) {
        throw new Error('这个规格暂时没显示价格，请先在页面上选中该规格后再试')
      }
      row.price = price
    }
    if (!window.taobaoGoodsBrowser?.submitPreview) throw new Error('桌面端版本过旧，请完全退出后重新启动')
    await window.taobaoGoodsBrowser.submitPreview(product)
    submitted = true
    status.value = '商品读取成功'
  } catch (error) {
    if (version === generation) {
      message.value = error.message || '读取商品失败，请确认登录状态并重试'
      status.value = '读取失败'
      if (!data && message.value.includes('商品信息')) {
        message.value = '未找到页面商品数据：淘宝页面仍在异步加载或当前页面状态未暴露 SKU；请等待规格显示后再次拉取。'
      }
      // 链接失效/下架这种确定性错误重试也没用，直接停，别让用户白等三次
      if (!submitted && !/(登录|登录页|链接可能已失效)/.test(message.value) && autoRetryCount < 3) {
        autoRetryCount++
        status.value = `读取失败，${2500 / 1000} 秒后自动重试（${autoRetryCount}/3）`
        clearTimeout(timer)
        timer = setTimeout(extractProduct, 2500)
      } else if (targetSku && product && window.taobaoGoodsBrowser?.submitPreview) {
        try {
          await window.taobaoGoodsBrowser.submitPreview(product)
          submitted = true
        } catch (submitError) {
          message.value = submitError.message || message.value
        }
      } else if (!/(登录|登录页)/.test(message.value)) {
        message.value = `${message.value}。自动重试已结束，可检查页面后点击“重新拉取商品”。`
      }
    }
  } finally {
    extracting.value = false
  }
}

onMounted(() => {
  const webview = webviewRef.value
  const start = () => {
    generation++
    clearTimeout(timer)
    loading.value = true
    loadFailed = false
    autoRetryCount = 0
    status.value = '页面加载中'
    message.value = ''
  }
  const stop = () => {
    loading.value = false
    if (loadFailed) return
    status.value = '页面已加载，正在自动拉取商品'
    timer = setTimeout(extractProduct, 1200)
  }
  const fail = event => {
    if (event.errorCode === -3 || event.isMainFrame === false) return
    loadFailed = true
    loading.value = false
    status.value = '页面加载失败'
    message.value = `页面加载失败：${event.errorDescription || '请检查网络'}，可返回商品后重试。`
  }
  webview.addEventListener('did-start-loading', start)
  webview.addEventListener('did-stop-loading', stop)
  webview.addEventListener('did-fail-load', fail)
  onBeforeUnmount(() => {
    generation++
    clearTimeout(timer)
    webview.removeEventListener('did-start-loading', start)
    webview.removeEventListener('did-stop-loading', stop)
    webview.removeEventListener('did-fail-load', fail)
  })
})
</script>

<style scoped>
.browser { display: flex; flex-direction: column; height: 100vh; color: #242424; background: #fff; }
.toolbar { display: flex; align-items: center; gap: 10px; padding: 12px 16px; border-bottom: 1px solid #e5e5e5; background: #fff; }
.heading { display: flex; flex: 1; flex-direction: column; gap: 4px; min-width: 0; }
.heading span, footer { color: #666; font-size: 12px; }
.browser-button { padding: 7px 14px; border: 1px solid #d5d5d5; border-radius: 6px; color: #333; background: #fff; cursor: pointer; }
.browser-button:hover:not(:disabled) { background: #f5f5f5; }
.browser-button.primary { border-color: #e85d00; color: #fff; background: #e85d00; }
.browser-button.primary:hover:not(:disabled) { background: #ca5100; }
.browser-button:disabled { opacity: .5; cursor: not-allowed; }
.browser-button:focus-visible { outline: 2px solid #e85d00; outline-offset: 2px; }
.message { padding: 10px 16px; color: #6b4800; background: #fff5dc; line-height: 1.5; }
.product-webview { display: flex; flex: 1; min-height: 0; background: #fff; }
footer { padding: 10px 16px; border-top: 1px solid #e5e5e5; background: #fff; }
</style>
