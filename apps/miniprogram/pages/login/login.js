const api = require('../../utils/api');

Page({
  data: {
    username: '',
    password: '',
    error: '',
    loading: false
  },

  onLoad() {
    if (api.getToken()) {
      wx.reLaunch({ url: '/pages/home/home' });
    }
  },

  onUsername(e) {
    this.setData({ username: e.detail.value });
  },

  onPassword(e) {
    this.setData({ password: e.detail.value });
  },

  submit() {
    const { username, password } = this.data;
    if (!username || !password) {
      this.setData({ error: '请填写用户名和密码' });
      return;
    }
    this.setData({ error: '', loading: true });
    api
      .request('/auth/login', { method: 'POST', data: { username, password } })
      .then((res) => {
        wx.setStorageSync('ieh_token', res.token);
        wx.setStorageSync('ieh_account', res.account);
        wx.reLaunch({ url: '/pages/home/home' });
      })
      .catch((err) => {
        this.setData({ error: api.errorText(err), loading: false });
      });
  },

  goRegister() {
    wx.navigateTo({ url: '/pages/register/register' });
  }
});
