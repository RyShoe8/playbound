// Feed a standard pad alongside an unrelated joystick. Release each button
// on consumption, even if the launcher is busy drawing a large catalog.
async function connectPad(page) {
  await page.evaluate(() => {
    Object.defineProperty(document, "hasFocus", {configurable:true, value:()=>true});
    window.buttons = [];
    window.addEventListener("pb-controller", () => { window.buttons = []; });
    Object.defineProperty(navigator, "getGamepads", {configurable:true, value:()=>[
      {mapping:"",index:0,axes:[1,-1],buttons:[]},
      {mapping:"standard",index:2,axes:[0,0,0,0],
        buttons:Array.from({length:17},(_,i)=>({pressed:window.buttons.includes(i)}))},
    ]});
    window.dispatchEvent(new Event("gamepadconnected"));
  });
  return async (...buttons) => {
    await page.evaluate(keys=>{window.buttons=keys;}, buttons);
    await page.waitForFunction(()=>!window.buttons.length,null,{timeout:5000});
    await page.waitForTimeout(110);
  };
}
module.exports = {connectPad};
