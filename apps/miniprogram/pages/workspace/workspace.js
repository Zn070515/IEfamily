const api = require('../../utils/api');

/**
 * @typedef {{code: string, name: string, description: string, implemented: boolean, visible: boolean}} WorkspaceModule
 * @typedef {{id: string, title: string, visibility: string}} WorkItem
 * @typedef {{id: string, displayName: string, title?: string, username?: string}} MemberItem
 */

Page({
  data: {
    code: '',
    deptName: '',
    /** @type {{modules: WorkspaceModule[]}} */
    layout: { modules: [] },
    /** @type {WorkItem[]} */
    workItems: [],
    workReadOnly: true,
    /** @type {MemberItem[]} */
    members: [],
    editable: false,
    loading: true,
    error: ''
  },

  onLoad(options) {
    this.setData({ code: options.code || '' });
  },

  onShow() {
    this.load();
  },

  onPullDownRefresh() {
    this.load(() => wx.stopPullDownRefresh());
  },

  load(done) {
    const { code } = this.data;
    if (!code) return;
    this.setData({ loading: true, error: '' });

    Promise.all([api.request(`/departments/${code}/layout`), api.request('/departments')])
      .then(([layout, departments]) => {
        const dept = departments.find((d) => d.code === code);
        this.setData({
          layout,
          editable: layout.editable,
          deptName: dept ? dept.name : code
        });
        return this.loadModules(layout);
      })
      .then(() => {
        this.setData({ loading: false });
        if (done) done();
      })
      .catch((err) => {
        this.setData({ error: api.errorText(err), loading: false });
        if (done) done();
      });
  },

  loadModules(layout) {
    const { code } = this.data;
    const visible = layout.modules.filter((m) => m.visible !== false);
    const tasks = [];

    if (visible.some((m) => m.code === 'work')) {
      tasks.push(
        api
          .request(`/work/${code}`)
          .then((w) => this.setData({ workItems: w.items.slice(-5).reverse(), workReadOnly: w.readOnly }))
          .catch(() => {})
      );
    }
    if (visible.some((m) => m.code === 'members')) {
      tasks.push(
        api
          .request(`/departments/${code}/members`)
          .then((m) => this.setData({ members: m }))
          .catch(() => {})
      );
    }
    return Promise.all(tasks);
  },

  editLayout() {
    wx.navigateTo({ url: `/pages/layout/layout?code=${this.data.code}` });
  },

  openWork() {
    wx.navigateTo({ url: `/pages/work/work?code=${this.data.code}` });
  },

  goProjects() {
    wx.navigateTo({ url: '/pages/projects/projects' });
  }
});
