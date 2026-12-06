using System;
using System.Drawing;
using System.Linq;
using System.Windows.Forms;

partial class ExileDesk {
    static readonly Color Ink=Color.FromArgb(26,30,36), Rail=Color.FromArgb(20,24,29),
        Field=Color.FromArgb(46,53,61), Paper=Color.FromArgb(228,233,232),
        Mint=Color.FromArgb(158,229,198);
    readonly Panel workspace=new Panel {Dock=DockStyle.Fill};
    readonly FlowLayoutPanel navigation=new FlowLayoutPanel {Dock=DockStyle.Left,Width=158,
        Padding=new Padding(10,14,6,6),FlowDirection=FlowDirection.TopDown,WrapContents=false,AutoScroll=true};
    readonly Panel desktop=new Panel {Dock=DockStyle.Fill};
    readonly FlowLayoutPanel mini=new FlowLayoutPanel {Dock=DockStyle.Fill,Padding=new Padding(12),
        FlowDirection=FlowDirection.TopDown,WrapContents=false,AutoScroll=true,Visible=false};
    readonly Label heading=new Label {Dock=DockStyle.Fill,TextAlign=ContentAlignment.MiddleLeft,Padding=new Padding(20,0,0,0)};
    readonly Label miniClock=new Label {AutoSize=true,Text="—"};
    readonly Label miniStep=new Label {AutoSize=true,MaximumSize=new Size(320,0)};
    Size expanded;
    bool compact;

    Button ShellButton(string text) {
        var button=new Button {Text=text,FlatStyle=FlatStyle.Flat,BackColor=Field,ForeColor=Paper,
            Padding=new Padding(7,2,7,2),Cursor=Cursors.Hand,UseVisualStyleBackColor=false};
        button.FlatAppearance.BorderSize=0;
        button.FlatAppearance.MouseOverBackColor=Color.FromArgb(63,74,82);
        return button;
    }
    void OpenPage(string name) {
        foreach(Control page in workspace.Controls)page.Visible=page.Name==name;
        foreach(var button in navigation.Controls.OfType<Button>()){
            bool active=button.Text==name;
            button.ForeColor=active?Mint:Paper;
            button.BackColor=active?Field:Rail;
        }
        heading.Text=name;
    }
    void SetCompact(bool enable) {
        if(enable==compact)return;
        if(enable){if(WindowState!=FormWindowState.Normal)WindowState=FormWindowState.Normal; expanded=Size;}
        compact=enable; MaximizeBox=!enable;
        MinimumSize=enable?new Size(320,210):new Size(690,435);
        Size=enable?new Size(380,250):expanded;
        desktop.Visible=!enable; mini.Visible=enable;
        var area=Screen.FromControl(this).WorkingArea;
        Location=new Point(Math.Max(area.Left,Math.Min(Left,area.Right-Width)),Math.Max(area.Top,Math.Min(Top,area.Bottom-Height)));
    }
    void InitShell() {
        Font=new Font("Segoe UI",10); Size=new Size(734,636);MinimumSize=new Size(690,435);
        BackColor=Ink; ForeColor=Paper; desktop.BackColor=Ink; navigation.BackColor=Rail;
        var brand=new Label {Text="Exile Desk",ForeColor=Mint,AutoSize=true,Margin=new Padding(8,4,0,23),
            Font=new Font(Font.FontFamily,15,FontStyle.Bold)};
        navigation.Controls.Add(brand);
        var header=new Panel {Dock=DockStyle.Top,Height=62,Padding=new Padding(0,10,14,10)};
        heading.Font=new Font(Font.FontFamily,16,FontStyle.Bold);
        var collapse=ShellButton("Мини-оверлей");collapse.Dock=DockStyle.Right;collapse.Width=126;
        collapse.Click+=(s,e)=>SetCompact(true);
        header.Controls.Add(heading);header.Controls.Add(collapse);
        desktop.Controls.Add(workspace);desktop.Controls.Add(header);desktop.Controls.Add(navigation);
        Controls.Add(desktop);Controls.Add(mini);
        miniClock.Font=new Font("Consolas",18,FontStyle.Bold);miniClock.ForeColor=Mint;
        mini.Controls.Add(zoneMirror);zone.TextChanged+=(s,e)=>zoneMirror.Text=zone.Text;
        mini.Controls.Add(miniClock); mini.Controls.Add(miniStep);
        var actions=new FlowLayoutPanel {AutoSize=true,WrapContents=false};
        mini.Controls.Add(actions);
        ActionButton(actions,"Сплит",()=>manualSplit());
        ActionButton(actions,"Поиск",()=>{SetCompact(false);OpenPage("Поиск");});
        ActionButton(actions,"Развернуть",()=>SetCompact(false));
    }
    readonly Label zoneMirror=new Label {AutoSize=true,MaximumSize=new Size(320,0),Text="Зона пока не определена"};
    void StyleInputs(Control parent) {
        foreach(Control c in parent.Controls) {
            if(c is TextBox || c is ListBox || c is ComboBox || c is NumericUpDown) {
                c.BackColor=Field;c.ForeColor=Paper;
                c.Margin=new Padding(3,3,3,9);
                var combo=c as ComboBox;if(combo!=null)combo.FlatStyle=FlatStyle.Flat;
            }else if(!(c is Button)) StyleInputs(c);
        }
    }
    void FinishShell() {
        StyleInputs(workspace);
        var last=Read("section.txt");
        OpenPage(workspace.Controls.ContainsKey(last)?last:"Практика");
        FormClosing+=(s,e)=>Save("section.txt",heading.Text);
    }
}
