using System;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Windows.Forms;
using System.Security.Cryptography;
using System.Text;

partial class ExileDesk {
    static string TimeText(long ms) { return TimeSpan.FromMilliseconds(ms).ToString(@"hh\:mm\:ss\.ff"); }
    static string ProfileKey(string value) {
        using(var hash=SHA256.Create()) return BitConverter.ToString(hash.ComputeHash(Encoding.UTF8.GetBytes(value))).Replace("-","");
    }
    void Practice() {
        var p=Page("Практика");
        var build=new ComboBox { Width=420 };
        build.Items.AddRange(new[]{"Лучник · снаряды","Заклинатель · дальний бой","Воин · ближний бой"});
        foreach(var b in Read("practice-builds.txt").Split('\n').Where(b=>b.Trim().Length>0))
            if(!build.Items.Contains(b.Trim()))build.Items.Add(b.Trim());
        build.SelectedIndex=0;
        var mode=new ComboBox {Width=420,DropDownStyle=ComboBoxStyle.DropDownList};
        mode.Items.AddRange(new[]{"Маршрут зоны","Городской сплит","Тренировка босса"});mode.SelectedIndex=0;
        string[][] defaults={
            new[]{"Вход · выбери ориентир и направление","Развилка · отметь характерный ориентир","Выход · запомни место потери времени"},
            new[]{"Портал · заранее перечисли покупки","Торговец · купи только запланированное","Выход · проверь камни и вернись на маршрут"},
            new[]{"Подготовка · проверь флаконы и умения","Первая фаза · назови сигнал опасной атаки","Победа · отметь упущенное окно для урона"}};
        var tips=new[]{"Во время движения готовь следующую линию выстрела.","Запланируй безопасное окно для длинного каста.","После уклонения проверь, когда безопасно вернуться в ближний бой."};
        var route=new TextBox {Width=435,Height=72,Multiline=true,ScrollBars=ScrollBars.Vertical};
        var status=new Label {AutoSize=true,MaximumSize=new System.Drawing.Size(435,0)};
        var clock=new Label {AutoSize=true};
        clock.Font=new System.Drawing.Font("Consolas",16,System.Drawing.FontStyle.Bold);clock.ForeColor=Mint;
        clock.TextChanged+=(s,e)=>miniClock.Text=clock.Text.Length==0?"—":clock.Text;
        status.TextChanged+=(s,e)=>miniStep.Text=status.Text;
        var history=new ListBox {Width=435,Height=92};
        p.Controls.Add(new Label {Text="Билд · выбери или введи свой",AutoSize=true});p.Controls.Add(build);p.Controls.Add(mode);
        p.Controls.Add(new Label {Text="Этап или Зона | подсказка · ручной сплит Ctrl+Shift+F9",AutoSize=true});p.Controls.Add(route);
        long carried=0; var watch=new Stopwatch();string[] steps=null;long[] times=null,best=null;int pos=0;string key="";
        Action checkpoint=()=>{
            if(steps==null){Save("practice.resume","");return;}
            var data=new System.Xml.Linq.XElement("run",
                new System.Xml.Linq.XAttribute("build",build.Text),
                new System.Xml.Linq.XAttribute("mode",mode.SelectedIndex),
                new System.Xml.Linq.XAttribute("elapsed",carried+watch.ElapsedMilliseconds),
                new System.Xml.Linq.XAttribute("pos",pos),
                steps.Select((step,i)=>new System.Xml.Linq.XElement("step",new System.Xml.Linq.XAttribute("time",times[i]),step)));
            Save("practice.resume",data.ToString());
        };
        Func<string> preset=()=>"practice-"+ProfileKey(build.Text.Trim()+"\n"+mode.SelectedIndex);
        Action load=()=>{string saved=Read(preset()+".txt"); route.Lines=saved.Length>0?saved.Split('\n'):defaults[mode.SelectedIndex];status.Text=build.SelectedIndex>=0 && build.SelectedIndex<3?tips[build.SelectedIndex]:"Впиши подсказки своего билда рядом с названиями сплитов.";history.Items.Clear();clock.Text="";};
        build.SelectedIndexChanged+=(s,e)=>load();build.Leave+=(s,e)=>{if(!build.Items.Contains(build.Text.Trim())){var saved=Read(preset()+".txt");if(saved.Length>0)route.Lines=saved.Split('\n');}};mode.SelectedIndexChanged+=(s,e)=>load();
        var buttons=new FlowLayoutPanel {AutoSize=true};p.Controls.Add(buttons);p.Controls.Add(status);p.Controls.Add(clock);p.Controls.Add(history);
        Action<bool> editing=enabled=>{build.Enabled=mode.Enabled=enabled;route.ReadOnly=!enabled;};
        ActionButton(buttons,"Старт",()=>{
            if(steps!=null)return;
            var lines=route.Lines.Select(x=>x.Trim()).Where(x=>x.Length>0).ToArray();
            if(lines.Length==0||build.Text.Trim().Length==0){status.Text="Введи билд и хотя бы один этап.";return;}
            Save(preset()+".txt",String.Join("\n",lines));
            if(!build.Items.Contains(build.Text.Trim())){build.Items.Add(build.Text.Trim());Save("practice-builds.txt",String.Join("\n",build.Items.Cast<string>().Skip(3)));}
            key=preset()+ProfileKey(String.Join("\n",lines))+".pb";
            string record=Read(key);long n;
            best=record.Split(',').All(x=>long.TryParse(x,out n))?record.Split(',').Select(long.Parse).ToArray():null;
            if(best!=null && best.Length!=lines.Length)best=null;
            steps=lines;times=new long[steps.Length];pos=0;editing(false);history.Items.Clear();
            carried=0;status.Text=steps[0];clock.Text="00:00:00.00";watch.Restart();checkpoint();
        });
        manualSplit=()=>{
            if(steps==null||!watch.IsRunning)return;
            times[pos]=carried+watch.ElapsedMilliseconds;
            long diff=best==null?0:times[pos]-best[pos];
            history.Items.Add(steps[pos]+"  "+TimeText(times[pos])+(best==null?"":(diff<0?"  −":"  +")+TimeText(Math.Abs(diff))));
            if(++pos<steps.Length){status.Text=steps[pos];checkpoint();return;}
            watch.Stop();clock.Text=TimeText(times.Last());bool pb=best==null||times.Last()<best.Last();
            if(pb)Save(key,String.Join(",",times)); File.AppendAllText(Path.Combine(Folder,key+".history"),DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss")+"   "+String.Join("  /  ",times.Select(TimeText))+Environment.NewLine);
            status.Text=pb?"Финиш · личный рекорд":"Финиш · рекорд "+TimeText(best.Last());
            steps=null;editing(true);checkpoint();
        };
        ActionButton(buttons,"Сплит",manualSplit);
        zoneEntered=z=>{if(steps!=null && watch.IsRunning && MatchesZone(steps[pos],z))manualSplit();};
        ActionButton(p,"История этого маршрута",()=>{
            string historyKey=preset()+ProfileKey(String.Join("\n",route.Lines.Select(x=>x.Trim()).Where(x=>x.Length>0)))+".pb.history";
            var rows=Read(historyKey).Split(new[]{Environment.NewLine},StringSplitOptions.RemoveEmptyEntries);
            MessageBox.Show(this,rows.Length==0?"Нет завершённых попыток":String.Join(Environment.NewLine,rows.Reverse().Take(20)),"Последние попытки · накопительные сплиты");
        });
        ActionButton(buttons,"Пауза / далее",()=>{if(steps==null)return;if(watch.IsRunning){watch.Stop();status.Text="Пауза · "+steps[pos];}else{watch.Start();status.Text=steps[pos];}checkpoint();});
        ActionButton(buttons,"Сброс",()=>{steps=null;watch.Reset();editing(true);load();checkpoint();});
        var pulse=new Timer {Interval=40};pulse.Tick+=(s,e)=>{if(watch.IsRunning)clock.Text=TimeText(carried+watch.ElapsedMilliseconds);};pulse.Start();FormClosed+=(s,e)=>pulse.Dispose();load();
        var autosave=new Timer {Interval=15000};
        autosave.Tick+=(s,e)=>{if(watch.IsRunning)checkpoint();};autosave.Start();
        FormClosed+=(s,e)=>autosave.Dispose();FormClosing+=(s,e)=>checkpoint();
        var session=Read("practice.resume");
        if(session.Length>0){
            try {
                var data=System.Xml.Linq.XElement.Parse(session);
                var savedSteps=data.Elements("step").Select(x=>x.Value).ToArray();
                var completed=(int)data.Attribute("pos");
                if(completed<0 || completed>=savedSteps.Length)return;
                build.Text=(string)data.Attribute("build");mode.SelectedIndex=(int)data.Attribute("mode");
                route.Lines=savedSteps;steps=savedSteps;pos=completed;
                times=data.Elements("step").Select(x=>(long)x.Attribute("time")).ToArray();
                carried=(long)data.Attribute("elapsed");
                key=preset()+ProfileKey(String.Join("\n",steps))+".pb";
                var record=Read(key);if(record.Length>0)best=record.Split(',').Select(long.Parse).ToArray();
                for(int i=0;i<pos;i++)history.Items.Add(steps[i]+"  "+TimeText(times[i]));
                clock.Text=TimeText(carried);status.Text="Восстановлено · пауза · "+steps[pos];editing(false);
            }catch(Exception){steps=null;editing(true);status.Text="Не удалось восстановить попытку";}
        }
    }
}
