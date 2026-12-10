import request from './request.js'
import { useAuthStore } from '@/stores/auth'

async function postGoods(path, payload) {
  const token = useAuthStore().token
  if (!token) throw new Error('登录已失效，请重新登录')
  let response
  try {
    response = await request.post(path, payload, { headers: { 'x-token': token } })
  } catch (error) {
    throw new Error(error?.response?.data?.msg || error?.response?.data?.message || error?.message || '淘宝商品请求失败')
  }
  const result = response?.data
  if (!result || typeof result !== 'object' || result.code !== 0) {
    throw new Error(result?.msg || '淘宝商品请求失败')
  }
  return result.data
}

async function postGoodsList(path, payload) {
  const data = await postGoods(path, payload)
  if (!Array.isArray(data?.list)) throw new Error('淘宝商品接口未返回有效列表')
  return data
}

export async function previewTaobaoGoods(itemId) {
  const data = await postGoods('/v1/taobao_goods/preview', { itemId })
  if (!data || data.itemId !== itemId || typeof data.title !== 'string' || !Array.isArray(data.skus)) {
    throw new Error('淘宝商品预览接口返回的数据无效')
  }
  return data
}

export function listTaobaoGoods() {
  return postGoodsList('/v1/taobao_goods/list', {})
}

export function saveTaobaoGoods(product) {
  const { itemId, title, skus } = product
  return postGoods('/v1/taobao_goods/save', {
    itemId,
    title,
    skus: skus.map(({ skuId, skuName, price }) => ({ skuId, skuName, price })),
  })
}

export function refreshTaobaoGoods(itemId) {
  return postGoodsList('/v1/taobao_goods/refresh', { itemId })
}

export function deleteTaobaoGoods(itemId) {
  return postGoodsList('/v1/taobao_goods/delete', { itemId })
}

export function deleteTaobaoSku(id) {
  return postGoodsList('/v1/taobao_goods/sku_delete', { id })
}
