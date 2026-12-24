using System;
using System.Reflection;
using System.Windows.Forms;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Threading;
[assembly:AssemblyTitle("同桌 · 双人解谜")]
[assembly:AssemblyProduct("同桌")]
[assembly:AssemblyVersion("0.3.4.0")]
static class Launcher {
 [STAThread] static void Main() {
  try {
   var root=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"TongZhuoBoard");
   var target=Path.Combine(root,"BUILD_ID");
   var app=Path.Combine(target,"TongZhuo.exe");
   using(var guard=new Mutex(false,@"Local\TongZhuo_Extract_BUILD_ID")){
    try{if(!guard.WaitOne(90000))throw new IOException("另一份程序正在启动。");}catch(AbandonedMutexException){}
    try{
     var marker=Path.Combine(target,"ready");
     if(!File.Exists(marker)||!File.Exists(app)){
      Directory.CreateDirectory(root);
      Directory.CreateDirectory(target);
      using(var stream=Assembly.GetExecutingAssembly().GetManifestResourceStream("app.zip"))
      using(var zip=new ZipArchive(stream,ZipArchiveMode.Read)){
       foreach(var entry in zip.Entries){
        var f=Path.GetFullPath(Path.Combine(target,entry.FullName));
        if(!f.StartsWith(target+Path.DirectorySeparatorChar,StringComparison.OrdinalIgnoreCase))throw new IOException("无效路径。");
        Directory.CreateDirectory(Path.GetDirectoryName(f));
        entry.ExtractToFile(f,true);
       }
      }
      File.WriteAllText(marker,"0.3.4");
     }
    }finally{guard.ReleaseMutex();}
   }
   Process.Start(new ProcessStartInfo(app){WorkingDirectory=target,UseShellExecute=false});
  }catch(Exception e){
   try{File.WriteAllText(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"TongZhuoBoard","startup-error.txt"),e.ToString());}catch{}
   MessageBox.Show("同桌启动失败。\r\n"+e.Message,"同桌",MessageBoxButtons.OK,MessageBoxIcon.Error);
  }
 }
}
