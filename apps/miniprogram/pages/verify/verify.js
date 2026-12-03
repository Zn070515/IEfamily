const api = require('../../utils/api');

/** @typedef {{id: string, username: string, displayName: string}} PendingMember */

Page({
  data: {
    deptCode: '',
    deptName: '',
    /** @type {PendingMember[]} */
    pending: [],
    loading: false,
    error: ''
  },

  onShow() {
    this.load();
  },

  load() {
    this.setData({ loading: true, error: '' });
    Promise.all([api.request('/me'), api.request('/departments')])
      .then(([me, departments]) => {
        const m = me.membership;
        if (!m || m.status !== 'active') {
          throw { statusCode: 403, body: { message: '只有现任成员可以核验' } };
        }
        const dept = departments.find((d) => d.code === m.departmentCode);
        this.setData({
          deptCode: m.departmentCode,
          deptName: dept ? dept.name : m.departmentCode
        });
        return api.request(`/departments/${m.departmentCode}/pending`);
      })
      .then((pending) => this.setData({ pending, loading: false }))
      .catch((err) => this.setData({ error: api.errorText(err), loading: false }));
  },

  confirm(e) {
    const id = e.currentTarget.dataset.id;
    api
      .request(`/accounts/${id}/verify`, { method: 'POST', data: {} })
      .then(() => {
        wx.showToast({ title: '已核验', icon: 'success' });
        this.load();
      })
      .catch((err) => {
        wx.showToast({ title: api.errorText(err), icon: 'none' });
        this.load();
      });
  }
});
