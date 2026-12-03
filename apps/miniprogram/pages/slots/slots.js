const api = require('../../utils/api');

const pad = (n) => String(n).padStart(2, '0');

Page({
  data: {
    id: '',
    topic: '',
    slots: [],
    date: '',
    time: '19:00',
    minutesIndex: 1,
    minuteOptions: [30, 60, 90, 120],
    confirmed: false,
    loading: true,
    saving: false,
    error: ''
  },

  onLoad(options) {
    const tomorrow = new Date(Date.now() + 24 * 3600 * 1000);
    this.setData({
      id: options.id || '',
      topic: decodeURIComponent(options.topic || ''),
      date: `${tomorrow.getFullYear()}-${pad(tomorrow.getMonth() + 1)}-${pad(tomorrow.getDate())}`
    });
    this.load();
  },

  load() {
    api
      .request(`/connections/${this.data.id}/slots`)
      .then((slots) => {
        const labels = { proposed: '待确认', confirmed: '已确认', declined: '已拒绝' };
        this.setData({
          slots: slots.map((slot) => ({
            ...slot,
            dateText: new Date(slot.startsAt).toLocaleString('zh-CN', {
              month: '2-digit',
              day: '2-digit',
              hour: '2-digit',
              minute: '2-digit'
            }),
            statusText: labels[slot.status] || slot.status
          })),
          confirmed: slots.some((slot) => slot.status === 'confirmed'),
          loading: false
        });
      })
      .catch((err) => this.setData({ error: api.errorText(err), loading: false }));
  },

  onDate(e) {
    this.setData({ date: e.detail.value });
  },
  onTime(e) {
    this.setData({ time: e.detail.value });
  },
  onMinutes(e) {
    this.setData({ minutesIndex: Number(e.detail.value) });
  },

  propose() {
    if (!this.data.date || !this.data.time) {
      this.setData({ error: '请选择日期和时间' });
      return;
    }
    const startsAt = new Date(`${this.data.date}T${this.data.time}:00`).toISOString();
    this.setData({ saving: true, error: '' });
    api
      .request(`/connections/${this.data.id}/slots`, {
        method: 'POST',
        data: { startsAt, minutes: this.data.minuteOptions[this.data.minutesIndex] }
      })
      .then(() => {
        this.setData({ saving: false });
        this.load();
      })
      .catch((err) => this.setData({ error: api.errorText(err), saving: false }));
  },

  cancel(e) {
    const slotId = e.currentTarget.dataset.id;
    wx.showModal({
      title: '取消这个时间？',
      content: '取消后需要重新提议并等待对方确认。',
      success: (res) => {
        if (!res.confirm) return;
        api
          .request(`/connections/${this.data.id}/slots/${slotId}/cancel`, {
            method: 'POST',
            data: {}
          })
          .then(() => this.load())
          .catch((err) => wx.showToast({ title: api.errorText(err), icon: 'none' }));
      }
    });
  },

  confirm(e) {
    const slotId = e.currentTarget.dataset.id;
    api
      .request(`/connections/${this.data.id}/slots/${slotId}/confirm`, {
        method: 'POST',
        data: {}
      })
      .then(() => this.load())
      .catch((err) => wx.showToast({ title: api.errorText(err), icon: 'none' }));
  }
});
