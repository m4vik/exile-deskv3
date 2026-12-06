using System;
using System.IO;
using System.Linq;
using System.Windows.Forms;
using System.Xml.Linq;
partial class ExileDesk {
    static bool MatchesZone(string step,string zoneName){
        int separator=step.IndexOf('|');
        return separator>0 && String.Equals(step.Substring(0,separator).Trim(),zoneName.Trim(),StringComparison.OrdinalIgnoreCase);
    }
    void FlipJournal(Control p,NumericUpDown buy,NumericUpDown sell,NumericUpDown qty,NumericUpDown costs,NumericUpDown drop){
        var pair=new TextBox {Width=420};
        p.Controls.Add(new Label {AutoSize=true,Text="Пара, лига и валюта расчёта"});p.Controls.Add(pair);
        var depth=Number(p,"Объём доступного спроса по цене продажи",0);
        var risk=new Label {AutoSize=true,MaximumSize=new System.Drawing.Size(420,0)};
        p.Controls.Add(risk);
        Action refreshRisk=()=>risk.Text=RiskSummary(buy.Value,sell.Value,qty.Value,costs.Value,depth.Value);
        foreach(var input in new[]{buy,sell,qty,costs,depth}) input.ValueChanged+=(s,e)=>refreshRisk();
        refreshRisk();
        var list=new ListBox {Width=445,Height=115,HorizontalScrollbar=true};p.Controls.Add(list);
        var path=Path.Combine(Folder,"flips.log");
        if(File.Exists(path))list.Items.AddRange(File.ReadLines(path).Reverse().Take(100).ToArray());
        ActionButton(p,"Записать расчёт",()=>{
            if(pair.Text.Trim().Length==0 || buy.Value<=0 || sell.Value<=0 || qty.Value<=0){MessageBox.Show(this,"Укажи пару, обе цены и количество.");return;}
            var stress=Net(buy.Value,sell.Value*(1-drop.Value/100),qty.Value,costs.Value);
            string row=String.Format("{0:g} · {1} · {2} × {3} → {4} · расходы {5} · итог {6:N2} · стресс {7}%: {8:N2} · {9}",DateTime.Now,pair.Text.Trim(),qty.Value,buy.Value,sell.Value,costs.Value,Net(buy.Value,sell.Value,qty.Value,costs.Value),drop.Value,stress,depth.Value==0?"глубина неизвестна":depth.Value<qty.Value?"спрос ниже объёма позиции":"указанного спроса достаточно");
            File.AppendAllText(path,row+Environment.NewLine);list.Items.Insert(0,row);
        });
    }
    void GuideLibrary(){
        var p=Page("Рецепты");var list=new ComboBox {Width=425,DropDownStyle=ComboBoxStyle.DropDownList};
        var title=new TextBox {Width=425};var source=new TextBox {Width=425};var body=new TextBox {Multiline=true,Width=425,Height=130,ScrollBars=ScrollBars.Vertical};
        var label=new Label {AutoSize=true,MaximumSize=new System.Drawing.Size(420,0)};
        var dir=Path.Combine(Folder,"guides");Directory.CreateDirectory(dir);
        foreach(var file in Directory.GetFiles(dir,"*.xml"))list.Items.Add(Path.GetFileNameWithoutExtension(file));
        p.Controls.Add(list);
        foreach(var field in new[]{Tuple.Create("Название",title),Tuple.Create("Источник или YouTube с таймкодом",source),Tuple.Create("Материалы и действия · один шаг на строку",body)}){
            p.Controls.Add(new Label {AutoSize=true,Text=field.Item1});p.Controls.Add(field.Item2);
        }
        int step=0;string id=null;
        Action display=()=>{var lines=body.Lines.Where(x=>x.Trim().Length>0).ToArray();step=Math.Min(step,Math.Max(0,lines.Length-1));label.Text=lines.Length==0?"":String.Format("{0}/{1}   {2}",step+1,lines.Length,lines[step]);};
        body.TextChanged+=(s,e)=>display();
        Action save=()=>{
            if(title.Text.Trim().Length==0){MessageBox.Show(this,"Введи название");return;}
            id=ProfileKey(title.Text.Trim());
            var doc=new XElement("guide",new XElement("title",title.Text.Trim()),new XElement("source",source.Text),new XElement("steps",body.Text),new XElement("position",step));
            Save(Path.Combine("guides",id+".xml"),doc.ToString());
            if(!list.Items.Contains(id))list.Items.Add(id);list.SelectedItem=id;
        };
        list.FormattingEnabled=true;
        list.Format+=(s,e)=>{var doc=XElement.Load(Path.Combine(dir,(string)e.ListItem+".xml"));e.Value=(string)doc.Element("title");};
        list.SelectedIndexChanged+=(s,e)=>{if(list.SelectedItem==null)return;id=list.SelectedItem.ToString();var doc=XElement.Load(Path.Combine(dir,id+".xml"));title.Text=(string)doc.Element("title");source.Text=(string)doc.Element("source");body.Text=(string)doc.Element("steps");step=(int)doc.Element("position");display();};
        ActionButton(p,"Сохранить рецепт и позицию",save);
        ActionButton(p,"Назад",()=>{step=Math.Max(0,step-1);display();});
        ActionButton(p,"Следующий шаг",()=>{step++;display();});p.Controls.Add(label);
        var jump=Number(p,"Перейти к шагу",1);jump.DecimalPlaces=0;jump.Minimum=1;
        Action syncJump=()=>{jump.Maximum=Math.Max(1,body.Lines.Count(x=>x.Trim().Length>0));jump.Value=step+1;};
        body.TextChanged+=(s,e)=>syncJump();label.TextChanged+=(s,e)=>syncJump();
        ActionButton(p,"Перейти",()=>{step=(int)jump.Value-1;display();});syncJump();
        ActionButton(p,"Новый рецепт",()=>{list.SelectedIndex=-1;title.Clear();source.Clear();body.Clear();step=0;});
        ActionButton(p,"Импортировать гайд из JSON…",()=>{
            using(var file=new OpenFileDialog {Filter="Гайд JSON|*.json"}) {
                if(file.ShowDialog(this)!=DialogResult.OK)return;
                try {
                    var guide=LoadGuide(file.FileName);
                    if(File.Exists(Path.Combine(dir,ProfileKey(guide.title.Trim())+".xml"))){
                        MessageBox.Show(this,"Рецепт с таким названием уже есть. Измени название в JSON.");return;
                    }
                    var doc=new XElement("guide",new XElement("title",guide.title.Trim()),new XElement("source",guide.source??""),new XElement("steps",String.Join(Environment.NewLine,guide.steps)),new XElement("position",0));
                    var key=ProfileKey(guide.title.Trim());
                    Save(Path.Combine("guides",key+".xml"),doc.ToString());
                    list.Items.Add(key);list.SelectedItem=key;
                }catch(Exception ex){MessageBox.Show(this,"Не удалось импортировать гайд. "+ex.Message);}
            }
        });
        if(list.Items.Count>0)list.SelectedIndex=0;
    }
}
