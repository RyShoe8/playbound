# PlayBound game port leases

The game host sends a snapshot over a local Unix socket at startup, on room changes and every minute. Only the service main PID can submit a snapshot. Room keys identify a managed server across restarts or the current party room. No game process supplies commands, firewall rules or raw port ranges. The supervisor verifies process start time, socket ownership and the root-owned profile. Both IP families use one inet table. A lease expires after five minutes without a renewal. The kernel enforces expiration even if both processes stop.

The nftables input hook runs before UFW. Only leased game traffic receives mark 0x50424c31. UFW accepts that mark through a runtime rule on each IP family. When UFW reloads, the next synchronization restores the bridge. The service compares the prior rules to the expected state on each renewal. It writes changes and incidents to a bounded local history. The existing hosting scheduler reports incidents to telemetry. Successful renewals stay local.

## Operator procedure

1. Check the node's UFW default inbound deny policy, infrastructure rules, reserved ranges, provider firewall and packet marks. Preserve administration, SSH, web, NetBird and TURN. The code assumes the playbound user, playbound-game-host.service, dual-stack UFW and the nft backend.
2. Back up the current agent and UFW configuration. Install the profiles, Python supervisor and unit with `bash network/install.sh`. Deploy the matching agent and restart playbound-game-host. Recovered managed rooms are enrolled automatically. A party tied to an agent that exits may close.
3. Compare the room registry and `nft list table inet pb_room_leases` before removing old game-only allowances. Confirm both UFW user input chains contain the runtime mark match. Preserve all other firewall tables and policies. Review specific forwarding or relay needs independently. Do not flush the whole ruleset.
4. In Admin → Hosting → Network & Security, reconcile immediately after a UFW reload. Pause access to quarantine a managed room until released. A pause revokes leased public traffic and can disconnect players. It does not stop the process or erase data. Local and game-provider relay traffic are outside this control.
5. On failure, inspect `journalctl -u playbound-network` and the host service. A heartbeat older than 125 seconds is overdue. Restore the matching service, profile and agent versions together, then reconcile. Never expose a broad range as a fallback. Existing customer data and the Rogly inventory are independent of lease state.
