const api = require('../../utils/api');

Page({
  data: {
    id: '',
    item: null,
    loading: true,
    error: ''
  },

  onLoad(options) {
    this.setData({ id: options.id || '' });
    api
      .request(`/handovers/${this.data.id}`)
      .then((item) => this.setData({ item, loading: false }))
      .catch((err) => this.setData({ error: api.errorText(err), loading: false }));
  }
});
