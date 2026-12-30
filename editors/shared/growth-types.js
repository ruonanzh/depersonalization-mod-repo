// The native catalog and parameter editor are shared. Each page offers only
// conditions and actions accepted by its own base types.
function registerGrowthTypes(catalog, editor) {
  const trait = editor === "trait";
  const fields = catalog.structs;
  catalog.nativeTypes = [];
  function add(k, id, name, hint, params, group) {
    if (trait) id = "MOD.TraitEvent." + id;
    if (editor === "career") id = "MOD.Career_" + id;
    fields[id] = params;
    catalog.nativeTypes.push({id, k, name, hint, add:true, group});
  }
  const f = (k,t,l,h,def) => ({k,t,l,h,def});
  const num = (k,l,h,def=0) => f(k,"int",l,h,def);
  const flag = (k,l,h,def=false) => f(k,"bool",l,h,def);
  const text = (k,l,h) => f(k,"string",l,h);
  const ref = (k,table,l,h) => ({...num(k,l,h),ref:table});
  const list = field => ({...field,list:true});
  const skill = (k="Skill",l="技能") => f(k,"GamePlayEvent.EExploreSkill",l,"选一项技能，例如医学。");
  const attr = (k="Attribute",l="基础属性") => f(k,"EHeroAttribute",l,"选择力量、体质等基础属性。");
  const extra = (k="ExtraAttr",l="额外属性") => f(k,"ERoleExtraAttribute",l,"选择生命、精神等数值。");
  const source = [attr(),skill(),extra()];
  const compare = (k="CompareType") => f(k,"MOD.ECompareType","比较方式","选择实际值与指定值之间的关系。",2);
  const not = flag("Not","反向判断","开启后，不符合条件时才通过。");
  const buff = (k="BuffId") => ref(k,"Buff","状态","选择要检查或改变的状态。");
  const own = flag("IsExit","需要拥有","关闭后，要求角色没有这一项。",true);
  const separate = flag("IgnoreGreatResult","单独处理大成功和大失败","开启后可分别为大成功和大失败添加效果。");
  const check = (id,name,hint,...params) => add(0,id,name,hint,params,"判断条件");
  const act = (id,name,hint,...params) => add(1,id,name,hint,params,"角色变化");
  const branch = (id,name,hint,...params) => add(1,id,name,hint,params,"检定与分支");
  const loot = (id,name,hint,...params) => add(1,id,name,hint,params,"物品与奖励");
  if (editor === "career") {
    const any = flag("SatisfyAny","满足任意一项","开启后，一项符合就通过。关闭时，每一项都要符合。");
    const target = f("TargetType","ECareerTargetType","影响对象","选择所有友方或所有敌方时，按受到魅惑前的阵营判断。");
    const side = [flag("CheckChangeTarget","限定阵营","只检查所选阵营的角色。"),flag("IsAlly","友方","关闭时检查敌人。")];
    catalog.enums.ECareerTargetType = [[0,"自身"],[1,"所有友方"],[2,"所有敌方"],[3,"随机友方"],[4,"随机敌方"]];
    catalog.enums.careerValue = [[0,"无"],[1,"角色完成模组数"],[2,"总完成模组数"],[3,"已解锁神话投影数"],[4,"已解锁伙伴数"],[5,"达成结局数"]];
    catalog.enums.careerItemChange = [[1,"获得"],[2,"移除"]];
    // The game reads all three dice sources when converting an old adjustment.
    for (const field of fields["MOD.ExDiceData"]) field.def = {};
    check("CheckListCheck","组合条件","把几项条件放进一组。组内可以再添加条件组。",any);
    branch("CheckOption","按条件分支","根据判断结果，只执行其中一条分支。",any);
    check("InSceneCheck","检查是否战斗中","区分战斗和探索。",flag("IsInBattle","战斗中","关闭时要求处于战斗外。",true));
    check("SanStateCheck","检查精神状态","按角色当前的精神状态判断。",f("State","ESanState","精神状态","选择触发专注所需的精神状态。",1),not);
    check("ValueCheck","比较成长记录","按完成模组或解锁内容的数量判断。",f("ValueType","careerValue","统计内容","选择要比较的记录。",1),
      compare(),num("CompareValue","比较值","例如选大于等于，填 1 表示至少一次。",1));
    check("FilterCheck","筛选并比较数量","筛选人物、物品或特质，检查数量是否符合要求。",
      ...fields["MOD.Buff_FilterCheck"].map(field => field.k === "CompareType" ? {...field,def:4} :
        field.k === "CompareValue" ? {...field,def:1} : field));
    for (const [prefix,name] of [["Role","角色"],["Battle","战斗"]]) {
      check(prefix+"RecordCheck","检查"+name+"记录","检查记录是否存在，也可以比较记录的次数。",...fields["MOD.Buff_BattleRecordCheck"]);
      act(prefix+"RecordOption","管理"+name+"记录","添加或删除一条"+name+"记录，供其他条件检查。",
        flag("IsAddRecord","添加记录","开启后累加次数和数值。关闭后删除这条记录。",true),
        text("Key","记录名称","与检查这条记录时填写的名称一致。"),num("Count","增加次数","填 1 代表多记录一次。"),
        f("Value","float","增加数值","数值和次数分开记录。例如一次增加 10 点。",0));
    }
    fields["BuffEventData.DiceCheckElement"] = [attr("Attr"),flag("IncludeAllAttr","所有基础属性","接受任一基础属性的检定。"),
      skill("CheckSkill","检定技能"),flag("IncludeAllSkill","所有技能","接受任一技能的检定。"),
      extra(),flag("IncludeAllExtraAttr","所有额外属性","接受任一额外属性的检定。"),
      flag("IncludeCustomSkill","自定义技能","也接受自定义技能的检定。"),
      f("CheckResult","EDiceResult","所需结果","成功包含更好的结果，失败包含更差的结果。选无时只检查项目。只选结果、没指定具体属性或技能时，所有项目都能触发。",2)];
    check("DiceResultCheck","检查投骰结果","在检定后判断是否符合要求。",
      flag("CheckDiceType","限定检定方式","只接受指定方式的检定。"),f("DiceType","MOD.EDiceType","检定方式","选择通常检定或对抗检定。"),
      flag("CheckIsCompare","只看对抗结果","开启后，必须是对抗检定，且结果完全一致。"),
      f("CompareResult","EDiceResult","对抗结果","选择需要的对抗结果。"),
      list(f("DiceCheckElements","BuffEventData.DiceCheckElement","检定项目","任意一项符合即可。只选结果时，接受任意项目。")));
    check("ItemUsageCheck","检查使用物品","在使用物品时检查物品和使用目标。",flag("CheckItemId","限定物品","只在使用指定物品时通过。",true),
      ref("Itemid","Item","指定物品","选择要检查的物品。"),flag("CheckUsageTargets","检查使用目标","有使用目标时，检查其中是否有指定阵营的角色。"),
      flag("HaveAlly","包含友方","关闭时要求目标中有敌人。"));
    check("RoleAttrResultCheck","检查属性变化","在属性变化时，判断变化的项目和方向。",attr("CheckAttr"),skill("CheckSkill"),extra("CheckEx"),
      flag("IsAdd","数值增加","关闭时检查数值减少。"),...side);
    check("BuffChangeCheck","检查状态变化","判断谁获得或失去状态，也可以检查层数。",flag("CheckBuffId","限定状态","只检查指定的状态。",true),buff(),
      flag("CheckBuffEffectType","限定状态性质","例如只看负面状态。"),f("BuffEffectType","MOD.EBuffEffectType","状态性质","选择需要的性质。"),
      flag("CheckBuffChangeType","检查获得或失去","区分添加和移除。"),flag("IsAdd","获得状态","关闭时检查失去状态。"),
      flag("CheckBuffLayerChangeType","检查层数变化","只在状态层数改变时检查。"),flag("IsAddLayer","层数增加","关闭时检查层数减少。"),...side);
    check("CheckNotActionEmeny","敌人尚未行动","检查本轮是否还有排在后面、准备使用战技或法术的敌人。");
    check("DamageCheck","检查伤害","在造成伤害时判断。检查伤害量时，游戏直接比较数值。",
      ...fields["MOD.Buff_DamageCheck"].filter(x=>x.k!=="MonsterSkillId").map(x=>{
        if (x.k==="SkillID") return list(ref("SkillIDs","BattleSkill","限定战技","非空时，只检查这些我方战技造成的伤害。"));
        if (x.k==="WeaponId") return {...x,ref:"Item"};
        if (x.k==="IsMonsterSkill") return {...x,h:"开启时要求敌方战技，关闭时要求我方战技。"};
        return x;
      }));
    act("RoleAttrChange","调整人物属性","修改角色的属性、技能或额外骰。",target,
      list(f("Datas","MOD.ChangeAttrData","数值调整","每项指定要修改的数值和调整量。")),flag("IsRemove","移除已有变化","撤销之前添加的调整。"));
    act("BuffChangeOption","改变状态或层数","让角色获得或失去状态，也可以调整已有状态的层数。",target,
      f("ChangeType","MOD.EAddChangeMode","修改方式","选择添加、移除或改变层数。",1),buff(),
      num("LayerValue","层数变化","正数增加层数，负数减少层数。",1),flag("IgnoreLayerChangeOnFirstRound","首回合不改变层数","从下一回合开始改变层数。"),
      flag("RemoveAllInstances","全部移除","移除目标身上所有同名状态。"));
    loot("ItemChangeOption","增减或抽取物品","选择固定物品，或从列表中随机抽取。",f("ChangeType","careerItemChange","修改方式","选择获得或移除物品。",1),
      flag("AddByRandomPool","随机抽取","从物品池随机抽取，可能重复。"),list(ref("ItemIds","Item","物品列表","选择要获得或移除的物品。")),
      list(ref("RandomItemIds","Item","物品池","添加可以抽到的物品。")),num("RandomCount","抽取数量","每次触发抽几件物品。",1));
    act("TriggerRoleConceptTraitOption","触发信念特质","执行角色的信念特质效果。");
  } else if (trait) {
    const target = f("TargetType","ETraitTargetType","影响对象","选择只有自己生效，还是也影响队友。",1);
    catalog.enums.ETraitTargetType = [[0,"无"],[1,"自身"],[2,"所有友方"],[3,"自身以外的友方"]];
    catalog.enums.EFightResult = [[0,"无"],[1,"我方获胜"],[2,"敌方获胜"]];
    catalog.enums.ECalculationType = [[1,"设为指定值"],[2,"增加"],[3,"减少"]];
    fields["MOD.TraitEvent.ResultTraitFuncData"] = [separate];
    fields["MOD.TraitEvent.TraitOverride"] = [f("Localization_Functin","Localization","替代效果说明","解释信念特质触发后会发生什么。")];
    fields["MOD.TraitEvent.Layer"] = [text("Value","变化层数","填写层数变化，例如 1 或 1D3。")];
    const delta = text("AddValue","变化量","填写增减值，例如 5 或 -2。");
    const remove = flag("IsRemove","撤销已有调整","开启后撤销这项调整，关闭时应用调整。");
    const traitId = (k="TraitId") => ref(k,"Trait","特质","选择受到影响的特质。");
    const counter = text("Key","计数器名称","和记录次数的效果使用同一个名称。");
    const roleTypes = k => list(f(k,"ERoleType","角色类型","选择要匹配的角色类别。"));
    const result = (k="TargetValue") => num(k,"目标值","指定调整后的数值。");
    const max = flag("AddToMax","恢复至上限","开启后直接恢复至上限。");
    check("RoleAttrCheck","比较角色数值","选择一种属性或技能，比较角色当前数值。",extra("EattrType"),attr("EheroType"),skill("EskillType"),compare("Type"),num("TargetValue","比较值","例如选择大于，填 50，达到 51 才满足。"));
    catalog.enums.traitValue = catalog.enums.EDiceValueType.filter(([n]) => n >= 1 && n <= 3);
    const values = i => [f("CheckType"+i,"traitValue","第 "+i+" 项数值来源","选择要比较的技能、基础属性或额外属性。",1),attr("Attr"+i),skill("Skill"+i),extra("ExtraAttr"+i)];
    check("RoleValueCompareCheck","比较自身两项数值","比较自己的两项数值，也可与固定值比较。",
      ...values(1),compare("Type"),flag("CompareWithCustomValue","与固定值比较","关闭时改用自己的第二项数值。"),num("CustomCompareValue","固定值","例如检查生命是否低于 5。"),...values(2));
    check("BuffCheck","拥有状态","检查自己是否有指定状态。",buff("Id"),own);
    check("BattleResultCheck","战斗结果","战斗结束时，判断哪一方获胜。",f("Result","EFightResult","获胜方","选择我方或敌方。",1),not);
    check("RoleCheck","检查角色","检查触发事件的角色是否符合要求。",flag("CheckSelf","检查自身","以特质持有者为检查对象。"),
      flag("IgnoreSelf","排除自己","跳过特质持有者。"),roleTypes("RoleTypes"),
      flag("CheckRoleSide","限定阵营","只接受所选阵营的角色。"),flag("IsAlly","要求友方","关闭后要求敌方。"),
      flag("CheckLifeState","限定生命状态","例如只在角色死亡时执行。"),f("LifeState","ELifeState","生命状态","选择角色必须处于的状态。"),
      flag("CheckSanState","限定精神状态","例如只在角色精神衰弱时执行。"),f("SanState","ESanState","精神状态","选择角色必须处于的精神状态。"));
    check("TraitExitCheck","拥有特质","检查角色是否有指定特质。",traitId("Id"),own);
    check("CounterCheck","检查记录次数","与记录次数效果配合使用。",counter,compare("Type"),num("Count","比较次数","例如至少触发三次。",1));
    check("CurrentStateCheck","是否在战斗中","区分战斗和探索。",flag("IsInBattle","要求战斗中","关闭时要求处于战斗外。"));
    check("TraitRepeateCountCheck","重复获得特质","检查重复获得这项特质的数量或次数。",
      flag("CountCheck","检查次数","比较重复获得的次数。"),num("CompareCount","比较次数","用于和累计次数比较。"),
      flag("TimesCheck","每隔几次触发","累计次数达到指定数的整数倍时触发。"),num("CompareTimes","间隔次数","例如填 3，第 3、6、9 次都能触发。",1),compare());
    check("Trait_FilterCheck","筛选并比较数量","筛选角色、物品或特质，再检查数量。",...fields["MOD.Buff_FilterCheck"]);
    check("AddTeammateCheck","新增队友","检查队伍信息变化是否由加入队友引起。");
    branch("TraitToGameOption","执行剧情步骤","继续添加对白、任务或其他剧情操作。");
    branch("CheckOption","按条件分支","分别设置条件满足和不满足时要做的事。",
      flag("AnyReach","满足任意条件","关闭时需要同时满足全部条件。"),f("CheckSkill","GamePlayEvent.EExploreSkill","追加技能检定","条件满足后还要通过这项检定。选择无可跳过。"));
    branch("DiceResultCheckOption","按检定结果分支","在检定结束后，按这次检定的结果执行效果。",
      f("CheckType","EDiceValueType","检定类型","无表示接受各种检定。"),skill("CheckSkill"),attr("CheckAttr"),extra("CheckExtraAttr"),
      flag("IncludeUniteSkill","包括联合检定","把使用该技能的联合检定也算在内。"),
      f("ConfigResultFuncs","MOD.TraitEvent.ResultTraitFuncData","结果设置","选择是否单独设置大成功和大失败。",{}));
    branch("GrowUpOption","成长检定","检定后根据成长是否成功执行不同效果。",skill("SkillType"),extra("RoleExtra"),text("GrowUpStr","成长值","指定成长幅度，例如 1D3。"));
    branch("RoleAttrResultOption","属性变化时执行","在角色属性变化时，检查变化的数值及方向。",attr("CheckAttr"),skill("CheckSkill"),extra("CheckEx"),
      flag("IsAdd","增加时执行","关闭后在数值减少时执行。"));
    branch("BuffTriggerCheckOption","指定状态触发时执行","在状态触发时，只有指定状态才执行下面的步骤。",buff());
    branch("AddConceptTraitOverrideEffectOption","替换信念特质效果","触发信念特质时改为执行下面的效果。",
      num("Priority","优先级","有多项替代效果时用于决定先后。"),f("OverrideData","MOD.TraitEvent.TraitOverride","替代效果","设置替代效果的说明。",{}));
    act("ActiveBuffOption","获得状态","给角色添加指定状态。",buff());
    act("RemoveBuffOption","移除状态","移除角色携带的指定状态。",buff());
    act("ChangeBuffLayer","改变状态层数","调整已有状态的层数。",buff(),f("LayerCount","MOD.TraitEvent.Layer","变化量","填写层数的变化量。",{}));
    act("Trait_ImmuneBuffOption","免疫状态","选择不再影响角色的状态。",f("Data","MOD.ImmunBuffData","免疫设置","按状态类别或具体状态设置。",{}));
    act("Trait_TriggerSpecificBuffsOption","触发指定状态","让角色拥有的状态响应指定时机。",list(buff("BuffIds")),f("BuffTrigger","EBuffTriggerType","触发时机","执行状态中对应这个时机的效果。"));
    act("ChangeRoleValueDataOption","调整角色属性","调整角色的属性、技能或额外骰。",target,
      list(f("Datas","MOD.ChangeAttrData","数值调整","每项指定一种数值和变化量。")),remove,
      flag("UseCrazyTraitCount","按疯狂特质种类计数","只影响自身的系统属性。每种生效的疯狂特质计算一次。"),
      flag("LimitMinimum","设定下限","限制调整后的最小值。"),num("MinimumValue","最低值","调整后不会低于这个值。"));
    act("SetCharacterFixedValueOption","设置固定值","选择一种属性或技能，设置要保持的数值。",...source,text("FixedValue","固定值","填写要设置的数值。"));
    act("Trait_AddAttrMaxValueOption","调整属性或技能上限","改变所选属性或技能的上限。",...source,delta,remove);
    act("ChangeMaxRoleValueDataOption","改变角色最大值","直接增加数值或按比例调整最大值。",...source,remove,
      flag("ChangeByRatio","按比例调整","关闭时使用固定变化量。"),f("ChangeRatio","float","比例","例如 0.5 表示一半。",1),delta);
    act("ChangeHpToFixValue","设置生命值","将生命值调到指定数值或恢复至上限。",max,result());
    act("ChangeMpToFixValue","设置法术值","将法术值调到指定数值或恢复至上限。",max,result());
    act("ChangeSanToFixValue","设置精神值","将精神值调到指定数值。",result(),flag("ShowChangeTip","显示变化提示","让玩家看到变化提示。"));
    act("RecoverOption","恢复生命","指定恢复量，或直接回满。",flag("IsRecoverAll","回满生命","开启后恢复到当前上限。"),num("RecoverValue","恢复量","增加多少生命值。",1));
    act("OverrideMaxHpOption","设置生命上限","直接设置最大生命值。",num("MaxHp","生命上限","填写新的生命上限。",1));
    act("SetLifeStateOption","设置生命状态","让角色进入指定的生命状态。",f("State","ELifeState","生命状态","选择新的生命状态。"),flag("EnableFracture","允许骨折","启用骨折相关处理。",true));
    act("ChangeRandomSkillOption","改变随机技能","从允许的技能中随机选择。",num("Value","变化量","技能增加或减少多少。"),flag("ChangeProSkill","包括职业技能","允许选中职业技能。"),flag("ChangeUnproSkill","包括其他技能","允许选中非职业技能。"));
    act("ChangeRandomAttrOption","改变随机基础属性","随机选择一项或多项基础属性进行调整。",
      flag("IsAdd","增加数值","关闭后减少数值。"),text("ChangeValue","变化量","填写数值或骰子，例如 1D3。"),num("ChangeCount","属性数量","要调整几项属性。",1),
      flag("TrackSource","记录来源","记录由这项特质造成的变化。"),flag("ChangeMinimumAttr","选择最低属性","优先调整数值最低的属性。"));
    act("AddTraitOption","获得特质","给角色添加一项特质。",traitId());
    act("AddRandomTraitOption","随机获得特质","从候选池或指定类型随机选取。",
      flag("IsUsePool","从列表抽取","关闭后按特质类别选取。"),list(traitId("Ids")),f("Type","MOD.ETraitType","特质类别","只从这个类别中抽取。"),num("Count","抽取数量","抽取几项特质。",1));
    act("WakeOrSleepOption","唤醒或沉睡特质","切换其他特质的生效状态。",
      flag("RandomSwitchNoCostTrait","随机切换无消耗特质","从无需消耗的特质中选择。"),flag("RandomSwitchCrazyTrait","随机切换疯狂特质","从疯狂特质中选择。"),
      num("CrazyTraitSwitchCount","疯狂特质数量","切换几项疯狂特质。",1),flag("IsSleep","使特质沉睡","关闭后唤醒特质。",true),
      f("Type","MOD.ETraitType","特质类型","选择要切换的类型。"),traitId("Id"),num("Count","切换数量","切换几项特质。",1));
    act("CounterOption","记录次数","按名称记录，供后续条件读取。",counter,num("Count","次数变化","每次增加或减少多少次。",1));
    act("TriggerCrazyTraitEffectOption","推进疯狂特质沉睡","增加指定疯狂特质的沉睡进度。",traitId());
    act("SaveMaxSanLimitOption","记录精神值上限","保存此时的精神值上限。");
    act("SetNeedUnlockAllOption","设置解锁要求","设置是否需要解锁所有选项。",flag("NeedUnlockAll","全部解锁","开启后要求解锁所有选项。"));
    act("Trait_ComeByDayAndComeOutByNightEffectOption","昼伏夜出","原版昼伏夜出的特定效果。配合增加经历时使用。");
    act("Trait_ChangeInterludeTimePointOption","改变幕间时空点","影响幕间可以使用的时空点数。",num("ChangeValue","变化量","填正数增加，负数减少。"));
    const items = list(ref("Items","Item","物品","添加可获得的物品。"));
    loot("AddItemOption","获得物品","给角色添加列表中的物品。",items);
    loot("AddRandomItemOption","随机获得物品","从指定物品池中抽取。",num("AddCount","数量","抽取几件物品。",1),list(ref("ItemPool","Item","物品池","可以抽到的物品。")));
    loot("UnequipItemOption","卸下装备","卸下指定部位的装备。",list(f("ItemAttrs","EItemAttr","装备部位","选择要卸下的装备。")));
    loot("Trait_ItemChargeChangeOption","改变物品充能","修改指定角色持有的物品充能。",target,
      ref("ItemId","Item","物品","指定要修改的物品。"),flag("ChangeRandomItemCharge","随机选择物品","从适用的物品中随机选取。"),
      f("CalculateType","ECalculationType","计算方式","直接设置，或在现有充能上增加、减少。",2),num("Value","充能量","计算时使用的充能数。",1),
      flag("ChangeEquipItem","改变已装备物品","处理角色装备的物品。"),flag("EnableReplaceConfig","使用替代配置","允许使用物品的替代充能配置。"),
      flag("OnlyBelowMaxCharge","仅处理未充满的物品","充能已满时跳过。"));
    loot("Trait_AdditionalBattleSuccessGetItemOption","战斗胜利额外掉落","设置战斗胜利后获得的额外物品。",items,
      flag("IsRandomGet","随机抽取","关闭后获得列表中的全部物品。"),num("RandomGetCount","抽取数量","抽取几件物品。",1),
      flag("RepeatByEnemyType","按敌人类型重复","根据符合要求的敌人重复发放。"),roleTypes("RoleTypeLimits"),remove);
    loot("Trait_ItemProcessGreatSuccessNoCostOption","加工大成功免材料","在物品加工检定后使用，大成功时不消耗材料。");
    loot("Trait_ItemProcessExtraSameItemOption","加工成功额外获得成品","在物品加工成功后使用。",num("AdditionalItemCount","额外件数","每次额外获得几件。",1),num("MaxTriggerCountPerRecipe","每种配方上限","同一队伍每种配方最多触发几次。填 0 不限次数。",1));
    loot("AddMagicOption","学会法术","学会指定或随机抽到的法术。",flag("IsRandom","随机抽取","关闭时指定一个法术。"),
      f("Magic","MOD.NameToId","法术","选择要学会的法术。",{Type:8}),num("RandomCount","抽取数量","抽取几个法术。",1),
      flag("DrawAtCharacterCreation","创建角色时抽取","使用下方的建卡法术池。"),
      list(ref("CharacterCreationMagicPool","Magic","建卡法术池","可抽取的法术。")),list(ref("ExcludedMagicIds","Magic","排除的法术","不参与抽取。")));
  } else {
    // Reuse the check selector's explanations and default shapes inside the event dialog.
    const checkPath = "Opts[].Data.BestChecks[]", passPath = "Opts[].Data.PassSelects[]";
    for (const [type, path] of [
      ["CheckSelectOperationData","Opts[].Data"], ["SkillSelectData",checkPath],
      ["MOD.CheckData",checkPath+".UseCheck"], ["MOD.ExtraDiceValueData",checkPath+".UseCheck.ExtraDiceValue"],
      ["ItemAttrSelectPassSelectData",passPath], ["MOD.ExtraAttributeValue",passPath+".Attrs[]"],
    ]) for (const field of fields[type]) {
      const r = sheetBook.field(path+"."+field.k);
      if (r) Object.assign(field,{l:r.name,h:r.help});
      if (field.k === "UseCheck" || field.k === "ExtraDiceValue") field.def = {};
      if (field.k === "Items") field.def = {Type:9};
    }
    const cost = sheetBook.newEntry(passPath+".Attrs",undefined,{});
    for (const field of fields["MOD.ExtraAttributeValue"]) field.def = cost[field.k];
    const all = flag("CheckAllAlly","检查所有友方","关闭时只检查当前角色。");
    const kind = [f("BuffType","MOD.EBuffType","状态类型","选择要检查的状态类别。"),f("BuffEffectType","MOD.EBuffEffectType","状态性质","选择增益、减益等。")];
    const buffCheck = [flag("IsExist","需要携带","关闭时要求没有这种状态。",true),flag("CheckBuffType","按类别检查","关闭时只检查指定的状态。"),buff(),...kind];
    const value = [...source,compare(),flag("CompareWithMaxValue","与上限比较","用上限的一定比例作为比较值。"),f("MaxValueRatio","float","上限比例","例如 0.5 表示上限的一半。",1),
      flag("CompareWithOtherAttr","与其他数值比较","使用另一项属性或技能作为比较值。"),attr("CompareAttribute","比较用的基础属性"),skill("CompareSkill","比较用的技能"),extra("CompareExtraAttr","比较用的额外属性"),
      num("CompareValue","比较值","例如选择小于并填 5，实际值低于 5 时满足。")];
    const change = f("ChangeType","MOD.EAddChangeMode","变化方式","选择获得或移除。状态还可以修改层数。",1);
    const ids = list(ref("ItemIds","Item","物品","选择要处理的物品。"));
    fields.InitiativeResultFuncData = [separate];
    check("Initiative_ConvertToGameBranchCheck","检查剧情条件","从剧情条件里选择一项，例如某个任务是否完成。");
    check("Initiative_CareerSpecialSkillUnlockCheck","职业特殊技能已解锁","检查角色是否解锁指定技能。",ref("SkillId","ExploreInitiativeSkill","探索技能","选择要检查的技能。"),not);
    check("Initiative_RoomEnemyPursueCheck","房间中有人警戒","检查当前房间内是否有处于警戒状态的人物。");
    check("Initiative_TargetLifeStateCheck","目标生命状态","检查所选角色的生命状态。",f("State","ELifeState","生命状态","选择希望目标处于的状态。"),not);
    check("Initiative_TargetSanStateCheck","目标精神状态","检查所选角色的精神状态。",f("State","ESanState","精神状态","选择希望目标处于的精神状态。"),not);
    check("Initiative_SelfValueCheck","角色数值","选择一种属性或技能，与指定值比较。",...value,flag("IsRoundCompareType","与上回合比较","和上回合的同一项数值比较。"),all);
    check("Initiative_BuffCheck","角色携带状态","检查使用者或全队是否带有指定状态。",...buffCheck,all);
    check("Initiative_TeammateStateCheck","有角色受伤","检查队伍是否需要治疗。");
    check("ChooseRole_BuffCheck","目标携带状态","限定目标需要携带或没有某种状态。",...buffCheck);
    check("ChooseRole_SelfValueCheck","目标数值","比较待选角色的一项技能或属性。",...value);
    check("ChooseRole_TeammateStateCheck","目标已受伤","只允许选择需要治疗的角色。");
    branch("Initiative_ConvertToGameOption","执行剧情步骤","添加对白、任务或其他剧情操作。");
    branch("CheckInitiativeOption","按条件分支","分别添加条件满足和不满足时的效果。");
    branch("CheckSelectInitiativeOption","选择技能检定","指定谁来检定和可用的方式。目标条件和各档结果在事件卡里设置。",
      flag("IsOnlyHero","仅玩家检定","开启后只由玩家本人检定。",true),flag("EnableSelectRole","选择检定人物","允许玩家选择由谁检定。"),
      flag("IsCanBack","允许返回","选择人物时可以取消。",true),f("Data","CheckSelectOperationData","检定方式","按适合程度添加技能或属性。",{}),
      f("ResultData","InitiativeResultFuncData","结果设置","按检定结果选择分支。",{}));
    act("ChangeValueInitiativeOption","改变角色数值","改变属性或技能。",attr(),skill(),extra("ExtraAttribute"),text("Value","变化量","填写数值或骰子，例如 1D3。"),
      flag("IsTemp","临时调整","只在临时效果期间改变。"),flag("IsTrackSource","记录来源","记录此次变化由哪项技能造成。"));
    act("BuffChangeInitiativeOption","改变状态或层数","给角色添加或移除状态，也可以更改层数。",change,buff(),num("LayerValue","层数","指定层数变化。",1),
      flag("IgnoreLayerChangeOnFirstRound","首回合忽略层数变化","开启后首回合不调整层数。"),flag("RemoveSpecificTypeBuff","按类别移除","开启时移除符合下列类别的状态。"),
      ...kind,flag("ChangeRoomActiveNpcBuff","改变房间内人物的状态","处理当前房间中正在活动的人物。"),flag("RemoveAllInstances","移除全部同名状态","移除相同编号的所有状态。"));
    act("HealingInitiativeOption","抢救","恢复生命并移除指定状态。",text("RecoverHp","恢复生命","填写数值或骰子，例如 1D3。"),
      num("RemoveBuffCount","移除状态数量","最多移除几项状态。"),list(buff("CanRemoveBuffList")));
    act("DirectDamageInitiativeOption","造成伤害","向目标结算一次伤害。",f("Damage","MOD.DamageData","伤害设置","指定伤害类型、数值和演出。",{}),
      flag("IsMaxDamage","取最大伤害","按可造成的最大值结算。"),flag("IsDirectDamage","直接伤害","按游戏的直接伤害方式结算。"),
      flag("IsCritical","暴击","按暴击结算。"),f("DamageRatio","float","伤害倍率","1 表示原始伤害。",1),flag("IsBuffLayer","按状态层数计算","根据指定状态的层数计算伤害。"),buff(),
      flag("IsAwait","等待伤害结算","结算后再继续。",true));
    act("Initiative_TriggerRoleConceptTraitOption","触发信念特质","执行角色的信念特质效果。");
    act("WaitRoundInitiativeOption","等待回合","让角色等待一个回合。");
    act("ShowTipOption","显示提示","在画面上显示一条提示。",f("Loc","Localization","提示文字","填写玩家会看到的内容。"));
    loot("Initiative_ItemChangeOption","改变物品","获得或移除列表中的物品。",change,ids,
      flag("AddByRandomPool","随机获得","从下方列表中随机选择物品。"),list(ref("RandomItemIds","Item","随机物品池","添加可能抽到的物品。")));
    loot("Initiative_ItemChargeChangeOption","改变物品充能","调整指定物品的剩余使用次数。",flag("ChangeAllEquips","处理全部装备","开启后对装备中的物品生效。"),ids,
      num("ChangeCount","变化量","增加或减少几次充能。",1),num("ChargeLimit","充能上限","限制充能能达到的最大值。"));
  }
}
registerGrowthTypes(eventCatalog, sheetDefinition.id);

// Keep inactive fields on disk. These switches only change the controls shown.
function growthFieldVisible(type, key, o) {
  const oneOf = (...keys) => !keys.includes(key) || !!o[key] || !keys.some(k => o[k]);
  switch (type) {
    case "MOD.ChangeAttrData":
      if (key === "ExDiceData") return Object.values(o[key] || {}).some(x => x?.Type);
      if (["RoleAttr","RoleExAttr","RoleSkill","RoleSystemAttr"].includes(key)) return !!o[key]?.Type;
      break;
    case "MOD.Career_DiceResultCheck":
      if (key === "CheckIsCompare") return !!o.CheckIsCompare || !o.CheckDiceType || o.DiceType !== 1;
      if (key === "CheckDiceType") return !!o.CheckDiceType || !o.CheckIsCompare;
      if (key === "DiceType") return !!o.CheckDiceType && !o.CheckIsCompare;
      if (key === "CompareResult") return !!o.CheckIsCompare;
      if (key === "DiceCheckElements") return !o.CheckIsCompare;
      break;
    case "MOD.Career_ItemUsageCheck":
      if (key === "Itemid") return !!o.CheckItemId;
      if (key === "HaveAlly") return !!o.CheckUsageTargets;
      break;
    case "MOD.Career_BuffChangeCheck":
      if (key === "BuffId") return !!o.CheckBuffId;
      if (key === "BuffEffectType") return !!o.CheckBuffEffectType;
      if (key === "IsAdd") return !!o.CheckBuffChangeType;
      if (key === "IsAddLayer") return !!o.CheckBuffLayerChangeType;
      return key !== "IsAlly" || !!o.CheckChangeTarget;
    case "MOD.Career_RoleAttrResultCheck":
      if (key === "IsAlly") return !!o.CheckChangeTarget;
      return oneOf("CheckAttr","CheckSkill","CheckEx");
    case "MOD.Career_DamageCheck": {
      if (key === "IgnoreDamageValue") return !!o.IgnoreDamageValue || !o.CheckDamageValue;
      if (!o.IgnoreDamageValue && o.CheckDamageValue && !/DamageValue|Compare/.test(key)) return false;
      const sources = ["SkillIDs","CheckDamageType","DamageAttr","CheckWeapon","CheckMonsterSkill","CheckAttacker","CheckTarget","CheckAllySide"];
      const source = sources.find(k => k === "SkillIDs" ? o.SkillIDs?.length : o[k]);
      if (source && sources.includes(key)) return key === source;
      return buffFieldVisible("MOD.Buff_DamageCheck",key,o);
    }
    case "MOD.Career_RoleRecordCheck":
    case "MOD.Career_BattleRecordCheck":
      return buffFieldVisible("MOD.Buff_BattleRecordCheck",key,o);
    case "MOD.Career_RoleRecordOption":
    case "MOD.Career_BattleRecordOption":
      return buffFieldVisible("MOD.Buff_BattleRecordOption",key,o);
    case "MOD.Career_BuffChangeOption":
      if (key === "RemoveAllInstances") return o.ChangeType === 2;
      if (key === "LayerValue" || key === "IgnoreLayerChangeOnFirstRound") return o.ChangeType === 3;
      break;
    case "MOD.Career_ItemChangeOption":
      if (key === "ItemIds") return !o.AddByRandomPool;
      if (key === "RandomItemIds" || key === "RandomCount") return !!o.AddByRandomPool;
      break;
    case "MOD.TraitEvent.ChangeRoleValueDataOption":
      if (key === "TargetType") return !o.UseCrazyTraitCount;
      if (key === "LimitMinimum") return !!o.UseCrazyTraitCount;
      if (key === "MinimumValue") return !!o.UseCrazyTraitCount && !!o.LimitMinimum;
      break;
    case "MOD.TraitEvent.RoleAttrCheck": return oneOf("EattrType", "EheroType", "EskillType");
    case "MOD.TraitEvent.RoleAttrResultOption": return oneOf("CheckAttr", "CheckSkill", "CheckEx");
    case "MOD.TraitEvent.GrowUpOption": return oneOf("SkillType", "RoleExtra");
    case "MOD.TraitEvent.ChangeMaxRoleValueDataOption":
      if (key === "ChangeRatio") return !!o.ChangeByRatio;
      if (key === "AddValue") return !o.ChangeByRatio;
      return oneOf("Attribute", "Skill", "ExtraAttr");
    case "MOD.TraitEvent.SetCharacterFixedValueOption":
    case "MOD.TraitEvent.Trait_AddAttrMaxValueOption":
      return oneOf("Attribute", "Skill", "ExtraAttr");
    case "MOD.TraitEvent.RoleCheck":
      if (key === "IgnoreSelf") return !o.CheckSelf;
      if (key === "IsAlly") return !!o.CheckRoleSide;
      if (key === "LifeState") return !!o.CheckLifeState;
      if (key === "SanState") return !!o.CheckSanState;
      break;
    case "MOD.TraitEvent.RoleValueCompareCheck":
      if (key === "CustomCompareValue") return !!o.CompareWithCustomValue;
      if (key.endsWith("2") && o.CompareWithCustomValue) return false;
      if (/^(Skill|Attr|ExtraAttr)[12]$/.test(key)) {
        const n = key.at(-1);
        return key.slice(0,-1) === ["","Skill","Attr","ExtraAttr"][o["CheckType"+n] || 1];
      }
      break;
    case "MOD.TraitEvent.TraitRepeateCountCheck":
      if (key === "TimesCheck") return !o.CountCheck;
      if (key === "CountCheck") return !o.TimesCheck || !!o.CountCheck;
      if (key === "CompareTimes") return !!o.TimesCheck && !o.CountCheck;
      return !!o.CountCheck;
    case "MOD.Career_FilterCheck":
    case "MOD.TraitEvent.Trait_FilterCheck":
      return buffFieldVisible("MOD.Buff_FilterCheck",key,o);
    case "MOD.TraitEvent.DiceResultCheckOption":
      if (key === "ConfigResultFuncs") return !!o.ConfigResultFuncs || !o.ResultFuncs;
      if (key === "CheckSkill" || key === "IncludeUniteSkill") return o.CheckType === 1;
      if (key === "CheckAttr") return o.CheckType === 2;
      if (key === "CheckExtraAttr") return o.CheckType === 3;
      break;
    case "MOD.TraitEvent.AddMagicOption":
      if (key === "Magic") return !o.IsRandom;
      if (key === "ExcludedMagicIds") return !!o.IsRandom && !o.DrawAtCharacterCreation;
      if (key === "CharacterCreationMagicPool") return !!o.IsRandom && !!o.DrawAtCharacterCreation;
      return key === "IsRandom" || !!o.IsRandom;
    case "MOD.TraitEvent.Trait_ItemChargeChangeOption":
      if (key === "ItemId") return !o.ChangeRandomItemCharge;
      if (key === "OnlyBelowMaxCharge") return !!o.ChangeRandomItemCharge;
      break;
    case "MOD.TraitEvent.Trait_AdditionalBattleSuccessGetItemOption":
      if (key === "RandomGetCount") return !!o.IsRandomGet;
      if (key === "RoleTypeLimits") return !!o.RepeatByEnemyType;
      break;
    case "MOD.TraitEvent.ChangeHpToFixValue":
    case "MOD.TraitEvent.ChangeMpToFixValue": return key !== "TargetValue" || !o.AddToMax;
    case "MOD.TraitEvent.RecoverOption": return key !== "RecoverValue" || !o.IsRecoverAll;
    case "MOD.TraitEvent.AddRandomTraitOption":
      if (key === "Ids") return !!o.IsUsePool;
      if (key === "Type") return !o.IsUsePool;
      break;
    case "ChangeValueInitiativeOption": return oneOf("Attribute","Skill","ExtraAttribute");
    case "ChooseRole_SelfValueCheck":
    case "Initiative_SelfValueCheck":
      if (key === "CompareValue") return !(o.CompareWithMaxValue || o.IsRoundCompareType || o.CompareWithOtherAttr);
      if (key === "MaxValueRatio") return !!o.CompareWithMaxValue && !o.IsRoundCompareType;
      if (key === "IsRoundCompareType") return !!o.IsRoundCompareType || !(o.CompareWithOtherAttr || o.CompareWithMaxValue);
      if (key === "CompareWithOtherAttr") return !(o.CompareWithMaxValue || o.IsRoundCompareType);
      if (key === "CompareWithMaxValue") return !o.IsRoundCompareType && (!o.CompareWithOtherAttr || !!o.CompareWithMaxValue);
      if (["CompareAttribute","CompareSkill","CompareExtraAttr"].includes(key))
        return !!o.CompareWithOtherAttr && oneOf("CompareAttribute","CompareSkill","CompareExtraAttr");
      return oneOf("Attribute","Skill","ExtraAttr");
    case "ChooseRole_BuffCheck":
    case "Initiative_BuffCheck":
      if (key === "BuffId") return !o.CheckBuffType;
      if (key === "BuffType" || key === "BuffEffectType") return !!o.CheckBuffType;
      break;
    case "CheckSelectInitiativeOption": return key !== "EnableSelectRole" || !o.IsOnlyHero;
    case "MOD.ExtraDiceValueData":
      if (key === "Value") return !o.IsCover;
      if (key === "OverrideValue") return !!o.IsCover;
      break;
    case "MOD.ExtraAttributeValue":
      if (key === "ConfigStr") return !!o.IsRandomVaule;
      if (key === "ChangeValue") return !o.IsRandomVaule;
      break;
    case "DirectDamageInitiativeOption": return key !== "BuffId" || !!o.IsBuffLayer;
    case "Initiative_ItemChargeChangeOption":
      if (key === "ItemIds") return !o.ChangeAllEquips;
      if (key === "ChargeLimit") return o.ChangeCount > 0;
      break;
    case "Initiative_ItemChangeOption":
      if (key === "ItemIds") return !o.AddByRandomPool;
      if (key === "RandomItemIds") return !!o.AddByRandomPool;
      break;
    case "BuffChangeInitiativeOption":
      if (key === "LayerValue" || key === "IgnoreLayerChangeOnFirstRound") return o.ChangeType === 3;
      if (key === "RemoveSpecificTypeBuff") return o.ChangeType === 2;
      if (key === "RemoveAllInstances") return o.ChangeType === 2 && !o.RemoveSpecificTypeBuff;
      if (key === "BuffType" || key === "BuffEffectType") return o.ChangeType === 2 && !!o.RemoveSpecificTypeBuff;
      if (key === "BuffId") return o.ChangeType !== 2 || !o.RemoveSpecificTypeBuff;
      break;
  }
  return true;
}
