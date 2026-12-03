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
      .request('/memories')
      .then((items) => {
        this.setData({
          items: items.map((item) => ({
            ...item,
            dateText: item.occurredAt
              ? new Date(item.occurredAt).toLocaleDateString('zh-CN')
              : '',
            participantsText: (item.participants || []).join('、'),
            preview: (item.contributions || [])
              .map((c) => `${c.displayName}：${c.summary}`)
              .join('\n')
          })),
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
    wx.navigateTo({ url: `/pages/memory/memory?id=${e.currentTarget.dataset.id}` });
  }
});
