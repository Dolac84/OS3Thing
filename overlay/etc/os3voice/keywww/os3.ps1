# OS3Thing session handover (Windows PowerShell 5.1+ / PowerShell 7).
#
# Run this on the computer that is USB-tethered to the Car Thing (the device's
# USB address is 172.16.42.2):
#
#   powershell -c "irm http://172.16.42.2:8980/os3.ps1|iex"
#
# The OS3 desktop app must be installed and signed in on this computer. The
# script reads the app's own os3_session cookie (read-only, app may stay open),
# exchanges it at https://os3.rabbit.tech/api/auth/token for a 7-day access
# token, and posts that token to the device's /cgi-bin/os3key over USB. The
# device stores it on /dev/data and the OS3 card connects. Neither the cookie
# nor the token is printed; the script prints only the device's status reply.

$ErrorActionPreference = 'Stop'
$dev = 'http://172.16.42.2:8980/cgi-bin/os3key'
$db = Join-Path $env:APPDATA 'OS3\Partitions\os3\Network\Cookies'

# winsqlite3.dll ships with Windows 10/11, so no sqlite tool is needed.
Add-Type -TypeDefinition @"
using System;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
public static class Os3Cookie {
  [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.Cdecl)]
  static extern int sqlite3_open_v2(byte[] name, out IntPtr db, int flags, IntPtr vfs);
  [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.Cdecl)]
  static extern int sqlite3_prepare_v2(IntPtr db, byte[] sql, int n, out IntPtr stmt, IntPtr tail);
  [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.Cdecl)]
  static extern int sqlite3_step(IntPtr stmt);
  [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.Cdecl)]
  static extern IntPtr sqlite3_column_text(IntPtr stmt, int col);
  [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.Cdecl)]
  static extern int sqlite3_column_bytes(IntPtr stmt, int col);
  [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.Cdecl)]
  static extern int sqlite3_finalize(IntPtr stmt);
  [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.Cdecl)]
  static extern int sqlite3_close(IntPtr db);

  static string Query(string path) {
    IntPtr db, stmt;
    if (sqlite3_open_v2(Encoding.UTF8.GetBytes(path + "\0"), out db, 1, IntPtr.Zero) != 0) return null;
    try {
      string sql = "select value from cookies where host_key='os3.rabbit.tech' and name='os3_session'";
      if (sqlite3_prepare_v2(db, Encoding.UTF8.GetBytes(sql + "\0"), -1, out stmt, IntPtr.Zero) != 0) return null;
      try {
        if (sqlite3_step(stmt) != 100) return null;
        IntPtr p = sqlite3_column_text(stmt, 0);
        int n = sqlite3_column_bytes(stmt, 0);
        if (p == IntPtr.Zero || n <= 0) return null;
        byte[] b = new byte[n];
        Marshal.Copy(p, b, 0, n);
        return Encoding.UTF8.GetString(b);
      } finally { sqlite3_finalize(stmt); }
    } finally { sqlite3_close(db); }
  }

  public static string Read(string path) {
    string v = null;
    try { v = Query(path); } catch { }
    if (!string.IsNullOrEmpty(v)) return v;
    // If the app holds the file exclusively, read a temporary copy instead.
    string tmp = Path.Combine(Path.GetTempPath(), "os3cookies-" + Guid.NewGuid().ToString("N") + ".db");
    try {
      using (FileStream src = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete))
      using (FileStream dst = new FileStream(tmp, FileMode.Create, FileAccess.Write))
        src.CopyTo(dst);
      return Query(tmp);
    } finally { try { File.Delete(tmp); } catch { } }
  }
}
"@

if (-not (Test-Path $db)) {
  Write-Host "OS3 desktop app cookie store not found. Install and sign in to the OS3 app on this computer first."
  return
}
$cookie = [Os3Cookie]::Read($db)
if ([string]::IsNullOrEmpty($cookie)) {
  Write-Host "No os3_session cookie found. Sign in to the OS3 desktop app first."
  return
}
Write-Host "OS3 session cookie found. Requesting the access token..."

# HttpWebRequest rather than Invoke-RestMethod: Windows PowerShell 5.1's
# Invoke-RestMethod mishandles a 3 KB Cookie header (it came back 401 while the
# same header on HttpWebRequest is accepted).
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$req = [Net.HttpWebRequest]::Create('https://os3.rabbit.tech/api/auth/token')
$req.Method = 'GET'
$req.Headers.Add('Cookie', 'os3_session=' + $cookie)
$req.Timeout = 25000
$resp = $req.GetResponse()
try {
  $sr = New-Object IO.StreamReader($resp.GetResponseStream(), [Text.Encoding]::UTF8)
  $body = $sr.ReadToEnd()
  $sr.Close()
} finally { $resp.Close() }
$tokResp = $body | ConvertFrom-Json
$token = $tokResp.accessToken
if ([string]::IsNullOrEmpty($token)) {
  Write-Host "OS3 did not return an access token. Sign in to the OS3 app again."
  return
}

try {
  $res = Invoke-RestMethod -Uri $dev -Method Post -Body ([Text.Encoding]::ASCII.GetBytes($token)) -ContentType 'text/plain' -TimeoutSec 30
} catch {
  Write-Host "Could not reach the Car Thing at 172.16.42.2. Is it connected by USB to this computer?"
  return
}
if ($res -and $res.present) {
  $days = [math]::Round(($res.left / 86400), 1)
  if ($res.ws) {
    Write-Host ("Token handed over. It expires in about {0} days; the OS3 card will connect now." -f $days)
  } else {
    Write-Host ("Token saved, but the device could not reach OS3 to look up its session host. Check the device's internet tether, then tap Connect OS3 and run this again.")
  }
} else {
  Write-Host "The device did not confirm the token. Is the Car Thing connected by USB?"
}
