const api = require('../../utils/api');

/** @typedef {{id: string, username: string, displayName: string}} PendingMember */

Page({
  data: {
    deptCode: '',
    deptName: '',
    isPresidium: false,
    deptOptions: [],
    deptNames: [],
    deptIndex: 0,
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
        const isPresidium = m.departmentCode === 'presidium';
        const options = isPresidium
          ? departments
          : departments.filter((d) => d.code === m.departmentCode);
        let index = options.findIndex((d) => d.code === this.data.deptCode);
        if (index < 0 && isPresidium) {
          index = options.findIndex((d) => d.kind === 'department');
        }
        if (index < 0) index = 0;
        const selected = options[index];
        this.setData({
          isPresidium,
          deptOptions: options,
          deptNames: options.map((d) => d.name),
          deptIndex: index,
          deptCode: selected ? selected.code : m.departmentCode,
          deptName: selected ? selected.name : m.departmentCode
        });
        return api.request(`/departments/${selected ? selected.code : m.departmentCode}/pending`);
      })
      .then((pending) => this.setData({ pending, loading: false }))
      .catch((err) => this.setData({ error: api.errorText(err), loading: false }));
  },

  onDept(e) {
    const index = Number(e.detail.value);
    const dept = this.data.deptOptions[index];
    if (!dept) return;
    this.setData({
      deptIndex: index,
      deptCode: dept.code,
      deptName: dept.name,
      loading: true,
      error: ''
    });
    api
      .request(`/departments/${dept.code}/pending`)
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
