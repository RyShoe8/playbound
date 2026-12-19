param(
 [Parameter(Mandatory=$true)][int]$GamePid,
 [Parameter(Mandatory=$true)][string]$Executable,
 [ValidateSet('watch','focus','preview')][string]$Action,
 [ValidateSet('native','fit','fill','integer')][string]$Layout,
 [int]$Monitor,
 [ValidateSet("ea","ubisoft","blizzard","gog","rockstar","none")][string]$Vendor="none",
 [long]$Since=0
)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class GameView {
 [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr v);
 [DllImport("user32.dll")] public static extern bool GetClientRect(IntPtr h, out Rect r);
 [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
 [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
 [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
 [DllImport("user32.dll")] public static extern bool ShowWindowAsync(IntPtr h,int action);
 [DllImport("user32.dll")] public static extern int GetWindowLong(IntPtr h,int n);
 [DllImport("user32.dll")] public static extern int SetWindowLong(IntPtr h,int n,int v);
 [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h,IntPtr z,int x,int y,int w,int height,uint flags);
 [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h,out uint pid);
 [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr h,IntPtr dc,uint flags);
 [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
 [DllImport("user32.dll")] public static extern IntPtr GetLastActivePopup(IntPtr h);
 [DllImport("user32.dll")] public static extern bool IsWindowEnabled(IntPtr h);
 public struct Rect { public int left,top,right,bottom; }
}
'@
[GameView]::SetProcessDpiAwarenessContext([IntPtr]::new(-4)) | Out-Null
if($GamePid -eq 0){
 $name=[IO.Path]::GetFileNameWithoutExtension($Executable)
 $matching=@(Get-Process -Name ([WildcardPattern]::Escape($name)) -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $Executable })
 if($matching.Count -ne 1 -or $Layout -ne 'native'){exit 1}
 $GamePid=$matching[0].Id
}
$first=Get-Process -Id $GamePid
$start=$first.StartTime
$last=[IntPtr]::Zero
for ($i=0;$i -lt 44;$i++) {
 $g=Get-Process -Id $GamePid
 if ($g.StartTime -ne $start -or $g.Path -ne $Executable) { exit 1 }
 $h=$g.MainWindowHandle
 if ($h -ne [IntPtr]::Zero -and $g.Responding -and [GameView]::IsWindowVisible($h)) {
  [uint32]$owner=0
  [GameView]::GetWindowThreadProcessId($h,[ref]$owner)|Out-Null
  if($owner -ne $GamePid){exit 1}
  if($Action -eq 'focus'){
   if([GameView]::IsIconic($h)){[GameView]::ShowWindowAsync($h,9)|Out-Null}
   if([GameView]::SetForegroundWindow($h)){'ready'}
   exit
  }
  $r=New-Object GameView+Rect
  if($last -eq $h -and [GameView]::GetClientRect($h,[ref]$r) -and $r.right -ge 160 -and $r.bottom -ge 100){
   if($Action -eq 'preview'){
    if([GameView]::IsIconic($h) -or $r.right -gt 7680 -or $r.bottom -gt 4320){exit 1}
    Add-Type -AssemblyName System.Drawing
    $bitmap=New-Object System.Drawing.Bitmap($r.right,$r.bottom)
    try{
      $surface=[Drawing.Graphics]::FromImage($bitmap)
      try{
        $dc=$surface.GetHdc()
        try{
          if(![GameView]::PrintWindow($h,$dc,3)){exit 1}
        }finally{$surface.ReleaseHdc($dc)}
      }finally{$surface.Dispose()}
      $scale=[Math]::Min(320/$r.right,180/$r.bottom)
      $small=New-Object System.Drawing.Bitmap($bitmap,[int]($r.right*$scale),[int]($r.bottom*$scale))
      $stream=New-Object IO.MemoryStream
      try{
        $small.Save($stream,[Drawing.Imaging.ImageFormat]::Jpeg)
        [Convert]::ToBase64String($stream.ToArray())
      }finally{$stream.Dispose();$small.Dispose()}
    }finally{$bitmap.Dispose()}
    exit
   }
   # Only consider a newly opened, signed primary store window. Do not touch
   # an interactive client, a pre-existing process or a window with a popup.
   if($Vendor -ne 'none' -and $Since -gt 0 -and $Action -eq 'watch'){
    $rule=@{
      ea=@('EADesktop','^EA( app)?$','Electronic Arts')
      ubisoft=@('upc','^Ubisoft Connect( PC)?$','Ubisoft')
      blizzard=@('Battle.net','^Battle\.net$','Blizzard')
      gog=@('GalaxyClient','^GOG GALAXY$','GOG')
      rockstar=@('Launcher','^Rockstar Games Launcher$','Rockstar Games')
    }[$Vendor]
    $stores=@(Get-Process -Name $rule[0] -ErrorAction SilentlyContinue | Where-Object {
      $_.MainWindowHandle -ne [IntPtr]::Zero -and $_.MainWindowTitle -match $rule[1] -and
      $_.StartTime.ToUniversalTime() -ge [DateTimeOffset]::FromUnixTimeMilliseconds($Since).UtcDateTime
    })
    if($stores.Count -eq 1){
      $store=$stores[0]
      $signature=Get-AuthenticodeSignature -LiteralPath $store.Path
      $client=$store.MainWindowHandle
      $store.Refresh()
      if($signature.Status -eq 'Valid' -and $signature.SignerCertificate.Subject -match $rule[2] -and
         $store.MainWindowHandle -eq $client -and $store.MainWindowTitle -match $rule[1] -and
         [GameView]::GetForegroundWindow() -eq $h -and [GameView]::GetLastActivePopup($client) -eq $client -and
         [GameView]::IsWindowEnabled($client)){
        [GameView]::ShowWindowAsync($client,7)|Out-Null
      }
    }
   }
   if($Layout -ne 'native'){
    $display=[System.Windows.Forms.Screen]::AllScreens[$Monitor]
    if(!$display){$display=[System.Windows.Forms.Screen]::PrimaryScreen}
    $b=$display.Bounds
    $w=$b.Width
    $height=$b.Height
    if($Layout -ne 'fill'){
     $scale=[Math]::Min($w/$r.right,$height/$r.bottom)
     if($Layout -eq 'integer' -and $scale -ge 1){$scale=[Math]::Floor($scale)}
     $w=[int]($r.right*$scale)
     $height=[int]($r.bottom*$scale)
    }
    $style=[GameView]::GetWindowLong($h,-16)
    [GameView]::SetWindowLong($h,-16,($style -band (-bnot 0x00CF0000)))|Out-Null
    if(![GameView]::SetWindowPos($h,[IntPtr]::Zero,($b.X+($b.Width-$w)/2),($b.Y+($b.Height-$height)/2),$w,$height,0x74)){
     [GameView]::SetWindowLong($h,-16,$style)|Out-Null
     exit 1
    }
   }
   'ready'
   exit
  }
  $last=$h
 }
 Start-Sleep -Milliseconds 250
}