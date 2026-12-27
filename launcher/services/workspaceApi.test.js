const test = require('node:test');
const assert = require('node:assert/strict');
const {isWorkspaceRequestAllowed} = require('./workspaceApi');
test('workspace bridge permits declared operations only', () => {
  assert.equal(isWorkspaceRequestAllowed('GET','/api/hosting/me'),true);
  assert.equal(isWorkspaceRequestAllowed('PATCH','/api/developer/games/openra'),true);
  for (const path of ['https://evil.test/api/hosting/me','/api/admin/games','/api/hosting/me?redirect=evil','/api/hosting/servers/../../admin','/api/hosting/servers/not-an-id']) assert.equal(isWorkspaceRequestAllowed('GET',path),false);
  assert.equal(isWorkspaceRequestAllowed('DELETE','/api/developer/profile'),false);
});

test('server-management endpoints remain scoped to one server and declared verbs', () => {
  const base = '/api/hosting/servers/0123456789abcdef01234567';
  for (const verb of ['GET','POST','PATCH','DELETE']) assert.equal(isWorkspaceRequestAllowed(verb,base+'/network'),['GET','POST'].includes(verb));
  for (const endpoint of ['players','bans','backups','world-backups','access','activity','schedule','insights','logs']) assert.equal(isWorkspaceRequestAllowed('GET',`${base}/${endpoint}`),true);
  assert.equal(isWorkspaceRequestAllowed('POST',`${base}/logs`),false);
  assert.equal(isWorkspaceRequestAllowed('POST',base+'/token'),true);
  for(const method of ['GET','DELETE','PATCH','PUT']) assert.equal(isWorkspaceRequestAllowed(method,base+'/token'),false);
  assert.equal(isWorkspaceRequestAllowed('POST',`${base}/console`),true);
  assert.equal(isWorkspaceRequestAllowed('PUT',`${base}/schedule`),true);
  for (const endpoint of ['activity','console','world-backups','schedule']) assert.equal(isWorkspaceRequestAllowed('DELETE',`${base}/${endpoint}`),false);
  for (const suffix of ['/../access','/access?admin=true','/access/other','%2Faccess']) assert.equal(isWorkspaceRequestAllowed('GET',base+suffix),false);
});

test('tier lookup and subscription checkout are narrowly scoped',()=>{
  for(const key of ["basic","pro","extreme"]) assert.ok(isWorkspaceRequestAllowed("GET","/api/hosting/availability?tier="+key));
  assert.ok(!isWorkspaceRequestAllowed("GET","/api/hosting/availability?tier=pro&extra=1"));
  assert.ok(isWorkspaceRequestAllowed("POST","/api/hosting/checkout"));
  assert.ok(!isWorkspaceRequestAllowed("GET","/api/hosting/checkout"));
});

test('the machine bridge does not grant provisioning or disconnect',async()=>{
 let handler;let forwarded=0;
 require('./workspaceApi').registerWorkspaceApi({ipcMain:{handle:(_,fn)=>handler=fn},getApiBase:()=>'https://playbound.club',launcherApiHeaders:()=>({}),apiFetch:async()=>{forwarded++;return {ok:true,json:async()=>({})}}});
 for(const op of ['list','enqueue','result','issue','bindCloud','disconnect','reserveCloud'])await handler(null,{method:'POST',path:'/api/hosting/self-hosted',body:{op}});
 assert.equal(forwarded,3);
});
