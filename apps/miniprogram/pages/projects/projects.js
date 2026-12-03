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
    loadingMore: false,
    offset: 0,
    hasMore: false,
    creating: false,
    error: ''
  },

  onShow() {
    this.load(true);
  },

  onPullDownRefresh() {
    this.load(true, () => wx.stopPullDownRefresh());
  },

  onReachBottom() {
    this.load(false);
  },

  load(reset, done) {
    const offset = reset ? 0 : this.data.offset;
    if (!reset && (!this.data.hasMore || this.data.loadingMore)) {
      if (done) done();
      return;
    }
    this.setData(
      reset ? { loading: true, error: '' } : { loadingMore: true, error: '' },
    );
    api
      .request(`/projects?limit=50&offset=${offset}`)
      .then((page) => {
        const projects = reset ? page : this.data.projects.concat(page);
        this.setData({
          projects,
          offset: offset + page.length,
          hasMore: page.length === 50,
          loading: false,
          loadingMore: false
        });
      })
      .catch((err) => this.setData({ error: api.errorText(err), loading: false, loadingMore: false }))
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
