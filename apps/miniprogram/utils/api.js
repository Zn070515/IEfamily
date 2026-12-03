const BASE = 'https://xinxu-artflow.com';

function getToken() {
  return wx.getStorageSync('ieh_token') || '';
}

function clearToken() {
  wx.removeStorageSync('ieh_token');
  wx.removeStorageSync('ieh_account');
}

function request(path, options = {}) {
  const token = getToken();
  return new Promise((resolve, reject) => {
    wx.request({
      url: `${BASE}${path}`,
      method: options.method || 'GET',
      data: options.data,
      header: {
        'content-type': 'application/json',
        ...(token ? { authorization: `Bearer ${token}` } : {})
      },
      success(res) {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          resolve(res.data);
          return;
        }
        if (res.statusCode === 401) {
          clearToken();
          wx.reLaunch({ url: '/pages/login/login' });
        }
        reject({ statusCode: res.statusCode, body: res.data });
      },
      fail(err) {
        reject({ statusCode: 0, body: err });
      }
    });
  });
}

function upload(path, filePath, formData = {}) {
  const token = getToken();
  return new Promise((resolve, reject) => {
    wx.uploadFile({
      url: `${BASE}${path}`,
      filePath,
      name: 'file',
      formData,
      header: token ? { authorization: `Bearer ${token}` } : {},
      success(res) {
        let body = res.data;
        try {
          body = JSON.parse(res.data);
        } catch (e) {}
        if (res.statusCode >= 200 && res.statusCode < 300) {
          resolve(body);
          return;
        }
        if (res.statusCode === 401) {
          clearToken();
          wx.reLaunch({ url: '/pages/login/login' });
        }
        reject({ statusCode: res.statusCode, body });
      },
      fail(err) {
        reject({ statusCode: 0, body: err });
      }
    });
  });
}

function download(fileId, fileName = '') {
  const token = getToken();
  return new Promise((resolve, reject) => {
    wx.downloadFile({
      url: `${BASE}/files/${fileId}`,
      header: token ? { authorization: `Bearer ${token}` } : {},
      success(res) {
        if (res.statusCode !== 200) {
          reject({ statusCode: res.statusCode, body: null });
          return;
        }
        const fileType = (fileName.split('.').pop() || '').toLowerCase();
        wx.openDocument({
          filePath: res.tempFilePath,
          fileType,
          showMenu: true,
          success: resolve,
          fail: () => {
            wx.saveFile({
              tempFilePath: res.tempFilePath,
              success: resolve,
              fail: reject
            });
          }
        });
      },
      fail(err) {
        reject({ statusCode: 0, body: err });
      }
    });
  });
}

function errorText(err) {
  if (!err) return '未知错误';
  if (err.statusCode === 403) return '没有权限执行该操作';
  if (err.statusCode === 409) return '状态已变化，请刷新后重试';
  if (err.statusCode === 413) return '文件过大或超出上传额度';
  if (err.statusCode === 429) return '操作过于频繁，请稍后再试';
  if (err.statusCode === 503) return '文件安全扫描暂不可用，请稍后再试';
  if (err.statusCode === 507) return '服务器存储空间不足';
  if (err.statusCode === 0) return '网络不可用，请检查连接';
  const message = err.body && err.body.message;
  return Array.isArray(message) ? message.join('；') : message || `请求失败（${err.statusCode}）`;
}

module.exports = { request, upload, download, getToken, clearToken, errorText, BASE };
