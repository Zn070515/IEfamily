const api = require('../../utils/api');

const TYPE_TEXT = {
  member: '成员',
  project: '项目',
  asset: '资产',
  handover: '交接',
  memory: '记忆',
  anchor: '锚点'
};

Page({
  data: {
    q: '',
    items: [],
    searched: false,
    searching: false,
    error: ''
  },

  onQuery(e) {
    this.setData({ q: e.detail.value });
  },

  search() {
    const q = this.data.q.trim();
    if (!q) {
      this.setData({ items: [], searched: false, error: '' });
      return;
    }
    this.setData({ searching: true, error: '' });
    api
      .request(`/search?q=${encodeURIComponent(q)}`)
      .then((items) => {
        this.setData({
          items: items.map((item) => ({
            ...item,
            typeText: TYPE_TEXT[item.type] || item.type
          })),
          searched: true,
          searching: false
        });
      })
      .catch((err) => this.setData({ error: api.errorText(err), searching: false }));
  },

  open(e) {
    const { type, id } = e.currentTarget.dataset;
    const pages = {
      member: '/pages/member/member',
      project: '/pages/project/project',
      asset: '/pages/asset/asset',
      handover: '/pages/handover/handover',
      memory: '/pages/memory/memory',
      anchor: '/pages/anchor/anchor'
    };
    if (pages[type] && id) {
      wx.navigateTo({ url: `${pages[type]}?id=${id}` });
    }
  }
});
