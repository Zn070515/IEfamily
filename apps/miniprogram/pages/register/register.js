const api = require('../../utils/api');

Page({
  data: {
    username: '',
    displayName: '',
    password: '',
    departments: [],
    deptNames: [],
    deptIndex: 0,
    error: '',
    loading: false,
    submitted: false
  },

  onLoad() {
    api
      .request('/departments')
      .then((all) => {
        const departments = all.filter((d) => d.kind === 'department');
        this.setData({
          departments,
          deptNames: departments.map((d) => `${d.board} · ${d.name}`)
        });
      })
      .catch((err) => this.setData({ error: api.errorText(err) }));
  },

  onUsername(e) {
    this.setData({ username: e.detail.value });
  },
  onDisplayName(e) {
    this.setData({ displayName: e.detail.value });
  },
  onPassword(e) {
    this.setData({ password: e.detail.value });
  },
  onDeptChange(e) {
    this.setData({ deptIndex: Number(e.detail.value) });
  },

  submit() {
    const { username, displayName, password, departments, deptIndex } = this.data;
    if (!username || !displayName || !password || !departments.length) {
      this.setData({ error: '请完整填写申请信息' });
      return;
    }
    this.setData({ error: '', loading: true });
    api
      .request('/registrations', {
        method: 'POST',
        data: {
          username,
          displayName,
          password,
          departmentCode: departments[deptIndex].code
        }
      })
      .then(() => this.setData({ submitted: true, loading: false }))
      .catch((err) => this.setData({ error: api.errorText(err), loading: false }));
  },

  backToLogin() {
    wx.reLaunch({ url: '/pages/login/login' });
  }
});
