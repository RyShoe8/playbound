// One process for the active call. No hooks or captured text. The only
// keyboard/mouse state read is that of the specific configured buttons.
using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Threading;

internal static class VoiceButtons {
    [DllImport("user32.dll")] static extern short GetAsyncKeyState(int vk);
    [StructLayout(LayoutKind.Sequential)]
    struct Pad {
        public uint packet;
        public ushort buttons;
        public byte left, right;
        public short lx, ly, rx, ry;
    }
    [DllImport("xinput1_4.dll")] static extern uint XInputGetState(uint index, out Pad state);

    static int GamepadButtons(long now, long[] next) {
        int buttons = 0;
        for (uint i=0; i<4; ++i) {
            if (now < next[i]) continue;
            Pad pad;
            if (XInputGetState(i, out pad) != 0) {
                next[i] = now + 750;
                continue;
            }
            buttons |= pad.buttons & 0xf3ff;
            if (pad.left > 100) buttons |= 1 << 16;
            if (pad.right > 100) buttons |= 1 << 17;
        }
        return buttons;
    }

    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr window, out uint id);

    // Only a single controller on the tracked foreground game can open the
    // center. Wait for release, and forget a hold after focus loss or sleep.
    static int Center(uint pid, int bit) {
        var timer = Stopwatch.StartNew();
        long[] started = {-1,-1,-1,-1}, retry = new long[4];
        bool[] armed = new bool[4];
        long previous = 0;
        while (true) {
            long now = timer.ElapsedMilliseconds;
            uint foreground;
            GetWindowThreadProcessId(GetForegroundWindow(),out foreground);
            for (uint i=0;i<4;i++) {
                Pad pad;
                if (pid!=foreground || now-previous>400) { armed[i]=false; started[i]=-1; }
                if (pid!=foreground || now<retry[i]) continue;
                if (XInputGetState(i,out pad)!=0) {
                    retry[i]=now+1000; armed[i]=false; started[i]=-1; continue;
                }
                if (pad.buttons==0 && pad.left<40 && pad.right<40) {
                    if (armed[i] && started[i]>=0 && now-started[i]>=800) {
                        Console.WriteLine(1);
                        Array.Clear(armed,0,4);
                    }
                    armed[i]=true; started[i]=-1;
                } else if (armed[i] && pad.buttons==(1<<bit) && pad.left<40 && pad.right<40) {
                    if (started[i]<0) started[i]=now;
                } else {
                    started[i]=-1; armed[i]=false;
                }
            }
            previous=now;
            Thread.Sleep(pid==foreground?40:200);
        }
    }

    static int Main(string[] args) {
        // One-shot probe for Remote Play. Return only occupied XInput slots.
        if (args.Length == 1 && args[0] == "slots") {
            int mask = 0;
            Pad state;
            for (uint i = 0; i < 4; i++) {
                if (XInputGetState(i, out state) == 0) mask |= 1 << (int)i;
            }
            Console.WriteLine(mask);
            return 0;
        }
        if (args.Length==3 && args[0]=="center") {
            uint pid; int bit;
            if (!uint.TryParse(args[1],out pid) || pid==0 || !int.TryParse(args[2],out bit) || bit<4 || bit>7) return 1;
            new Thread(() => { Console.ReadLine(); Environment.Exit(0); }) { IsBackground=true }.Start();
            return Center(pid,bit);
        }
        bool learn = args.Length == 1 && args[0] == "pad";
        if (!learn && args.Length != 3) return 1;
        int[] keys = new int[3];
        bool pads = learn;
        if (!learn) for (int i=0; i<3; i++) {
            if (!int.TryParse(args[i],out keys[i]) || keys[i]<0 || keys[i]>273) return 1;
            pads |= keys[i] >= 256;
        }
        // The pipe closes even if Electron crashes.
        new Thread(() => { Console.ReadLine(); Environment.Exit(0); }) { IsBackground=true }.Start();
        var timer = Stopwatch.StartNew();
        long[] next = new long[4];
        int last = -1;
        long heartbeat = 0;
        try {
            while (true) {
                long now = timer.ElapsedMilliseconds;
                int pad = pads ? GamepadButtons(now,next) : 0;
                if (learn) {
                    if (now > 15000) return 0;
                    int rising = pad & ~last;
                    if (rising != 0) {
                        for (int i=0; i<18; ++i)
                            if ((rising & (1 << i)) != 0) { Console.WriteLine(256+i); break; }
                    }
                    last = pad;
                } else {
                    int mask=0;
                    for (int i=0; i<3; ++i) {
                        int k=keys[i];
                        if (k == 0) continue;
                        if (k >= 256 ? (pad & (1 << (k-256))) != 0 : GetAsyncKeyState(k) < 0)
                            mask |= 1 << i;
                    }
                    if (last != mask || now >= heartbeat) {
                        Console.WriteLine(mask);
                        last = mask;
                        heartbeat = now + 250;
                    }
                }
                Thread.Sleep(15);
            }
        } catch (System.IO.IOException) { return 0; }
    }
}
