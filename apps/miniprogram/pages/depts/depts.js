const api = require('../../utils/api');

/** @typedef {{code: string, name: string, board: string, kind: string}} Department */

Page({
  data: {
    /** @type {Array<{board: string, items: Department[]}>} */
    groups: [],
    loading: true,
    error: ''
  },

  onLoad() {
    api
      .request('/departments')
      .then((departments) => {
        const boards = [];
        const byBoard = {};
        departments.forEach((d) => {
          if (!byBoard[d.board]) {
            byBoard[d.board] = [];
            boards.push(d.board);
          }
          byBoard[d.board].push(d);
        });
        this.setData({
          groups: boards.map((board) => ({ board, items: byBoard[board] })),
          loading: false
        });
      })
      .catch((err) => this.setData({ error: api.errorText(err), loading: false }));
  },

  open(e) {
    const code = e.currentTarget.dataset.code;
    wx.navigateTo({ url: `/pages/work/work?code=${code}` });
  },

  openWorkspace(e) {
    const code = e.currentTarget.dataset.code;
    wx.navigateTo({ url: `/pages/workspace/workspace?code=${code}` });
  }
});
