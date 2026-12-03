const api = require('../../utils/api');

Page({
  data: {
    box: 'incoming',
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

  switchBox(e) {
    this.setData({ box: e.currentTarget.dataset.box }, () => this.load(true));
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
      .request(`/connections?box=${this.data.box}&limit=50&offset=${offset}`)
      .then((page) => {
        const labels = {
          invited: '待回应',
          accepted: '进行中',
          declined: '已拒绝',
          completed: '已完成'
        };
        const items = (reset ? page : this.data.items.concat(page)).map((item) => ({
          ...item,
          statusText: labels[item.status] || item.status
        }));
        this.setData({
          items,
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

  accept(e) {
    api
      .request(`/connections/${e.currentTarget.dataset.id}/accept`, { method: 'POST', data: {} })
      .then(() => this.load(true))
      .catch((err) => wx.showToast({ title: api.errorText(err), icon: 'none' }));
  },

  decline(e) {
    api
      .request(`/connections/${e.currentTarget.dataset.id}/decline`, { method: 'POST', data: {} })
      .then(() => this.load(true))
      .catch((err) => wx.showToast({ title: api.errorText(err), icon: 'none' }));
  },

  goSlots(e) {
    const topic = encodeURIComponent(e.currentTarget.dataset.topic || '');
    wx.navigateTo({
      url: `/pages/slots/slots?id=${e.currentTarget.dataset.id}&topic=${topic}`
    });
  },

  goMemory(e) {
    wx.navigateTo({
      url: `/pages/memory-create/memory-create?source=connection&id=${e.currentTarget.dataset.id}`
    });
  },

  complete(e) {
    const id = e.currentTarget.dataset.id;
    api
      .request(`/connections/${id}/complete`, {
        method: 'POST',
        data: { note: '已完成交流' }
      })
      .then(() => {
        wx.showToast({ title: '已记录', icon: 'success' });
        this.load(true);
      })
      .catch((err) => wx.showToast({ title: api.errorText(err), icon: 'none' }));
  }
});
