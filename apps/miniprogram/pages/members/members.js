const api = require('../../utils/api');

/** @typedef {{id: string, displayName: string, title?: string, departmentName?: string, headline?: string, skills?: string[]}} MemberSummary */

Page({
  data: {
    q: '',
    /** @type {MemberSummary[]} */
    members: [],
    loading: true,
    error: ''
  },

  onLoad() {
    this.search();
  },

  onQuery(e) {
    this.setData({ q: e.detail.value });
  },

  search() {
    this.setData({ loading: true, error: '' });
    api
      .request(`/members?q=${encodeURIComponent(this.data.q.trim())}`)
      .then((members) => this.setData({ members, loading: false }))
      .catch((err) => this.setData({ error: api.errorText(err), loading: false }));
  },

  open(e) {
    wx.navigateTo({ url: `/pages/member/member?id=${e.currentTarget.dataset.id}` });
  },

  goCard() {
    wx.navigateTo({ url: '/pages/card/card' });
  }
});
