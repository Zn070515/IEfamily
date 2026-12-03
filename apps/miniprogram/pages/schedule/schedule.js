const api = require('../../utils/api');

Page({
  data: {
    items: [],
    loading: true,
    error: ''
  },

  onShow() {
    this.load();
  },

  onPullDownRefresh() {
    this.load(() => wx.stopPullDownRefresh());
  },

  load(done) {
    this.setData({ loading: true, error: '' });
    api
      .request('/schedule/me')
      .then((items) => {
        this.setData({
          items: items.map((item) => {
            const date = new Date(item.at);
            const dateText =
              item.type === 'connection'
                ? date.toLocaleString('zh-CN', {
                    month: '2-digit',
                    day: '2-digit',
                    hour: '2-digit',
                    minute: '2-digit'
                  })
                : date.toLocaleDateString('zh-CN');
            return {
              ...item,
              dateText,
              typeText: item.type === 'connection' ? '交流' : '任务'
            };
          }),
          loading: false
        });
        if (done) done();
      })
      .catch((err) => {
        this.setData({ error: api.errorText(err), loading: false });
        if (done) done();
      });
  },

  open(e) {
    const { type, connectionId, projectId } = e.currentTarget.dataset;
    if (type === 'connection' && connectionId) {
      wx.navigateTo({ url: `/pages/slots/slots?id=${connectionId}` });
    } else if (type === 'task' && projectId) {
      wx.navigateTo({ url: `/pages/project/project?id=${projectId}` });
    }
  }
});
