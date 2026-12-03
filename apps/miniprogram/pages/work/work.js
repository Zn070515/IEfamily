const api = require('../../utils/api');

/** @typedef {{id: string, title: string, visibility: string}} WorkItem */

Page({
  data: {
    code: '',
    deptName: '',
    readOnly: true,
    /** @type {WorkItem[]} */
    items: [],
    offset: 0,
    hasMore: false,
    loadingMore: false,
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
    this.load(true);
  },

  onReachBottom() {
    this.load(false);
  },

  load(reset) {
    const { code } = this.data;
    if (!code) return;
    const offset = reset ? 0 : this.data.offset;
    if (!reset && (!this.data.hasMore || this.data.loadingMore)) return;
    this.setData(
      reset ? { loading: true, error: '' } : { loadingMore: true, error: '' },
    );
    Promise.all([
      api.request(`/work/${code}?limit=100&offset=${offset}`),
      api.request('/departments')
    ])
      .then(([work, departments]) => {
        const dept = departments.find((d) => d.code === code);
        this.setData({
          deptName: dept ? dept.name : code,
          readOnly: work.readOnly,
          items: reset ? work.items : this.data.items.concat(work.items),
          offset: offset + work.items.length,
          hasMore: work.items.length === 100,
          loading: false,
          loadingMore: false
        });
      })
      .catch((err) => this.setData({ error: api.errorText(err), loading: false, loadingMore: false }));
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
        this.load(true);
      })
      .catch((err) => this.setData({ error: api.errorText(err), submitting: false }));
  }
});
