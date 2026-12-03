const api = require('../../utils/api');

Page({
  data: {
    items: [],
    title: '',
    description: '',
    canWrite: false,
    loading: true,
    saving: false,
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
    Promise.all([api.request('/anchors'), api.request('/me')])
      .then(([items, me]) => {
        const m = me.membership;
        const active =
          m && m.status === 'active' && (!m.endsAt || new Date(m.endsAt) > new Date());
        this.setData({
          items: items.map((item) => ({
            ...item,
            createdText: new Date(item.createdAt).toLocaleDateString('zh-CN')
          })),
          canWrite: Boolean(active),
          loading: false
        });
        if (done) done();
      })
      .catch((err) => {
        this.setData({ error: api.errorText(err), loading: false });
        if (done) done();
      });
  },

  onTitle(e) {
    this.setData({ title: e.detail.value });
  },
  onDescription(e) {
    this.setData({ description: e.detail.value });
  },

  create() {
    const title = this.data.title.trim();
    if (!title) {
      this.setData({ error: '请填写锚点名称' });
      return;
    }
    this.setData({ saving: true, error: '' });
    api
      .request('/anchors', {
        method: 'POST',
        data: { title, description: this.data.description.trim() }
      })
      .then((anchor) => {
        this.setData({ title: '', description: '', saving: false });
        wx.navigateTo({ url: `/pages/anchor/anchor?id=${anchor.id}` });
      })
      .catch((err) => this.setData({ error: api.errorText(err), saving: false }));
  },

  open(e) {
    wx.navigateTo({ url: `/pages/anchor/anchor?id=${e.currentTarget.dataset.id}` });
  }
});
