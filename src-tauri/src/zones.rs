use std::{collections::BTreeMap,sync::OnceLock};

fn aliases()->&'static BTreeMap<String,String>{
 static ALIASES:OnceLock<BTreeMap<String,String>>=OnceLock::new();
 ALIASES.get_or_init(||serde_json::from_str(include_str!("../../shared/campaignZones.json")).expect("valid campaign zone data"))
}

pub fn matches(expected:&str,observed:&str)->bool{
 let names=aliases();
 expected.split('|').map(str::trim).filter(|alias|!alias.is_empty()).any(|alias|{
  alias.eq_ignore_ascii_case(observed)||names.iter().any(|(id,name)|
   (id.eq_ignore_ascii_case(observed)&&name.eq_ignore_ascii_case(alias))||
   (name.eq_ignore_ascii_case(observed)&&id.eq_ignore_ascii_case(alias)))
 })
}

pub fn is_town(zone:&str)->bool{
 let names=aliases();
 zone.split('|').map(str::trim).filter(|t|!t.is_empty()).any(|token|{
  matches!(token.to_ascii_lowercase().as_str(),
   "g1_town"|"g2_town"|"g3_town"|"g4_town"|"p1_town"|"p2_town"|"p3_town")
  || names.iter().any(|(id,name)|{
   let low=id.to_ascii_lowercase();
   matches!(low.as_str(),"g1_town"|"g2_town"|"g3_town"|"g4_town"|"p1_town"|"p2_town"|"p3_town")
    && name.eq_ignore_ascii_case(token)
  })
 })
}

/// Exile UI-style lookahead matcher:
/// Advances immediately on the current step, or looks ahead up to 4 steps to seamlessly
/// pass unzoned boss/quest milestones (zone == "") and skipped optional zones without
/// falsely skipping forward on accidental town portal visits.
pub fn resolve_advance(step_zones:&[&str],completed:usize,observed:&str)->Option<usize>{
 let observed=observed.trim();
 if observed.is_empty()||completed>=step_zones.len(){return None;}
 if !step_zones[completed].trim().is_empty() && matches(step_zones[completed],observed){
  return Some(completed);
 }
 let observed_town=is_town(observed);
 let limit=(completed+4).min(step_zones.len()-1);
 for idx in (completed+1)..=limit{
  let candidate=step_zones[idx];
  if candidate.trim().is_empty() || !matches(candidate,observed){continue;}
  if observed_town{
   let only_unzoned=step_zones[completed..idx].iter().all(|z|z.trim().is_empty());
   if only_unzoned{return Some(idx);}
   continue;
  }
  return Some(idx);
 }
 None
}

#[cfg(test)]
mod tests{
 use super::{is_town,matches,resolve_advance};
 #[test]
 fn maps_legacy_area_names_without_conflating_town_and_field(){
  assert!(matches(" Clearfell Encampment | Town ","G1_TOWN"));
  assert!(matches("G1_13_1","Ogham Farmlands"));
  assert!(!matches("Clearfell","G1_town"));
  assert!(!matches("Ogham Village","G1_13_1"));
  assert!(!matches("","G1_4"));
 }
 #[test]
 fn matches_act_two_variants_and_excludes_unrelated_zones(){
  assert!(matches("The Halani Gates","G2_3a"));
  assert!(matches("The Halani Gates","G2_3s"));
  assert!(matches("The Ardura Caravan","G2_town"));
  assert!(matches("Dreadnought","G2_12"));
  assert!(!matches("Deshar","G2_9_2"));
  assert!(!matches("G2_3","G2_3s"));
 }
 #[test]
 fn separates_jungle_returns_from_waterways(){
  assert!(matches("The Matlan Waterways","G3_2_2"));
  assert!(matches("The Azak Bog | Azak Bog","G3_7"));
  assert!(!matches("Jungle Ruins","G3_2_2"));
  assert!(!matches("Infested Barrens","G3_2_2"));
 }
 #[test]
 fn recognizes_act_four_story_variants(){
  assert!(matches("Arastas","G4_8a"));
  assert!(matches("Arastas","G4_8b"));
  assert!(matches("Ngakanu","G4_11_1b"));
  assert!(!matches("Heart of the Tribe","G4_11_1b"));
 }
 #[test]
 fn distinguishes_interlude_areas_from_campaign_areas(){
  assert!(matches("The Glade","P3_Town"));
  assert!(matches("Sel Khari Sanctuary","P2_3"));
  assert!(matches("The Galai Gates","P2_5"));
  assert!(!matches("The Halani Gates","P2_5"));
  assert!(!matches("Ogham Farmlands","P1_1"));
  assert!(!matches("","P3_7"));
 }
 #[test]
 fn auto_advances_across_boss_milestone_without_skipping_on_town_portal(){
  let route=["Clearfell Encampment","Clearfell","Freythorn","Ogham Farmlands","","Vastiri Outskirts"];
  assert!(is_town("G1_town"));
  assert_eq!(resolve_advance(&route,4,"G2_1"),Some(5));
  assert_eq!(resolve_advance(&route,2,"Ogham Farmlands"),Some(3));
  assert_eq!(resolve_advance(&route,1,"G1_town"),None);
 }
}
