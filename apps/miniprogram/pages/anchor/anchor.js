const api = require('../../utils/api');

const KIND_TEXT = {
  project: '项目',
  memory: '记忆',
  handover: '交接',
  asset: '资产',
  external: '外部'
};

Page({
  data: {
    id: '',
    anchor: null,
    links: [],
    canWrite: false,
    targets: [],
    targetTitles: [],
    targetIndex: 0,
    label: '',
    externalUrl: '',
    externalLabel: '',
    saving: false,
    loading: true,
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
      api.request(`/anchors/${this.data.id}`),
      api.request('/me'),
      api.request('/projects').catch(() => []),
      api.request('/memories').catch(() => []),
      api.request('/handovers').catch(() => [])
    ])
      .then(([anchor, me, projects, memories, handovers]) => {
        const m = me.membership;
        const active =
          m && m.status === 'active' && (!m.endsAt || new Date(m.endsAt) > new Date());

        const targets = [
          ...(projects || []).map((p) => ({
            kind: 'project',
            refId: p.id,
            title: `项目 · ${p.title}`
          })),
          ...(memories || []).map((x) => ({
            kind: 'memory',
            refId: x.id,
            title: `记忆 · ${x.title}`
          })),
          ...(handovers || []).map((x) => ({
            kind: 'handover',
            refId: x.id,
            title: `交接 · ${x.projectTitle}`
          }))
        ];

        this.setData({
          anchor,
          links: anchor.links.map((link) => ({
            ...link,
            kindText: KIND_TEXT[link.kind] || link.kind
          })),
          canWrite: Boolean(active),
          targets,
          targetTitles: targets.map((t) => t.title),
          targetIndex: 0,
          loading: false
        });
      })
      .catch((err) => this.setData({ error: api.errorText(err), loading: false }));
  },

  onTarget(e) {
    this.setData({ targetIndex: Number(e.detail.value) });
  },
  onLabel(e) {
    this.setData({ label: e.detail.value });
  },
  onExternalUrl(e) {
    this.setData({ externalUrl: e.detail.value });
  },
  onExternalLabel(e) {
    this.setData({ externalLabel: e.detail.value });
  },

  addTarget() {
    const target = this.data.targets[this.data.targetIndex];
    if (!target) {
      this.setData({ error: '暂无可关联对象' });
      return;
    }
    this.postLink({
      kind: target.kind,
      refId: target.refId,
      label: this.data.label.trim() || target.title
    });
  },

  addExternal() {
    const url = this.data.externalUrl.trim();
    const label = this.data.externalLabel.trim();
    if (!/^https?:\/\//.test(url) || !label) {
      this.setData({ error: '请填写 http(s) 链接与名称' });
      return;
    }
    this.postLink({ kind: 'external', url, label });
  },

  postLink(payload) {
    this.setData({ saving: true, error: '' });
    api
      .request(`/anchors/${this.data.id}/links`, { method: 'POST', data: payload })
      .then((anchor) => {
        this.setData({
          anchor,
          links: anchor.links.map((link) => ({
            ...link,
            kindText: KIND_TEXT[link.kind] || link.kind
          })),
          label: '',
          externalUrl: '',
          externalLabel: '',
          saving: false
        });
        wx.showToast({ title: '已关联', icon: 'success' });
      })
      .catch((err) => this.setData({ error: api.errorText(err), saving: false }));
  },

  openLink(e) {
    const { kind, refId, url } = e.currentTarget.dataset;
    if (kind === 'external' && url) {
      wx.setClipboardData({
        data: url,
        success: () => wx.showToast({ title: '链接已复制', icon: 'none' })
      });
      return;
    }
    const pages = {
      project: '/pages/project/project',
      memory: '/pages/memory/memory',
      handover: '/pages/handover/handover',
      asset: '/pages/asset/asset'
    };
    if (pages[kind] && refId) {
      wx.navigateTo({ url: `${pages[kind]}?id=${refId}` });
    }
  }
});
