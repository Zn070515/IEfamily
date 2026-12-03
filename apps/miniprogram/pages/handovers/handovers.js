const api = require('../../utils/api');

Page({
  data: {
    items: [],
    offset: 0,
    hasMore: false,
    loading: true,
    loadingMore: false,
    error: ''
  },

  onShow() {
    this.load(true);
  },

  onPullDownRefresh() {
    this.load(true, () => wx.stopPullDownRefresh());
  },

  onReachBottom() {
    this.load(false);
  },

  load(reset, done) {
    const offset = reset ? 0 : this.data.offset;
    if (!reset && (!this.data.hasMore || this.data.loadingMore)) {
      if (done) done();
      return;
    }
    this.setData(
      reset ? { loading: true, error: '' } : { loadingMore: true, error: '' },
    );
    api
      .request(`/handovers?limit=50&offset=${offset}`)
      .then((page) => {
        this.setData({
          items: reset ? page : this.data.items.concat(page),
          offset: offset + page.length,
          hasMore: page.length === 50,
          loading: false,
          loadingMore: false
        });
        if (done) done();
      })
      .catch((err) => {
        this.setData({ error: api.errorText(err), loading: false, loadingMore: false });
        if (done) done();
      });
  },

  open(e) {
    wx.navigateTo({ url: `/pages/handover/handover?id=${e.currentTarget.dataset.id}` });
  }
});
