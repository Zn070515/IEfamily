const api = require('../../utils/api');

Page({
  data: {
    id: '',
    member: null,
    topic: '',
    message: '',
    sending: false,
    sent: false,
    loading: true,
    error: ''
  },

  onLoad(options) {
    this.setData({ id: options.id || '' });
    this.load();
  },

  load() {
    if (!this.data.id) return;
    this.setData({ loading: true, error: '' });
    api
      .request(`/members/${this.data.id}`)
      .then((member) =>
        this.setData({
          member,
          topic: `想向 ${member.displayName} 请教`,
          loading: false
        })
      )
      .catch((err) => this.setData({ error: api.errorText(err), loading: false }));
  },

  onTopic(e) {
    this.setData({ topic: e.detail.value });
  },
  onMessage(e) {
    this.setData({ message: e.detail.value });
  },

  invite() {
    const { id, topic, message } = this.data;
    if (!topic.trim()) {
      this.setData({ error: '请填写交流主题' });
      return;
    }
    this.setData({ sending: true, error: '' });
    api
      .request('/connections', {
        method: 'POST',
        data: { toId: id, topic: topic.trim(), message: message.trim() }
      })
      .then(() => this.setData({ sending: false, sent: true }))
      .catch((err) => this.setData({ error: api.errorText(err), sending: false }));
  }
});
