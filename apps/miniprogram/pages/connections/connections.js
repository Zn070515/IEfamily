const api = require('../../utils/api');

Page({
  data: {
    box: 'incoming',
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

  switchBox(e) {
    this.setData({ box: e.currentTarget.dataset.box }, () => this.load());
  },

  load(done) {
    this.setData({ loading: true, error: '' });
    api
      .request(`/connections?box=${this.data.box}`)
      .then((items) => {
        const labels = {
          invited: '待回应',
          accepted: '进行中',
          declined: '已拒绝',
          completed: '已完成'
        };
        this.setData({
          items: items.map((item) => ({
            ...item,
            statusText: labels[item.status] || item.status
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

  accept(e) {
    api
      .request(`/connections/${e.currentTarget.dataset.id}/accept`, { method: 'POST', data: {} })
      .then(() => this.load())
      .catch((err) => wx.showToast({ title: api.errorText(err), icon: 'none' }));
  },

  decline(e) {
    api
      .request(`/connections/${e.currentTarget.dataset.id}/decline`, { method: 'POST', data: {} })
      .then(() => this.load())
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
        this.load();
      })
      .catch((err) => wx.showToast({ title: api.errorText(err), icon: 'none' }));
  }
});
