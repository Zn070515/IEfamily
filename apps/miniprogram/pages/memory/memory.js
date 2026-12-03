const api = require('../../utils/api');

Page({
  data: {
    id: '',
    item: null,
    contributions: [],
    me: null,
    mySummary: '',
    saving: false,
    loading: true,
    error: ''
  },

  onLoad(options) {
    this.setData({ id: options.id || '', me: wx.getStorageSync('ieh_account') || null });
  },

  onShow() {
    this.load();
  },

  load() {
    if (!this.data.id) return;
    this.setData({ loading: true, error: '' });
    api
      .request(`/memories/${this.data.id}`)
      .then((item) => {
        const me = this.data.me;
        const contributions = (item.contributions || []).map((c) => ({
          ...c,
          mine: Boolean(me && c.accountId === me.id)
        }));
        const mine = contributions.find((c) => c.mine);
        this.setData({
          item: { ...item, participantsText: (item.participants || []).join('、') },
          contributions,
          mySummary: mine ? mine.summary : '',
          dateText: item.occurredAt
            ? new Date(item.occurredAt).toLocaleDateString('zh-CN')
            : '',
          loading: false
        });
      })
      .catch((err) => this.setData({ error: api.errorText(err), loading: false }));
  },

  onSummary(e) {
    this.setData({ mySummary: e.detail.value });
  },

  submit() {
    if (!this.data.mySummary.trim()) {
      this.setData({ error: '写一句你的视角' });
      return;
    }
    this.setData({ saving: true, error: '' });
    api
      .request(`/memories/${this.data.id}/contributions`, {
        method: 'POST',
        data: { summary: this.data.mySummary.trim() }
      })
      .then(() => {
        wx.showToast({ title: '已保存', icon: 'success' });
        this.load();
      })
      .catch((err) => this.setData({ error: api.errorText(err) }))
      .then(() => this.setData({ saving: false }));
  }
});
