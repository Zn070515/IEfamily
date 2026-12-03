const api = require('../../utils/api');

/** @typedef {{code: string, name: string, implemented: boolean}} LayoutModule */

Page({
  data: {
    code: '',
    deptName: '',
    version: 0,
    /** @type {LayoutModule[]} */
    modules: [],
    /** @type {LayoutModule[]} */
    available: [],
    loading: true,
    saving: false,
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

    Promise.all([
      api.request(`/departments/${code}/layout`),
      api.request('/modules'),
      api.request('/departments')
    ])
      .then(([layout, registry, departments]) => {
        const inLayout = new Set(layout.modules.map((m) => m.code));
        const dept = departments.find((d) => d.code === code);
        this.setData({
          version: layout.version,
          modules: layout.modules.map((m) => ({
            code: m.code,
            name: m.name,
            implemented: m.implemented
          })),
          available: registry
            .filter((m) => !inLayout.has(m.code))
            .map((m) => ({ code: m.code, name: m.name, implemented: m.implemented })),
          deptName: dept ? dept.name : code,
          loading: false,
          saving: false
        });
      })
      .catch((err) => this.setData({ error: api.errorText(err), loading: false, saving: false }));
  },

  move(e) {
    const index = Number(e.currentTarget.dataset.index);
    const dir = Number(e.currentTarget.dataset.dir);
    const modules = this.data.modules.slice();
    const target = index + dir;
    if (target < 0 || target >= modules.length) return;
    const tmp = modules[index];
    modules[index] = modules[target];
    modules[target] = tmp;
    this.setData({ modules });
  },

  remove(e) {
    const index = Number(e.currentTarget.dataset.index);
    const modules = this.data.modules.slice();
    const [removed] = modules.splice(index, 1);
    this.setData({
      modules,
      available: [...this.data.available, removed]
    });
  },

  add(e) {
    const code = e.currentTarget.dataset.code;
    const item = this.data.available.find((m) => m.code === code);
    if (!item) return;
    this.setData({
      available: this.data.available.filter((m) => m.code !== code),
      modules: [...this.data.modules, item]
    });
  },

  save() {
    this.setData({ saving: true, error: '' });
    api
      .request(`/departments/${this.data.code}/layout`, {
        method: 'PUT',
        data: {
          version: this.data.version,
          modules: this.data.modules.map((m) => ({ code: m.code, visible: true }))
        }
      })
      .then(() => {
        wx.showToast({ title: '布局已保存', icon: 'success' });
        setTimeout(() => wx.navigateBack(), 600);
      })
      .catch((err) => {
        this.setData({ error: api.errorText(err), saving: false });
        if (err.statusCode === 409) this.load();
      });
  }
});
