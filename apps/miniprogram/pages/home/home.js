const api = require('../../utils/api');

Page({
  data: {
    me: null,
    deptName: '',
    statusText: '',
    statusClass: '',
    canWork: false,
    canVerify: false,
    canBrowse: false,
    todoCount: 0,
    error: ''
  },

  onShow() {
    this.load();
  },

  load() {
    Promise.all([api.request('/me'), api.request('/departments')])
      .then(([me, departments]) => {
        const m = me.membership;
        const deptCode = (m && m.departmentCode) || me.departmentCode;
        const dept = departments.find((d) => d.code === deptCode);
        const deptName = dept ? dept.name : '';

        let statusText = '未加入';
        let statusClass = 'badge-ended';
        if (me.kind === 'observer') {
          statusText = '观察者';
          statusClass = 'badge-readonly';
        } else if (me.kind === 'admin') {
          statusText = '管理员';
          statusClass = 'badge-readonly';
        } else if (m && m.status === 'pending') {
          statusText = '待核验';
          statusClass = 'badge-pending';
        } else if (m && m.status === 'ended') {
          statusText = '往届';
          statusClass = 'badge-ended';
        } else if (m && m.status === 'active') {
          const expired = m.endsAt && new Date(m.endsAt) <= new Date();
          statusText = expired ? '已离任' : '现任';
          statusClass = expired ? 'badge-ended' : 'badge-active';
        }

        const active =
          m && m.status === 'active' && (!m.endsAt || new Date(m.endsAt) > new Date());
        const canBrowse = me.kind === 'observer' || (m && m.status !== 'pending');

        getApp().globalData.me = me;
        this.setData({
          me,
          deptName,
          statusText,
          statusClass,
          canWork: Boolean(active),
          canVerify: Boolean(active),
          canBrowse: Boolean(canBrowse),
          error: ''
        });
      })
      .catch((err) => {
        this.setData({ error: api.errorText(err) });
      });

    api
      .request('/inbox/me')
      .then((body) => this.setData({ todoCount: body.total || 0 }))
      .catch(() => this.setData({ todoCount: 0 }));
  },

  goInbox() {
    wx.navigateTo({ url: '/pages/inbox/inbox' });
  },

  goVerify() {
    wx.navigateTo({ url: '/pages/verify/verify' });
  },

  goWorkspace() {
    const me = this.data.me;
    const code = me && me.membership ? me.membership.departmentCode : '';
    wx.navigateTo({ url: `/pages/workspace/workspace?code=${code}` });
  },

  goWork() {
    const me = this.data.me;
    const code = me && me.membership ? me.membership.departmentCode : '';
    wx.navigateTo({ url: `/pages/work/work?code=${code}` });
  },

  goDepts() {
    wx.navigateTo({ url: '/pages/depts/depts' });
  },

  goProjects() {
    wx.navigateTo({ url: '/pages/projects/projects' });
  },

  goPassword() {
    wx.navigateTo({ url: '/pages/password/password' });
  },

  goMembers() {
    wx.navigateTo({ url: '/pages/members/members' });
  },

  goConnections() {
    wx.navigateTo({ url: '/pages/connections/connections' });
  },

  goMemories() {
    wx.navigateTo({ url: '/pages/memories/memories' });
  },

  goSchedule() {
    wx.navigateTo({ url: '/pages/schedule/schedule' });
  },

  goHandovers() {
    wx.navigateTo({ url: '/pages/handovers/handovers' });
  },

  goSearch() {
    wx.navigateTo({ url: '/pages/search/search' });
  },

  goAnchors() {
    wx.navigateTo({ url: '/pages/anchors/anchors' });
  },

  goGames() {
    wx.navigateTo({ url: '/pages/games/games' });
  },

  goRegister() {
    wx.navigateTo({ url: '/pages/register/register' });
  },

  logout() {
    api.clearToken();
    wx.reLaunch({ url: '/pages/login/login' });
  }
});
