const BASE = process.env.BASE || 'http://127.0.0.1:3100';

async function call(method, path, body) {
  const res = await fetch(BASE + path, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  let json = null;
  try { json = await res.json(); } catch (e) {}
  return { status: res.status, json };
}

const results = [];
function check(name, ok, detail) {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  ${detail ? JSON.stringify(detail) : ''}`);
}

const run = async () => {
  await call('POST', '/admin/reset');
  await call('POST', '/admin/departments', { id: 'dept-a', name: '文艺部' });
  await call('POST', '/admin/departments', { id: 'dept-b', name: '新采' });

  const a1 = await call('POST', '/admin/active-member', { name: 'A1 现任', deptId: 'dept-a' });
  const b1 = await call('POST', '/admin/active-member', { name: 'B1 现任', deptId: 'dept-b' });
  const a2 = await call('POST', '/accounts', { name: 'A2 待核验', deptId: 'dept-a' });
  const a2id = a2.json.accountId;

  const pendingRead = await call('GET', `/work/dept-a?viewerId=${a2id}`);
  check('未核验不能读工作', pendingRead.status === 403, pendingRead.status);

  const crossVerify = await call('POST', `/accounts/${a2id}/verify`, { verifierId: b1.json.accountId });
  check('跨部门核验被拒', crossVerify.status === 403, crossVerify.status);

  const [v1, v2] = await Promise.all([
    call('POST', `/accounts/${a2id}/verify`, { verifierId: a1.json.accountId }),
    call('POST', `/accounts/${a2id}/verify`, { verifierId: a1.json.accountId }),
  ]);
  const codes = [v1.status, v2.status].sort();
  const oneOk = codes[0] === 200 || codes[0] === 201;
  check('并发核验只成功一次', oneOk && codes[1] === 409, codes);

  const writeOwn = await call('POST', '/work/dept-a', { viewerId: a2id, title: '本部门任务' });
  check('本部门可写', writeOwn.status === 201 || writeOwn.status === 200, writeOwn.status);

  const writeOther = await call('POST', '/work/dept-b', { viewerId: a2id, title: '越权任务' });
  check('跨部门写被拒', writeOther.status === 403, writeOther.status);

  const readOther = await call('GET', `/work/dept-b?viewerId=${a2id}`);
  check('跨部门只读', readOther.status === 200 && readOther.json.readOnly === true, readOther.json);

  const viewOwn = await call('GET', `/accounts/${a2id}?viewerId=${a1.json.accountId}`);
  check('同部门可见完整信息', viewOwn.status === 200 && viewOwn.json.status === 'active', viewOwn.json);

  const viewCross = await call('GET', `/accounts/${a2id}?viewerId=${b1.json.accountId}`);
  check('异部门只见公开子集', viewCross.status === 200 && viewCross.json.status === undefined, viewCross.json);

  const endRes = await call('POST', `/accounts/${a2id}/end`, { actorId: a1.json.accountId });
  check('离任处理成功', endRes.status === 201 || endRes.status === 200, endRes.status);

  const writeAfterEnd = await call('POST', '/work/dept-a', { viewerId: a2id, title: '离任后写入' });
  check('离任后工作写权回收', writeAfterEnd.status === 403, writeAfterEnd.status);

  const failed = results.filter((r) => !r.ok);
  console.log(`\nSUMMARY ${results.length - failed.length}/${results.length} passed`);
  if (failed.length) {
    console.log('FAILED:', failed.map((f) => f.name).join(', '));
    process.exitCode = 1;
  }
};

run().catch((e) => {
  console.error('E2E ERROR', e);
  process.exitCode = 2;
});
