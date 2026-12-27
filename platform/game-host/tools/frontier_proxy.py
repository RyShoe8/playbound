#!/usr/bin/python3 -I
"""Agent child retains the three lease sockets. The bridge accepts inside the room namespace."""
import array
import asyncio
import json
import socket
import sys


def launch(room, port, slots, path="/run/playbound-frontier/start.sock", bind="0.0.0.0"):
    listeners = []
    with socket.socket(socket.AF_UNIX) as supervisor:
        supervisor.settimeout(120)
        supervisor.connect(path)
        # Delay listen until the game is ready. A failed bind releases the whole block.
        for n in range(port, port+3):
            sock = socket.socket()
            sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            sock.bind((bind, n))
            listeners.append(sock)
        fds = array.array("i", [s.fileno() for s in listeners])
        supervisor.sendmsg([json.dumps([room,port,slots]).encode()+b"\n"],
                           [(socket.SOL_SOCKET, socket.SCM_RIGHTS, fds)])
        if supervisor.recv(1) != b"1":
            raise RuntimeError("Private server unavailable")
        # Watchdog. Bridge and game are stopped when either end disappears.
        supervisor.settimeout(35)
        while supervisor.recv(1) == b"1":
            pass
        raise RuntimeError("Room supervisor stopped")


async def bridge(fds):
    active = set()

    async def pipe(reader, writer):
        while True:
            data = await asyncio.wait_for(reader.read(32768), 600)
            if not data:
                return
            writer.write(data)
            await asyncio.wait_for(writer.drain(), 30)

    async def handle(reader, writer):
        if len(active) >= 192:
            writer.close()
            return
        active.add(writer)
        tasks = []
        peer = None
        try:
            port = writer.get_extra_info("sockname")[1]
            incoming, peer = await asyncio.wait_for(asyncio.open_connection("127.0.0.1", port), 4)
            tasks = [asyncio.create_task(pipe(reader, peer)), asyncio.create_task(pipe(incoming, writer))]
            await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
        except (OSError, asyncio.TimeoutError):
            pass
        finally:
            for task in tasks:
                task.cancel()
            await asyncio.gather(*tasks, return_exceptions=True)
            if peer:
                peer.close()
            writer.close()
            active.remove(writer)

    servers = []
    for fd in fds:
        sock = socket.socket(fileno=int(fd))
        sock.listen(64)
        servers.append(await asyncio.start_server(handle, sock=sock))
    await asyncio.gather(*(s.serve_forever() for s in servers))


if __name__ == "__main__":
    if sys.argv[1] == "bridge":
        asyncio.run(bridge(sys.argv[2:]))
    else:
        launch(sys.argv[1], int(sys.argv[2]), int(sys.argv[3]))
