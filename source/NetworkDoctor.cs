using System;
using System.Diagnostics;
using System.Drawing;
using System.Collections.Generic;
using System.Linq;
using System.Net;
using System.Net.Sockets;
using System.Net.NetworkInformation;
using System.Threading.Tasks;
using System.Windows.Forms;
using System.Security.Cryptography;
using System.Reflection;

[assembly:AssemblyTitle("同桌 · P2P 网络诊断")]
[assembly:AssemblyVersion("1.0.0.0")]
class NetworkDoctor {
 static readonly string[] Hosts={"stun.miwifi.com","stun.hitv.com","stun.douyucdn.cn"};
 static readonly string[] Labels={"小米","芒果 TV","斗鱼"};
 static readonly int[] Ports={3478,3478,18000};
 static readonly byte[] Cookie={0x21,0x12,0xa4,0x42};
 class Probe {
  public int index,round;
  public IPEndPoint remote,mapped;
  public byte[] query;
  public long when,rtt;
 }
 static byte[] Request(){
  var q=new byte[20];using(var rng=RandomNumberGenerator.Create())rng.GetBytes(q);
  q[0]=q[2]=q[3]=0;q[1]=1;Cookie.CopyTo(q,4);return q;
 }
 static int Get(byte[] a,int i){return a[i]*256+a[i+1];}
 static IPEndPoint Parse(byte[] b,byte[] q){
  if(b.Length<20||Get(b,0)!=257||Get(b,2)!=b.Length-20)return null;
  for(int i=4;i<20;i++)if(q[i]!=b[i])return null;
  IPEndPoint plain=null;
  for(int i=20;i+4<=b.Length;){
   int type=Get(b,i),n=Get(b,i+2),p=i+4;
   if(p+n>b.Length)return null;
   if((type==32||type==1)&&n==8&&b[p+1]==1){
    var addr=new byte[4];int port=Get(b,p+2)^(type==32?0x2112:0);
    for(int j=0;j<4;j++)addr[j]=(byte)(b[p+4+j]^(type==32?Cookie[j]:0));
    if(port>0&&addr[0]!=0){
     var ep=new IPEndPoint(new IPAddress(addr),port);
     if(type==32)return ep;plain=ep;
    }
   }
   i=p+((n+3)&~3);
  }
  return plain;
 }
 static string Result(List<Probe> all){
  var ok=all.Where(r=>r.mapped!=null).ToList();
  var count=ok.Select(r=>r.remote.Address).Distinct().Count();
  var rows=new List<string>();
  string title;
  if(!all.Any())title="没有解析到服务器地址，请检查 DNS。";
  else if(!ok.Any())title="未收到 STUN 回应，暂时无法判断。";
  else if(count<2)title="回应来自不足两个不同地址，样本不足。";
  else if(ok.Select(r=>r.mapped.Address).Distinct().Count()>1)title="出口地址不同，可能存在多出口或分流。";
  else if(ok.GroupBy(r=>r.remote).Any(g=>g.Select(r=>r.mapped.Port).Distinct().Count()>1))title="同一目标的映射发生变化，建议重新检测。";
  else if(ok.GroupBy(r=>r.round).Any(g=>g.Select(r=>r.remote.Address).Distinct().Count()>=2&&g.Select(r=>r.mapped.Port).Distinct().Count()>1))title="端口随目标变化，可能是对称型 NAT，直连难度较高。";
  else if(ok.Select(r=>r.mapped.Port).Distinct().Count()>1)title="不同轮次映射不一致，建议复测。";
  else title="不同目标看到的映射一致，有利于 P2P 直连。";
  rows.Add(title);rows.Add("UDP 回应 "+ok.Count+"/6    ·    不同目标地址 "+count+" 个");
  rows.Add("");
  var maps=new List<IPEndPoint>();
  for(int i=0;i<3;i++){
   var hits=all.Where(r=>r.index==i).OrderBy(r=>r.round).ToList();
   var values=new List<string>();
   foreach(var r in hits){
    if(r.mapped==null){values.Add("未响应");continue;}
    if(!maps.Contains(r.mapped))maps.Add(r.mapped);
    values.Add("映射 "+(char)('A'+maps.IndexOf(r.mapped))+"   "+r.rtt+" ms");
   }
   rows.Add(Labels[i]+"    "+(hits.Count==0?"DNS 未解析":String.Join("     /     ",values)));
  }
  rows.Add("");rows.Add("相同字母表示出口 IP 和端口相同。耗时是到检测服务器的往返。");
  rows.Add("仅检测当前网络的映射，未测入站过滤。VPN 和组网可能改变结果。");
  rows.Add("两端可各自运行。最终请在同桌实连后确认浮窗显示「P2P 直连」。");
  return String.Join(Environment.NewLine,rows);
 }
 static string Run(){
  try{
   var tasks=Hosts.Select(name=>Task.Run(()=>{try{return Dns.GetHostAddresses(name).FirstOrDefault(a=>a.AddressFamily==AddressFamily.InterNetwork);}catch{return null;}})).ToArray();
   Task.WaitAll(tasks,2700);
   var rows=new List<Probe>();
   using(var u=new UdpClient(0,AddressFamily.InterNetwork)){
    u.Client.ReceiveTimeout=120;
    var timer=Stopwatch.StartNew();
    for(int round=0;round<2;round++){
     var group=new List<Probe>();
     for(int i=0;i<3;i++){
      if(tasks[i].Status!=TaskStatus.RanToCompletion||tasks[i].Result==null)continue;
      var r=new Probe{index=i,round=round,remote=new IPEndPoint(tasks[i].Result,Ports[i]),query=Request(),when=timer.ElapsedMilliseconds};
      rows.Add(r);group.Add(r);
      try{u.Send(r.query,20,r.remote);}catch(SocketException){}
     }
     long end=timer.ElapsedMilliseconds+1950;
     while(timer.ElapsedMilliseconds<end&&group.Any(r=>r.mapped==null)){
      try{
       var from=new IPEndPoint(IPAddress.Any,0);var data=u.Receive(ref from);
       foreach(var r in rows)if(r.mapped==null&&r.remote.Equals(from)){
        var ep=Parse(data,r.query);if(ep==null)continue;
        r.mapped=ep;r.rtt=timer.ElapsedMilliseconds-r.when;break;
       }
      }catch(SocketException){}
     }
    }
   }
   return Result(rows);
  }catch{return "无法完成检测。请检查当前网卡和 UDP 访问权限。";}
 }
 static bool Test(){
  var q=Request();var b=new byte[32];q.CopyTo(b,0);b[0]=1;b[3]=12;b[21]=32;b[23]=8;b[25]=1;b[26]=0x31;b[27]=0x10;
  byte[] ip={192,0,2,7};for(int i=0;i<4;i++)b[28+i]=(byte)(ip[i]^Cookie[i]);
  var ep=Parse(b,q);if(ep==null||ep.Port!=4098||!ep.Address.Equals(new IPAddress(ip)))return false;
  b[10]^=1;if(Parse(b,q)!=null)return false;
  var a=new Probe{index=0,remote=new IPEndPoint(IPAddress.Loopback,1),mapped=ep};
  var c=new Probe{index=1,remote=new IPEndPoint(IPAddress.Parse("192.0.2.1"),1),mapped=ep};
  var list=new List<Probe>{a,c};
  if(!Result(list).Contains("映射一致"))return false;
  c.mapped=new IPEndPoint(ep.Address,4099);
  return Result(list).Contains("对称型")&&!Result(list).Contains("192.0.2.")&&Result(new List<Probe>{a}).Contains("样本不足");
 }
 [STAThread] static int Main(string[] args){
  if(args.Contains("--self-test"))return Test()?0:1;
  if(args.Contains("--check")){Console.WriteLine(Run());return 0;}
  Application.EnableVisualStyles();
  var bg=Color.FromArgb(18,24,27);var fg=Color.FromArgb(161,242,208);
  var f=new Form{Text="同桌  /  P2P 网络诊断",BackColor=bg,ForeColor=Color.White,Font=new Font("Microsoft YaHei UI",10),StartPosition=FormStartPosition.CenterScreen,ClientSize=new Size(645,470),AutoScaleMode=AutoScaleMode.Dpi};
  f.MinimumSize=new Size(490,370);
  var layout=new TableLayoutPanel{Dock=DockStyle.Fill,ColumnCount=1,RowCount=4,Padding=new Padding(22,18,22,18)};
  layout.ColumnStyles.Add(new ColumnStyle(SizeType.Percent,100));
  layout.RowStyles.Add(new RowStyle(SizeType.AutoSize));layout.RowStyles.Add(new RowStyle(SizeType.AutoSize));
  layout.RowStyles.Add(new RowStyle(SizeType.Percent,100));layout.RowStyles.Add(new RowStyle(SizeType.AutoSize));
  var title=new Label{Text="P2P 直连条件",AutoSize=true,Font=new Font(f.Font.FontFamily,17,FontStyle.Bold),ForeColor=fg};
  var note=new Label{Text="用同一个 UDP 端口向三个 STUN 服务各查询两次，无需开房。",AutoSize=true,Padding=new Padding(0,5,0,13)};
  var result=new TextBox{ReadOnly=true,Multiline=true,ScrollBars=ScrollBars.Vertical,Dock=DockStyle.Fill,BackColor=Color.FromArgb(28,39,42),ForeColor=Color.White,BorderStyle=BorderStyle.None,Font=new Font(f.Font.FontFamily,10.5f),Text="先切换到准备一起游戏的网络，再点击开始检测。\r\n\r\n不修改网卡和防火墙。结果不显示 IP 或端口。"};
  var buttons=new FlowLayoutPanel{Dock=DockStyle.Fill,AutoSize=true,Padding=new Padding(0,12,0,0)};
  var start=new Button{Text="开始检测",Width=142,Height=42,FlatStyle=FlatStyle.Flat,BackColor=fg,ForeColor=bg};
  var copy=new Button{Text="复制结果",Width=125,Height=42,FlatStyle=FlatStyle.Flat,ForeColor=fg,Enabled=false};
  buttons.Controls.Add(start);buttons.Controls.Add(copy);
  layout.Controls.Add(title,0,0);layout.Controls.Add(note,0,1);layout.Controls.Add(result,0,2);layout.Controls.Add(buttons,0,3);f.Controls.Add(layout);
  start.Click+=async delegate{
   start.Enabled=copy.Enabled=false;copy.Text="复制结果";result.Text="正在检测当前网络，约需 2 到 7 秒…";
   var text=await Task.Run((Func<string>)Run);
   if(f.IsDisposed)return;
   result.Text=DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss")+"   ·   IPv4 / UDP\r\n\r\n"+text;
   start.Text="重新检测";start.Enabled=copy.Enabled=true;
  };
  copy.Click+=delegate{try{Clipboard.SetText(result.Text);copy.Text="已复制";}catch{copy.Text="请重试";}};
  Application.Run(f);return 0;
 }
}
