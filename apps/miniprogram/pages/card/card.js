const api = require('../../utils/api');

Page({
  data: {
    headline: '',
    skillsText: '',
    bio: '',
    loading: true,
    saving: false,
    error: ''
  },

  onLoad() {
    api
      .request('/me/card')
      .then((card) =>
        this.setData({
          headline: card.headline,
          skillsText: (card.skills || []).join('、'),
          bio: card.bio,
          loading: false
        })
      )
      .catch((err) => this.setData({ error: api.errorText(err), loading: false }));
  },

  onHeadline(e) {
    this.setData({ headline: e.detail.value });
  },
  onSkills(e) {
    this.setData({ skillsText: e.detail.value });
  },
  onBio(e) {
    this.setData({ bio: e.detail.value });
  },

  save() {
    const skills = this.data.skillsText
      .split(/[，,、\s]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    this.setData({ saving: true, error: '' });
    api
      .request('/me/card', {
        method: 'PUT',
        data: { headline: this.data.headline, skills, bio: this.data.bio }
      })
      .then(() => {
        wx.showToast({ title: '名片已保存', icon: 'success' });
        setTimeout(() => wx.navigateBack(), 600);
      })
      .catch((err) => this.setData({ error: api.errorText(err), saving: false }));
  }
});
