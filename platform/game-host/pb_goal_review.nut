// Include in the private GameScript. Call before and after that script updates
// an existing goal, without sleeping. No command here changes a company or goal.
function PBGoalBefore(id) {
    if (!GSGoal.IsValidGoal(id) || GSGoal.IsCompleted(id)) return null;
    return { id = id, tick = GSController.GetTick(), used = false };
}

function PBGoalAfter(ticket, id) {
    if (ticket == null || ticket.used) return;
    ticket.used = true;
    if (id != ticket.id || !GSGoal.IsValidGoal(id) || !GSGoal.IsCompleted(id)) return;
    GSLog.Info("PB_GOAL_REVIEW goal=" + id + " from=" + ticket.tick + " to=" + GSController.GetTick());
}
