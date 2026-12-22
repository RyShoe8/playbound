// Retired planner. Existing event IDs and RSVPs are kept for old invitations.
function retired() {
  return Response.json({ error: "Use Play Together to schedule a party." }, { status: 410 });
}
export { retired as GET, retired as POST, retired as PATCH };
