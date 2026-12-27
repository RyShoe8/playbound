/* Build with x86_64-w64-mingw32-gcc. Private Enshrouded staging only.
 * Keep the management FIFO separate from the game's Windows console. */
#include <windows.h>
#include <string.h>

static HANDLE input;
static DWORD WINAPI listen_stop(LPVOID arg) {
    PROCESS_INFORMATION *child = arg;
    char command[5];
    for (DWORD n = 0; n < sizeof command; ) {
        DWORD got = 0;
        if (!ReadFile(input, command+n, sizeof command-n, &got, NULL) || !got) return 1;
        n += got;
    }
    if (memcmp(command, "stop\n", 5) || WaitForSingleObject(child->hProcess, 0) != WAIT_TIMEOUT) return 2;
    FreeConsole();
    if (!AttachConsole(child->dwProcessId)) return 3;
    SetConsoleCtrlHandler(NULL, TRUE);
    return GenerateConsoleCtrlEvent(CTRL_C_EVENT, 0) ? 0 : 4;
}
int main(void) {
    STARTUPINFOA si = {0};
    PROCESS_INFORMATION pi;
    DWORD status = 1;
    char command[] = "enshrouded_server.exe";
    si.cb = sizeof si;
    input = GetStdHandle(STD_INPUT_HANDLE);
    if (!CreateProcessA(".\\enshrouded_server.exe", command, NULL, NULL, FALSE, CREATE_NEW_CONSOLE, NULL, NULL, &si, &pi)) return 3;
    CloseHandle(pi.hThread);
    HANDLE reader = CreateThread(NULL, 0, listen_stop, &pi, 0, NULL);
    if (reader) CloseHandle(reader);
    WaitForSingleObject(pi.hProcess, INFINITE);
    GetExitCodeProcess(pi.hProcess, &status);
    ExitProcess(status);
}
