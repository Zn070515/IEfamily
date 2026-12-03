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
      .request('/handovers')
      .then((items) => {
        this.setData({ items, loading: false });
        if (done) done();
      })
      .catch((err) => {
        this.setData({ error: api.errorText(err), loading: false });
        if (done) done();
      });
  },

  open(e) {
    wx.navigateTo({ url: `/pages/handover/handover?id=${e.currentTarget.dataset.id}` });
  }
});
