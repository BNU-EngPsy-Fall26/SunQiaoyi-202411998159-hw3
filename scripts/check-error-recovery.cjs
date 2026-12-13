// 使用受控的假接口检查错误恢复，不产生真实课程调用或模型回答。
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const core=require('../core.js');
const config={LAB:'https://example.invalid',PROJECT:'JTJSAP',VERSION:'dev',TEMPERATURE:0.3,MAX_TOKENS:1200,KEEP_TURNS:6,REQUEST_TIMEOUT_MS:30,MIN_REQUEST_GAP_MS:0};
const ok=reply=>({ok:true,status:200,json:async()=>({ok:true,reply,log_id:'local-fixture'})});
(async()=>{
  let count=0;
  const client=core.createClient(config,{fetch:async()=>{if(count++===0)throw Error('offline fixture');return ok('仅为本地错误恢复夹具');}});
  await assert.rejects(client.chat([{role:'user',content:'测试'}],{system:'本地夹具'}),/未能连接/);
  assert.equal((await client.chat([{role:'user',content:'测试'}],{system:'本地夹具'})).reply,'仅为本地错误恢复夹具');
  const limited=core.createClient(config,{fetch:async()=>({ok:false,status:429,json:async()=>({ok:false,msg:'本地限流夹具'})})});
  await assert.rejects(limited.chat([{role:'user',content:'测试'}],{system:'本地夹具'}),/本地限流夹具/);
  const bad=core.createClient(config,{fetch:async()=>({ok:true,status:200,json:async()=>{throw Error('bad json fixture');}})});
  await assert.rejects(bad.chat([{role:'user',content:'测试'}],{system:'本地夹具'}),/返回格式异常/);
  const timeout=core.createClient(config,{fetch:async(_,o)=>new Promise((resolve,reject)=>o.signal.addEventListener('abort',()=>reject(Error('timeout fixture'))))});
  await assert.rejects(timeout.chat([{role:'user',content:'测试'}],{system:'本地夹具'}),/等待服务超过时限/);
  await assert.rejects(client.chat([{role:'user',content:'x'.repeat(8001)}],{system:'本地夹具'}),/超过 8000/);
  const h=[];for(let i=0;i<8;i++)h.push({role:'user',content:'问题'+i},{role:'assistant',content:'回答'+i});h.push({role:'user',content:'追问'});
  const payload=core.makePayload(config,'本地夹具',h,{session:'fixture-session'});
  assert.equal(payload.messages.length,13);assert.equal(payload.messages[0].role,'user');assert.equal(payload.messages.at(-2).role,'assistant');assert.equal(payload.messages.at(-1).content,'追问');
  const r={checks:'passed',method:'本地假接口，非真实模型或浏览器操作',network_calls:0,checks_completed:['断网提示','失败后可再次调用','服务器限流消息','非 JSON 错误','超时提示','超长输入阻止','最近六轮上下文截取']};
  fs.writeFileSync(path.resolve(__dirname,'../evaluation/dev-checks/error-recovery-validation.json'),JSON.stringify(r,null,2)+'\n');console.log(JSON.stringify(r));
})().catch(e=>{console.error(e);process.exitCode=1;});
