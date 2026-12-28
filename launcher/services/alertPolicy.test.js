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
