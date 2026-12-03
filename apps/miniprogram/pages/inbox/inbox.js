const api = require('../../utils/api');

const TYPE_TEXT = {
  'connection-invite': '邀请',
  'slot-proposal': '时间',
  task: '任务',
  handover: '传承'
};

Page({
  data: {
    items: [],
    loading: true,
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
      .request('/inbox/me')
      .then((body) => {
        this.setData({
          items: (body.items || []).map((item) => ({
            ...item,
            typeText: TYPE_TEXT[item.type] || item.type,
            badgeClass:
              item.type === 'connection-invite' || item.type === 'slot-proposal'
                ? 'badge-pending'
                : item.overdue
                  ? 'badge-ended'
                  : 'badge-active',
            timeText:
              item.type === 'task'
                ? item.overdue
                  ? '已逾期'
                  : '即将到期'
                : new Date(item.at).toLocaleString('zh-CN', {
                    month: '2-digit',
                    day: '2-digit',
                    hour: '2-digit',
                    minute: '2-digit'
                  })
          })),
          loading: false
        });
        if (done) done();
      })
      .catch((err) => {
        this.setData({ error: api.errorText(err), loading: false });
        if (done) done();
      });
  },

  open(e) {
    const { type, connectionId, projectId, handoverId } = e.currentTarget.dataset;
    if (type === 'connection-invite') {
      wx.navigateTo({ url: '/pages/connections/connections' });
    } else if (type === 'slot-proposal' && connectionId) {
      wx.navigateTo({ url: `/pages/slots/slots?id=${connectionId}` });
    } else if (type === 'task' && projectId) {
      wx.navigateTo({ url: `/pages/project/project?id=${projectId}` });
    } else if (type === 'handover' && handoverId) {
      wx.navigateTo({ url: `/pages/handover/handover?id=${handoverId}` });
    }
  }
});
