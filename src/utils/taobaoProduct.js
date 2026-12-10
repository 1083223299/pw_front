export function parseTaobaoProductUrl(value) {
  let url
  const text = String(value || '').trim()
  const match = text.match(/https?:\/\/[^\s<>"'，。！？、）】]+/i)
  try {
    url = new URL(match ? match[0] : text)
  } catch {
    throw new Error('请输入有效的商品链接')
  }
  if (!['http:', 'https:'].includes(url.protocol) || !url.hostname || url.username || url.password) {
    throw new Error('请输入有效的 HTTP 或 HTTPS 商品链接')
  }
  return { url: url.href }
}

export function readTaobaoProductData() {
  const readPrice = value => {
    if (typeof value === 'number' && Number.isFinite(value)) return String(value)
    if (typeof value === 'string') {
      const price = value.replace(/[¥￥,\s]/g, '')
      return /^\d+(?:\.\d+)?$/.test(price) ? price : ''
    }
    if (!value || typeof value !== 'object') return ''
    for (const key of ['priceText', 'price', 'salePrice', 'discountPrice', 'promoPrice', 'amount', 'cent']) {
      const price = readPrice(value[key])
      if (price) return price
    }
    return ''
  }
  const roots = []
  const addRoot = value => {
    if (value && typeof value === 'object') roots.push(value)
  }
  const iceResult = window.__ICE_APP_CONTEXT__?.loaderData?.home?.data?.res
  addRoot(iceResult)
  const globalNames = [
    '__ICE_APP_CONTEXT__', '__INITIAL_STATE__', '__PRELOADED_STATE__',
    '__NUXT__', '__NEXT_DATA__', '__APOLLO_STATE__', '__DATA__',
    'g_page_config', 'TShop',
  ]
  for (const name of globalNames) {
    try { addRoot(window[name]) } catch {}
  }
  for (const script of document.scripts || []) {
    const text = script.textContent || ''
    if (!/(?:sku|skuId|itemId|skuMap|props)/i.test(text)) continue
    try {
      if (text.trim().startsWith('{') || text.trim().startsWith('[')) addRoot(JSON.parse(text))
    } catch {}
  }

  const locationText = String(window.location?.href || document.location?.href || '')
  const itemIdMatch = locationText.match(/[?&](?:id|itemId|item_id)=([0-9]+)/i) ||
    locationText.match(/(?:item|goods)[/-]([0-9]{8,})/i)
  const metaTitle = document.querySelector('meta[property="og:title"]')?.content ||
    document.querySelector('meta[name="title"]')?.content || ''
  const domTitle = metaTitle || document.querySelector('h1')?.textContent?.trim() ||
    document.title?.replace(/\s*[-_].*$/, '').trim() || ''
  const domRows = []
  for (const element of document.querySelectorAll('[data-sku-id],[sku-id],[data-itemid],[data-sku],[data-properties],[data-sku-map]')) {
    const skuId = element.dataset?.skuId || element.getAttribute('sku-id') ||
      element.getAttribute('data-itemid') || element.getAttribute('data-sku') || ''
    if (!/^\d+$/.test(String(skuId))) continue
    const name = element.getAttribute('title') || element.getAttribute('aria-label') ||
      element.textContent?.replace(/\s+/g, ' ').trim() || ''
    const priceMatch = name.match(/(?:[¥￥]|&yen;)\s*(\d+(?:\.\d+)*)/) ||
      element.outerHTML?.match(/(?:price|sale)[^0-9]*(\d+(?:\.\d+)*)/i)
    domRows.push({
      skuId: String(skuId),
      skuName: name.replace(/[¥￥]\s*\d+(?:\.\d+)*/g, '').replace(/<[^>]+>/g, '').trim(),
      price: priceMatch ? priceMatch[1] : '',
    })
  }
  const pagePrices = []
  const readPagePrice = element => {
    const text = element.textContent?.replace(/\s+/g, ' ').trim() || ''
    if (text.length > 30) return
    const match = text.match(/(?:^|\s)[¥￥]\s*(\d+(?:\.\d{1,4})?)(?:起)?(?:\s|$)/) ||
      text.match(/^(\d+\.\d{1,4})(?:\s*起)?$/)
    if (match) pagePrices.push(match[1])
  }
  for (const element of document.querySelectorAll(
    '[class*="price" i],[class*="Price"],[data-testid*="price" i],[data-spm*="price" i],[aria-label*="价格"]'
  )) {
    const rect = element.getBoundingClientRect?.()
    if (rect && (rect.width <= 0 || rect.height <= 0)) continue
    readPagePrice(element)
  }
  for (const priceNode of document.querySelectorAll('span, em, strong')) readPagePrice(priceNode)

  const result = window.__ICE_APP_CONTEXT__?.loaderData?.home?.data?.res
  if (result?.item && result.skuBase && result.skuCore) {
    roots.push({
      itemId: result.item.itemId,
      title: result.item.title,
      skus: result.skuBase.skus?.map(sku => ({ skuId: sku.skuId, propPath: sku.propPath })),
      props: result.skuBase.props?.map(prop => ({
        pid: prop.pid, values: prop.values?.map(value => ({ vid: value.vid, name: value.name })),
      })),
      prices: Object.fromEntries(Object.entries(result.skuCore.sku2info || {}).map(([id, value]) => [id, readPrice(value)]))
    })
  }
  if (!roots.length && !domRows.length) return null
  return {
    roots,
    itemId: itemIdMatch ? itemIdMatch[1] : '',
    title: domTitle,
    domRows,
    pagePrices: [...new Set(pagePrices)],
  }
}

export function normalizeTaobaoProduct(data, expectedId, knownSkus = []) {
  if (Array.isArray(data?.roots) || Array.isArray(data?.domRows)) {
    const roots = data.roots || []
    const nodes = []
    const queue = roots.filter(root => root && typeof root === 'object').map(value => ({ value, depth: 0 }))
    const visited = new Set()
    let cursor = 0
    while (cursor < queue.length && nodes.length < 10000) {
      const entry = queue[cursor++]
      const value = entry.value
      if (!value || typeof value !== 'object' || visited.has(value)) continue
      visited.add(value)
      nodes.push(value)
      if (entry.depth >= 12) continue
      for (const child of Array.isArray(value) ? value : Object.values(value)) {
        if (child && typeof child === 'object' && !visited.has(child)) queue.push({ value: child, depth: entry.depth + 1 })
      }
    }

    const textValue = value => typeof value === 'string' && value.trim() ? value.trim() : ''
    // 淘宝详情的 sku2info 里常带一个 "0" 占位键（代表商品级默认价），不是真实 SKU。
    // 之前它被当成一个 SKU 行，于是出现「找到 N+1 个 SKU，其中一个缺规格/价格」的误报。
    const isSkuId = value => {
      const text = String(value ?? '').trim()
      return /^\d+$/.test(text) && text !== '0'
    }
    const itemIdValue = value => String(
      value?.itemId ?? value?.item_id ?? value?.itemIdStr ?? value?.numIid ?? value?.num_iid ?? ''
    )
    const priceValue = value => {
      if (typeof value === 'number' && Number.isFinite(value)) return String(value)
      if (typeof value === 'string') return value.replace(/[¥￥,\s]/g, '')
      if (value && typeof value === 'object') {
        for (const key of ['priceText', 'price', 'salePrice', 'discountPrice', 'promoPrice', 'amount', 'cent']) {
          const result = priceValue(value[key])
          if (result) return result
        }
      }
      return ''
    }

    const itemId = /^\d+$/.test(String(data.itemId || '')) ? String(data.itemId) :
      (nodes.map(node => itemIdValue(node)).find(value => /^\d+$/.test(value)) || expectedId || '')
    const title = textValue(data.title) ||
      nodes.map(node => textValue(
        node.title ?? node.itemTitle ?? node.itemName ?? node.goodsName ??
        node.item?.title ?? node.item?.itemTitle
      )).find(Boolean) || ''

    // 链接失效、商品下架、需要登录时，淘宝/天猫返回的是空壳页：页面标题只有「商品详情」「登录」这类通用文案，
    // 页面上只剩推荐位的零散数字。之前这种页面会被当成「单品商品」，标题当规格名、随手抓个数字当价格，
    // 于是随便输的链接也能「识别成功」。这里直接判定为没读到商品，交给用户确认链接。
    const SHELL_PAGE_TITLE = /^(登录|登录页|商品详情|宝贝详情|详情|淘宝|淘宝网|天猫|tmall|taobao|页面不存在|宝贝不存在|该宝贝不存在|商品不存在|出错了|错误|加载中|请稍候)$/i
    const titleKey = textValue(title).replace(/\s*[-_|｜][^-_|｜]*$/, '').trim()
    if (!titleKey || SHELL_PAGE_TITLE.test(titleKey)) {
      throw new Error('没读到这个商品，链接可能已失效或商品已下架，请确认链接后重试')
    }

    const propNames = new Map()
    for (const node of nodes) {
      const propList = node.skuProps || node.skuBase?.props || node.props || node.propertyList || []
      if (!Array.isArray(propList)) continue
      for (const prop of propList) {
        const pid = String(prop.pid ?? prop.propId ?? prop.id ?? '')
        const values = prop.values || prop.propValues || prop.valueList || []
        if (!pid || !Array.isArray(values)) continue
        for (const value of values) {
          const vid = String(value.vid ?? value.valueId ?? value.id ?? '')
          const name = textValue(value.name ?? value.valueName ?? value.text)
          if (vid && name) propNames.set(`${pid}:${vid}`, name)
        }
      }
    }

    const rows = new Map()
    // authoritative=来自结构化商品数据（skuBase / skuMap / sku2info），是可信 SKU；
    // DOM 兜底抓到的只算候选，没有规格也没有价格的当作页面噪声丢弃。
    const mergeRow = (skuId, skuName, price, authoritative = true) => {
      if (!isSkuId(skuId)) return
      const key = String(skuId)
      const existing = rows.get(key) || { skuId: key, skuName: '', price: '', authoritative: false }
      existing.skuName = existing.skuName || textValue(skuName)
      const parsedPrice = priceValue(price)
      if (!existing.price && parsedPrice) existing.price = parsedPrice
      existing.authoritative = existing.authoritative || authoritative
      rows.set(key, existing)
    }
    // 单品（没有多规格）商品淘宝只给一个 id=0 的默认 SKU，没有真实的规格组合。
    // 这里单独记下它，等确认整件商品没有任何真实 SKU 时才用来兜底，避免和多规格商品里
    // 那个代表「商品级默认价」的 "0" 占位键混淆。
    let defaultRow = null
    // 页面上是否存在真正的规格结构（多规格商品的 skuBase.skus / skuMap），
    // 完全没有则说明是单品商品，可作为兜底判断依据。
    let hasSpec = false
    const mergeDefault = (skuName, price) => {
      const row = defaultRow || { skuId: '0', skuName: '', price: '' }
      row.skuName = row.skuName || textValue(skuName)
      row.price = row.price || priceValue(price)
      defaultRow = row
    }
    for (const node of nodes) {
      const base = node.skuBase || node.skuInfo || node.skuData || node
      const skuArray = base.skus || base.skuList || base.skuInfos || node.skuList
      if (Array.isArray(skuArray)) {
        if (skuArray.length) hasSpec = true
        for (const sku of skuArray) {
          if (!sku || typeof sku !== 'object') continue
          const skuId = String(sku.skuId ?? sku.sku_id ?? sku.id ?? '')
          // 单品商品的默认 SKU（id=0），先记下，等确认无真实 SKU 再用
          if (skuId.trim() === '0') {
            mergeDefault(
              sku.skuName ?? sku.name ?? sku.specName,
              sku.price ?? sku.salePrice ?? sku.promoPrice ?? base.prices?.['0'] ?? node.prices?.['0']
            )
            continue
          }
          if (!isSkuId(skuId)) continue
          const propPath = String(sku.propPath ?? sku.properties ?? sku.propertyPath ?? sku.propsId ?? '')
          const names = propPath.split(/[;|,]/).filter(Boolean).map(path => {
            const pair = path.match(/(\d+)\s*[:=]\s*(\d+)/)
            return pair ? propNames.get(`${pair[1]}:${pair[2]}`) : ''
          }).filter(Boolean)
          const skuName = textValue(sku.skuName ?? sku.name ?? sku.specName ?? sku.propertiesName) ||
            names.join(' / ')
          mergeRow(
            skuId,
            skuName,
            sku.price ?? sku.salePrice ?? sku.promoPrice ?? sku.priceInfo ??
            base.prices?.[skuId] ?? node.prices?.[skuId]
          )
        }
      }
      const skuMap = base.skuMap || node.skuMap || node.valItemInfo?.skuMap
      if (skuMap && typeof skuMap === 'object') {
        if (Object.keys(skuMap).length) hasSpec = true
        for (const [path, sku] of Object.entries(skuMap)) {
          if (!sku || typeof sku !== 'object') continue
          const skuId = String(sku.skuId ?? sku.sku_id ?? sku.id ?? '')
          if (skuId.trim() === '0') {
            mergeDefault(sku.skuName ?? sku.name, sku.price ?? sku.salePrice ?? sku.promoPrice ?? base.prices?.['0'])
            continue
          }
          if (!isSkuId(skuId)) continue
          const names = (path.match(/\d+\s*[:=]\s*\d+/g) || []).map(pair => {
            const [pid, vid] = pair.split(/[:=]/).map(part => part.trim())
            return propNames.get(`${pid}:${vid}`) || ''
          }).filter(Boolean)
          const skuName = textValue(sku.skuName ?? sku.name) || names.join(' / ')
          mergeRow(
            skuId,
            skuName,
            sku.price ?? sku.salePrice ?? sku.promoPrice ?? sku.priceInfo ??
            base.prices?.[skuId] ?? node.prices?.[skuId]
          )
        }
      }
      const skuCore = node.skuCore?.sku2info || node.sku2info || {}
      for (const [skuId, info] of Object.entries(skuCore)) {
        // "0" 键多数是商品级默认价占位，单品商品时可作为唯一 SKU 兜底
        if (String(skuId).trim() === '0') {
          mergeDefault(null, info?.price ?? info?.salePrice ?? info?.promoPrice ?? info)
          continue
        }
        if (!isSkuId(skuId)) continue
        const existing = rows.get(String(skuId)) || { skuId: String(skuId), skuName: '', price: '' }
        const parsedPrice = priceValue(info?.price ?? info?.salePrice ?? info?.promoPrice ?? info)
        if (!existing.price && parsedPrice) existing.price = parsedPrice
        rows.set(String(skuId), existing)
      }
      const prices = node.prices
      if (prices && typeof prices === 'object') {
        for (const [skuId, value] of Object.entries(prices)) {
          if (!isSkuId(skuId)) continue
          const existing = rows.get(String(skuId)) || { skuId: String(skuId), skuName: '', price: '' }
          existing.price = existing.price || priceValue(value)
          rows.set(String(skuId), existing)
        }
      }
    }

    for (const domRow of data.domRows || []) {
      const skuId = String(domRow.skuId || '')
      // 页面上单品商品的规格节点也可能是 data-sku-id="0"
      if (skuId.trim() === '0') {
        mergeDefault(domRow.skuName, domRow.price)
        continue
      }
      if (!isSkuId(skuId)) continue
      mergeRow(skuId, domRow.skuName, domRow.price, false)
    }

    // 结构化数据里的 SKU 一律保留（价格缺了也留，导入后再补）；
    // 只有 DOM 兜底、且既无规格又无价格的行才丢掉。
    const skus = Array.from(rows.values())
      .filter(sku => sku.authoritative || sku.skuName || sku.price)
      .map(({ authoritative, ...sku }) => sku)
    // 单品（无多规格）商品：没有任何真实 SKU 时，用记下的「0」号默认 SKU 兜底，
    // 规格名直接用商品标题（没有规格可选，写「默认规格」反而让人困惑）。
    if (!skus.length && defaultRow) {
      skus.push({ skuId: '0', skuName: defaultRow.skuName || title, price: defaultRow.price })
    }
    // 已配置过的商品：页面没下发价格时，用后台保存的 SKU 价格回填，
    // 这样同一个商品重新拉取不会又冒出一堆「补价」按钮。
    const knownPrices = new Map(
      knownSkus
        .filter(sku => sku && /^\d+$/.test(String(sku.skuId || '')) &&
          /^\d+(?:\.\d+)?$/.test(String(sku.price || '')))
        .map(sku => [String(sku.skuId), String(sku.price)])
    )
    if (knownPrices.size) {
      for (const sku of skus) {
        if (!sku.price && knownPrices.has(sku.skuId)) sku.price = knownPrices.get(sku.skuId)
      }
    }
    const pagePrices = (data.pagePrices || []).filter(value => /^\d+(?:\.\d+)?$/.test(String(value)))
    const pagePrice = pagePrices.length
      ? [...pagePrices].sort((a, b) => Number(a) - Number(b))[0]
      : ''
    if (pagePrice && skus.length === 1) {
      for (const sku of skus) {
        if (!sku.price) sku.price = pagePrice
      }
    }
    // 页面完全没有规格结构（只有「数量」、没有规格可选）说明是单品商品，
    // 用页面展示价兜底成一条默认 SKU，规格名取商品标题。
    if (!skus.length && !hasSpec) {
      skus.push({ skuId: '0', skuName: title, price: pagePrice })
    }
    if (!/^\d+$/.test(itemId) || (expectedId && itemId !== expectedId) || !title) {
      throw new Error('没读到这个商品，请确认打开的是淘宝/天猫商品详情页，必要时登录后刷新页面重试')
    }
    // 报错只给用户能看懂的话，不暴露页面结构、节点数量这类排查细节
    if (!skus.length) throw new Error('没读到规格信息，请回到商品页刷新后再试一次')
    // 价格缺失不阻断导入：淘宝不少规格要逐档点选后才加载价格，先导入、价格后补。
    // 规格名缺失时给占位名，避免列表里出现空白行。
    for (const sku of skus) {
      if (!sku.skuName) sku.skuName = `未命名规格 ${sku.skuId}`
      if (!sku.price || !/^\d+(?:\.\d+)?$/.test(sku.price)) sku.price = ''
    }
    // pagePrice：页面上展示的商品价（通常带「起」），补价时给前端做预填参考
    return { itemId, title, skus, pagePrice }
  }

  const itemId = String(data?.itemId || '')
  if (!/^\d+$/.test(itemId) || (expectedId && itemId !== expectedId) || typeof data.title !== 'string' || !data.title.trim()) {
    throw new Error('没读到这个商品，请确认打开的是淘宝/天猫商品详情页，必要时登录后刷新页面重试')
  }
  if (!Array.isArray(data.skus) || !data.skus.length || !Array.isArray(data.props) || !data.prices) {
    throw new Error('规格还没读全，请等商品页加载完成后重试一次')
  }
  const values = new Map()
  for (const prop of data.props) {
    for (const value of prop.values || []) values.set(`${prop.pid}:${value.vid}`, value.name)
  }
  // 同样只校验 SKU 编号：价格缺失照常放行；单品商品的 skuId 就是 "0"，允许通过
  const skus = data.skus.map(sku => {
    const skuId = String(sku.skuId || '')
    if (!/^\d+$/.test(skuId)) {
      throw new Error('规格还没读全，请等商品页加载完成后重试一次')
    }
    const names = String(sku.propPath || '').split(';')
      .map(key => values.get(key))
      .filter(name => typeof name === 'string' && name.trim())
    const rawPrice = data.prices[skuId]
    const price = typeof rawPrice === 'string' && /^\d+(?:\.\d+)?$/.test(rawPrice) ? rawPrice : ''
    // 单品商品的 skuId 就是 "0"，规格名用商品标题
    const skuName = names.join(' / ') || (skuId === '0' ? String(data.title).trim() : `未命名规格 ${skuId}`)
    return { skuId, skuName, price }
  })
  return { itemId, title: data.title, skus }
}

export async function readTaobaoSkuPrice(target) {
  const normalizeText = value => String(value || '').replace(/\s+/g, '').trim()
  const readVisiblePrice = () => {
    const candidates = []
    for (const element of document.querySelectorAll(
      '[class*="price" i],[class*="Price"],[data-testid*="price" i],strong,em'
    )) {
      const style = window.getComputedStyle(element)
      const rect = element.getBoundingClientRect()
      if (style.display === 'none' || style.visibility === 'hidden' || rect.width <= 0 || rect.height <= 0 ||
          style.textDecorationLine.includes('line-through')) continue
      const text = element.textContent?.replace(/\s+/g, ' ').trim() || ''
      const match = text.match(/[¥￥]\s*(\d+(?:\.\d{1,4})?)(?:\s*起)?/) ||
        (text.length <= 16 ? text.match(/^(\d+(?:\.\d{1,4})?)$/) : null)
      if (!match) continue
      candidates.push({ price: match[1], score: parseFloat(style.fontSize) || 0 })
    }
    candidates.sort((a, b) => b.score - a.score)
    return candidates[0]?.price || ''
  }
  const readStructuredPrice = () => {
    const result = window.__ICE_APP_CONTEXT__?.loaderData?.home?.data?.res
    const price = result?.skuCore?.sku2info?.[String(target.skuId || '')]?.price
    if (typeof price === 'string' && /^\d+(?:\.\d+)?$/.test(price)) return price
    if (typeof price?.priceText === 'string' && /^\d+(?:\.\d+)?$/.test(price.priceText)) return price.priceText
    return ''
  }
  const skuName = normalizeText(target.skuName)
  const skuId = String(target.skuId || '')
  let option = document.querySelector(`[data-sku-id="${skuId}"],[sku-id="${skuId}"]`)
  if (!option && skuName) {
    const candidates = Array.from(document.querySelectorAll(
      'button,a,label,input,option,[role="option"],[role="radio"],[data-value],[data-sku],span,div'
    )).filter(element => normalizeText(element.textContent) === skuName ||
      normalizeText(element.getAttribute('aria-label')) === skuName ||
      normalizeText(element.getAttribute('title')) === skuName)
    candidates.sort((a, b) => normalizeText(a.textContent).length - normalizeText(b.textContent).length)
    option = candidates[0]
  }
  if (option instanceof HTMLSelectElement && option.value !== skuId) option.value = skuId
  else if (option?.tagName === 'OPTION') {
    const select = option.closest('select')
    select.value = option.value
  } else {
    option?.click?.()
  }
  if (!option) return ''
  for (let attempt = 0; attempt < 4; attempt++) {
    option?.dispatchEvent?.(new Event('change', { bubbles: true }))
    await new Promise(resolve => setTimeout(resolve, 650))
    const price = readStructuredPrice() || readVisiblePrice()
    if (price) return price
  }
  return ''
}
