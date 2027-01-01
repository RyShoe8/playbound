const test=require("node:test");
const assert=require("node:assert/strict");
const {allowAlert}=require("./alertPolicy");
test("notification settings never unmute expired, read or temporarily silenced events",()=>{
  const invite={type:"party_invite"};
  assert.equal(allowAlert(invite,"priority",[],false),true);
  assert.equal(allowAlert({type:"friend_message"},"priority",[],false),false);
  assert.equal(allowAlert(invite,"all",["off","all"],false),false);
  assert.equal(allowAlert(invite,"off",["priority"],true),false);
  assert.equal(allowAlert({...invite,readAt:"today"},"all",[],false),false);
  assert.equal(allowAlert({...invite,meta:{expiresAt:"2020-01-01"}},"all",[],false),false);
  assert.equal(allowAlert(invite,"off",["default"],false),false);
  assert.equal(allowAlert(invite,undefined,[],false),true);
});

test("replies carrying navigation IDs never offer to accept or decline an invitation",()=>{
  const {trayInvitation}=require("./alertPolicy");
  const meta={inviteId:"i",partyId:"p"};
  for(const type of ["play_invite_accepted","play_invite_declined","party_joined"])
    assert.equal(trayInvitation({type,meta}),false);
  for(const type of ["party_invite","play_invite","ltp_match_found","ltp_party_ready"])
    assert.equal(trayInvitation({type,meta}),true);
  assert.equal(allowAlert({type:"play_invite",meta:{...meta,inviteStatus:"accepted"}},"all",[],false),false);
});

test("native popups deduplicate and cannot reopen after a call or account switch", () => {
  const {desktopPopups}=require("./alertPolicy");
  const {EventEmitter}=require("node:events");
  const events=[];
  const toast=()=>Object.assign(new EventEmitter(),{
    show(){ events.push("shown"); },
    close(){ events.push("closed"); this.emit("close"); },
  });
  const active=desktopPopups();
  const first=toast(),second=toast(),duplicate=toast();
  active.show({id:"one"},first,assert.fail);
  active.show({id:"one"},duplicate,assert.fail);
  active.show({id:"two"},second,assert.fail);
  active.dismiss("one");
  active.clear();
  first.emit("click");
  second.emit("click");
  assert.deepEqual(events,["shown","shown","closed","closed"]);
  const fresh=toast();
  active.show({id:"one"},fresh,()=>events.push("opened"));
  fresh.emit("click");
  fresh.emit("click");
  active.clear();
  assert.deepEqual(events.slice(4),["shown","opened"]);
});

test("expired or failed native alerts release their slots and ignore stale clicks", async () => {
  const {desktopPopups}=require("./alertPolicy");
  const {EventEmitter}=require("node:events");
  const active=desktopPopups();
  let closed=0;
  const expired=Object.assign(new EventEmitter(),{show(){}, close(){closed++;}});
  active.show({id:"i",meta:{expiresAt:new Date(0).toISOString()}},expired,assert.fail);
  await new Promise(resolve=>setTimeout(resolve,10));
  expired.emit("click");
  assert.equal(closed,1);
  const failed=Object.assign(new EventEmitter(),{show(){this.emit("failed");},close:assert.fail});
  active.show({id:"i"},failed,assert.fail);
  failed.emit("click");
  active.clear();
});
