const api = require('../../utils/api');

Page({
  data: {
    current: '',
    next: '',
    confirm: '',
    saving: false,
    error: ''
  },

  onCurrent(e) {
    this.setData({ current: e.detail.value });
  },
  onNext(e) {
    this.setData({ next: e.detail.value });
  },
  onConfirm(e) {
    this.setData({ confirm: e.detail.value });
  },

  submit() {
    const { current, next, confirm } = this.data;
    if (!current || !next) {
      this.setData({ error: '请填写当前密码和新密码' });
      return;
    }
    if (next.length < 6) {
      this.setData({ error: '新密码至少 6 位' });
      return;
    }
    if (next !== confirm) {
      this.setData({ error: '两次输入的新密码不一致' });
      return;
    }

    this.setData({ saving: true, error: '' });
    api
      .request('/auth/password', {
        method: 'POST',
        data: { currentPassword: current, newPassword: next }
      })
      .then((res) => {
        if (res && res.token) wx.setStorageSync('ieh_token', res.token);
        wx.showToast({ title: '密码已修改', icon: 'success' });
        setTimeout(() => wx.navigateBack(), 700);
      })
      .catch((err) => this.setData({ error: api.errorText(err), saving: false }));
  }
});
