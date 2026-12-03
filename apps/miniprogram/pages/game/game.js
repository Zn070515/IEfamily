const API_WS = 'wss://xinxu-artflow.com/ws/game';

Page({
  data: {
    code: '',
    roomId: '',
    selfId: '',
    hostId: '',
    phase: 'waiting',
    players: [],
    question: null,
    options: [],
    answered: 0,
    total: 0,
    result: null,
    scores: [],
    finished: false,
    answeredLocal: false,
    deadline: 0,
    remaining: 0,
    connected: false,
    retries: 0,
    error: ''
  },

  onLoad(options) {
    this.setData({ code: options.code || '' });
    this.connect();
  },

  onUnload() {
    this.closed = true;
    this.clearCountdown();
    this.closeSocket();
  },

  clearCountdown() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  },

  startCountdown() {
    this.clearCountdown();
    if (this.data.phase !== 'answering' || !this.data.deadline) {
      this.setData({ remaining: 0 });
      return;
    }
    const tick = () => {
      const remaining = Math.max(0, Math.ceil((this.data.deadline - Date.now()) / 1000));
      this.setData({ remaining });
      if (remaining <= 0) this.clearCountdown();
    };
    tick();
    this.timer = setInterval(tick, 1000);
  },

  closeSocket() {
    if (this.task) {
      try { this.task.close({}); } catch (e) {}
      this.task = null;
    }
  },

  connect() {
    const token = wx.getStorageSync('ieh_token') || '';
    const task = wx.connectSocket({
      url: `${API_WS}?code=${encodeURIComponent(this.data.code)}`,
      header: { authorization: `Bearer ${token}` }
    });
    this.task = task;

    task.onOpen(() => this.setData({ connected: true, retries: 0, error: '' }));
    task.onMessage((raw) => {
      let msg;
      try { msg = JSON.parse(raw.data); } catch (e) { return; }
      this.onMessage(msg);
    });
    task.onError(() => this.setData({ connected: false, error: '连接异常，正在重试…' }));
    task.onClose(() => {
      this.setData({ connected: false });
      if (this.closed || this.data.finished) return;
      if (this.data.retries >= 3) {
        this.setData({ error: '连接已断开，请返回重进房间' });
        return;
      }
      setTimeout(() => {
        this.setData({ retries: this.data.retries + 1 });
        this.connect();
      }, 900);
    });
  },

  onMessage(msg) {
    if (msg.type === 'hello') {
      this.setData({ selfId: msg.selfId });
      return;
    }
    if (msg.type === 'state') {
      this.applyState(msg.state);
      return;
    }
    if (msg.type === 'round') {
      this.setData({ answeredLocal: false, result: null, answered: 0 });
      this.applyState(msg.state);
      return;
    }
    if (msg.type === 'answered') {
      this.setData({ answered: msg.answered, total: msg.total });
      return;
    }
    if (msg.type === 'result') {
      this.applyResult(msg.result, msg.finished, msg.scores);
      return;
    }
    if (msg.type === 'error') {
      this.setData({ error: msg.message, answeredLocal: false });
    }
  },

  applyState(state) {
    if (!state) return;
    const options = state.question
      ? state.question.options.map((text, index) => ({
          index,
          text,
          count: 0,
          isMajority: false
        }))
      : [];

    const answeredLocal =
      state.myChoice !== undefined && state.myChoice !== null
        ? true
        : state.myChoice === null
          ? false
          : this.data.answeredLocal;

    this.setData({
      roomId: state.roomId,
      hostId: state.hostId,
      phase: state.phase,
      players: state.players || [],
      question: state.question || null,
      options,
      total: (state.players || []).length,
      finished: state.status === 'finished',
      answeredLocal,
      answered: state.answered !== undefined ? state.answered : this.data.answered,
      deadline: state.answerDeadline ? new Date(state.answerDeadline).getTime() : 0
    });
    this.startCountdown();

    if (state.lastResult && state.phase !== 'answering') {
      this.applyResult(state.lastResult, state.status === 'finished', null);
    }
  },

  applyResult(result, finished, scores) {
    if (!result) return;
    this.clearCountdown();
    const options = (this.data.options.length ? this.data.options : []).map((o) => ({
      ...o,
      count: result.counts ? result.counts[o.index] || 0 : 0,
      isMajority: result.majority ? result.majority.includes(o.index) : false
    }));

    const finalScores = scores || (this.data.players || []).slice().sort((a, b) => b.score - a.score);

    this.setData({
      result,
      options,
      finished: Boolean(finished),
      phase: finished ? 'finished' : 'revealed',
      scores: finalScores
    });
  },

  start() {
    if (this.task) this.task.send({ data: JSON.stringify({ type: 'start' }) });
  },

  goMemory() {
    wx.navigateTo({
      url: `/pages/memory-create/memory-create?source=game&id=${this.data.roomId}`
    });
  },

  answer(e) {
    if (this.data.answeredLocal || !this.data.question) return;
    const choice = Number(e.currentTarget.dataset.index);
    this.setData({ answeredLocal: true });
    if (this.task) {
      this.task.send({
        data: JSON.stringify({
          type: 'answer',
          round: this.data.question.round,
          choice
        })
      });
    }
  }
});
