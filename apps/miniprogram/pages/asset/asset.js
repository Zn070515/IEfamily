const api = require('../../utils/api');

function decorate(asset) {
  return {
    ...asset,
    versions: (asset.versions || []).map((v) => ({
      ...v,
      sizeText: v.bytes ? `${Math.max(1, Math.round(v.bytes / 1024))} KB` : ''
    }))
  };
}

Page({
  data: {
    id: '',
    asset: null,
    versions: [],
    kindIndex: 0,
    kindLabels: ['文本', '链接'],
    content: '',
    note: '',
    saving: false,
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
      .request(`/assets/${this.data.id}`)
      .then((asset) =>
        this.setData({
          asset: decorate(asset),
          versions: decorate(asset).versions,
          loading: false
        })
      )
      .catch((err) => this.setData({ error: api.errorText(err), loading: false }));
  },

  onKind(e) {
    this.setData({ kindIndex: Number(e.detail.value) });
  },
  onContent(e) {
    this.setData({ content: e.detail.value });
  },
  onNote(e) {
    this.setData({ note: e.detail.value });
  },

  uploadVersion() {
    wx.chooseMessageFile({
      count: 1,
      type: 'file',
      success: (res) => {
        const picked = res.tempFiles[0];
        this.setData({ saving: true, error: '' });
        api
          .upload(`/assets/${this.data.id}/versions/file`, picked.path, {
            note: this.data.note.trim()
          })
          .then((asset) => {
            this.setData({
              asset: decorate(asset),
              versions: decorate(asset).versions,
              note: '',
              saving: false
            });
            wx.showToast({ title: '已上传新版本', icon: 'success' });
          })
          .catch((err) => this.setData({ error: api.errorText(err), saving: false }));
      }
    });
  },

  downloadVersion(e) {
    const { fileId, fileName } = e.currentTarget.dataset;
    if (!fileId) return;
    api
      .download(fileId, fileName)
      .catch((err) => wx.showToast({ title: api.errorText(err), icon: 'none' }));
  },

  addVersion() {
    if (!this.data.content.trim()) {
      this.setData({ error: '请填写内容' });
      return;
    }
    this.setData({ saving: true, error: '' });
    api
      .request(`/assets/${this.data.id}/versions`, {
        method: 'POST',
        data: {
          kind: this.data.kindIndex === 1 ? 'link' : 'text',
          content: this.data.content.trim(),
          note: this.data.note.trim()
        }
      })
      .then((asset) => {
        this.setData({
          asset: decorate(asset),
          versions: decorate(asset).versions,
          content: '',
          note: '',
          saving: false
        });
        wx.showToast({ title: '已保存新版本', icon: 'success' });
      })
      .catch((err) => this.setData({ error: api.errorText(err), saving: false }));
  }
});
