const api = require('../../utils/api');

Page({
  data: {
    code: '',
    creating: false,
    joining: false,
    error: ''
  },

  onCode(e) {
    this.setData({ code: e.detail.value.toUpperCase() });
  },

  create() {
    this.setData({ creating: true, error: '' });
    api
      .request('/games', { method: 'POST', data: {} })
      .then((room) => {
        wx.navigateTo({ url: `/pages/game/game?code=${room.code}` });
      })
      .catch((err) => this.setData({ error: api.errorText(err) }))
      .then(() => this.setData({ creating: false }));
  },

  join() {
    const code = this.data.code.trim();
    if (code.length < 4) {
      this.setData({ error: '请输入房间号' });
      return;
    }
    this.setData({ joining: true, error: '' });
    api
      .request('/games/join', { method: 'POST', data: { code } })
      .then(() => {
        wx.navigateTo({ url: `/pages/game/game?code=${code}` });
      })
      .catch((err) => this.setData({ error: api.errorText(err) }))
      .then(() => this.setData({ joining: false }));
  }
});
