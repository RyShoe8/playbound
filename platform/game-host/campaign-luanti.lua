-- PlayBound race: two players fetch the same goods from the same world. The
-- first to fill the order wins. campaignDuels.js writes the order and the two
-- seats next to the world, and reads the result from this server's own output.
local core = core or minetest
local world = core.get_worldpath()
local store = core.get_mod_storage()

local file = assert(io.open(world .. "/pb-duel.json", "r"), "Missing PlayBound order")
local duel = assert(core.parse_json(file:read("*a")), "Broken PlayBound order")
file:close()

local seats = {}
for i, seat in ipairs(duel.seats) do seats[seat.name] = i end
local wanted = {}
for _, item in ipairs(duel.items) do wanted[item] = true end

-- A restarted server carries on with the same scores and clock.
local state = core.deserialize(store:get_string("state")) or {played = 0, count = {0, 0}, kills = {0, 0}, deaths = {0, 0}, kit = {}}
local depots = {}
local huds = {}
local countdown, over, unsaved, running
local limit = duel.minutes * 60
local reach = 4

-- Chat goes to the log, never here, so players can't write these lines.
local function report(event)
	print("PB-DUEL " .. core.write_json(event))
	io.flush()
end
local function save()
	store:set_string("state", core.serialize(state))
	unsaved = 0
end
local function both()
	local here = {}
	for name, seat in pairs(seats) do here[seat] = core.get_player_by_name(name) end
	return here[1] and here[2] and here or nil
end
local function freeze(player, still)
	player:set_physics_override(still and {speed = 0, jump = 0} or {speed = 1, jump = 1})
end

-- Only the two seats can sign in, and only with the password their launcher holds.
core.after(0, function()
	for _, seat in ipairs(duel.seats) do
		core.set_player_password(seat.name, core.get_password_hash(seat.name, seat.password))
		core.set_player_privs(seat.name, {interact = true, shout = true})
	end
end)
core.register_on_prejoinplayer(function(name)
	if not seats[name] then return "This room is reserved." end
	if over then return "This match is over." end
end)
core.register_on_chat_message(function(name, message)
	if message:sub(1, 1) == "/" then return false end
	for other in pairs(seats) do
		core.chat_send_player(other, (other == name and "You: " or "Rival: ") .. message)
	end
	return true
end)
-- Sign-in names are codes, so nobody needs to read them.
function core.send_join_message() end
function core.send_leave_message() end
function core.get_server_status() return "" end
for name in pairs(core.registered_chatcommands) do
	if name ~= "help" then core.unregister_chatcommand(name) end
end

-- Each player has a lit platform to bring goods to. Nobody can break either one.
local function on_depot(pos)
	for _, depot in pairs(depots) do
		if math.abs(pos.x - depot.x) <= 3 and math.abs(pos.z - depot.z) <= 3 and pos.y >= depot.y - 3 and pos.y <= depot.y + 6 then
			return true
		end
	end
end
local protected = core.is_protected
function core.is_protected(pos, name)
	return on_depot(pos) or protected(pos, name)
end
local function build(seat)
	local spot = duel.depots[seat]
	local from, to = {x = spot.x - 16, y = spot.y - 16, z = spot.z - 16}, {x = spot.x + 16, y = spot.y + 32, z = spot.z + 16}
	core.emerge_area(from, to, function(_, _, left)
		if left > 0 then return end
		for x = -3, 3 do for z = -3, 3 do
			local edge = math.max(math.abs(x), math.abs(z)) == 3
			for y = -3, 6 do
				local node = y == 0 and (edge and "default:stonebrick" or "default:wood") or y < 0 and "default:cobble" or "air"
				core.set_node({x = spot.x + x, y = spot.y + y, z = spot.z + z}, {name = node})
			end
		end end
		for _, c in ipairs({{-3, -3}, {-3, 3}, {3, -3}, {3, 3}}) do
			core.set_node({x = spot.x + c[1], y = spot.y + 1, z = spot.z + c[2]}, {name = "default:meselamp"})
		end
		core.set_node({x = spot.x, y = spot.y + 1, z = spot.z + 2}, {name = "default:chest", param2 = 2})
		depots[seat] = spot
		for name, own in pairs(seats) do
			local player = own == seat and core.get_player_by_name(name)
			if player and not state.kit[name] then player:set_pos({x = spot.x, y = spot.y + 1, z = spot.z - 1}) end
		end
	end)
end
core.after(0, function() build(1) build(2) end)

local function clock()
	local left = math.max(0, limit - state.played)
	return left > 0 and ("%d:%02d"):format(left / 60, left % 60) or "Next delivery wins"
end
local function show(player, text)
	local name = player:get_player_name()
	local seat = seats[name]
	local rival = 3 - seat
	local line = duel.title .. "\nYou " .. state.count[seat] .. " / " .. duel.goal .. "   Rival " .. state.count[rival] .. " / " .. duel.goal .. "\n" .. (text or clock())
	local hud = huds[name]
	if hud then return player:hud_change(hud.text, "text", line) end
	huds[name] = {
		text = player:hud_add({hud_elem_type = "text", position = {x = 0.5, y = 0.02}, alignment = {x = 0, y = 1}, number = 0xFFFFFF, text = line, style = 1}),
	}
	player:hud_add({hud_elem_type = "waypoint", name = "Your depot", text = "m", number = 0xF2CD85, world_pos = {x = duel.depots[seat].x, y = duel.depots[seat].y + 2, z = duel.depots[seat].z}})
end

core.register_on_joinplayer(function(player)
	local name = player:get_player_name()
	local seat = seats[name]
	huds[name] = nil
	player:set_nametag_attributes({text = "Rival"})
	player:set_properties({infotext = "Rival"})
	freeze(player, true)
	local spot = duel.depots[seat]
	if not state.kit[name] then
		player:set_pos({x = spot.x, y = spot.y + 1, z = spot.z - 1})
		local inv = player:get_inventory()
		inv:set_list("main", {})
		for _, item in ipairs(duel.kit) do inv:add_item("main", item) end
	end
	show(player, "Waiting for your rival")
end)
core.register_on_leaveplayer(function(player)
	huds[player:get_player_name()] = nil
	countdown = nil
	save()
end)
core.register_on_respawnplayer(function(player)
	local spot = duel.depots[seats[player:get_player_name()]]
	player:set_pos({x = spot.x, y = spot.y + 1, z = spot.z - 1})
	return true
end)
core.register_on_dieplayer(function(player, reason)
	if over then return end
	local seat = seats[player:get_player_name()]
	state.deaths[seat] = state.deaths[seat] + 1
	local by = reason and reason.object and reason.object:is_player() and seats[reason.object:get_player_name()]
	if by and by ~= seat then state.kills[by] = state.kills[by] + 1 end
	save()
end)

local function finish(winner, here)
	over = true
	report({event = "final", winner = winner - 1, seconds = math.ceil(state.played), score = state.count, kills = state.kills, deaths = state.deaths})
	for seat, player in ipairs(here) do
		freeze(player, true)
		show(player, seat == winner and "You filled the order" or "Your rival filled the order")
	end
end

local function deliver(seat, player)
	local spot, at = depots[seat], player:get_pos()
	if vector.distance(at, {x = spot.x, y = spot.y + 1, z = spot.z}) > reach then return end
	local inv, brought = player:get_inventory(), 0
	for i, stack in ipairs(inv:get_list("main")) do
		if wanted[stack:get_name()] and state.count[seat] + brought < duel.goal then
			local take = math.min(stack:get_count(), duel.goal - state.count[seat] - brought)
			stack:take_item(take)
			inv:set_stack("main", i, stack)
			brought = brought + take
		end
	end
	if brought > 0 then
		state.count[seat] = state.count[seat] + brought
		core.sound_play("default_place_node_metal", {to_player = player:get_player_name()}, true)
		save()
	end
end

local tick = 0
core.register_globalstep(function(step)
	tick = tick + step
	if over or tick < 0.5 then return end
	local passed = tick
	tick = 0
	local here = both()
	if not here or not depots[1] or not depots[2] then
		-- The clock and both depots stop until the other player is back.
		for name in pairs(seats) do
			local player = core.get_player_by_name(name)
			if player then freeze(player, true) show(player, "Waiting for your rival") end
		end
		countdown = nil
		return
	end
	if countdown ~= 0 then
		countdown = (countdown or 5) - passed
		if countdown > 0 then
			for _, player in ipairs(here) do freeze(player, true) show(player, "Starting in " .. math.ceil(countdown)) end
			return
		end
		countdown = 0
		for name in pairs(seats) do state.kit[name] = true end
		for _, player in ipairs(here) do freeze(player, false) end
		if not running then
			running = true
			core.set_timeofday(0.3 + state.played / 3600)
			report({event = "start"})
		end
		save()
	end
	state.played = state.played + passed
	unsaved = (unsaved or 0) + passed
	if unsaved > 5 then save() end
	-- Take turns going first so a photo finish favors nobody.
	local first = math.random(2)
	for _, seat in ipairs({first, 3 - first}) do
		deliver(seat, here[seat])
		local mine, theirs = state.count[seat], state.count[3 - seat]
		if mine >= duel.goal or (state.played >= limit and mine > theirs) then return finish(seat, here) end
	end
	for _, player in ipairs(here) do show(player) end
end)
