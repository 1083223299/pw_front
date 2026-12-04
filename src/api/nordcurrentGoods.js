import axios from 'axios'

/*
 * Nordcurrent 游戏商店商品查询
 * 与「网易实时商品中心」同属订单处理工具服务（ddShopCmd）下的工具接口，
 * 由 vite 代理 /doudian_shop 转发，因此这里不设置 baseURL。
 */
const client = axios.create({ baseURL: '', timeout: 30000 })

/**
 * 获取 Nordcurrent 全部商品
 * 后端接口：GET /doudian_shop/v1/test_nordcurrent
 */
export async function getNordcurrentGoods() {
    try {
        const { data: response } = await client.get('/doudian_shop/v1/test_nordcurrent')
        if (typeof response !== 'object' || response === null || Array.isArray(response)) {
            throw new Error('商品接口返回异常（非 JSON）')
        }
        // 兼容 code 为 0 / 200 / 未返回 code 三种情况
        const code = response.code
        if (code !== undefined && code !== null && code !== 0 && code !== 200) {
            throw new Error(response.msg || response.message || '查询失败')
        }
        const data = response.data ?? response
        // 兼容返回值：data.products / data.list / data.goods，或 data 本身就是数组
        const list = Array.isArray(data)
            ? data
            : (data && (data.products || data.list || data.goods)) || []
        if (!Array.isArray(list)) throw new Error('接口未返回商品数组')
        return {
            list,
            total: Number(data?.total) || list.length,
        }
    } catch (e) {
        // 优先透出后端 msg，其次 axios error，最后兜底文案
        throw new Error(e.response?.data?.msg || e.response?.data?.message || e.message || '商品请求失败')
    }
}
