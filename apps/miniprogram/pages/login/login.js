const api = require('../../utils/api');

Page({
  data: {
    username: '',
    password: '',
    wxCode: '',
    needBind: false,
    wechatLoading: false,
    loading: false,
    error: '',
    hint: ''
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

  finish(account) {
    wx.setStorageSync('ieh_token', account.token);
    wx.setStorageSync('ieh_account', account.account);
    wx.reLaunch({ url: '/pages/home/home' });
  },

  wechatLogin() {
    this.setData({ wechatLoading: true, error: '', hint: '' });
    wx.login({
      success: (res) => {
        if (!res.code) {
          this.setData({ error: '微信登录失败，请重试', wechatLoading: false });
          return;
        }
        this.setData({ wxCode: res.code });
        api
          .request('/auth/wechat', { method: 'POST', data: { code: res.code } })
          .then((result) => {
            if (result.bound) {
              this.finish(result);
              return;
            }
            this.setData({
              needBind: true,
              wechatLoading: false,
              hint: '首次使用：请填写姓名和当前密码，绑定微信后再登录'
            });
          })
          .catch((err) => {
            this.setData({ error: api.errorText(err), wechatLoading: false });
          });
      },
      fail: () => this.setData({ error: '无法调起微信登录', wechatLoading: false })
    });
  },

  submit() {
    const { username, password, wxCode, needBind } = this.data;
    if (!username || !password) {
      this.setData({ error: '请填写姓名和密码' });
      return;
    }
    this.setData({ error: '', loading: true });

    if (needBind) {
      if (!wxCode) {
        this.setData({ error: '微信凭证已失效，请重新点击微信登录', loading: false });
        return;
      }
      api
        .request('/auth/wechat', {
          method: 'POST',
          data: { code: wxCode, username, password }
        })
        .then((result) => {
          if (result.bound) this.finish(result);
          else this.setData({ error: '绑定失败，请重试', loading: false });
        })
        .catch((err) => this.setData({ error: api.errorText(err), loading: false }));
      return;
    }

    api
      .request('/auth/login', { method: 'POST', data: { username, password } })
      .then((res) => {
        wx.setStorageSync('ieh_token', res.token);
        wx.setStorageSync('ieh_account', res.account);
        wx.reLaunch({ url: '/pages/home/home' });
      })
      .catch((err) => this.setData({ error: api.errorText(err), loading: false }));
  },

  goRegister() {
    wx.navigateTo({ url: '/pages/register/register' });
  }
});
