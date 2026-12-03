const api = require('../../utils/api');

/**
 * @typedef {{id: string, title: string, status: string, assigneeId: string|null, assigneeName: string|null, dueDate: string|null, dependsOn: string|null}} TaskItem
 * @typedef {{id: string, displayName: string, role: string}} Participant
 * @typedef {{id: string, displayName: string, departmentName: string}} MemberResult
 * @typedef {{id: string, title: string, description: string, mode: string, status: string, retrospective: string|null, canWrite: boolean, canManage: boolean}} ProjectDetail
 */

Page({
  data: {
    id: '',
    /** @type {ProjectDetail|null} */
    project: null,
    /** @type {TaskItem[]} */
    tasks: [],
    /** @type {Participant[]} */
    participants: [],
    assets: [],
    handovers: [],
    assetTitle: '',
    assetKindIndex: 0,
    assetKindLabels: ['文本', '链接'],
    assetContent: '',
    assetNote: '',
    handoverSummary: '',
    successorOptions: ['不指定后继部门'],
    successorCodes: [null],
    successorIndex: 0,
    savingAsset: false,
    savingHandover: false,
    canWrite: false,
    canManage: false,
    /** @type {string[]} */
    assigneeOptions: ['未分配'],
    assigneeIndex: 0,
    newTitle: '',
    dueDate: '',
    dependsOptions: ['无依赖'],
    dependsIndex: 0,
    memberQuery: '',
    /** @type {MemberResult[]} */
    memberResults: [],
    retroText: '',
    loading: true,
    saving: false,
    error: ''
  },

  onLoad(options) {
    this.setData({ id: options.id || '' });
  },

  onShow() {
    this.load();
  },

  load() {
    if (!this.data.id) return;
    this.setData({ loading: true, error: '' });
    Promise.all([
      api.request(`/projects/${this.data.id}`),
      api.request(`/projects/${this.data.id}/assets`),
      api.request(`/projects/${this.data.id}/handovers`),
      api.request('/departments')
    ])
      .then(([project, assets, handovers, departments]) => {
        const tasks = project.tasks.map((task) => ({
          ...task,
          dependsTitle:
            (project.tasks.find((x) => x.id === task.dependsOn) || {}).title || ''
        }));
        this.setData({
          project,
          tasks,
          dependsOptions: ['无依赖', ...tasks.map((t) => t.title)],
          dependsIndex: 0,
          participants: project.participants,
          assets,
          handovers,
          successorOptions: ['不指定后继部门', ...departments.map((d) => d.name)],
          successorCodes: [null, ...departments.map((d) => d.code)],
          successorIndex: 0,
          canWrite: project.canWrite,
          canManage: project.canManage,
          canRetro: project.canRetro,
          assigneeOptions: ['未分配', ...project.participants.map((p) => p.displayName)],
          retroText: project.retrospective || '',
          loading: false
        });
      })
      .catch((err) => this.setData({ error: api.errorText(err), loading: false }));
  },

  loadMoreTasks() {
    const { id, project, tasks } = this.data;
    if (!project || tasks.length >= project.taskTotal) return;
    api
      .request(`/projects/${id}?limit=200&offset=${tasks.length}`)
      .then((next) => {
        const merged = tasks.concat(next.tasks).map((task) => ({
          ...task,
          dependsTitle:
            (tasks.concat(next.tasks).find((x) => x.id === task.dependsOn) || {}).title || ''
        }));
        this.setData({
          project: { ...project, tasks: merged, taskTotal: next.taskTotal },
          tasks: merged,
          dependsOptions: ['无依赖', ...merged.map((t) => t.title)],
          dependsIndex: 0
        });
      })
      .catch((err) => wx.showToast({ title: api.errorText(err), icon: 'none' }));
  },

  onNewTitle(e) {
    this.setData({ newTitle: e.detail.value });
  },
  onAssignee(e) {
    this.setData({ assigneeIndex: Number(e.detail.value) });
  },
  onDueDate(e) {
    this.setData({ dueDate: e.detail.value });
  },
  onDepends(e) {
    this.setData({ dependsIndex: Number(e.detail.value) });
  },
  onMemberQuery(e) {
    this.setData({ memberQuery: e.detail.value });
  },
  onRetro(e) {
    this.setData({ retroText: e.detail.value });
  },

  addTask() {
    const { newTitle, assigneeIndex, participants, dueDate, dependsIndex, tasks } = this.data;
    if (!newTitle.trim()) {
      this.setData({ error: '请填写任务标题' });
      return;
    }
    const assignee = assigneeIndex > 0 ? participants[assigneeIndex - 1] : null;
    this.setData({ saving: true, error: '' });
    api
      .request(`/projects/${this.data.id}/tasks`, {
        method: 'POST',
        data: {
          title: newTitle.trim(),
          assigneeId: assignee ? assignee.id : null,
          dueDate: dueDate || null,
          dependsOn: dependsIndex > 0 ? tasks[dependsIndex - 1].id : null
        }
      })
      .then(() => this.setData({ newTitle: '', dueDate: '', assigneeIndex: 0, dependsIndex: 0, saving: false }))
      .then(() => this.load())
      .catch((err) => this.setData({ error: api.errorText(err), saving: false }));
  },

  setStatus(e) {
    const { taskId, status } = e.currentTarget.dataset;
    api
      .request(`/projects/${this.data.id}/tasks/${taskId}`, {
        method: 'PATCH',
        data: { status }
      })
      .then(() => this.load())
      .catch((err) => wx.showToast({ title: api.errorText(err), icon: 'none' }));
  },

  searchMembers() {
    const q = this.data.memberQuery.trim();
    api
      .request(`/members?q=${encodeURIComponent(q)}`)
      .then((members) => {
        const existing = new Set(this.data.participants.map((p) => p.id));
        this.setData({ memberResults: members.filter((m) => !existing.has(m.id)) });
      })
      .catch((err) => this.setData({ error: api.errorText(err) }));
  },

  addParticipant(e) {
    const accountId = e.currentTarget.dataset.id;
    api
      .request(`/projects/${this.data.id}/participants`, {
        method: 'POST',
        data: { accountId }
      })
      .then(() => this.setData({ memberQuery: '', memberResults: [] }))
      .then(() => this.load())
      .catch((err) => wx.showToast({ title: api.errorText(err), icon: 'none' }));
  },

  onAssetTitle(e) {
    this.setData({ assetTitle: e.detail.value });
  },
  onAssetKind(e) {
    this.setData({ assetKindIndex: Number(e.detail.value) });
  },
  onAssetContent(e) {
    this.setData({ assetContent: e.detail.value });
  },
  onAssetNote(e) {
    this.setData({ assetNote: e.detail.value });
  },

  createAsset() {
    const { assetTitle, assetKindIndex, assetContent, assetNote } = this.data;
    if (!assetTitle.trim() || !assetContent.trim()) {
      this.setData({ error: '请填写资产名称与内容' });
      return;
    }
    this.setData({ savingAsset: true, error: '' });
    api
      .request(`/projects/${this.data.id}/assets`, {
        method: 'POST',
        data: {
          title: assetTitle.trim(),
          kind: assetKindIndex === 1 ? 'link' : 'text',
          content: assetContent.trim(),
          note: assetNote.trim()
        }
      })
      .then(() => {
        this.setData({
          assetTitle: '',
          assetContent: '',
          assetNote: '',
          savingAsset: false
        });
        this.load();
      })
      .catch((err) => this.setData({ error: api.errorText(err), savingAsset: false }));
  },

  chooseFileAsset() {
    const title = (this.data.assetTitle || '').trim();
    if (!title) {
      this.setData({ error: '请先填写资产名称' });
      return;
    }
    wx.chooseMessageFile({
      count: 1,
      type: 'file',
      success: (res) => {
        const picked = res.tempFiles[0];
        this.setData({ savingAsset: true, error: '' });
        api
          .upload(`/projects/${this.data.id}/assets/file`, picked.path, {
            title,
            note: this.data.assetNote.trim()
          })
          .then(() => {
            this.setData({
              assetTitle: '',
              assetContent: '',
              assetNote: '',
              savingAsset: false
            });
            wx.showToast({ title: '已上传', icon: 'success' });
            this.load();
          })
          .catch((err) => this.setData({ error: api.errorText(err), savingAsset: false }));
      }
    });
  },

  openAsset(e) {
    wx.navigateTo({ url: `/pages/asset/asset?id=${e.currentTarget.dataset.id}` });
  },

  onHandoverSummary(e) {
    this.setData({ handoverSummary: e.detail.value });
  },

  onSuccessor(e) {
    this.setData({ successorIndex: Number(e.detail.value) });
  },

  createHandover() {
    const { assets, handoverSummary } = this.data;
    if (!handoverSummary.trim()) {
      this.setData({ error: '请填写交接说明' });
      return;
    }
    if (assets.length === 0) {
      this.setData({ error: '至少先创建一个资产' });
      return;
    }
    const refs = assets.map((a) => ({ assetId: a.id, version: a.versions[0].version }));
    const successorDepartmentCode = this.data.successorCodes[this.data.successorIndex] || null;
    this.setData({ savingHandover: true, error: '' });
    api
      .request(`/projects/${this.data.id}/handovers`, {
        method: 'POST',
        data: { summary: handoverSummary.trim(), refs, successorDepartmentCode }
      })
      .then(() => {
        this.setData({ handoverSummary: '', successorIndex: 0, savingHandover: false });
        this.load();
      })
      .catch((err) => this.setData({ error: api.errorText(err), savingHandover: false }));
  },

  complete() {
    api
      .request(`/projects/${this.data.id}/complete`, { method: 'POST', data: {} })
      .then(() => this.load())
      .catch((err) => wx.showToast({ title: api.errorText(err), icon: 'none' }));
  },

  saveRetro() {
    if (!this.data.retroText.trim()) {
      this.setData({ error: '请填写复盘内容' });
      return;
    }
    api
      .request(`/projects/${this.data.id}/retrospective`, {
        method: 'POST',
        data: { text: this.data.retroText.trim() }
      })
      .then(() => wx.showToast({ title: '复盘已保存', icon: 'success' }))
      .then(() => this.load())
      .catch((err) => this.setData({ error: api.errorText(err) }));
  }
});
