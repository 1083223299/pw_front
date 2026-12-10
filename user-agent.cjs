// 全应用统一的 User-Agent：
// 主进程请求、本地代理转发（HTTP 与 WebSocket 升级）、淘宝登录窗口统一使用这一个值，
// 避免同一台设备出现多个 UA 被服务端或淘宝风控判定为环境异常。
module.exports = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36';
