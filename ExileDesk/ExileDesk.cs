using System;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Windows.Forms;
using System.Runtime.InteropServices;

partial class ExileDesk : Form {
    static readonly string Folder = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"ExileDesk");
    readonly Label result = new Label {AutoSize=true};
    readonly Label zone = new Label {AutoSize=true, Text="Зона пока не определена"};
    readonly Timer timer = new Timer {Interval=1200};
    Action<string> zoneEntered; Action manualSplit; bool baseline=true; string log;
    long offset;
    string partial="";
    [DllImport("user32.dll")] static extern bool RegisterHotKey(IntPtr hwnd,int id,uint mods,uint key);
    [DllImport("user32.dll")] static extern bool UnregisterHotKey(IntPtr hwnd,int id);
    static string Read(string key) {var path=Path.Combine(Folder,key); return File.Exists(path)?File.ReadAllText(path):"";}
    static void Save(string key,string value) {
        var path=Path.Combine(Folder,key); var tmp=path+".tmp";
        File.WriteAllText(tmp,value);
        if(File.Exists(path)) File.Replace(tmp,path,null); else File.Move(tmp,path);
    }
    FlowLayoutPanel Page(string title) {
        var panel=new FlowLayoutPanel {Name=title, Dock=DockStyle.Fill,FlowDirection=FlowDirection.TopDown,WrapContents=false,AutoScroll=true,Padding=new Padding(18,12,12,16)};
        panel.Visible=false;
        workspace.Controls.Add(panel);
        var link=ShellButton(title);
        link.Width=132; link.Height=36; link.TextAlign=ContentAlignment.MiddleLeft;
        link.Click+=(s,e)=>OpenPage(title);
        navigation.Controls.Add(link);
        return panel;
    }
    NumericUpDown Number(Control parent,string label,decimal initial) {
        parent.Controls.Add(new Label {Text=label,AutoSize=true});
        var n=new NumericUpDown {Maximum=100000000,DecimalPlaces=3,Width=170,Value=initial};
        parent.Controls.Add(n); return n;
    }
    void ActionButton(Control panel,string name,Action action) {
        var b=ShellButton(name); b.AutoSize=true; b.Click+=(s,e)=>action();panel.Controls.Add(b);
    }
    static decimal Net(decimal buy,decimal sell,decimal amount,decimal costs) {return (sell-buy)*amount-costs;}
    void Flip() {
        var p=Page("Флипы");
        var buy=Number(p,"Покупка за единицу",0); var sell=Number(p,"Продажа в той же валюте",0);
        var qty=Number(p,"Количество",1);var costs=Number(p,"Дополнительные расходы на всю сделку",0);
        var drop=Number(p,"Стресс-сценарий: падение цены продажи, %",5);drop.Maximum=100;
        Action update=()=>{
            if(buy.Value<=0 || sell.Value<=0 || qty.Value<=0){result.Text="Введите котировки и количество.";return;}
            decimal net=Net(buy.Value,sell.Value,qty.Value,costs.Value);
            decimal stress=Net(buy.Value,sell.Value*(1-drop.Value/100),qty.Value,costs.Value);
            result.Text=String.Format("Прибыль: {0:N2}  ·  Доходность: {1:P2}\nБезубыточная цена: {2:N3}\nПри снижении цены: {3:N2}\n{4}",net,net/(buy.Value*qty.Value+costs.Value),buy.Value+costs.Value/qty.Value,stress,stress<0?"В стресс-сценарии сделка убыточна.":"Стресс-сценарий покрывает расходы.");
        };
        foreach(var n in new[]{buy,sell,qty,costs,drop}) n.ValueChanged+=(s,e)=>update();
        p.Controls.Add(result);update(); FlipJournal(p,buy,sell,qty,costs,drop);
    }
    static string ZoneFrom(string line) {
        foreach(var marker in new[]{"You have entered ","Вы вошли в область "}) {
            int i=line.IndexOf(marker,StringComparison.Ordinal);
            if(i>=0)return line.Substring(i+marker.Length).Trim().TrimEnd('.');
        }
        return "";
    }
    void Poll() {
        if(String.IsNullOrEmpty(log))return;
        try {
            using(var f=new FileStream(log,FileMode.Open,FileAccess.Read,FileShare.ReadWrite|FileShare.Delete)) {
                if(offset>f.Length){offset=0;partial="";}
                if(f.Length-offset>262144){offset=f.Length-262144;partial="";}
                f.Position=offset;
                using(var rd=new StreamReader(f)) {
                    string block=partial+rd.ReadToEnd();offset=f.Position;
                    var lines=block.Split('\n');partial=lines.Last();
                    foreach(var line in lines.Take(lines.Length-1)){var z=ZoneFrom(line);if(z.Length>0){zone.Text=z;if(!baseline && zoneEntered!=null)zoneEntered(z);}}
                }
            }
        baseline=false;} catch(IOException){zone.Text="Журнал временно недоступен";}catch(UnauthorizedAccessException){zone.Text="Нет доступа к журналу";}
    }
    ExileDesk() {
        Directory.CreateDirectory(Folder);Text="Exile Desk";
        InitShell(); TopMost=true;
        var campaign=Page("Кампания"); campaign.Controls.Add(zone);log=Read("log.txt");
        ActionButton(campaign,"Выбрать Client.txt",()=>{using(var d=new OpenFileDialog {Filter="Client.txt|Client.txt|Журналы|*.txt"})if(d.ShowDialog()==DialogResult.OK){log=d.FileName;Save("log.txt",log);offset=0;partial="";baseline=true;Poll();}});
        campaign.Controls.Add(new Label {Text="Личный маршрут и отметки",AutoSize=true});
        Editor(campaign,"route.txt"); Practice(); Flip();
        var craft=Page("Крафт"); craft.Controls.Add(new Label {Text="Личный гайд · ссылка, база, материалы и шаги",AutoSize=true});Editor(craft,"craft.txt"); GuideLibrary();
        RegexLibrary(); FinishShell();
        timer.Tick+=(s,e)=>Poll();timer.Start();Poll();
        Shown+=(s,e)=>{ Text+=RegisterHotKey(Handle,1,6,0x79)?" · Ctrl+Shift+F10":" · хоткей занят";};
        Shown+=(s,e)=>{if(!RegisterHotKey(Handle,2,0x4006,0x78))Text+=" · хоткей сплита занят";}; FormClosed+=(s,e)=>{UnregisterHotKey(Handle,1);UnregisterHotKey(Handle,2);};
    }
    void Editor(Control p,string file) {
        var t=new TextBox {Multiline=true,AcceptsReturn=true,ScrollBars=ScrollBars.Vertical,Width=440,Height=230,Text=Read(file)};
        p.Controls.Add(t); ActionButton(p,"Сохранить",()=>{Save(file,t.Text); MessageBox.Show(this,"Сохранено");});
    }
    protected override void WndProc(ref Message m) {if(m.Msg==0x312 && m.WParam.ToInt32()==1){if(Visible)Hide();else {Show();Activate();}}if(m.Msg==0x312 && m.WParam.ToInt32()==2 && manualSplit!=null)manualSplit();base.WndProc(ref m);}
    [STAThread] static int Main(string[] args) {
        if(args.Contains("--test"))return Net(8,10,5,1)==9 && ZoneFrom("INFO You have entered Clearfell.")=="Clearfell"?0:1;
        Application.EnableVisualStyles(); Application.Run(new ExileDesk());return 0;
    }
}
