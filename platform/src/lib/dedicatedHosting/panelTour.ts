// Illustrative records only. The tour never touches a customer server.
export const panelTour = [
  { name: "Players", headline: "See who’s connected", detail: "Check the roster before restarting a busy room.", rows: [["PilotOne", "24 ms"], ["Gizmo", "36 ms"], ["Valkyrie", "52 ms"]] },
  { name: "Maps", headline: "Plan the next round", detail: "Set the rotation before everyone votes for the same map again.", rows: [["Thunderstruck", "Live"], ["Blood Run", "Next"], ["Fuse", "In rotation"]] },
  { name: "Backups", headline: "Give yourself a way back", detail: "Save a backup before changing settings and restore it if your experiment goes sideways.", rows: [["Before rule changes", "Manual"], ["Yesterday · 21:15", "Saved"], ["Sunday · 18:30", "Saved"]] },
  { name: "Console", headline: "See what the server sees", detail: "Read server output and send commands from the panel on supported games.", rows: [["21:04", "Server started"], ["21:06", "Valkyrie joined"], ["21:08", "Match started"]] },
];
