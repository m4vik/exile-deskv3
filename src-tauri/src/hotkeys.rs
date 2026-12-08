use super::{action,err,get,hud,put,Shared};
use serde::Serialize;
use std::{collections::BTreeMap,sync::Mutex};
use tauri::{AppHandle,Manager};
use tauri_plugin_global_shortcut::{GlobalShortcutExt,Shortcut,ShortcutState};

const DEFAULTS:[(&str,&str);15]=[
 ("dashboard","Control+Shift+Space"),("price","Control+D"),("split","Control+Shift+F9"),
 ("toggle","Control+Shift+F10"),("edit","Control+Shift+F8"),("help-bars","Control+Shift+F7"),("rewards","Control+Shift+E"),("map-mods","Control+Shift+M"),("vaal-street","Control+Shift+X"),("reprice","Control+Shift+P"),

 ("regex-menu","Control+Shift+R"),("regex-quick","Control+Shift+Y"),
 ("regex-category-1",""),("regex-category-2",""),("regex-category-3",""),
];

#[derive(Clone,Serialize)]
struct Binding{key:String,error:Option<String>}

/// Overlay hotkey: a tap opens the quick pick and leaves it open; holding it opens the pick and the
/// release picks the entry under the mouse (radial menu). A release that comes very late (lost key-up)
/// counts as a tap, so the menu just stays open.
#[derive(Debug,PartialEq,Eq)]
pub(crate) enum PressOutcome{Tap,Hold}
pub(crate) const HOLD_MIN:std::time::Duration=std::time::Duration::from_millis(250);
pub(crate) const HOLD_MAX:std::time::Duration=std::time::Duration::from_secs(5);
pub(crate) fn press_outcome(held:std::time::Duration)->PressOutcome{
 if held>=HOLD_MIN&&held<=HOLD_MAX{PressOutcome::Hold}else{PressOutcome::Tap}
}
/// When the overlay hotkey went down, if that press opened the quick pick.
static OVERLAY_PRESS:Mutex<Option<std::time::Instant>>=Mutex::new(None);

#[test]
fn overlay_hotkey_tap_or_hold(){
 use std::time::Duration;
 assert_eq!(press_outcome(Duration::from_millis(80)),PressOutcome::Tap);
 assert_eq!(press_outcome(Duration::from_millis(249)),PressOutcome::Tap);
 assert_eq!(press_outcome(Duration::from_millis(250)),PressOutcome::Hold);
 assert_eq!(press_outcome(Duration::from_millis(1200)),PressOutcome::Hold);
 assert_eq!(press_outcome(Duration::from_secs(30)),PressOutcome::Tap);
}
type Bindings=Mutex<BTreeMap<String,Binding>>;

fn register(app:&AppHandle,key:Shortcut,command:String)->Result<(),String>{
 app.global_shortcut().on_shortcut(key,move |app,_,event|{
  if command=="regex-quick"{
   if event.state()==ShortcutState::Released {super::regex_shortcuts::quick(app);}
   return
  }
  if command=="dashboard"&&event.state()==ShortcutState::Released{
   let pressed=OVERLAY_PRESS.lock().ok().and_then(|mut press|press.take());
   if let Some(at)=pressed{
    if press_outcome(at.elapsed())==PressOutcome::Hold{
     if let Some(window)=app.get_webview_window("overlay"){let _=tauri::Emitter::emit(&window,"overlay-release",());}
    }
   }
   return
  }
  if event.state()!=ShortcutState::Pressed{return}
  if command=="rewards"{
   super::reward_ocr::trigger(app);
   return
  }
  if command=="map-mods"{
   super::map_mods_ocr::trigger(app);
   return
  }
  if command=="vaal-street"{
   super::vaal_street::toggle(app);
   return
  }
  if command=="reprice"{
   super::reprice::trigger(app);
   return
  }
  if command=="dashboard"{
   // Auto-repeat while held sends more Pressed events: keep the first press, don't toggle again.
   if OVERLAY_PRESS.lock().map(|press|press.is_some_and(|at|at.elapsed()<HOLD_MAX)).unwrap_or(false){return}
   let was_open=app.get_webview_window("overlay").and_then(|window|window.is_visible().ok()).unwrap_or(false);
   let _=super::overlay::open_overlay(app.clone(),"toggle".into());
   // Only a press that opened the pick can end in a hold-release pick.
   let started=(!was_open).then(std::time::Instant::now);
   if let Ok(mut press)=OVERLAY_PRESS.lock(){*press=started;}
   // Still held after HOLD_MIN: tell the pick to show its aim (release will choose).
   if let Some(started)=started{
    let app=app.clone();
    std::thread::spawn(move||{
     std::thread::sleep(HOLD_MIN);
     if OVERLAY_PRESS.lock().map(|press|*press==Some(started)).unwrap_or(false){
      if let Some(window)=app.get_webview_window("overlay"){let _=tauri::Emitter::emit(&window,"overlay-hold",());}
     }
    });
   }
   return
  }
  if command=="price"{
   // One key, like Awakened PoE Trade: copy the hovered item from the game ourselves, then open.
   let app=app.clone();
   tauri::async_runtime::spawn_blocking(move||{
    super::item_clipboard::copy_item_from_game();
    let handle=app.clone();
    let _=app.run_on_main_thread(move||{let _=super::overlay::open_overlay(handle,"price".into());});
   });
   return
  }
  if command.starts_with("regex-"){
   let _=super::overlay::open_overlay(app.clone(),command.clone());
   return
  }
  let state=app.state::<Shared>();
  if command=="split"{let _=action(app.clone(),state,"split".into(),None,None);return}
  if command=="help-bars"{let _=super::bands::set_help_bars(app.clone(),None);return}
  let editing=state.lock().map(|e|e.edit).unwrap_or(false);
  let visible=super::visible_panel(app);
  let mode=match command.as_str(){"toggle" if visible=>"hide","edit" if !editing=>"edit",_=>"view"};
  let _=hud(app.clone(),state,mode.into());
 }).map_err(err)
}

pub fn init(app:&AppHandle)->Result<(),String>{
 let mut bindings=BTreeMap::<String,Binding>::new();
 let state=app.state::<Shared>();
 for (command,default) in DEFAULTS{
  let key=get(&state.lock().map_err(err)?.db,&format!("shortcut-{command}"))?.unwrap_or_else(||default.into());
  let error=if key.is_empty(){None}else{key.parse::<Shortcut>().map_err(err).and_then(|shortcut|register(app,shortcut,command.into())).err()};
  bindings.insert(command.into(),Binding{key,error});
 }
 app.manage(Mutex::new(bindings));
 Ok(())
}

#[tauri::command]
pub async fn hotkey_settings(app:AppHandle)->Result<serde_json::Value,String>{
 let state=app.state::<Bindings>();
 let bindings=state.lock().map_err(err)?;
 let output=serde_json::to_value(&*bindings).map_err(err)?;
 #[cfg(windows)]
 {
  let mode=app.state::<Mutex<Result<super::widescreen::Widescreen,String>>>();
  let mode=mode.lock().map_err(err)?;
  let mut output=output;
  output["widescreen"]=serde_json::json!({"key":"F2","error":mode.as_ref().err()});
  Ok(output)
 }
 #[cfg(not(windows))]
 Ok(output)
}

#[tauri::command]
pub async fn set_hotkey(app:AppHandle,command:String,key:String)->Result<(),String>{
 let default=DEFAULTS.iter().find(|(name,_)|*name==command).map(|(_,key)|*key).ok_or("Unknown action")?;
 let key=if key.trim().is_empty(){default.to_owned()}else{key.trim().to_owned()};
 let next=if key.is_empty(){None}else{Some(key.parse::<Shortcut>().map_err(|_|"Shortcut format: Control+Shift+F9")?)};
 if next.is_some_and(|key|key.mods.is_empty()){return Err("Add Ctrl, Alt, Shift or Win.".into())}
 let state=app.state::<Bindings>();
 let mut bindings=state.lock().map_err(err)?;
 let old=bindings.get(&command).ok_or("Settings haven't loaded yet")?.clone();
 let previous=old.key.parse::<Shortcut>().ok().filter(|_|old.error.is_none());
 if previous==next&&old.key==key{return Ok(())}
 if previous.is_some()&&previous==next{return Ok(())}
 if let Some(key)=next{
  if app.global_shortcut().is_registered(key)||super::regex_shortcuts::conflicts_with_scoped(key){return Err("This shortcut is already assigned to another action.".into())}
  register(&app,key,command.clone()).map_err(|e|format!("Shortcut unavailable. {e}"))?;
 }
 if let Some(prior)=previous{
  if let Err(error)=app.global_shortcut().unregister(prior){
   if let Some(next)=next{let _=app.global_shortcut().unregister(next);}
   return Err(err(error));
  }
 }
 let result=(||{
  let engine=app.state::<Shared>();let engine=engine.lock().map_err(err)?;
  put(&engine.db,&format!("shortcut-{command}"),&key)
 })();
 if let Err(error)=result{
  if let Some(next)=next{let _=app.global_shortcut().unregister(next);}
  if let Some(prior)=previous{
   if let Err(restore)=register(&app,prior,command.clone()){
    bindings.insert(command,Binding{key:old.key,error:Some(restore)});
   }
  }
  return Err(error);
 }
 bindings.insert(command,Binding{key,error:None});
 Ok(())
}
