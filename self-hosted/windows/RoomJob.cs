using System.ComponentModel;
using System.Diagnostics;
using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;

// Keep the room attached to its agent even if the service is terminated abruptly.
internal static class RoomJob {
    [StructLayout(LayoutKind.Sequential)]
    struct ExtendedLimits {
        public long PerProcessTime, PerJobTime;
        public uint Flags;
        public nuint MinimumWorkingSet, MaximumWorkingSet;
        public uint ActiveProcessLimit;
        public nuint Affinity;
        public uint Priority, Scheduling;
        public ulong Reads, Writes, Others, ReadBytes, WriteBytes, OtherBytes;
        public nuint ProcessMemory, JobMemory, PeakProcessMemory, PeakJobMemory;
    }

    [DllImport("kernel32.dll", SetLastError = true)]
    static extern SafeFileHandle CreateJobObjectW(nint attributes, nint name);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool SetInformationJobObject(SafeFileHandle job, int type, ref ExtendedLimits limits, int size);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool AssignProcessToJobObject(SafeFileHandle job, SafeProcessHandle process);

    // Assign the agent before launching any children. Windows closes the last
    // handle on agent exit. Disposing it during normal operation would kill us.
    static SafeFileHandle? lifetime;
    public static void Bind() {
        if (lifetime != null) return;
        var job = CreateJobObjectW(0, 0);
        using var self = Process.GetCurrentProcess();
        var limits = new ExtendedLimits { Flags = 0x2000 }; // KILL_ON_JOB_CLOSE
        if (job.IsInvalid || !SetInformationJobObject(job, 9, ref limits, Marshal.SizeOf<ExtendedLimits>()) ||
            !AssignProcessToJobObject(job, self.SafeHandle)) {
            var error = new Win32Exception();
            job.Dispose();
            throw error;
        }
        lifetime = job;
    }
}
