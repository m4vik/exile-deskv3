using System;
using System.Linq;
using System.Xml.Linq;
using System.Windows.Forms;
using System.Runtime.InteropServices;

partial class ExileDesk {
    readonly ComboBox miniPreset=new ComboBox {Width=210,DropDownStyle=ComboBoxStyle.DropDownList};
    void RegexLibrary() {
        var page=Page("Поиск");
        var presets=new ComboBox {Width=425,DropDownStyle=ComboBoxStyle.DropDownList};
        var name=new TextBox {Width=425};
        var query=new TextBox {Width=425};
        var feedback=new Label {AutoSize=true,MaximumSize=new System.Drawing.Size(420,0)};
        var stored=Read("search-presets.xml");
        var library=stored.Length>0?XElement.Parse(stored):new XElement("presets",
            new XElement("preset",new XAttribute("name","Жизнь · EN"),"maximum life"),
            new XElement("preset",new XAttribute("name","Скорость движения · EN"),"movement speed"));
        Func<string,XElement> find=key=>library.Elements("preset").FirstOrDefault(x=>
            String.Equals((string)x.Attribute("name"),key,StringComparison.OrdinalIgnoreCase));
        Action<string> refresh=selected=>{
            var names=library.Elements("preset").Select(x=>(string)x.Attribute("name")).ToArray();
            foreach(var combo in new[]{presets,miniPreset}){
                combo.Items.Clear();combo.Items.AddRange(names);combo.SelectedItem=selected;
                if(combo.SelectedIndex<0 && names.Length>0)combo.SelectedIndex=0;
            }
        };
        presets.SelectedIndexChanged+=(s,e)=>{
            var item=find((string)presets.SelectedItem);if(item==null)return;
            name.Text=(string)item.Attribute("name");query.Text=item.Value;
            miniPreset.SelectedItem=presets.SelectedItem;feedback.Text="";
        };
        Action<string> copy=value=>{
            if(String.IsNullOrWhiteSpace(value))return;
            try {Clipboard.SetText(value);feedback.Text="Скопировано";}catch(ExternalException){MessageBox.Show(this,"Буфер обмена занят. Попробуй ещё раз.");}
        };
        page.Controls.Add(new Label {Text="Сохранённые поиски",AutoSize=true});page.Controls.Add(presets);
        page.Controls.Add(new Label {Text="Название",AutoSize=true});page.Controls.Add(name);
        page.Controls.Add(new Label {Text="Строка для игрового поиска",AutoSize=true});page.Controls.Add(query);
        ActionButton(page,"Скопировать строку",()=>copy(query.Text));
        ActionButton(page,"Сохранить под этим названием",()=>{
            string key=name.Text.Trim(),value=query.Text.Trim();
            if(key.Length==0 || value.Length==0){feedback.Text="Введи название и строку.";return;}
            var item=find(key);
            if(item==null){item=new XElement("preset",new XAttribute("name",key));library.Add(item);}
            item.Value=value; Save("search-presets.xml",library.ToString());
            refresh((string)item.Attribute("name"));feedback.Text="Сохранено";
        });
        page.Controls.Add(feedback);
        var row=new FlowLayoutPanel {AutoSize=true,WrapContents=false};
        row.Controls.Add(miniPreset);ActionButton(row,"Копировать",()=>{
            var selected=find((string)miniPreset.SelectedItem);if(selected!=null)copy(selected.Value);
        });
        mini.Controls.Add(row);StyleInputs(row);
        refresh(null);
    }
}
