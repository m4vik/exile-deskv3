#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod legacy;
use std::{fs,io::{Read,Seek,SeekFrom},path::PathBuf,sync::Mutex,time::{Duration,Instant}};
use rusqlite::{params,Connection,OptionalExtension};
use serde::{Deserialize,Serialize};
use tauri::{Emitter,Manager,State};
mod bands;
mod screen_capture;
mod hotkeys;
mod item_clipboard;

mod market_process;
mod market_ocr;
mod overlay;
mod regex_shortcuts;
mod reward_ocr;
mod map_mods_ocr;
mod market_grid;
mod market_grid_read;
mod vaal_street;
mod reprice;
mod zones;
#[cfg(windows)]
mod widescreen;

#[derive(Default,Clone,Serialize,Deserialize)]
struct Step { name:String,zone:String,hint:String, #[serde(default,rename="pobActions",skip_serializing_if="Option::is_none")] pob_actions:Option<serde_json::Value> }
#[derive(Default,Clone,Serialize,Deserialize)]
#[serde(rename_all="camelCase")]
struct Run {
 build:String,steps:Vec<Step>,times:Vec<u64>,elapsed:u64,running:bool,finished:bool,
 #[serde(default)] location_times:Vec<LocationTime>,
 #[serde(default,skip_serializing_if="Option::is_none")] location_entry:Option<LocationEntry>,
}
#[derive(Clone,Serialize,Deserialize)]
struct LocationTime { zone:String,duration:u64 }
#[derive(Clone,Serialize,Deserialize)]
#[serde(rename_all="camelCase")]
struct LocationEntry { zone:String,started_at:u64 }
impl Run {
 fn enter_location(&mut self, zone:&str, elapsed:u64) -> bool {
  let zone=zone.trim();
  if self.location_entry.as_ref().is_some_and(|entry|zones::matches(&entry.zone,zone)){
   return false;
  }
  let previous=self.location_entry.take();
  if let Some(entry)=&previous {
   let duration=elapsed.saturating_sub(entry.started_at);
   if duration>0 {
    if let Some(row)=self.location_times.iter_mut().find(|row|zones::matches(&row.zone,&entry.zone)){
     row.duration+=duration;
    }else{
     self.location_times.push(LocationTime{zone:entry.zone.clone(),duration});
    }
   }
  }
  self.location_entry=(!zone.is_empty()).then(||LocationEntry{zone:zone.to_owned(),started_at:elapsed});
  previous.is_some()||self.location_entry.is_some()
 }
}
#[cfg(test)]
#[test]
fn location_timing_survives_old_history_and_saves_repeated_visits_at_finish() {
 let old = r#"{"build":"route","steps":[],"times":[],"elapsed":0,"running":false,"finished":false}"#;
 let mut run: Run=serde_json::from_str(old).unwrap();
 run.running=true;
 run.steps.push(Step::default());
 assert!(run.enter_location("G1_2",0));
 assert!(!run.enter_location("Clearfell",1000));
 run.enter_location("The Grelwood",3000);
 run.enter_location("",4000);
 run.enter_location("Clearfell",4000);
 run.elapsed=6000;
 let db=Connection::open_in_memory().unwrap();
 db.execute_batch("CREATE TABLE kv(k TEXT PRIMARY KEY,v TEXT);CREATE TABLE history(id INTEGER PRIMARY KEY,data TEXT);").unwrap();
 let mut engine=Engine{db,run,since:None,log:String::new(),offset:0,pending:vec![],awaiting_entry:false,zone:String::new(),log_error:None,edit:false};
 engine.split().unwrap();
 let saved:String=engine.db.query_row("SELECT data FROM history",[],|row|row.get(0)).unwrap();
 let saved:Run=serde_json::from_str(&saved).unwrap();
 assert!(saved.finished && saved.location_entry.is_none());
 assert_eq!(saved.location_times.iter().map(|time|time.duration).collect::<Vec<_>>(),[5000,1000]);
}
struct Engine { db:Connection,run:Run,since:Option<Instant>,log:String,offset:u64,pending:Vec<u8>,awaiting_entry:bool,zone:String,log_error:Option<String>,edit:bool }
impl Engine {
 fn elapsed(&self)->u64{self.run.elapsed+self.since.map_or(0,|t|t.elapsed().as_millis() as u64)}
 fn snapshot(&self)->Run{let mut r=self.run.clone();r.elapsed=self.elapsed();r}
 fn save(&self)->Result<(),String>{put(&self.db,"run",&serde_json::to_string(&self.snapshot()).map_err(err)?)}
 fn split(&mut self)->Result<(),String>{
   let idx=self.run.times.len();
   self.split_to(idx)
 }
 fn split_to(&mut self,target_idx:usize)->Result<(),String>{
   if !self.run.running||target_idx<self.run.times.len()||target_idx>=self.run.steps.len(){return Ok(())}
   let mut next=self.snapshot();
   while next.times.len()<=target_idx{next.times.push(next.elapsed);}
   if next.times.len()>=next.steps.len(){
    next.enter_location("",next.elapsed);
    next.finished=true;next.running=false;
   }
   let data=serde_json::to_string(&next).map_err(err)?;let tx=self.db.transaction().map_err(err)?;
   if next.finished{tx.execute("INSERT INTO history(data) VALUES(?)",[&data]).map_err(err)?;}
   put(&tx,"run",&data)?;tx.commit().map_err(err)?;
   self.since=if next.running{Some(Instant::now())}else{None};self.run=next;Ok(())
 }
}
fn err(e:impl std::fmt::Display)->String{e.to_string()}
fn put(db:&Connection,key:&str,value:&str)->Result<(),String>{db.execute("INSERT OR REPLACE INTO kv(k,v) VALUES(?,?)",params![key,value]).map(|_|()).map_err(err)}
fn get(db:&Connection,key:&str)->Result<Option<String>,String>{db.query_row("SELECT v FROM kv WHERE k=?",[key],|r|r.get(0)).optional().map_err(err)}
type Shared=Mutex<Engine>;
#[tauri::command] fn data_get(state:State<Shared>,key:String)->Result<Option<String>,String>{get(&state.lock().map_err(err)?.db,&key)}
#[tauri::command] fn data_set(state:State<Shared>,key:String,value:String)->Result<(),String>{put(&state.lock().map_err(err)?.db,&key,&value)}
#[tauri::command] fn compare_set_craft_library(state:State<Shared>,expected:Option<String>,value:String)->Result<bool,String>{
 let mut e=state.lock().map_err(err)?;
 let tx=e.db.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate).map_err(err)?;
 const KEY:&str="craft-project-library-v1";
 if get(&tx,KEY)?!=expected{return Ok(false)}
 put(&tx,KEY,&value)?;
 tx.commit().map_err(err)?;
 Ok(true)
}
#[tauri::command] fn status(state:State<Shared>)->Result<serde_json::Value,String>{let e=state.lock().map_err(err)?;Ok(serde_json::json!({"run":e.snapshot(),"zone":e.zone,"log":e.log,"logError":e.log_error,"edit":e.edit}))}
#[tauri::command] fn history(state:State<Shared>)->Result<Vec<Run>,String>{let e=state.lock().map_err(err)?;let mut q=e.db.prepare("SELECT data FROM history ORDER BY id DESC").map_err(err)?;
 let rows=q.query_map([],|r|r.get::<_,String>(0)).map_err(err)?; rows.map(|r|serde_json::from_str(&r.map_err(err)?).map_err(err)).collect()}
#[tauri::command] fn action(app:tauri::AppHandle,state:State<Shared>,kind:String,build:Option<String>,steps:Option<Vec<Step>>)->Result<(),String>{
 let mut e=state.lock().map_err(err)?;
 match kind.as_str(){
 "start"=>{if !e.run.finished&&!e.run.steps.is_empty(){return Err("Finish or reset the current run first".into())}
 let steps=steps.unwrap_or_default();if steps.is_empty()||steps.iter().any(|s|s.name.trim().is_empty()){return Err("Add route steps".into())}
 e.align_log();
 e.run=Run{build:build.unwrap_or_default(),steps,running:true,..Default::default()};e.since=Some(Instant::now());
 let zone=e.zone.clone();e.run.enter_location(&zone,0);
 },
 "split"=>{e.split()?},
 "pause" if e.run.running=>{
  let elapsed=e.elapsed();e.run.enter_location("",elapsed);e.run.elapsed=elapsed;e.run.running=false;e.since=None;
 },
 "resume" if !e.run.running&&!e.run.finished&&!e.run.steps.is_empty()=>{
  let elapsed=e.run.elapsed;e.run.enter_location("",elapsed);e.align_log();
  let zone=e.zone.clone();e.run.enter_location(&zone,elapsed);e.run.running=true;e.since=Some(Instant::now());
 },
 "undo" if !e.run.finished=>{e.run.times.pop();},
 "reset"=>{e.run=Run::default();e.since=None}, _=>{} }
 e.save()?;drop(e);app.emit("changed",()).map_err(err)
}
fn find_default_client_log()->Option<String>{
 let candidates=[
  r"C:\Program Files (x86)\Grinding Gear Games\Path of Exile 2\logs\Client.txt",
  r"C:\Program Files (x86)\Steam\steamapps\common\Path of Exile 2\logs\Client.txt",
  r"D:\SteamLibrary\steamapps\common\Path of Exile 2\logs\Client.txt",
  r"E:\SteamLibrary\steamapps\common\Path of Exile 2\logs\Client.txt",
  r"F:\SteamLibrary\steamapps\common\Path of Exile 2\logs\Client.txt",
  r"D:\Games\Path of Exile 2\logs\Client.txt",
  r"C:\Program Files\Epic Games\PathOfExile2\logs\Client.txt",
 ];
 candidates.iter().find(|p|std::path::Path::new(p).is_file()).map(|p|(*p).to_string())
}
#[tauri::command] fn detect_client_log(app:tauri::AppHandle,state:State<Shared>)->Result<String,String>{
 let found=find_default_client_log().ok_or("Client.txt was not found in the standard PoE 2 folders. Set the path in Settings.")?;
 let mut e=state.lock().map_err(err)?;
 let (offset,zone,awaiting)=log_tail(std::path::Path::new(&found)).map_err(err)?;
 put(&e.db,"log",&found)?;e.log=found.clone();e.offset=offset;e.awaiting_entry=awaiting;e.observe_zone(&zone)?;e.log_error=None;e.pending.clear();
 drop(e);app.emit("changed",()).map_err(err)?;
 Ok(found)
}
#[tauri::command] fn set_log(app:tauri::AppHandle,state:State<Shared>,path:String)->Result<(),String>{let mut e=state.lock().map_err(err)?;
 let p=PathBuf::from(&path);if !p.file_name().is_some_and(|n|n.eq_ignore_ascii_case("Client.txt")){return Err("Pick the Client.txt file".into())}
 let (offset,zone,awaiting)=log_tail(&p).map_err(err)?;
 put(&e.db,"log",&path)?;e.log=path;e.offset=offset;e.awaiting_entry=awaiting;e.observe_zone(&zone)?;e.log_error=None;e.pending.clear();
 drop(e);app.emit("changed",()).map_err(err)}
fn log_tail(path:&std::path::Path)->std::io::Result<(u64,String,bool)>{
 let mut f=fs::File::open(path)?;
 let end=f.metadata()?.len();
 let start=end.saturating_sub(65536);
 f.seek(SeekFrom::Start(start))?;
 let mut buffer=Vec::new();
 f.take(end-start).read_to_end(&mut buffer)?;
 let content=String::from_utf8_lossy(&buffer);
 let mut awaiting=false;
 let mut zone="";
 let complete=content.rsplit_once('\n').map(|(lines,_)|lines).unwrap_or("");
 for line in complete.lines(){
  if let Some(value)=tracked_zone(line,&mut awaiting){zone=value;}
 }
 Ok((start+buffer.iter().rposition(|b|*b==b'\n').map_or(0,|i|i+1) as u64,zone.to_owned(),awaiting))
}
impl Engine{
 fn observe_zone(&mut self,zone:&str)->Result<(),String>{
  self.zone=zone.to_owned();
  let elapsed=self.elapsed();
  if self.run.running && self.run.enter_location(zone,elapsed){self.save()?;}
  Ok(())
 }

 fn align_log(&mut self){
  if self.log.is_empty(){return}
  match log_tail(std::path::Path::new(&self.log)){
   Ok((offset,zone,awaiting))=>{self.offset=offset;self.awaiting_entry=awaiting;self.zone=zone;self.pending.clear();self.log_error=None;}
   Err(error)=>{self.log_error=Some(err(error));}
  }
 }
}
fn parse_zone(line:&str)->Option<&str>{
 if let Some((_,area))=line.split_once("Generating level "){return area.split_once(" area \"")?.1.split_once('"').map(|x|x.0)}
 let msg=line.split_once("] : ")?.1;
 ["You have entered ","Вы вошли в область "].iter().find_map(|p|msg.strip_prefix(p)).map(|x|x.trim_end_matches('.'))
}
// A generated area ID is language-independent. The localized arrival message for
// that same transition must not replace it or advance the timer twice on localized clients.
fn tracked_zone<'a>(line:&'a str,awaiting:&mut bool)->Option<&'a str>{
 let zone=parse_zone(line)?;
 if line.contains("Generating level "){*awaiting=true;return Some(zone);}
 if std::mem::take(awaiting) && line.contains("Вы вошли в область "){return None;}
 Some(zone)
}
#[test]
fn log_follower_keeps_generated_id_on_localized_arrival(){
 let mut waiting=false;
 assert_eq!(tracked_zone("Generating level 14 area \"G1_13_1\"",&mut waiting),Some("G1_13_1"));
 assert_eq!(tracked_zone("] : Вы вошли в область Фермы Огама.",&mut waiting),None);
 assert_eq!(tracked_zone("] : You have entered Ogham Village.",&mut waiting),Some("Ogham Village"));
}
/// "<name> (<class>) is now level 15" — the character's level, for the HUD and level-aware guides.
#[cfg(test)]
fn parse_level(line:&str)->Option<u32>{parse_level_up(line).map(|(_,_,level)|level)}
/// Name, class and level from the level-up line; the name lets the bars show whose numbers these are.
fn parse_level_up(line:&str)->Option<(&str,&str,u32)>{
 let msg=line.split_once("] : ")?.1;
 if msg.starts_with(['@','#','%','$','&']){return None}
 let (who,level)=msg.rsplit_once(" is now level ")?;
 let level:u32=level.trim().trim_end_matches('.').parse().ok()?;
 if !(1..=100).contains(&level){return None}
 let (name,class)=who.rsplit_once(" (").and_then(|(name,class)|Some((name.trim(),class.strip_suffix(')')?))).unwrap_or((who.trim(),""));
 Some((name,class,level))
}
/// "Generating level 14 area" — the real level of the zone just entered.
fn parse_area_level(line:&str)->Option<u32>{
 let level:u32=line.split_once("Generating level ")?.1.split_once(' ')?.0.parse().ok()?;
 (1..=100).contains(&level).then_some(level)
}
#[test]
fn reads_character_level_from_log(){
 assert_eq!(parse_level("2026/12/05 13:00:00 1 abc [INFO Client 42] : Nil (Monk) is now level 15"),Some(15));
 assert_eq!(parse_level_up("2026/12/05 13:00:00 1 abc [INFO Client 42] : Nil Two (Monk) is now level 15"),Some(("Nil Two","Monk",15)));
 assert_eq!(parse_level("2026/12/05 13:00:00 1 abc [DEBUG Client 42] Generating level 14 area \"G1_13_1\""),None);
 assert_eq!(parse_level("2026/12/05 13:00:00 1 abc [INFO Client 42] : @From Bob: is now level 999"),None);
 assert_eq!(parse_area_level("2026/12/05 13:00:00 1 abc [DEBUG Client 42] Generating level 14 area \"G1_13_1\" with seed 1"),Some(14));
 assert_eq!(parse_area_level("] : Nil (Monk) is now level 15"),None);
}
/// Returns (zone changed, character level changed, incoming @From trade whisper lines).
fn poll(e:&mut Engine)->Result<(bool,bool,Vec<String>),String>{
 if e.log.is_empty(){return Ok((false,false,vec![]))}let mut f=fs::File::open(&e.log).map_err(err)?;let len=f.metadata().map_err(err)?.len();
 if len<e.offset{e.offset=0;e.awaiting_entry=false;e.pending.clear()} if len==e.offset{return Ok((false,false,vec![]))}
 f.seek(SeekFrom::Start(e.offset)).map_err(err)?;let mut buf=vec![];let n=f.take(262144).read_to_end(&mut buf).map_err(err)?;
 e.offset+=n as u64;e.pending.extend(buf);let Some(end)=e.pending.iter().rposition(|x|*x==b'\n')else{return Ok((false,false,vec![]))};
 let lines=e.pending.drain(..=end).collect::<Vec<_>>();let mut changed=false;let mut leveled=false;let mut whispers=Vec::new();
 for line in String::from_utf8_lossy(&lines).lines(){
 if line.contains("@From ") && whispers.len()<8 {
  whispers.push(line.to_owned());
 }
 if let Some((name,class,level))=parse_level_up(line){
  put(&e.db,"character-level",&level.to_string())?;
  put(&e.db,"character-name",&serde_json::to_string(&serde_json::json!({"name":name,"class":class})).map_err(err)?)?;
  leveled=true;
 }
 if let Some(level)=parse_area_level(line){put(&e.db,"area-level",&level.to_string())?;leveled=true;}
 if let Some(z)=tracked_zone(line,&mut e.awaiting_entry){e.observe_zone(z)?;changed=true;
 if e.run.running{
  let step_zones:Vec<&str>=e.run.steps.iter().map(|s|s.zone.as_str()).collect();
  if let Some(target)=zones::resolve_advance(&step_zones,e.run.times.len(),z){e.split_to(target)?;}
 }else if e.run.steps.is_empty()||e.run.finished{
  // Auto-start saved campaign route when player enters starting zone (Exile UI behavior)
  if let Ok(Some(saved_raw))=get(&e.db,"route"){
   if let Ok(saved)=serde_json::from_str::<serde_json::Value>(&saved_raw){
    if let (Some(build_name),Ok(saved_steps))=(saved["build"].as_str(),serde_json::from_value::<Vec<Step>>(saved["steps"].clone())){
     if !saved_steps.is_empty()&&(zones::matches(&saved_steps[0].zone,z)||zones::matches("The Riverbank",z)){
      e.run=Run{build:build_name.to_owned(),steps:saved_steps,running:true,..Default::default()};
      e.since=Some(Instant::now());
      e.run.enter_location(z,0);
      let step_zones:Vec<&str>=e.run.steps.iter().map(|s|s.zone.as_str()).collect();
      if let Some(target)=zones::resolve_advance(&step_zones,0,z){e.split_to(target)?;}
      e.save()?;
     }
    }
   }
  }
 }}}
 Ok((changed,leveled,whispers))
}
const PANELS:[&str;3]=["hud","guide","skills"];

fn visible_panel(app:&tauri::AppHandle)->bool{
 PANELS.iter().any(|label|app.get_webview_window(label).is_some_and(|w|bands::is_window_visible(&w)))
}
fn show_panel(app:&tauri::AppHandle,state:&Shared,label:&str)->Result<(),String>{
 let w=app.get_webview_window(label).ok_or("Panel window is unavailable")?;
 if !bands::is_window_visible(&w) {
  if let Some(raw)=get(&state.lock().map_err(err)?.db,&format!("panel-position-{label}"))? {
   if let Ok((x,y))=serde_json::from_str::<(i32,i32)>(&raw){
    if w.monitor_from_point(x as f64,y as f64).ok().flatten().is_some(){w.set_position(tauri::PhysicalPosition::new(x,y)).map_err(err)?;}
   }
  }
  w.set_ignore_cursor_events(false).map_err(err)?;
  bands::show_window(&w)?;
 }
 Ok(())
}
#[tauri::command] fn toggle_panel(app:tauri::AppHandle,state:State<Shared>,label:String)->Result<(),String>{
 if !PANELS.contains(&label.as_str()){return Err("Unknown panel".into())}
 bands::forget_hidden();
 let existing=app.get_webview_window(&label);
 let show=!existing.as_ref().is_some_and(bands::is_window_visible);
 if show {show_panel(&app,&state,&label)?}else if let Some(w)=existing{
  let pos=w.outer_position().map_err(err)?;
  put(&state.lock().map_err(err)?.db,&format!("panel-position-{label}"),&serde_json::to_string(&(pos.x,pos.y)).map_err(err)?)?;
  bands::hide_window(&w);
 }
 put(&state.lock().map_err(err)?.db,&format!("show-{label}"),if show{"1"}else{"0"})?;
 app.emit("changed",()).map_err(err)
}
#[tauri::command] fn hud(app:tauri::AppHandle,state:State<Shared>,mode:String)->Result<(),String>{
 bands::forget_hidden();
 let visible=visible_panel(&app);
 let mut any=false;
 for label in PANELS{
  if let Some(w)=app.get_webview_window(label){
   if bands::is_window_visible(&w){
    let pos=w.outer_position().map_err(err)?;
    put(&state.lock().map_err(err)?.db,&format!("panel-position-{label}"),&serde_json::to_string(&(pos.x,pos.y)).map_err(err)?)?;
    if mode=="hide"{bands::hide_window(&w);}
    continue;
   }
  }
  if !visible && mode!="hide"{
   let saved=get(&state.lock().map_err(err)?.db,&format!("show-{label}"))?;
   if saved.as_deref()==Some("1") || (saved.is_none() && label=="hud"){
    show_panel(&app,&state,label)?;any=true;
   }
  }
 }
 if !visible && mode!="hide" && !any{show_panel(&app,&state,"hud")?;}
 state.lock().map_err(err)?.edit=mode=="edit";
 app.emit("changed",()).map_err(err)
}
#[tauri::command]
fn open_craft_video(video_id: String, seconds: u32) -> Result<(), String> {
 if video_id.len() != 11 || !video_id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-') {
  return Err("Invalid video address".into());
 }
 let url = format!("https://www.youtube.com/watch?v={video_id}&t={seconds}s");
 open_in_browser(&url)
}
/// Sites the UI may open in the browser (item icons link to poe2db, references to the wikis and Trade).
const LINK_HOSTS: [&str; 6] = ["poe2db.tw", "poe.ninja", "www.pathofexile.com", "www.poe2wiki.net", "mobalytics.gg", "www.youtube.com"];
fn allowed_link(url: &str) -> Option<String> {
 let parsed = tauri::Url::parse(url.trim()).ok()?;
 let plain = parsed.scheme() == "https" && parsed.username().is_empty() && parsed.password().is_none() && parsed.port().is_none();
 (plain && parsed.host_str().is_some_and(|host| LINK_HOSTS.contains(&host))).then(|| parsed.to_string())
}
#[tauri::command]
fn open_link(url: String) -> Result<(), String> {
 let url = allowed_link(&url).ok_or("This link can't be opened from Exile Desk.")?;
 open_in_browser(&url)
}
#[test]
fn only_known_sites_open_from_the_ui() {
 assert!(allowed_link("https://poe2db.tw/us/Kaoms_Heart").is_some());
 assert!(allowed_link("http://poe2db.tw/us/x").is_none());
 assert!(allowed_link("https://poe2db.tw.evil.com/x").is_none());
 assert!(allowed_link("https://user@poe2db.tw/x").is_none());
 assert!(allowed_link("file:///C:/Windows").is_none());
}
/// Opens an https URL in the user's default browser. `explorer.exe <url>` silently drops long
/// trade URLs with `?q=` JSON, so on Windows we ask the shell directly.
pub fn open_in_browser(url: &str) -> Result<(), String> {
 #[cfg(windows)]
 {
  use windows_sys::Win32::UI::{Shell::ShellExecuteW, WindowsAndMessaging::SW_SHOWNORMAL};
  let wide = |text: &str| text.encode_utf16().chain(std::iter::once(0)).collect::<Vec<u16>>();
  let (verb, target) = (wide("open"), wide(url));
  let code = unsafe { ShellExecuteW(std::ptr::null_mut(), verb.as_ptr(), target.as_ptr(), std::ptr::null(), std::ptr::null(), SW_SHOWNORMAL) } as isize;
  if code > 32 { return Ok(()) }
  std::process::Command::new("rundll32.exe").args(["url.dll,FileProtocolHandler", url]).spawn().map(|_| ())
   .map_err(|e| format!("Could not open the browser: {e}"))
 }
 #[cfg(not(windows))]
 std::process::Command::new("xdg-open").arg(url).spawn().map(|_| ()).map_err(err)
}
#[tauri::command]
fn trade_link(url: String, open: bool) -> Result<String,String> {
 let parsed=tauri::Url::parse(url.trim()).map_err(|_|"Check the Trade address.")?;
 let segments:Vec<_>=parsed.path_segments().into_iter().flatten().collect();
 let official=parsed.scheme()=="https" && parsed.host_str()==Some("www.pathofexile.com")
  && parsed.username().is_empty() && parsed.password().is_none() && parsed.port().is_none();
 let search=match segments.as_slice(){
  ["trade2","search","poe2",league]=>!league.is_empty() && (open||parsed.query().is_some()),
  ["trade2","search","poe2",league,id]=>!league.is_empty() && !id.is_empty(),
  _=>false,
 };
 if !official||!search{return Err("Expected a PoE 2 search link from www.pathofexile.com.".into())}
 let canonical=parsed.to_string();
 if open{open_in_browser(&canonical)?;}
 Ok(canonical)
}
/// Market server switch: `enabled` is the saved choice, `running` whether the app owns a live process.
#[tauri::command]
fn market_server_state(app: tauri::AppHandle) -> Result<serde_json::Value, String> {
 let enabled={let state=app.state::<Shared>();let engine=state.lock().map_err(err)?;get(&engine.db,"market-server")?.map_or(true,|value|value!="0")};
 Ok(serde_json::json!({"enabled":enabled,"running":app.state::<market_process::LocalMarket>().running()}))
}
#[tauri::command]
async fn set_market_server(app: tauri::AppHandle, enabled: bool) -> Result<serde_json::Value, String> {
 {let state=app.state::<Shared>();let engine=state.lock().map_err(err)?;put(&engine.db,"market-server",if enabled{"1"}else{"0"})?;}
 let market=app.state::<market_process::LocalMarket>();
 if enabled{market.ensure_running()?}else{market.stop()?}
 market_server_state(app.clone())
}
#[tauri::command]
async fn quit_desktop(window: tauri::WebviewWindow, stop_server: bool) -> Result<(), String> {
    if window.label() != "main" {
        return Err("Close Exile Desk from the main window.".into());
    }
    let app = window.app_handle().clone();
    {
        let state = app.state::<Shared>();
        state.lock().map_err(err)?.save()?;
    }
    if stop_server {
        app.state::<market_process::LocalMarket>().stop()?;
    }
    #[cfg(windows)]
    if let Ok(mut mode) = app.state::<Mutex<Result<widescreen::Widescreen, String>>>().lock() {
        if let Ok(mode) = mode.as_mut() {
            mode.stop();
        }
    }
    app.exit(0);
    Ok(())
}

fn main(){
 std::panic::set_hook(Box::new(|info|report_fatal(&format!("Exile Desk crashed: {info}"))));
 tauri::Builder::default().plugin(tauri_plugin_global_shortcut::Builder::new().build())
 .setup(|app|{
 let isolated=std::env::var_os("EXILE_DESK_PROFILE").map(PathBuf::from);let dir=isolated.clone().unwrap_or(app.path().app_data_dir()?);fs::create_dir_all(&dir)?;let mut db=Connection::open(dir.join("desk.sqlite"))?;
 db.execute_batch("PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS kv(k TEXT PRIMARY KEY,v TEXT);CREATE TABLE IF NOT EXISTS history(id INTEGER PRIMARY KEY,data TEXT);")?;
 if let Some(local)=std::env::var_os("LOCALAPPDATA").filter(|_|isolated.is_none()){legacy::import(&mut db,&PathBuf::from(local).join("ExileDesk"))?;}
 let mut run:Run=get(&db,"run")?.and_then(|s|serde_json::from_str(&s).ok()).unwrap_or_default();run.running=false;
 let mut log=get(&db,"log")?.unwrap_or_default();
 if log.is_empty(){
  if let Some(detected)=find_default_client_log(){
   let _=put(&db,"log",&detected);
   log=detected;
  }
 }
 let connection=get(&db,"connection")?.and_then(|value|serde_json::from_str::<serde_json::Value>(&value).ok());
 let market_host=connection.as_ref().and_then(|value|value["host"].as_str()).unwrap_or("http://127.0.0.1:4178");
 let resource_dir=app.path().resource_dir()?;
 regex_shortcuts::init(&db)?;
 bands::init(&db)?;
 let mut engine=Engine{db,run,since:None,log,offset:0,pending:vec![],awaiting_entry:false,zone:String::new(),log_error:None,edit:false};
 engine.align_log();
 app.manage(Mutex::new(engine));
 hotkeys::init(app.handle())?;
 bands::start(app.handle().clone());
 item_clipboard::start_watcher(app.handle().clone());
 #[cfg(windows)]
 app.manage(Mutex::new(widescreen::Widescreen::start(app.handle().clone()).map_err(err)));
 // Everything a window may ask for on its first render must be managed before the windows exist:
 // the Market page calls `market_server_state` right away, and on a slower PC it got there first (crash 2026-12-07).
 let market_enabled={let state=app.state::<Shared>();let engine=state.lock().map_err(err)?;get(&engine.db,"market-server")?.map_or(true,|value|value!="0")};
 app.manage(market_process::LocalMarket::start(&resource_dir,&dir,market_host,market_enabled));
 // Create all configured windows up front in setup() before the Win32 event loop runs to avoid WebView2 sync-command deadlocks on Windows.
 for config in &app.config().app.windows {
  let window=tauri::WebviewWindowBuilder::from_config(app,config).and_then(|builder|{
   let builder=if isolated.is_some(){builder.data_directory(dir.join("webview"))}else{builder};
   builder.build()
  });
  if let Err(error)=window {
   let _=fs::write(dir.join("startup-error.log"),format!("{}: {error}",config.label));
   return Err(error.into());
  }
 }
 let h=app.handle().clone();std::thread::spawn(move||{let mut counter=0;loop{
  std::thread::sleep(Duration::from_millis(500));
  let st=h.state::<Shared>();let mut e=st.lock().unwrap_or_else(|poisoned|poisoned.into_inner());
  let old_error=e.log_error.take();
  let (changed,leveled,whispers)=match poll(&mut e){Ok(result)=>result,Err(error)=>{e.log_error=Some(error);(false,false,vec![])}};
  let report=changed||e.log_error!=old_error;
  counter+=1;if counter%10==0&&e.run.running{let _=e.save();}
  drop(e);if report{let _=h.emit("changed",());}
  if leveled{let _=h.emit("character-level-changed",());}
  for line in whispers{let _=h.emit("trade-whisper",line);}
 }});Ok(())
 }).on_window_event(|w,event|{
  if let tauri::WindowEvent::CloseRequested{api,..}=event{
   if w.label()=="main"{
    api.prevent_close();
    let _=w.emit("desktop-close-requested", ());
   }
   if w.label()=="overlay"{api.prevent_close();let _=overlay::open_overlay(w.app_handle().clone(),"hide".into());}
  }
 })
 .invoke_handler(tauri::generate_handler![quit_desktop,open_link,market_server_state,set_market_server,data_get,data_set,compare_set_craft_library,regex_shortcuts::compare_set_regex_library,regex_shortcuts::paste_overlay_regex,status,history,action,detect_client_log,set_log,hud,toggle_panel,open_craft_video,trade_link,overlay::open_overlay,overlay::fit_overlay,overlay::fit_hud,item_clipboard::read_item_clipboard,item_clipboard::clipboard_sequence,hotkeys::hotkey_settings,hotkeys::set_hotkey,bands::band_state,bands::set_help_bars,bands::set_panels_follow_game,bands::return_to_game,bands::band_keyboard,vaal_street::vaal_street_values,vaal_street::vaal_street_close,vaal_street::vaal_street_layout,vaal_street::vaal_street_fit,vaal_street::vaal_street_drag,vaal_street::vaal_ideas_toggle,vaal_street::vaal_street_read_names,vaal_street::vaal_street_calibrate,vaal_street::vaal_street_frozen,vaal_street::vaal_street_test_tables,vaal_street::vaal_street_save_calibration,vaal_street::vaal_street_reset_calibration,reprice::reprice_apply,reprice::reprice_read,reprice::reprice_close,reprice::reprice_fit,map_mods_ocr::region_pick_start,map_mods_ocr::region_pick_close,bands::set_band_input,bands::paste_regex_to_game,market_ocr::read_market_screenshot,reward_ocr::rewards_hide,reward_ocr::rewards_scan,reward_ocr::rewards_watch]).run(tauri::generate_context!()).unwrap_or_else(|error|report_fatal(&format!("Exile Desk stopped: {error}")));}

/// Where crash and startup logs go: the isolated profile, else %APPDATA%\work.exiledesk.personal.
fn log_dir()->PathBuf{
 std::env::var_os("EXILE_DESK_PROFILE").map(PathBuf::from)
  .or_else(||std::env::var_os("APPDATA").map(|dir|PathBuf::from(dir).join("work.exiledesk.personal")))
  .unwrap_or_else(std::env::temp_dir)
}

/// A release build has no console, so a failure would just close the app. Write it to
/// `crash.log` and show it in a message box so the user can see and send the reason.
fn report_fatal(message:&str){
 let dir=log_dir();
 let _=fs::create_dir_all(&dir);
 let stamp=std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d|d.as_secs()).unwrap_or(0);
 let line=format!("[{stamp}] v{} {message}\n",env!("CARGO_PKG_VERSION"));
 if let Ok(mut file)=fs::OpenOptions::new().create(true).append(true).open(dir.join("crash.log")){
  use std::io::Write;let _=file.write_all(line.as_bytes());
 }
 #[cfg(windows)]
 {
  use windows_sys::Win32::UI::WindowsAndMessaging::{MessageBoxW,MB_ICONERROR,MB_OK,MB_SETFOREGROUND};
  let wide=|text:&str|text.encode_utf16().chain(std::iter::once(0)).collect::<Vec<u16>>();
  let text=wide(&format!("{message}\n\nSaved to {}",dir.join("crash.log").display()));
  let title=wide("Exile Desk");
  unsafe{MessageBoxW(std::ptr::null_mut(),text.as_ptr(),title.as_ptr(),MB_OK|MB_ICONERROR|MB_SETFOREGROUND);}
 }
 #[cfg(not(windows))]
 eprintln!("{message}");
}
