// Feed a standard pad alongside an unrelated joystick. Release each button
// on consumption, even if the launcher is busy drawing a large catalog.
async function connectPad(page) {
  await page.evaluate(() => {
    Object.defineProperty(document, "hasFocus", {configurable:true, value:()=>true});
    window.buttons = [];
    window.releasedReads = 0;
    window.addEventListener("pb-controller", () => {
      window.buttons = [];
      window.releasedReads = 0;
      window.consumed = true;
    });
    Object.defineProperty(navigator, "getGamepads", {configurable:true, value:()=>{
      if (!window.buttons.length) window.releasedReads++;
      return [
        {mapping:"",index:0,axes:[1,-1],buttons:[]},
        {mapping:"standard",index:2,axes:[0,0,0,0],
          buttons:Array.from({length:17},(_,i)=>({pressed:window.buttons.includes(i)}))},
      ];
    }});
    window.dispatchEvent(new Event("gamepadconnected"));
  });
  // A newly connected pad must be read at rest before navigation accepts input.
  await page.waitForFunction(()=>window.releasedReads>2,null,{timeout:5000});
  return async (...buttons) => {
    await page.evaluate(keys => {
      window.consumed = false;
      window.buttons = keys;
      // Back is a tap on release. Holding it until navigation would go Home.
      if (keys.includes(1)) setTimeout(() => {
        if (window.buttons === keys) window.buttons = [];
      }, 150);
    }, buttons);
    // Wait for consumption and neutral samples before repeating the same key.
    await page.waitForFunction(() => window.consumed && window.releasedReads > 2, null, {
      timeout: 10000, polling: 50,
    });
  };
}
module.exports = {connectPad};
