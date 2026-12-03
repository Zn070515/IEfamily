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
            participantsText: (item.participants || []).join('、')
          })),
          loading: false
        });
        if (done) done();
      })
      .catch((err) => {
        this.setData({ error: api.errorText(err), loading: false });
        if (done) done();
      });
  }
});
