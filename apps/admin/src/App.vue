<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { api, getToken, setToken } from './api';

const token = ref(getToken());
const username = ref('');
const password = ref('');
const error = ref('');
const message = ref('');
const loading = ref(false);
const members = ref([]);
const endDates = reactive({});

const loggedIn = computed(() => Boolean(token.value));

onMounted(() => {
  if (token.value) load();
});

async function login() {
  error.value = '';
  message.value = '';
  loading.value = true;
  try {
    const res = await api('/auth/login', {
      method: 'POST',
      data: { username: username.value, password: password.value },
    });
    if (res.account.kind !== 'admin') throw new Error('该账号不是管理员');
    setToken(res.token);
    token.value = res.token;
    await load();
  } catch (e) {
    error.value = e.message;
  } finally {
    loading.value = false;
  }
}

async function load() {
  error.value = '';
  try {
    members.value = await api('/admin/members');
  } catch (e) {
    error.value = e.message;
    if (/401|token/i.test(e.message)) {
      setToken('');
      token.value = '';
    }
  }
}

function logout() {
  setToken('');
  token.value = '';
  members.value = [];
}

function statusOf(m) {
  if (!m.status) return '未加入';
  if (m.status === 'active' && m.endsAt && new Date(m.endsAt) <= new Date()) return '已离任（待处理）';
  return { pending: '待核验', active: '现任', ended: '往届' }[m.status] || m.status;
}

function statusClass(m) {
  if (!m.status) return 'badge-ended';
  if (m.status === 'active' && m.endsAt && new Date(m.endsAt) <= new Date()) return 'badge-ended';
  return { pending: 'badge-pending', active: 'badge-active', ended: 'badge-ended' }[m.status] || '';
}

function kindLabel(kind) {
  return { member: '成员', observer: '观察者', admin: '管理员' }[kind] || kind;
}

function fmt(value) {
  if (!value) return '—';
  return new Date(value).toLocaleString('zh-CN', { hour12: false });
}

async function setEnd(m) {
  const value = endDates[m.id];
  if (!value) {
    error.value = '请先选择结束时间';
    return;
  }
  error.value = '';
  message.value = '';
  try {
    await api(`/admin/members/${m.id}/end-date`, {
      method: 'POST',
      data: { endsAt: new Date(value).toISOString() },
    });
    message.value = `${m.displayName} 的结束时间已设置`;
    await load();
  } catch (e) {
    error.value = e.message;
  }
}
</script>

<template>
  <div class="wrap">
    <header class="head">
      <div>
        <h1>信息 e 家 · 管理后台</h1>
        <p class="muted">成员关系与生命周期（预览环境，合成数据）</p>
      </div>
      <button v-if="loggedIn" class="ghost" @click="logout">退出</button>
    </header>

    <div v-if="!loggedIn" class="card login">
      <label>管理员账号</label>
      <input v-model="username" placeholder="admin" @keyup.enter="login" />
      <label>密码</label>
      <input v-model="password" type="password" @keyup.enter="login" />
      <button :disabled="loading" @click="login">{{ loading ? '登录中…' : '登录' }}</button>
      <p v-if="error" class="error">{{ error }}</p>
    </div>

    <template v-else>
      <p v-if="error" class="error">{{ error }}</p>
      <p v-if="message" class="ok">{{ message }}</p>

      <div class="card">
        <div class="toolbar">
          <strong>成员列表</strong>
          <button class="ghost" @click="load">刷新</button>
        </div>

        <table>
          <thead>
            <tr>
              <th>账号</th>
              <th>姓名</th>
              <th>部门 / 单元</th>
              <th>类型</th>
              <th>状态</th>
              <th>结束时间</th>
              <th>设置结束时间</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="m in members" :key="m.id">
              <td>{{ m.username }}</td>
              <td>{{ m.displayName }}</td>
              <td>{{ m.departmentName || '—' }}</td>
              <td>{{ kindLabel(m.kind) }}</td>
              <td><span class="badge" :class="statusClass(m)">{{ statusOf(m) }}</span></td>
              <td>{{ fmt(m.endsAt) }}</td>
              <td>
                <template v-if="m.kind === 'member' && m.status">
                  <input v-model="endDates[m.id]" type="datetime-local" />
                  <button :disabled="!endDates[m.id]" @click="setEnd(m)">设置</button>
                </template>
                <span v-else class="muted">不适用</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <p class="muted">
        结束时间到达后，服务端立即拒绝该成员的工作写入与核验；文化侧关系保留。
      </p>
    </template>
  </div>
</template>
