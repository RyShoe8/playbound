using System.ComponentModel;
using System.Diagnostics;
using System.IO.Pipes;
using System.Runtime.InteropServices;
using System.Text;

// Terraria's Windows server ignores commands on redirected standard input.
// Give it a private, windowless console so "exit" can save the world.
sealed class ServerTerminal : IDisposable {
    [StructLayout(LayoutKind.Sequential)]
    struct Startup {
        public int size;
        public IntPtr reserved, desktop, title;
        public int x,y,width,height,columns,rows,fill,flags;
        public short show, bytes;
        public IntPtr buffer,stdin,stdout,stderr,attributes;
    }
    [StructLayout(LayoutKind.Sequential)]
    struct Child { public IntPtr process,thread; public int pid,tid; }
    [DllImport("kernel32")] static extern int CreatePseudoConsole(int size, IntPtr input, IntPtr output, uint flags, out IntPtr terminal);
    [DllImport("kernel32")] static extern void ClosePseudoConsole(IntPtr terminal);
    [DllImport("kernel32", SetLastError=true)] static extern bool InitializeProcThreadAttributeList(IntPtr list,int count,int flags,ref IntPtr size);
    [DllImport("kernel32", SetLastError=true)] static extern bool UpdateProcThreadAttribute(IntPtr list,int flags,IntPtr attr,IntPtr value,IntPtr size,IntPtr previous,IntPtr returned);
    [DllImport("kernel32")] static extern void DeleteProcThreadAttributeList(IntPtr list);
    [DllImport("kernel32", SetLastError=true,CharSet=CharSet.Unicode)] static extern bool CreateProcessW(string exe,StringBuilder command,IntPtr processSecurity,IntPtr threadSecurity,bool inherit,uint flags,IntPtr env,string cwd,ref Startup startup,out Child child);
    [DllImport("kernel32")] static extern bool CloseHandle(IntPtr handle);

    readonly AnonymousPipeServerStream input=new(PipeDirection.Out);
    readonly AnonymousPipeServerStream output=new(PipeDirection.In);
    IntPtr terminal;

    Microsoft.Win32.SafeHandles.SafeFileHandle? daemonGroup;
    public Process Start(ProcessStartInfo info,bool daemon=false){
        Marshal.ThrowExceptionForHR(CreatePseudoConsole(120|(40<<16),input.ClientSafePipeHandle.DangerousGetHandle(),
            output.ClientSafePipeHandle.DangerousGetHandle(),0,out terminal));
        input.DisposeLocalCopyOfClientHandle();
        output.DisposeLocalCopyOfClientHandle();
        // Drain continuously, including during ClosePseudoConsole.
        _=Task.Run(async ()=>{
            try { await output.CopyToAsync(Stream.Null); } catch(IOException){} catch(ObjectDisposedException){}
        });
        IntPtr size=0;
        int count=daemon?2:1;
        InitializeProcThreadAttributeList(0,count,0,ref size);
        IntPtr groupHandle=0;
        var list=Marshal.AllocHGlobal(size);
        bool initialized=false;
        try {
            initialized=InitializeProcThreadAttributeList(list,count,0,ref size);
            if(!initialized || !UpdateProcThreadAttribute(list,0,0x20016,terminal,IntPtr.Size,0,0))
                throw new Win32Exception();
            if(daemon){
                daemonGroup=RoomJob.DaemonGroup();
                groupHandle=Marshal.AllocHGlobal(IntPtr.Size);
                Marshal.WriteIntPtr(groupHandle,daemonGroup.DangerousGetHandle());
                // Assign at creation so the engine never races its VM startup.
                if(!UpdateProcThreadAttribute(list,0,0x2000D,groupHandle,IntPtr.Size,0,0))
                    throw new Win32Exception();
            }
            // STARTF_USESTDHANDLES with null handles lets ConPTY supply all three
            // streams even when the parent itself has redirected standard I/O.
            const int useStdHandles=0x100;
            var startup=new Startup{size=Marshal.SizeOf<Startup>(),attributes=list,flags=useStdHandles};
            // Only fixed switch names and PlayBound-created absolute paths.
            var args=new StringBuilder();
            foreach(string part in info.ArgumentList.Prepend(info.FileName)){
                if(part.Contains('"') || part.EndsWith('\\')) throw new InvalidDataException("Invalid game path.");
                args.Append('"').Append(part).Append("\" ");
            }
            if(!CreateProcessW(info.FileName,args,0,0,false,0x80000,0,info.WorkingDirectory,ref startup,out var child))
                throw new Win32Exception();
            try { return Process.GetProcessById(child.pid); }
            finally { CloseHandle(child.thread);CloseHandle(child.process); }
        } finally {
            if(initialized)DeleteProcThreadAttributeList(list);
            Marshal.FreeHGlobal(groupHandle);
            Marshal.FreeHGlobal(list);
        }
    }
    public void Interrupt()=>input.Write("\u0003"u8);
    public void QuitDaemon()=>input.Write("quit\r"u8);
    public void SaveAndExit()=>input.Write("exit\r"u8);
    public void Dispose(){
        daemonGroup?.Dispose();
        input.Dispose();
        if(terminal!=0){ClosePseudoConsole(terminal);terminal=0;}
        output.Dispose();
    }
}
