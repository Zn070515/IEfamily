const API = 'https://xinxu-artflow.com';
const WS = 'wss://xinxu-artflow.com/ws';

Page({
  data: {
    httpsStatus: '未测试',
    wssStatus: '未测试',
    device: ''
  },

  onLoad() {
    const info = wx.getDeviceInfo ? wx.getDeviceInfo() : wx.getSystemInfoSync();
    this.setData({
      device: `${info.brand || ''} ${info.model || ''} / 基础库 ${(wx.getAppBaseInfo ? wx.getAppBaseInfo() : info).SDKVersion || ''}`
    });
  },

  testHttps() {
    this.setData({ httpsStatus: '请求中…' });
    wx.request({
      url: `${API}/healthz`,
      method: 'GET',
      success: (res) => {
        this.setData({ httpsStatus: `HTTP ${res.statusCode} · ${String(res.data).slice(0, 60)}` });
      },
      fail: (err) => {
        this.setData({ httpsStatus: `失败：${err.errMsg || 'unknown'}` });
      }
    });
  },

  testWss() {
    this.setData({ wssStatus: '连接中…' });
    const task = wx.connectSocket({ url: WS });
    const timer = setTimeout(() => {
      this.setData({ wssStatus: '失败：8s 超时未收到消息' });
      task.close();
    }, 8000);

    task.onOpen(() => {
      this.setData({ wssStatus: '已连接，等待 hello…' });
    });
    task.onMessage((msg) => {
      const raw = String(msg.data);
      let parsed = null;
      try { parsed = JSON.parse(raw); } catch (e) {}
      if (parsed && parsed.type === 'hello') {
        this.setData({ wssStatus: '收到 hello，发送 ping…' });
        task.send({ data: 'ping-from-miniprogram' });
        return;
      }
      clearTimeout(timer);
      this.setData({ wssStatus: `收到回显：${raw.slice(0, 120)}` });
      task.close();
    });
    task.onError((e) => {
      clearTimeout(timer);
      this.setData({ wssStatus: `失败：${e.errMsg || 'unknown'}` });
    });
    task.onClose(() => {
      clearTimeout(timer);
    });
  }
});
