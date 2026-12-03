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
    canWrite: false,
    canManage: false,
    /** @type {string[]} */
    assigneeOptions: ['未分配'],
    assigneeIndex: 0,
    newTitle: '',
    dueDate: '',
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
    api
      .request(`/projects/${this.data.id}`)
      .then((project) => {
        this.setData({
          project,
          tasks: project.tasks,
          participants: project.participants,
          canWrite: project.canWrite,
          canManage: project.canManage,
          assigneeOptions: ['未分配', ...project.participants.map((p) => p.displayName)],
          retroText: project.retrospective || '',
          loading: false
        });
      })
      .catch((err) => this.setData({ error: api.errorText(err), loading: false }));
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
  onMemberQuery(e) {
    this.setData({ memberQuery: e.detail.value });
  },
  onRetro(e) {
    this.setData({ retroText: e.detail.value });
  },

  addTask() {
    const { newTitle, assigneeIndex, participants, dueDate } = this.data;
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
          dueDate: dueDate || null
        }
      })
      .then(() => this.setData({ newTitle: '', dueDate: '', assigneeIndex: 0, saving: false }))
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
