const api = require('../../utils/api');

/** @typedef {{id: string, title: string, visibility: string}} WorkItem */

Page({
  data: {
    code: '',
    deptName: '',
    readOnly: true,
    /** @type {WorkItem[]} */
    items: [],
    title: '',
    visibilityIndex: 0,
    visibilityLabels: ['普通（其他部门只读）', '内部（仅本部门）'],
    loading: true,
    submitting: false,
    error: ''
  },

  onLoad(options) {
    this.setData({ code: options.code || '' });
  },

  onShow() {
    this.load();
  },

  load() {
    const { code } = this.data;
    if (!code) return;
    this.setData({ loading: true, error: '' });
    Promise.all([api.request(`/work/${code}`), api.request('/departments')])
      .then(([work, departments]) => {
        const dept = departments.find((d) => d.code === code);
        this.setData({
          deptName: dept ? dept.name : code,
          readOnly: work.readOnly,
          items: work.items,
          loading: false
        });
      })
      .catch((err) => this.setData({ error: api.errorText(err), loading: false }));
  },

  onTitle(e) {
    this.setData({ title: e.detail.value });
  },

  onVisibility(e) {
    this.setData({ visibilityIndex: Number(e.detail.value) });
  },

  submit() {
    const { code, title, visibilityIndex } = this.data;
    if (!title.trim()) {
      this.setData({ error: '请填写标题' });
      return;
    }
    this.setData({ submitting: true, error: '' });
    api
      .request(`/work/${code}`, {
        method: 'POST',
        data: {
          title: title.trim(),
          visibility: visibilityIndex === 1 ? 'internal' : 'normal'
        }
      })
      .then(() => {
        this.setData({ title: '', submitting: false });
        this.load();
      })
      .catch((err) => this.setData({ error: api.errorText(err), submitting: false }));
  }
});
