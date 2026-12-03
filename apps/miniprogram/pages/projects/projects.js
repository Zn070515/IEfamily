const api = require('../../utils/api');

/** @typedef {{id: string, title: string, mode: string, status: string, participantCount: number, taskCount: number, doneCount: number}} ProjectSummary */

Page({
  data: {
    /** @type {ProjectSummary[]} */
    projects: [],
    showCreate: false,
    title: '',
    description: '',
    modeIndex: 0,
    modeLabels: ['公开（共同体内可读）', '内部（仅参与者）'],
    loading: true,
    creating: false,
    error: ''
  },

  onShow() {
    this.load();
  },

  onPullDownRefresh() {
    this.load(() => wx.stopPullDownRefresh());
  },

  load(done) {
    this.setData({ loading: true, error: '' });
    api
      .request('/projects')
      .then((projects) => this.setData({ projects, loading: false }))
      .catch((err) => this.setData({ error: api.errorText(err), loading: false }))
      .then(() => (done ? done() : null));
  },

  toggleCreate() {
    this.setData({ showCreate: !this.data.showCreate });
  },

  onTitle(e) {
    this.setData({ title: e.detail.value });
  },
  onDescription(e) {
    this.setData({ description: e.detail.value });
  },
  onMode(e) {
    this.setData({ modeIndex: Number(e.detail.value) });
  },

  create() {
    const { title, description, modeIndex } = this.data;
    if (!title.trim()) {
      this.setData({ error: '请填写项目名称' });
      return;
    }
    this.setData({ creating: true, error: '' });
    api
      .request('/projects', {
        method: 'POST',
        data: {
          title: title.trim(),
          description: description.trim(),
          mode: modeIndex === 1 ? 'internal' : 'public'
        }
      })
      .then((res) => {
        this.setData({ creating: false, showCreate: false, title: '', description: '' });
        wx.navigateTo({ url: `/pages/project/project?id=${res.id}` });
      })
      .catch((err) => this.setData({ error: api.errorText(err), creating: false }));
  },

  open(e) {
    wx.navigateTo({ url: `/pages/project/project?id=${e.currentTarget.dataset.id}` });
  }
});
