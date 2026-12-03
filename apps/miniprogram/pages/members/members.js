const api = require('../../utils/api');

/** @typedef {{id: string, displayName: string, title?: string, departmentName?: string, headline?: string, skills?: string[]}} MemberSummary */

Page({
  data: {
    q: '',
    /** @type {MemberSummary[]} */
    members: [],
    offset: 0,
    hasMore: false,
    loading: true,
    loadingMore: false,
    error: ''
  },

  onLoad() {
    this.search(true);
  },

  onReachBottom() {
    this.search(false);
  },

  onQuery(e) {
    this.setData({ q: e.detail.value });
  },

  onSearch() {
    this.search(true);
  },

  search(reset) {
    const offset = reset ? 0 : this.data.offset;
    if (!reset && (!this.data.hasMore || this.data.loadingMore)) return;
    const seq = (this.searchSeq || 0) + 1;
    this.searchSeq = seq;
    this.setData(
      reset ? { loading: true, error: '' } : { loadingMore: true, error: '' },
    );
    api
      .request(
        `/members?q=${encodeURIComponent(this.data.q.trim())}&limit=50&offset=${offset}`,
      )
      .then((page) => {
        if (seq !== this.searchSeq) return;
        this.setData({
          members: reset ? page : this.data.members.concat(page),
          offset: offset + page.length,
          hasMore: page.length === 50,
          loading: false,
          loadingMore: false
        });
      })
      .catch((err) => {
        if (seq !== this.searchSeq) return;
        this.setData({ error: api.errorText(err), loading: false, loadingMore: false });
      });
  },

  open(e) {
    wx.navigateTo({ url: `/pages/member/member?id=${e.currentTarget.dataset.id}` });
  },

  goCard() {
    wx.navigateTo({ url: '/pages/card/card' });
  }
});
