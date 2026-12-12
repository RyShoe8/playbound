"use strict";
function profileGuide(profile) {
  const actions = new Map((profile.actions || []).map(action => [action.id, action]));
  const describe = bindings => (bindings || []).map(binding => {
    const action = actions.get(binding.actionId);
    const output = action?.output;
    const key = output?.type === "key" ? output.vk : output?.type === "mouseButton" ? `${output.button} mouse button`
      : output?.type === "mouseWheel" ? (output.delta > 0 ? "Wheel up" : "Wheel down") : "";
    return { input: binding.physicalInput, action: action?.label || binding.actionId, output: key };
  });
  return { notes: profile.notes || "", bindings: describe(profile.bindings),
    contexts: (profile.contexts || []).map(context => ({ name: context.name || context.id,
      trigger: context.trigger, bindings: describe(context.bindings) })) };
}
module.exports = { profileGuide };
