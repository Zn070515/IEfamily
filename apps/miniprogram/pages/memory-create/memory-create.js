const api = require('../../utils/api');

Page({
  data: {
    source: 'connection',
    id: '',
    summary: '',
    saving: false,
    error: ''
  },

  onLoad(options) {
    this.setData({
      source: options.source === 'game' ? 'game' : 'connection',
      id: options.id || ''
    });
  },

  onSummary(e) {
    this.setData({ summary: e.detail.value });
  },

  submit() {
    if (!this.data.summary.trim()) {
      this.setData({ error: '请写一句这次经历' });
      return;
    }
    const path =
      this.data.source === 'game'
        ? `/games/${this.data.id}/memory`
        : `/connections/${this.data.id}/memory`;

    this.setData({ saving: true, error: '' });
    api
      .request(path, { method: 'POST', data: { summary: this.data.summary.trim() } })
      .then(() => {
        wx.showToast({ title: '已沉淀', icon: 'success' });
        setTimeout(() => wx.redirectTo({ url: '/pages/memories/memories' }), 600);
      })
      .catch((err) => this.setData({ error: api.errorText(err), saving: false }));
  }
});
