"""Compose the isolated RPC from the pre-existing P0 fixture without replacing its security checks."""
from pathlib import Path
import sys
root=Path(__file__).resolve().parent
sql=Path(sys.argv[1]).read_text()
def patch(anchor,new):
 global sql
 assert sql.count(anchor)==1,anchor
 sql=sql.replace(anchor,new)
patch("case when p_action='portzot_poster_save' then 6000000","case when p_action in ('portzot_poster_save','portzot_export') then 6000000")
patch("  if p_action='available'", """  if p_action in ('journey_open','journey_status','journey_assign') then
    return central_poster_private.journey_manage(p_action,p);
  end if;
  if p_action='available'""")
patch("if p_action not in ('load','save','portzot_card_load'", "if p_action not in ('portzot_export','portzot_stage_save','load','save','portzot_card_load'")
patch("if p_action in ('portzot_card_save','portzot_poster_save','portzot_poster_load')", "if p_action in ('portzot_export','portzot_stage_save','portzot_card_save','portzot_poster_save','portzot_poster_load')")
patch("  if p_action='portzot_poster_save' then","""  if p_action='portzot_export' then
    return central_poster_private.journey_export(group_id,p);
  end if;
  if p_action='portzot_stage_save' then
    return central_poster_private.journey_save(group_id,p);
  end if;
  if p_action='portzot_poster_save' then""")
patch("'card',g.portzot_card,'step',","'journey',central_poster_private.journey_state(group_id),'card',g.portzot_card,'step',")
patch("'project',g.portzot_poster,","'journey',central_poster_private.journey_state(group_id),'project',g.portzot_poster,")
patch("'journey',central_poster_private.journey_state(group_id),'card',g.portzot_card,","'school',activity.school,'className',coalesce(nullif(activity.class_group,''),activity.grade),'journey',central_poster_private.journey_state(group_id),'card',g.portzot_card,")
print('begin;')
print((root/'finals.sql').read_text())
print((root/'journey.sql').read_text())
print(sql)
print('commit;')
