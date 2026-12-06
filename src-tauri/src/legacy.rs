use super::{get,put,Run,Step};
use rusqlite::Connection;
use serde_json::{json,Value};
use sha2::{Digest,Sha256};
use std::{collections::BTreeMap,fs,path::Path};

fn step(line:&str)->Step{
 let (zone,hint)=line.split_once('|').unwrap_or(("",line));
 Step{pob_actions:None,name:if zone.trim().is_empty(){hint.trim()}else{zone.trim()}.into(),zone:zone.trim().into(),hint:hint.trim().into()}
}
fn hash(text:&str)->String{format!("{:X}",Sha256::digest(text.as_bytes()))}
fn ms(text:&str)->Option<u64>{
 let mut parts=text.trim().split(':');let h:u64=parts.next()?.parse().ok()?;let m:u64=parts.next()?.parse().ok()?;
 let (s,ff)=parts.next()?.split_once('.')?;Some(((h*60+m)*60+s.parse::<u64>().ok()?)*1000+ff.parse::<u64>().ok()?*10)
}
pub fn import(db:&mut Connection,dir:&Path)->Result<(),Box<dyn std::error::Error>>{
 if !dir.is_dir()||get(db,"legacy-imported")?.is_some(){return Ok(())}
 let mut files=BTreeMap::new();
 for (folder,prefix) in [(dir.to_owned(),""),(dir.join("guides"),"guides/")]{
 if !folder.is_dir(){continue}for f in fs::read_dir(folder)?{let f=f?;if !f.file_type()?.is_file(){continue}let name=f.file_name().to_string_lossy().into_owned();
 if [".txt",".xml",".resume",".pb",".history",".log"].iter().any(|ext|name.ends_with(ext)){files.insert(format!("{prefix}{name}"),fs::read_to_string(f.path())?);}
 }}
 let tx=db.transaction()?;let mut guides=Vec::new();let mut presets=BTreeMap::new();
 let mut builds=vec!["Лучник · снаряды","Заклинатель · дальний бой","Воин · ближний бой"];
 if let Some(names)=files.get("practice-builds.txt"){builds.extend(names.lines().map(str::trim))}
 let mut routes=Vec::new();
 for build in builds {for mode in 0..3{
 let key=format!("practice-{}",hash(&format!("{build}\n{mode}")));let Some(body)=files.get(&format!("{key}.txt"))else{continue};
 let lines:Vec<_>=body.lines().map(str::trim).filter(|s|!s.is_empty()).collect();
 if lines.is_empty(){continue}let steps:Vec<_>=lines.iter().map(|s|step(s)).collect();
 routes.push(json!({"build":build,"steps":steps,"mode":mode}));let prefix=format!("{key}{}.pb",hash(&lines.join("\n")));
 let mut attempts:Vec<Vec<u64>>=Vec::new();
 if let Some(history)=files.get(&format!("{prefix}.history")){for line in history.lines(){if let Some((_,tail))=line.split_once("   "){if let Some(times)=tail.split('/').map(ms).collect::<Option<Vec<_>>>(){attempts.push(times)}}}}
 if let Some(pb)=files.get(&prefix){if let Some(times)=pb.split(',').map(|s|s.trim().parse::<u64>().ok()).collect::<Option<Vec<_>>>(){
 if !attempts.iter().any(|a|a.iter().map(|v|v/10).eq(times.iter().map(|v|v/10))){attempts.push(times)}else if let Some(a)=attempts.iter_mut().find(|a|a.iter().map(|v|v/10).eq(times.iter().map(|v|v/10))){*a=times}}}
 for times in attempts{if times.len()==steps.len(){let elapsed=*times.last().unwrap();let run=Run{build:build.into(),steps:steps.clone(),times,elapsed,finished:true,..Run::default()};tx.execute("INSERT INTO history(data) VALUES(?)",[serde_json::to_string(&run)?])?;}}
 }}
 for (name,body) in &files{
 if name.starts_with("guides/")||name=="practice.resume"||name=="search-presets.xml"{
 let Ok(doc)=roxmltree::Document::parse(body)else{continue};let r=doc.root_element();
 let field=|tag:&str|r.children().find(|n|n.has_tag_name(tag)).and_then(|n|n.text()).unwrap_or("");
 if r.has_tag_name("guide"){let lines:Vec<_>=field("steps").lines().filter(|x|!x.trim().is_empty()).collect();if !lines.is_empty(){guides.push(json!({"title":field("title"),"source":field("source"),"steps":lines,"materials":"","pos":field("position").parse::<usize>().unwrap_or(0).min(lines.len()-1)}));}}
 if r.has_tag_name("presets"){for n in r.children().filter(|n|n.has_tag_name("preset")){if let Some(k)=n.attribute("name"){presets.insert(k.to_owned(),n.text().unwrap_or("").to_owned());}}}
 if r.has_tag_name("run")&&get(&tx,"run")?.is_none(){let nodes:Vec<_>=r.children().filter(|n|n.has_tag_name("step")).collect();
 let pos=r.attribute("pos").and_then(|s|s.parse::<usize>().ok()).unwrap_or(0);
 if pos<nodes.len(){let run=Run{build:r.attribute("build").unwrap_or("").into(),steps:nodes.iter().map(|n|step(n.text().unwrap_or(""))).collect(),times:nodes.iter().take(pos).map(|n|n.attribute("time").and_then(|x|x.parse().ok()).unwrap_or(0)).collect(),elapsed:r.attribute("elapsed").and_then(|x|x.parse().ok()).unwrap_or(0),..Run::default()};put(&tx,"run",&serde_json::to_string(&run)?)?;}}
 }}
 let set=|key:&str,value:Value|->Result<(),String>{if get(&tx,key)?.is_none(){put(&tx,key,&value.to_string())?}Ok(())};
 set("legacy-files",json!(files))?;set("guides",json!(guides))?;set("presets",json!(presets))?;set("legacy-routes",json!(routes))?;
 if let Some(r)=routes.first(){set("route",r.clone())?}
 if let Some(text)=files.get("flips.log"){set("trades",json!(text.lines().rev().collect::<Vec<_>>()))?}
 if let Some(path)=files.get("log.txt"){if Path::new(path.trim()).is_file()&&get(&tx,"log")?.is_none(){put(&tx,"log",path.trim())?}}
 put(&tx,"legacy-imported","true")?;tx.commit()?;Ok(())
}
