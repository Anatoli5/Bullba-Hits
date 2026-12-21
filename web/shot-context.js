/* Interpret recorded evidence without changing the original battle files. */
(function(root){
  'use strict';
  // Client 2.4 SHELL_TYPES_LIST; new records also carry shellKind explicitly.
  var kinds=['HOLLOW_CHARGE','HIGH_EXPLOSIVE','ARMOR_PIERCING','ARMOR_PIERCING_HE','ARMOR_PIERCING_CR','SMOKE'];
  function point(m,p){return [0,1,2].map(function(i){return m[i]*p[0]+m[i+4]*p[1]+m[i+8]*p[2]+m[i+12];});}
  function distance(a,b){return Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);}
  function same(a,b){return a.kind===b.kind&&a.name===b.name&&a.caliber===b.caliber&&a.penetration100===b.penetration100&&a.speed===b.speed&&a.vehicleMode===b.vehicleMode;}
  /* --- The shooter's two modes (outputs/mode-shell-modifiers-2026-09-22.md, P2-P4) -----------------
     Six vehicles of client 2.4.0.1 are built twice and really fire another shell in their second mode:
     five German tanks with the mechanic `shellParamsSwitcher` (AP/APCR normalisation 5/2 -> 10/7 deg,
     ricochet 70 -> 75 deg, HEAT jet loss 0.5 -> 0.2 per metre, alpha 40-45 lower) and the Gorilla with
     `lowChargeShot` (alpha 800 -> 390, penetration 305 -> 255, speed 900 -> 700, and another effects id).
     Since 22.09 the recorder writes the other mode's list beside the one the client handed it:
     attacker.modeShells with attacker.modeShellsMode, and attacker.vehicleMode for availableShells.
     VEHICLE_MODE: 0 default, 1 siege. A record without those fields behaves exactly as it did. */
  var MODE_DEFAULT=0,MODE_SIEGE=1;
  // VEHICLE_SIEGE_STATE (constants.pyc 4166-4182, read in this client): DEFAULT_MODE = {0 DISABLED,
  // 1 SWITCHING_ON}, SIEGE_MODE = {2 ENABLED, 3 SWITCHING_OFF, 4 PILLBOX_ENABLED}. The mode flips at the
  // END of switching on and the START of switching off, and the gun is blocked while switching, so no
  // shot can straddle the change.
  function modeOfSiegeState(state){return state<=1?MODE_DEFAULT:MODE_SIEGE;}
  /* --- The live state of the shooter's gun (outputs/own-gun-state-2026-09-22.md, owner 22.09) --------
     From 0.7.25 the recorder writes the state of the gun mechanics the shooter's vehicle
     really carries: `gunState` on the tracer - the instant the shell leaves the barrel - and
     `attacker.gunStateAtImpact` up to a second later, exactly the pair and the precedence the siege state
     already uses. Private fields are written for the player's own shot only ("you know whether you pressed
     the ability or not"); for every other vehicle it is the half the server replicates to everybody. A
     record without the fields is read exactly as it was. */
  // Object 432U is the one vehicle of client 2.4.0.1 with chargeShot. damageFactorsPerLevel = 1 1.045
  // 1.177 1.244 comes from its own <mechanics> section, and the client multiplies the shell's base damage
  // by damageFactorsPerLevel[level] - `level` is the 0-based index into that list, and maxLevel is
  // len(timePerLevel) - 1 = 3 (ChargeShotMechanicWidget and ChargeShotParams of client 2.4.0.1).
  var CHARGE_SHOT_FACTORS=[1,1.045,1.177,1.244];
  // LowChargeShotReloadingState (constants.pyc 5905, read in this client): 0 NONE, 1 INITIAL_RELOAD,
  // 2 LOW_CHARGE, 3 ALMOST_FINISHED, 4 FULL_CHARGE, 5 QUICK_RELOAD, 6 EMPTY. The public half carries the
  // same numbers in `visualState` (LOW_CHARGE_SHOT_CONSTS). Only the two that name a charge are used.
  var LOW_CHARGE=2,FULL_CHARGE=4;
  function chargeStateOf(state){var s=state&&state.chargeShot;return s?(s.privateState||s.publicState||null):null;}
  function lowChargeOf(state){
    var s=state&&state.lowChargeShot;if(!s)return null;
    var v=s.privateState?Number(s.privateState.reloadingState):s.publicState?Number(s.publicState.visualState):NaN;
    return v===LOW_CHARGE?LOW_CHARGE:v===FULL_CHARGE?FULL_CHARGE:null;
  }
  // Which of the two descriptors a recorded gun state names, or null when it names neither. The Gorilla's
  // low charge is its second descriptor and LowChargeShotReloadingState is the client's own named constant,
  // so that reading is as good as the siege state. The five German switchers' publicStatus.isActive is a
  // plain flag whose DIRECTION is still to confirm in a real battle, so it is kept apart and read only
  // after the siege state of the shot and of the impact have both had their say.
  function modeOfGunState(state){
    var low=state&&typeof state==='object'?lowChargeOf(state):null;
    return low===null?null:low===LOW_CHARGE?MODE_SIEGE:MODE_DEFAULT;
  }
  function modeOfSwitcher(state){
    var sw=state&&typeof state==='object'&&state.shellParamsSwitcher&&state.shellParamsSwitcher.publicStatus;
    return sw&&typeof sw.isActive==='boolean'?(sw.isActive?MODE_SIEGE:MODE_DEFAULT):null;
  }
  // One short line per mechanic the record carries. Nothing here invents a meaning for a packed status:
  // the charge level and the low/full charge are the client's own named values, everything else is shown
  // as the number the client gave, and the page changes no figure for it.
  function gunNotes(state,from){
    if(!state||typeof state!=='object')return [];
    var out=[],tail=from==='impact'?' (state at the impact)':'';
    var charge=chargeStateOf(state);
    if(charge&&Number.isFinite(Number(charge.level))){
      var lvl=Number(charge.level),f=CHARGE_SHOT_FACTORS[lvl];
      out.push(f>0?'Charge level '+(lvl+1)+' of '+CHARGE_SHOT_FACTORS.length+': ×'+f+' alpha'
        :'Charge level '+(lvl+1));
    }
    var low=lowChargeOf(state);
    if(low!==null)out.push(low===LOW_CHARGE?'Low charge shot':'Full charge shot');
    var sw=state.shellParamsSwitcher&&state.shellParamsSwitcher.publicStatus;
    if(sw&&typeof sw.isActive==='boolean')out.push(sw.isActive?'Shell parameters switched on':'Shell parameters switched off');
    var heat=state.overheatStacks;
    if(heat&&Number.isFinite(Number(heat.curLevel)))out.push('Overheat level '+Number(heat.curLevel)+' (no change to penetration or alpha)');
    var prop=state.propellantAfterburnerGun&&state.propellantAfterburnerGun.status;
    if(prop&&Number.isFinite(Number(prop.chargeStageID)))out.push('Propellant charge stage '+Number(prop.chargeStageID));
    var burst=state.chargeableBurst;
    if(burst&&typeof burst.isBurstActive==='boolean')out.push(burst.isBurstActive?'Burst active':'Burst not active');
    var bustle=state.bustleFeed&&state.bustleFeed.status;
    if(bustle&&Number.isFinite(Number(bustle.state)))out.push('Bustle feed state '+Number(bustle.state));
    var calib=state.shellCalibration;
    if(calib&&Number.isFinite(Number(calib.status)))out.push('Shell calibration state '+Number(calib.status));
    var second=state.secondaryGun;
    if(second&&Number.isFinite(Number(second.gunInstallationIndex)))out.push('Secondary gun installation '+Number(second.gunInstallationIndex));
    return tail?out.map(function(line){return line+tail;}):out;
  }
  // A copy of a candidate with the charge's factor on its alpha. The recorded arrays are never touched:
  // they belong to the battle file and the page reads them again for the next hit.
  function withCharge(c,factor){
    var out={},k;for(k in c)if(Object.prototype.hasOwnProperty.call(c,k))out[k]=c[k];
    if(Number(out.alpha)>0){out.alpha=Math.round(Number(out.alpha)*factor);out.chargeFactor=factor;}
    // The far value goes with it, or a shell whose two values were equal would seem to lose damage with range.
    if(Number(out.alphaFar)>0&&out.chargeFactor)out.alphaFar=Math.round(Number(out.alphaFar)*factor);
    return out;
  }
  // A candidate's alpha at the shot's range: the client's law, which lives in ballistics.js (the page loads it
  // first; BACKLOG № 32). Only the Polish smoothbore APCR lose damage with range; a shell without alphaFar, a hit
  // without a range and a caller that has not loaded ballistics.js all get the shell's own alpha.
  function alphaAt(c,range){var B=root.ArmorBallistics;return B&&B.alphaAt?B.alphaAt(c,range):Number(c.alpha)||0;}
  /* THE BORKENKÄFER'S MARK ON THE TARGET (BACKLOG 38, 23.09). The leKpz Borkenkäfer's targetDesignator arms its next
     shot; a hit on a spotted target marks it for spottedMarkedTime 10 s (12.5 with the full skill tree), and a marked
     vehicle takes damageIncomeFactor ×1.1 of the damage of every shell - from ANY shooter - ×1.15 with the marker's
     full tree (client 2.4.0.1 G188_LeKpz_Borkenkafer.xml and common/vehicle_mechanics.xml, docs/KNOWLEDGE.md section 4).
     The factor is applied by the server (IncomingDamageModifier is empty in the client); whose tree the marker had,
     the record cannot tell, so the window is ×1.1…×1.15. Since the build after 0.7.29 the recorder reads the mark the
     target carries at the impact (target.designatorMark {creatorID, startTime, endTime}, server time); it is active
     when it ends after the hit's own gameTime. Whether the marking shot itself gets the bonus is not known - so the
     damage window only WIDENS: its top rises ×1.15, its bottom stays. Returns null for every hit without an active mark,
     which is every record written before that build. */
  var MARK_FACTOR=1.1,MARK_FACTOR_TREE=1.15;
  function markOf(hit){
    var m=hit&&hit.target&&hit.target.designatorMark,at=hit&&hit.gameTime!==null&&hit.gameTime!==undefined?Number(hit.gameTime):NaN;
    if(!m||!Number.isFinite(at))return null;
    var end=Number(m.endTime);
    if(!(Number.isFinite(end)&&end>at))return null;
    return {creatorID:m.creatorID,startTime:Number(m.startTime),endTime:end,left:end-at,low:MARK_FACTOR,high:MARK_FACTOR_TREE};
  }
  // The top of a damage window on a marked target: ×MARK_FACTOR_TREE, else ×1.
  function markTop(mark){return mark&&mark.high>1?mark.high:1;}
  // The server scales every shot's (velocity, gravity) by some k, so |v| alone does not name a shell -
  // but v/sqrt(g) cancels k and equals the descriptor's speed/sqrt(gravity) exactly. Measured over the
  // owner's 5352 tracers, 22.09: 94.5 % match one of the shooter's own shells inside 0.1 %. The tolerance
  // is 2.5 %, not the 0.5 % first tried: the Tesak's tracers sit a flat 2 % off its descriptor (114 hits of
  // 60 battles, cause unknown), and every real mismatch measured is far outside - the Gorilla's charge
  // 14 %, event shells more. At 0.5 % the pass called 255 hits assumed, at 2.5 % 139, and the difference
  // was the Tesak plus two B-C 155 58 hits (offline pass, 22.09).
  var BALLISTIC_TOLERANCE=.025;
  function ratioOf(c){return c&&c.speed>0&&c.gravity>0?c.speed/Math.sqrt(c.gravity):null;}
  /* The shell velocity nodes of the tier-XI skill trees (B6, 23.09): client 2.4.0.1
     common/post_progression/veh_skill_configs/<Vehicle>_modifications.xml, `descrAttrs/shot<N>/speed`, N the index of
     the shot in the gun's own list (components/guns.xml of the nation). A node adds its value to the shell's XML speed
     and shotSpeedProcessor scales it by projectileSpeedFactor 0.8, as _readShot scales the speed itself (the Gorilla's
     low-charge APCR records 760 = 900·0.8 + 50·0.8), so the descriptor's speed rises by 0.8 × the node while gravity
     stays - and v/sqrt(g) by (v + 0.8·node) / v. The tree is the player's own progress: nothing in a record says
     whether he had the node, so a tracer that matches either the stock shell or the shell with the node names it.
     Measured on the owner's records, to four places: Breaker APDS Mk. 2B ×1.0400 = (1000 + 40) / 1000, KR-1 BR-79
     ×1.1000 = (800 + 80) / 800, Taschenratte Hl. Gr. ×1.1429 = (560 + 80) / 560 - 17 hits that were 'assumed' until this
     check (docs/KNOWLEDGE.md section 3). Per vehicle: [the shot's XML speed, the node], the XML speed ×0.8
     being the `speed` the record carries. The same trees add alpha (+10) and penetration (+5) to most shells as well;
     those only go into the words, because the record cannot tell either. */
  var XI_TREE_SPEED={
    'china:Ch70_PTZ_78':[[960,40],[760,40]],
    'czech:Cz46_Vz_63P':[[980,50],[1150,50],[870,50]],
    'france:F143_Fauteur':[[970,50],[1250,50]],
    'germany:G185_Leopard_120_Verbessert':[[1400,100]],
    'germany:G187_Taschenratte':[[1050,100],[700,100]],
    'germany:G197_Pz_Kpfw_Neu':[[1150,50],[990,50]],
    'italy:It43_CAV_mod_71':[[1470,50]],
    'japan:J52_STK_2':[[1050,50],[1380,50]],
    'japan:J53_Ho_Ri_Shugo':[[1100,50]],
    'sweden:S41_BV_111':[[1050,100],[850,50]],
    'uk:GB147_FV4025_Contriver':[[1050,100],[1250,100]],
    'uk:GB152_AT_FV230_Breaker':[[1000,50],[1250,50]],
    'uk:GB158_Executor':[[1250,50],[1500,50],[1150,50]],
    'usa:A191_Ares_90_C':[[1000,50],[1300,50]],
    'usa:A195_Gorilla':[[900,50],[1100,50]],
    'ussr:R228_KR_1':[[1000,100]],
    'ussr:R230_Object_432U':[[1050,50]]};
  var PROJECTILE_SPEED_FACTOR=.8;
  // The rise in m/s of the recorded speed a node of this shooter's tree gives this shell, or 0.
  function treeSpeed(type,c){
    var list=XI_TREE_SPEED[String(type||'')];
    if(!list||!(c&&c.speed>0))return 0;
    for(var i=0;i<list.length;i++)if(Math.abs(c.speed-list[i][0]*PROJECTILE_SPEED_FACTOR)<.5)return list[i][1]*PROJECTILE_SPEED_FACTOR;
    return 0;
  }
  // The shooter's vehicle type: the record's attacker block, else the battle's roster at the hit's time (a hit made from
  // the replay alone has no attacker block - R73, 02.12.2026; the roster owns an id's type, local-data.js rosterAt).
  function shooterType(hit,battle){
    var a=hit.attacker||{},D=root.ArmorInspectorData;
    if(a.type)return a.type;
    var row=battle&&D&&D.rosterAt?D.rosterAt(battle,hit.attackerId,hit.gameTime):null;
    return row&&row.type||'';
  }
  function copyShell(c,mode){var out={},k;for(k in c)if(Object.prototype.hasOwnProperty.call(c,k))out[k]=c[k];out.vehicleMode=mode;return out;}
  function tagged(list,mode){return (list||[]).map(function(c){return copyShell(c,mode);});}
  // The same shell in both modes: 76 of this client's 79 second descriptors change no shell at all, and
  // the five switchers leave their HE alone, so the second list is mostly a copy of the first. Everything
  // the recorder writes is compared except the mode tag and the provenance string.
  function identical(a,b){
    if(!a||!b)return false;
    var keys={},k;
    for(k in a)if(Object.prototype.hasOwnProperty.call(a,k))keys[k]=1;
    for(k in b)if(Object.prototype.hasOwnProperty.call(b,k))keys[k]=1;
    for(k in keys){
      if(k==='vehicleMode'||k==='source')continue;
      if(a[k]!==b[k])return false;
    }
    return true;
  }
  /* The client's own name for the state a mode shell was fired in (common/vehicle_mechanics.xml):
     AP and APCR basic = straight_armor, modified = angled_armor; HEAT basic = noscreen,
     modified = screen. The Gorilla's second mode is its low charge, not a shell switch. Returns '' for
     the vehicle's own default mode and for every vehicle that has only one. */
  function modeLabel(hit,shell){
    if(!shell||!(shell.vehicleMode===MODE_DEFAULT||shell.vehicleMode===MODE_SIEGE))return '';
    var aim=((hit||{}).attacker||{}).aim||{},mechanics=Array.isArray(aim.gunMechanics)?aim.gunMechanics:[];
    if(mechanics.indexOf('lowChargeShot')>=0)return shell.vehicleMode===MODE_SIEGE?'low charge':'';
    if(mechanics.indexOf('shellParamsSwitcher')<0&&mechanics.length)return shell.vehicleMode===MODE_SIEGE?'siege':'';
    var kind=String(shell.kind||'');
    if(kind==='HOLLOW_CHARGE')return shell.vehicleMode===MODE_SIEGE?'screen':'no screen';
    if(kind==='ARMOR_PIERCING'||kind==='ARMOR_PIERCING_CR')return shell.vehicleMode===MODE_SIEGE?'angled armour':'straight armour';
    return shell.vehicleMode===MODE_SIEGE?'siege':'';
  }
  /* --- The circle the server fired the player's own shot from (BACKLOG 28 step 2, user 24.09) ----------------
     outputs/own-shot-centre-2026-09-24.md: the shell leaves by the server's aim of the tick BEFORE the shot - the
     last server gun update the client held when the tracer came (aimAtTracer.lastServerGunUpdate), taken as is,
     with its own dispersion angle. The update is a tick STALE when the shell's origin is not its origin (more than
     STALE_GAP apart: the vehicle moved on a tick); then 38 % of the shells fall outside it (0.3 % otherwise).
     From the build after 0.8.0 the recorder also keeps the first two updates AFTER each own tracer (event
     gunAfterShot): the one whose origin IS the shell's origin is the state the shell left from, exact. No
     estimate is made for a stale update of an older record: a one-tick turn by the recorded motion made the 26
     stale shots no better (3 of 8 outside either way) and one fresh shot in five worse (the same report,
     section 14). Returns null without the field (recorder 0.7.6-0.7.12, other shooters' shots).
     A TWO-GUN SALVO (review 24.09): both barrels' tracers carry the same gameTime, and the server's origin is the
     middle between the barrels (0.19-0.20 m from each), so the shell's own origin is the wrong reference - 4 of the 26
     "stale" shots of 91 battles were salvos of a vehicle standing still. The reference is the MEAN origin of the own
     tracers of that instant (for one tracer, its own): every salvo then matches (0.003-0.004 m), nothing else changes.
     The recorder writes one gunAfterShot per salvo, naming its first tracer; it is found through the same group. */
  var STALE_GAP=.05,SAME_INSTANT=1e-3,NEAR_END=.75,FAR_END=5,END_WINDOW=.1,BURST_WINDOW=.3;
  /* The clock a hit is linked to its shell by (BACKLOG 87, 12.11): a replay-made battle's records all carry the replay's
     packet clock (`gameTime`, whole server ticks: one tick 0.099996-0.100006 s on its float32 clock), the same on the
     full live record and on the snapshots-only one. The receipt time (`receivedAt`) of a stop one tick before its hit
     was 0.092-0.112 s live (client jitter), and a cut record's stop has none of its own (replay_battle.build gives it
     the wall clock), so at the 0.1 s window a one-tick pair linked or not by chance. On the replay clock the gaps
     between a hit and the stops near it are whole ticks to 1e-5 s (measured on the 33 battles of 11.11), so each window
     is its receipt window's ticks plus half a tick: no pair stands near the edge. A battle published from the live
     record alone keeps the receipt rule: its gameTime is the client's server-time estimate AT RECEIPT (receivedAt less a
     constant to a few ms, not on whole ticks - measured), the same jitter. GAME_ORDER: a tracer of the hit's own tick counts as before
     it (the receipt order said so; the clock cannot). */
  var GAME_END_WINDOW=.15,GAME_BURST_WINDOW=.35,GAME_ORDER=.05;
  /* A replay-made battle's own tracer also carries `replayAim` (BACKLOG 82, 12.11; mod replay_aim.py). Since 13.12.2026 its
     `shotUpdates` {before, after} are the replay's last 0x39 strictly before the tracer and the first one after it - the
     same pair the live record keeps (aimAtTracer.lastServerGunUpdate and gunAfterShot's first update), taken first when
     present. Its older `shotUpdate` (the mod's own pick, battles made before 13.12) is not a pair: alone it does not tell
     (why 'old'), and the live pair is used where the battle has one. */
  /* --- WHICH UPDATE THE SHELL LEFT BY (BACKLOG 173, user 13.12.2026: the thick circle only where it truly is the shell's;
     where the record cannot tell, none). The pick never looks at where the shell landed. Measured 13.12 on the 59,571 own
     hits with a thick circle of 1,571 stored battles (outputs/thick-circle-outside-2026-12-12.md section 9):
     - the update whose gun position is the shell's (the salvo's) origin, within STALE_GAP, is the one it left by: of the
       update before (B) and the first after (A), exactly one at the origin -> that one (the vehicle moved in that tick;
       A alone: 2 shells of 20,833 outside - both salvos -, B alone: 2 of 9,380);
     - both at the origin (standing still): the two agree within AGREE of the circle's radius -> B (either is right to that:
       0 of 5,661 single shots and first rounds outside); a LATER ROUND of a burst (the gun's previous own tracer under BURST_ROUND s
       before) -> A: it leaves by the update after (25 of 17,718 outside; by B 5,416); a single shot whose two updates
       disagree -> NONE (why 'turned': most left by B, 174 of 4,525 by A - the record does not tell which);
     - neither at the origin -> none (why 'moved'; before 13.12 a stale update was drawn with the ⚠ "one tick uncertain": 119 of 461 outside);
     - B at the origin and no update after it recorded (recorders before 0.8.0) -> B (2 of 818 outside);
     - a salvo of two or more barrels -> none (why 'salvo': 136 of 612 outside before);
     - a dispersion angle under TINY_ANGLE rad (Strv 103B in siege, BACKLOG 174) -> none (why 'tiny': 4 of 27 outside).
     With it 54,391 circles of 59,571 are drawn, 29 with the shell outside (before: all drawn, 5,749 outside).
     Returns {update (null: no circle), from: 'last' (B) | 'after' (A), why, source: 'snapshot' | 'replay', gap (B's from
     the origin), turn (B to A in B's radii), salvo (barrels, 0 for one)}; null when the record holds no update at all
     (another's shot, a ricochet, recorders 0.7.6-0.7.12). The replay player's shot scene asks the same (pickUpdate). */
  var BURST_ROUND=.35,AGREE=.1,TINY_ANGLE=1e-4;
  function validUpdate(u){return !!(u&&Array.isArray(u.vector)&&Array.isArray(u.origin)&&u.dispersionAngle>0);}
  function pickUpdate(before,after,origin,laterRound,salvo){
    if(!validUpdate(before))before=null;if(!validUpdate(after))after=null;
    if(!before&&!after)return null;
    var bg=before?distance(before.origin,origin):Infinity,ag=after?distance(after.origin,origin):Infinity,bAt=bg<=STALE_GAP,aAt=ag<=STALE_GAP,turn=null;
    if(before&&after){var a=before.vector,b=after.vector,la=Math.hypot(a[0],a[1],a[2]),lb=Math.hypot(b[0],b[1],b[2]),
      cx=a[1]*b[2]-a[2]*b[1],cy=a[2]*b[0]-a[0]*b[2],cz=a[0]*b[1]-a[1]*b[0];
      turn=la>0&&lb>0?Math.atan2(Math.hypot(cx,cy,cz),a[0]*b[0]+a[1]*b[1]+a[2]*b[2])/before.dispersionAngle:null;}
    var out={update:null,from:null,why:null,gap:before?bg:ag,turn:turn,salvo:salvo||0,stale:false};
    function take(u,from){out.update=u;out.from=from;}
    if(salvo>1)out.why='salvo';
    else if(bAt&&aAt){if(laterRound)take(after,'after');else if(turn!==null&&turn<=AGREE)take(before,'last');else out.why='turned';}
    else if(aAt)take(after,'after');
    else if(bAt)take(before,'last');
    else out.why='moved';
    if(out.update&&out.update.dispersionAngle<TINY_ANGLE){out.update=null;out.from=null;out.why='tiny';}
    return out;
  }
  function serverShot(tracer,events){
    if(!(tracer&&tracer.own&&!tracer.isRicochet)||!Array.isArray(tracer.origin)||!Array.isArray(tracer.velocity))return null;
    var ra=tracer.replayAim,pair=ra&&ra.shotUpdates,last=tracer.aimAtTracer&&tracer.aimAtTracer.lastServerGunUpdate;
    var salvo=Number.isFinite(tracer.gameTime)?(events||[]).filter(function(e){return e.event==='tracer'&&e.own&&!e.isRicochet&&
      e.gunInstallationIndex===tracer.gunInstallationIndex&&Array.isArray(e.origin)&&Number.isFinite(e.gameTime)&&Math.abs(e.gameTime-tracer.gameTime)<SAME_INSTANT;}):[];
    if(salvo.indexOf(tracer)<0)salvo=[tracer].concat(salvo);
    var origin=[0,1,2].map(function(i){return salvo.reduce(function(s,e){return s+e.origin[i];},0)/salvo.length;}),
      many=salvo.length>1?salvo.length:0,before,after,source;
    if(pair&&validUpdate(pair.before)){before=pair.before;after=pair.after;source='replay';}
    else if(validUpdate(last)){
      var ids=salvo.map(function(e){return e.id;}),
        rec=(events||[]).find(function(e){return e.event==='gunAfterShot'&&ids.indexOf(e.tracerId)>=0;});
      before=last;after=rec&&(rec.updates||[]).find(validUpdate)||null;source='snapshot';
    }else if(ra&&validUpdate(ra.shotUpdate))
      return {update:null,from:null,why:'old',source:'replay',gap:distance(ra.shotUpdate.origin,origin),turn:null,salvo:many,stale:false};
    else return null;
    // a later round of a burst: the same gun's previous own tracer under BURST_ROUND s before this one
    var later=Number.isFinite(tracer.gameTime)&&(events||[]).some(function(e){return e!==tracer&&e.event==='tracer'&&e.own&&!e.isRicochet&&
      e.gunInstallationIndex===tracer.gunInstallationIndex&&Number.isFinite(e.gameTime)&&tracer.gameTime-e.gameTime>=SAME_INSTANT&&tracer.gameTime-e.gameTime<BURST_ROUND;});
    var out=pickUpdate(before,after,origin,later,many);
    if(out)out.source=source;
    return out;
  }
  /* The thick circle itself (outputs/own-shot-centre-2026-09-24.md section 9.1; moved here 12.12.2026 out of viewer.js
     setShotContext, D-141, so Bullba Hits and the replay player's shot scene draw ONE circle): the shell's angular offset from
     the server's axis n (the update's vector), dx = (v·e1)/(v·n), dy = (v·e2)/(v·n) with e1 = n × up, e2 = e1 × n and v the
     LAUNCH velocity, carried to the plane through the shell's point I across n: centre C = I − depth·(dx·e1 + dy·e2), radius
     R = angle·depth, depth = (I − origin)·n, origin = the tracer's own. So I stands exactly q = hypot(dx, dy)/angle radii from
     C, whatever I is (a vehicle, the ground, a wall). All in the frame of the arguments (the game's world); null when the axis
     is vertical, the shell flew backwards of it, or I is not ahead of the origin. Gravity drops the real and the nominal
     flight alike, to second order. */
  function serverDisc(update,origin,velocity,at){
    if(!update||!Array.isArray(update.vector)||!(update.dispersionAngle>0)||!Array.isArray(origin)||!Array.isArray(velocity)||!Array.isArray(at))return null;
    function dot(a,b){return a[0]*b[0]+a[1]*b[1]+a[2]*b[2];}
    function cross(a,b){return [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];}
    var l=Math.hypot(update.vector[0],update.vector[1],update.vector[2]);if(!(l>0))return null;
    var n=update.vector.map(function(x){return x/l;}),e1=cross(n,[0,1,0]),forward=dot(velocity,n),l1=Math.hypot(e1[0],e1[1],e1[2]);
    if(!(l1*l1>1e-12&&forward>1e-6))return null;
    e1=e1.map(function(x){return x/l1;});
    var e2=cross(e1,n),dx=dot(velocity,e1)/forward,dy=dot(velocity,e2)/forward,depth=dot([at[0]-origin[0],at[1]-origin[1],at[2]-origin[2]],n);
    if(!(depth>1e-6))return null;
    var angle=update.dispersionAngle;
    return {center:[0,1,2].map(function(i){return at[i]-depth*(dx*e1[i]+dy*e2[i]);}),normal:n,right:e1,up:e2,radius:angle*depth,depth:depth,dx:dx,dy:dy,q:Math.hypot(dx,dy)/angle};
  }
  // `battle`: the battle the hit and the events are of (its `source` picks the clock, above); without it, the receipt rule.
  function resolve(hit,events,battle){
    var target=hit.target||{},parts=target.parts||[],points=hit.points||[],world=[];
    if(target.worldTransform)points.forEach(function(p){var part=parts.find(function(v){return v.id===p.part;});if(p.status==='resolved'&&p.position&&part&&part.transform)world.push(point(target.worldTransform,point(part.transform,p.position)));});
    var game=!!(battle&&battle.source==='replay')&&Number.isFinite(hit.gameTime),
      END=game?GAME_END_WINDOW:END_WINDOW,BURST=game?GAME_BURST_WINDOW:BURST_WINDOW,ORDER=game?GAME_ORDER:0;
    function at(e){return game?e.gameTime:e.receivedAt;}
    var possible=events.filter(function(e){return e.event==='tracer'&&!e.isRicochet&&e.gunInstallationIndex===0&&e.shooterId===hit.attackerId&&e.effectsIndex===hit.effectsIndex&&at(e)<=at(hit)+ORDER&&at(hit)-at(e)<10;});
    // Damage callback lacks shotId. Accept only one endpoint close in BOTH space
    // and time; do not associate an arbitrary newest tracer during a burst.
    // The end of a tracer that can be this hit's: received within `window` s of it (0.1 s), within `gate` metres of a
    // contact point; of several, the one nearest to a point; `stopOnly`: stopTracer ends only (not explosions).
    // A tracer whose end lies 0.75-5 m off is taken only when it is the only one (shot-line-true, 24.09): the recorded
    // point is the server's contact laid on the pose the game DREW, and on the move that pose stands up to 3 m from the
    // server's (outputs/wg-mechanics-check-2026-09-24.md §4). In a burst the damage message often comes a tick after its
    // own shell stopped, so the true tracer falls out of the 0.1 s window and a neighbour of the burst is the only one
    // left (review 24.09: 89 of 794 such picks doubtful, 12 tracers given to two hits): the far rule therefore needs a
    // stopTracer end and NO other end of this shooter's shells (same effects, no ricochet) within 0.3 s and 5 m.
    // Past 5 m the report found only mismatches.
    // On a replay-made battle every window here is on the replay clock (GAME_* above).
    function endOf(t,gate,window,stopOnly){var best=null,bd=Infinity;events.forEach(function(e){if(e.tracerId!==t.id||!e.position||Math.abs(at(e)-at(hit))>window||stopOnly&&e.event!=='stop')return;
      var d=Math.min.apply(null,world.map(function(p){return distance(e.position,p);}));if(d<=gate&&d<bd){bd=d;best=e;}});return best;}
    var matches=possible.filter(function(t){return !!endOf(t,NEAR_END,END);});
    // 21.12 (BACKLOG 165, local-data.js aimedHit): the vehicle aimed at by a shot that did not hit it has no contact point
    // to tie a tracer by - it names the shot's own tracer
    if(hit.aimedTracerId!=null)possible=matches=events.filter(function(e){return e.event==='tracer'&&e.id===hit.aimedTracerId;});
    if(!matches.length){var far=possible.filter(function(t){return !!endOf(t,FAR_END,END,true);});
      if(far.length===1&&!events.some(function(t){return t.event==='tracer'&&t!==far[0]&&!t.isRicochet&&t.shooterId===hit.attackerId&&t.effectsIndex===hit.effectsIndex&&at(t)<=at(hit)+BURST&&at(hit)-at(t)<10&&!!endOf(t,FAR_END,BURST);}))matches=far;}
    // A salvo fires several own tracers from one command; the second shell has no command of its own.
    function commandOf(t){if(!t||!t.own)return null;var own=events.find(function(e){return e.event==='command'&&e.id===t.possibleCommandId;});if(own)return own;
      var before=events.filter(function(e){return e.event==='command'&&e.shooterId===t.shooterId&&e.receivedAt<=t.receivedAt&&t.receivedAt-e.receivedAt<=1.5;});return before.length?before[before.length-1]:null;}
    var sameCommand=matches.length>1&&matches.every(function(t){return t.own;})&&matches.every(function(t){var c=commandOf(t);return c&&c===commandOf(matches[0]);});
    var tracer=matches.length===1?matches[0]:sameCommand?matches.slice().sort(function(a,b){return b.receivedAt-a.receivedAt;})[0]:null,command=commandOf(tracer);
    // Where the server stopped that shell (stopTracer): the world contact S, on the tracer's parabola to 6 mm (explosions
    // are not measured on it). `stopPoint`: the contact point it stopped at - on a screen-then-armour hit often the last,
    // not the first (review 24.09: 48 hits) - the one nearest to S; the offset I - S is measured there.
    var stop=tracer?endOf(tracer,FAR_END,END,true):null,stopPoint=0;
    if(stop)world.forEach(function(p,i){if(distance(stop.position,p)<distance(stop.position,world[stopPoint]))stopPoint=i;});
    // Each aim snapshot is judged against the receipt time of its own source:
    // a stale or incomplete command snapshot must not hide a usable aimAtTracer.
    function usable(aim,stamp,window){var m=aim&&aim.clientMarker;return !!(m&&m.diameter>0&&m.position&&m.direction&&Number.isFinite(m.receivedAt)&&Number.isFinite(stamp)&&Math.abs(stamp-m.receivedAt)<=window);}
    var sources=[];if(command&&command.aim)sources.push({aim:command.aim,from:'command',stamp:command.receivedAt,window:.5});if(tracer&&tracer.own&&tracer.aimAtTracer)sources.push({aim:tracer.aimAtTracer,from:'tracer',stamp:tracer.receivedAt,window:.5});
    // The salvo's second shell leaves up to ~1.5 s after the command; its snapshot is the aim at the first shell.
    if(command&&command.aim&&tracer)sources.push({aim:command.aim,from:'salvo',stamp:tracer.receivedAt,window:1.5});
    var chosen=sources.find(function(s){return usable(s.aim,s.stamp,s.window);})||null,aim=chosen?chosen.aim:null;
    // The reticles rebuilt from the replay (BACKLOG 82, rule of 12.11 from the 321 own shots of 11.11): only for a shot with
    // no usable snapshot of the recorder's - the solid one (the cursor point) is approximate (0.09 radius off at the
    // median, 1.6 at p90), the dashed one the server's marker, absent when the replay did not hold it (markerSource
    // 'client reticle'). The same names as the snapshot's, so the viewer draws them as it draws a snapshot.
    var replayAim=tracer&&tracer.own&&!tracer.isRicochet&&tracer.replayAim||null,rm=replayAim&&replayAim.clientMarker;
    if(!aim&&rm&&rm.diameter>0&&rm.position&&rm.direction){
      aim={clientMarker:rm,serverMarker:replayAim.serverMarker||null,gunOrigin:replayAim.gunOrigin||null,lastServerGunUpdate:replayAim.lastServerGunUpdate||null,desiredPoint:replayAim.desiredPoint||null,rebuilt:true};
      chosen={from:'replay'};}
    var aimReason=aim?null:!possible.length?'no-tracer':!matches.length?'no-endpoint':!tracer?'ambiguous':!tracer.own?'foreign':!sources.length?'no-snapshot':'stale';
    var kindValues=Array.from(new Set(points.map(function(p){return p.shellKind||kinds[p.shellType];}).filter(Boolean)));
    // The shot's own calibre, when its points agree (a spall or blast point carries 0): pick() below falls back on it.
    var calibers=Array.from(new Set(points.map(function(p){return Number(p.caliber);}).filter(function(c){return c>0;})));
    // shellCandidates is what the record narrowed down; when it is empty (39 of 181 unresolved hits in the
    // 60 recorded battles, 22.09) the shells the shooter could load are the only list there is, and a single
    // one of them that agrees with the hit is an answer, not a blank.
    var recorded=((hit.shellCandidates&&hit.shellCandidates.length?hit.shellCandidates:hit.availableShells)||[]).slice();
    var choices=(hit.availableShells||hit.shellCandidates||[]).slice();
    // P2: the shooter's other mode, when the record carries it. Each candidate is copied and tagged with
    // the mode it belongs to, so the two sets can never be confused - for the five switchers they share
    // name, calibre, penetration and speed, and only alpha, normalisation, ricochet and the HEAT jet loss
    // differ. A mode shell the mode did not change (the switchers' HE) is dropped: it is the same shell.
    var attacker=hit.attacker||{},extra=Array.isArray(attacker.modeShells)?attacker.modeShells:[];
    var ownMode=attacker.vehicleMode===MODE_DEFAULT||attacker.vehicleMode===MODE_SIEGE?attacker.vehicleMode:null;
    var otherMode=attacker.modeShellsMode===MODE_DEFAULT||attacker.modeShellsMode===MODE_SIEGE?attacker.modeShellsMode:null;
    var modeSet=[],hasModes=false;
    if(extra.length&&otherMode!==null&&ownMode!==null&&otherMode!==ownMode){
      modeSet=tagged(extra.filter(function(c){return !(hit.availableShells||[]).some(function(d){return identical(c,d);});}),otherMode);
      if(modeSet.length){hasModes=true;recorded=tagged(recorded,ownMode).concat(modeSet);choices=tagged(choices,ownMode).concat(modeSet);}
    }
    var matching=recorded.filter(function(c){return (kindValues.length===0||kindValues.length===1&&c.kind===kindValues[0])&&points.every(function(p){return !(p.caliber>0)||Math.abs(c.caliber-p.caliber)<.1;});});
    // The Gorilla's low charge changes the shell's own effects id (hugeAPCR 50 -> largeAPCR 42), so the
    // hit names its mode outright. Only for a record that carries the second set: for every other record
    // shellCandidates was already narrowed by this very field and the step is a no-op.
    if(hasModes&&matching.length>1&&Number.isFinite(hit.effectsIndex)){
      var byEffect=matching.filter(function(c){return c.effectsIndex===hit.effectsIndex;});
      if(byEffect.length)matching=byEffect;
    }
    if(matching.length>1&&tracer&&tracer.velocity){var speed=Math.hypot.apply(null,tracer.velocity),narrow=matching.filter(function(c){return c.speed>0&&Math.abs(c.speed-speed)<Math.max(.1,c.speed*.001);});if(narrow.length===1)matching=narrow;}
    // The k-free ballistic invariant (see BALLISTIC_TOLERANCE above): it names the Gorilla's charge -
    // 351.20 against 303.30, a 14 % gap - where the raw speed test cannot.
    var flight=tracer&&Array.isArray(tracer.velocity)&&tracer.gravity>0?Math.hypot.apply(null,tracer.velocity)/Math.sqrt(tracer.gravity):null;
    function ballistics(c){var r=ratioOf(c);return flight===null||r===null?null:Math.abs(r-flight)<=flight*BALLISTIC_TOLERANCE;}
    // Narrowing by it is kept to a record that carries the second mode: on every older record the page
    // must answer exactly as it did, P1 below apart. (It would name the shell of 9 more contact points of
    // the 4794 in the owner's 60 battles - the owner's call, not this build's.)
    if(hasModes&&matching.length>1&&flight!==null){var fit=matching.filter(function(c){return ballistics(c)===true;});if(fit.length===1)matching=fit;}
    // P3: the five switchers fire the same speed, gravity, penetration and effects id in both modes, so
    // nothing above can tell their two sets apart. Strongest evidence first: the gun state and the siege
    // state recorded at the tracer (the moment of the shot), then the two the impact carries, then the
    // switcher's own flag, and last the recorded damage when only one of the two alpha bands could have
    // produced it - an upper bound only, because a shell can always do less than its band (the last hit
    // on a vehicle is capped by what is left of it).
    // The gun state of this shot, read once: the tracer's own (the instant the shell left the barrel)
    // before the one the impact carries, exactly the precedence the siege state already uses.
    var gunState=(tracer&&tracer.gunState)||attacker.gunStateAtImpact||null,
      gunFrom=tracer&&tracer.gunState?'shot':attacker.gunStateAtImpact?'impact':null,
      shotState=tracer&&tracer.gunState||null,impactState=attacker.gunStateAtImpact||null;
    // The flight range: the tracer's muzzle to the hit, else the one the impact carries. The damage band below
    // and the page's penetration and alpha are taken at it.
    // With the server's stop known the flight is the tracer's own (review 24.09, one range owner): origin to S, less the
    // stretch from the first contact to the one it stopped at, as drawn - |origin - (S - (world[k] - world[0]))|, the
    // distance the page's camera stands from the first point (Viewer.shellPath carries the flight onto the points).
    var range=tracer&&Array.isArray(tracer.origin)&&world.length?(stop?distance(tracer.origin,[0,1,2].map(function(i){return stop.position[i]-world[stopPoint][i]+world[0][i];})):distance(tracer.origin,world[0])):null,rangeSource='tracer';
    if(!(Number.isFinite(range)&&range>0)){range=Number.isFinite(hit.rangeAtImpact)&&hit.rangeAtImpact>0?hit.rangeAtImpact:null;rangeSource=range===null?null:'impact';}
    var modeSource='';
    if(hasModes&&matching.length>1){
      // Every reading the record can hold, strongest first - by WHEN it was taken, the shot's own instant
      // before the impact's, and with the two confirmed readings before the switcher's unconfirmed flag.
      // A record that carries none of them narrows nothing, exactly as before.
      var evidence=[[modeOfGunState(shotState),'the shooter’s recorded gun state at the shot'],
        [Number.isFinite(tracer&&tracer.siegeState)?modeOfSiegeState(tracer.siegeState):null,'the shooter’s recorded state at the shot'],
        [modeOfGunState(impactState),'the shooter’s recorded gun state at the impact'],
        [Number.isFinite(attacker.siegeStateAtImpact)?modeOfSiegeState(attacker.siegeStateAtImpact):null,'the shooter’s recorded state at the impact'],
        [modeOfSwitcher(shotState),'the shooter’s recorded shell switch at the shot'],
        [modeOfSwitcher(impactState),'the shooter’s recorded shell switch at the impact']];
      evidence.forEach(function(e){
        if(e[0]===null||matching.length<2)return;
        var byState=matching.filter(function(c){return c.vehicleMode===e[0];});
        if(byState.length){matching=byState;modeSource=e[1];}
      });
      if(matching.length>1&&Number(hit.damage)>0){
        var dmg=Number(hit.damage),top=markTop(markOf(hit)),could=matching.filter(function(c){
          var r=Number.isFinite(c.damageRandomization)?c.damageRandomization:.25,a=alphaAt(c,range);
          return !(a>0)||dmg<=a*(1+r)*1.001*top;});
        if(could.length===1){matching=could;modeSource='only this state’s damage band reaches the recorded damage';}
      }
    }
    var selected=matching.length===1?matching[0]:null;
    // P1: a single candidate is still only a candidate. When the tracer's own ballistics contradict it -
    // the three measured Gorilla low-charge hits of 22.09 were shown as a determined full-charge shell,
    // penetration 385 instead of ~325 and alpha 800 instead of 390 - the shell is NOT determined.
    // B6: unless the shooter's tier-XI tree speeds exactly that shell up to what the tracer flew (treeSpeed above).
    var treeDv=selected&&ballistics(selected)===false?treeSpeed(shooterType(hit,battle),selected):0,byTree=false;
    if(treeDv>0&&flight!==null){var tr=ratioOf(selected)*(selected.speed+treeDv)/selected.speed;byTree=Math.abs(tr-flight)<=flight*BALLISTIC_TOLERANCE;}
    var contradicted=!!(selected&&ballistics(selected)===false&&!byTree);
    if(contradicted)selected=null;
    if(selected&&!choices.some(function(c){return same(c,selected);}))choices.push(selected);
    var index=selected?choices.findIndex(function(c){return same(c,selected);}):-1;
    // The charge of the shot multiplies the shell's damage, whichever shell it was, so it belongs to the
    // whole list and not to one entry of it: the client's own widget shows damageFactorsPerLevel[level]
    // times the base damage of the shell that is loaded. Level 0 is x1 and changes nothing, so a record
    // whose state says "not charged" answers exactly as a record without the state at all. The spall
    // damage of HE is left alone: the client's own law for it is not this factor.
    var charge=chargeStateOf(gunState),chargeFactor=charge?CHARGE_SHOT_FACTORS[Number(charge.level)]:null;
    if(chargeFactor>1)choices=choices.map(function(c){return withCharge(c,chargeFactor);});
    // Why the shell stayed unknown, in the words the shell chips and the tooltip use.
    var why=contradicted?'no shell of this shooter fits the shot’s ballistics'
      :hasModes&&index<0?'this vehicle switches its shell parameters; the record does not say which state was on':'';
    return {choices:choices,index:index,kind:kindValues.length===1?kindValues[0]:null,caliber:calibers.length===1?calibers[0]:null,tracer:tracer,stop:stop,command:command,aim:aim,aimSource:chosen?chosen.from:null,aimReason:aimReason,
      serverShot:serverShot(tracer,events),replayAim:replayAim,
      range:range,rangeSource:rangeSource,modes:hasModes,unresolvedWhy:why,
      gunState:gunState,gunStateFrom:gunFrom,gunNotes:gunNotes(gunState,gunFrom),chargeFactor:chargeFactor>1?chargeFactor:null,
      treeSpeed:byTree?treeDv:null,mark:markOf(hit),
      source:index<0?'Shell not determined unambiguously'
        :modeSource?'The shooter’s second mode: '+modeSource
        :(kindValues.length?'Type and calibre from the hit; gun data from the client':'The only shell with this effect in the record')+
          (byTree?'; XI skill tree: the tracer flew '+Math.round(treeDv)+' m/s faster, the velocity node of the shooter’s tree - which may add to its alpha and penetration too, unknown to the record':'')};
  }
  /* Which shell to assume when resolve() could not name one (user, 22.09: a grey model has no logic, and of
     two shells the record cannot tell apart the one that pierces deeper is the likelier - it had the better
     chance of making the hit that was recorded). Order: the shells of the type the hit names; those whose
     own maximum can account for the damage (a shell cannot do more than its maximum; less it can, because
     the last hit on a vehicle is capped by what is left of it); the one whose damage window alone contains
     the recorded damage, if exactly one does; otherwise the deepest penetration. In the 60 recorded battles
     of 22.09 the type left two shells 65 times, always of different penetration and only 5 times of
     different damage, and the damage decided 2 of them. Returns {index, reason}; index -1 when the list
     holds nothing of that type - the page then falls back to the bare type. `range` (metres, optional) is the
     shot's flight: the window is built from the alpha AT that range, which on a Polish smoothbore APCR is far
     below the muzzle's (Błyskawica at 300 m: 522, not 800), and the window at the muzzle threw such a shell out. */
  function assume(choices,kind,damage,range,mark){
    var all=(choices||[]).map(function(c,i){return {c:c,i:i};});
    var same=kind?all.filter(function(e){return e.c.kind===kind;}):all;
    if(!same.length)return {index:-1,reason:''};
    var dmg=Number(damage)||0,top=markTop(mark);
    // `mark` (markOf above; resolve() hands it on as context.mark): on a marked target the window's top is ×1.15.
    var band=function(e){var r=Number.isFinite(e.c.damageRandomization)?e.c.damageRandomization:.25,a=alphaAt(e.c,range);
      return a>0?[a*(1-r)*.999,a*(1+r)*1.001*top]:null;};
    var could=dmg>0?same.filter(function(e){var b=band(e);return !b||dmg<=b[1];}):same;
    if(!could.length)could=same;
    var exact=dmg>0?could.filter(function(e){var b=band(e);return b&&dmg>=b[0]&&dmg<=b[1];}):[];
    var marked=top>1&&dmg>0?' (the target carried a Borkenkäfer mark: its damage window reaches ×'+top+')':'';
    if(exact.length===1)return {index:exact[0].i,reason:'the recorded damage fits this shell alone'+marked};
    var best=could.reduce(function(a,b){return (Number(b.c.penetration100)||0)>(Number(a.c.penetration100)||0)?b:a;},could[0]);
    return {index:best.i,reason:(could.length>1?'the deepest penetration of the shells that fit':
      same.length>1?'the deepest penetration of this type':'the only shell of this type the record lists')+marked};
  }
  /* THE SHELL SHOWN FOR A HIT WHOSE SHELL THE RECORD DOES NOT NAME (unknown-shell-grey, 25.09) - one owner for the
     scene (app.js prepareShell) and the Statistics log (drainVerdicts). assume() over the shells of the type the hit
     names first; when the shooter's list holds none of that type, his shell of the shot's calibre, else his first -
     never a manual figure: a manual type is only ever the user's own choice. The case: the White Tiger event's special
     shots - effects 89 is the stun shell `_128mm_HE_Waffentrager_E100_WT` (HE 128 mm, stun), which no gun of the client
     fires (docs/KNOWLEDGE.md section 3); the page left such a hit on the manual HE with empty or the previous hit's
     figures. Over the owner's 102 battles of 25.09: 167 such hits, all coloured now; 28 more have no shooter's list at
     all. Returns {index, reason, fallback, shotKind, shotCaliber, special, event}: index -1 only for an empty list;
     `reason` ends the sentence "…, so <reason> was taken"; `fallback` 'caliber' | 'first' when the type found nothing;
     `special` when the hit's effects id is none of his shells' (an ability's shot), `event` when he is an event vehicle. */
  function pick(context,hit){
    var ctx=context||{},choices=ctx.choices||[],attacker=(hit&&hit.attacker)||{};
    var guess=assume(choices,ctx.kind,hit&&hit.damage,ctx.range,ctx.mark),fallback='',index=guess.index,reason=guess.reason||'';
    if(index<0&&choices.length){
      var cal=Number(ctx.caliber),k=cal>0?choices.findIndex(function(c){return Math.abs(Number(c.caliber)-cal)<.1;}):-1;
      fallback=k>=0?'caliber':'first';index=k>=0?k:0;
      reason=k>=0?'his shell of the same calibre':'his first shell';
    }
    // Why the record could not name it comes before how one was picked (22.09): the shot's ballistics fit none of his
    // shells, or the vehicle switches its shell parameters and the record does not say which state was on.
    if(ctx.unresolvedWhy)reason=ctx.unresolvedWhy+(reason?', and of the rest '+reason:'');
    var effects=hit?Number(hit.effectsIndex):NaN;
    var special=Number.isFinite(effects)&&choices.length>0&&choices.every(function(c){return Number.isFinite(Number(c.effectsIndex))&&Number(c.effectsIndex)!==effects;});
    return {index:index,reason:reason,fallback:fallback,shotKind:ctx.kind||null,shotCaliber:Number(ctx.caliber)>0?Number(ctx.caliber):null,
      special:special,event:Array.isArray(attacker.tags)&&attacker.tags.indexOf('event_battles')>=0};
  }
  /* --- THE SWAPPED VIEW STARTS FROM THE SHOT (⇅ of a recorded hit, user 26.09) ------------------------------------
     The shooter's vehicle on screen stands where the shot has it: the eye at the hit point, looking back along the line
     to him at the recorded range, and his turret and gun as they were. What the record holds for it: the shooter's world
     position and hull heading at the shot, and his turret yaw and gun pitch on the hull (radians, the client's own
     angles) - in `motion` (fields gameTime, x, y, z, speed, hullYawRate, hullYaw, turretYaw, gunPitch; 0.2 s apart):
     the linked own tracer's for an own shot, `attacker.motion` for an incoming one. His hull's pitch and roll are in no
     record, so the hull is taken level. Other hits carry none of it (no world transform of the shooter, his parts in the
     rest pose): null, and the page keeps the camera on screen instead. 124 battles, 10460 hits (read 26.09): 456 of 1128
     incoming and 988 of 1545 outgoing have it; none of the 7781 others.
     The client's yaw turns +z (forward) towards +x: forward = (sin yaw, 0, cos yaw). The eye is in the shooter's own
     frame (the record's, not the viewer's mirrored one). */
  function motionAt(m,t){
    if(!m||!Array.isArray(m.fields)||!Array.isArray(m.samples)||!m.samples.length||!Number.isFinite(t))return null;
    var f={};m.fields.forEach(function(k,i){f[k]=i;});
    if(!(f.gameTime>=0&&f.x>=0&&f.hullYaw>=0&&f.turretYaw>=0&&f.gunPitch>=0))return null;
    var s=m.samples.filter(function(r){return Array.isArray(r)&&Number.isFinite(r[f.gameTime]);}).sort(function(a,b){return a[f.gameTime]-b[f.gameTime];});
    var i,lo=null,hi=null;for(i=0;i<s.length;i++){if(s[i][f.gameTime]<=t)lo=s[i];if(s[i][f.gameTime]>=t){hi=s[i];break;}}
    lo=lo||hi;hi=hi||lo;
    if(!lo||Math.min(Math.abs(lo[f.gameTime]-t),Math.abs(hi[f.gameTime]-t))>.5)return null;
    var span=hi[f.gameTime]-lo[f.gameTime],k=span>1e-9?(t-lo[f.gameTime])/span:0;
    function lin(key){return lo[f[key]]+(hi[f[key]]-lo[f[key]])*k;}
    function ang(key){var a=lo[f[key]],d=hi[f[key]]-a;return a+Math.atan2(Math.sin(d),Math.cos(d))*k;}
    var out={position:[lin('x'),lin('y'),lin('z')],hullYaw:ang('hullYaw'),turretYaw:ang('turretYaw'),gunPitch:lin('gunPitch')};
    // the client's instantaneous speed (m/s) and hull rotation speed (rad/s), when the record has them (motion.py FIELDS):
    // the two the dispersion formula reads (20.11.2026, the replay viewer's shot view)
    if(f.speed>=0&&Number.isFinite(lin('speed')))out.speed=lin('speed');
    if(f.hullYawRate>=0&&Number.isFinite(lin('hullYawRate')))out.hullYawRate=lin('hullYawRate');
    return [out.position[0],out.position[1],out.position[2],out.hullYaw,out.turretYaw,out.gunPitch].every(Number.isFinite)?out:null;
  }
  // The first resolved point on a part posed AT THE HIT (review of 5f2bee5): a wheel's transform is its place at rest
  // (poseFrom 'rest', exporter.fill_wheels), an armoured prefab's may be its default one (poseFrom 'default') - neither
  // is where the part was, so the eye is anchored on the hull or turret point after it.
  function swapStart(hit,ctx){
    var target=(hit&&hit.target)||{},W=target.worldTransform,parts=target.parts||[],part=null;
    var p=((hit&&hit.points)||[]).find(function(q){if(q.status!=='resolved'||!Array.isArray(q.position))return false;
      part=parts.find(function(v){return v.id===q.part;});return !!part&&Array.isArray(part.transform)&&!part.poseFrom;});
    if(!Array.isArray(W)||!p)return null;
    var own=hit.direction==='outgoing',tracer=ctx&&ctx.tracer,at=null,from='';
    // The shooter's motion from the replay comes first (BACKLOG 138, 03.12.2026: mod replay_scene.motion_of on every hit, own
    // shots too - the server's place and angles); the recorder's (the own tracer's, an incoming hit's) only where a battle
    // published before has no other.
    var shooter=hit.attacker&&hit.attacker.motion,fly=Number(hit.rangeAtImpact)>0&&Number(hit.shellVelocity)>0?hit.rangeAtImpact/hit.shellVelocity:0;
    if(shooter&&shooter.from==='replay'){at=motionAt(shooter,Number(hit.gameTime)-fly);from='shooter motion (replay)';}
    if(!at&&own&&tracer&&tracer.motion){at=motionAt(tracer.motion,Number(tracer.gameTime));from='own tracer';}
    if(!at&&shooter){at=motionAt(shooter,Number(hit.gameTime)-fly);from='shooter motion';}
    if(!at)return null;
    var w=point(W,point(part.transform,p.position)),dx=w[0]-at.position[0],dz=w[2]-at.position[2],c=Math.cos(at.hullYaw),s=Math.sin(at.hullYaw);
    return {eye:[c*dx-s*dz,w[1]-at.position[1],s*dx+c*dz],pose:{yaw:at.turretYaw,pitch:at.gunPitch},from:from};
  }
  /* THE TABLE OF SHOTS AND HITS (27.11.2026, the user's design): every tracer and every hit event of a battle laid out and
     paired ONE TO ONE, IN SEQUENCE, by facts of the data; what stays unpaired says why. The replay's hit message carries no
     shotID; what it does carry ties it to its shell (measured on the 40 latest stored battles, 27.11):
     - SHOOTER: the hit's attacker is the tracer's shooter - exact;
     - SHELL: the hit's effectsIndex is the tracer's effectsIndex - exact (2,301 of 2,301 pairs whose stop lay at the
       contact point); a battle decoded before these fields were carried (null) skips the check;
     - SPEED: the hit's shellVelocity is the shell's speed AT IMPACT - the tracer's speed at its end on its own arc (launch
       velocity, gravity, the flight to the stop): |difference| median 0.007 m/s, flat guns at most 0.35 m/s, artillery at
       most 3.57 m/s (the arc's flight time estimated from the stop); PAIR_SPEED is that largest measured residual. The
       launch speed is not it: artillery hits differ from it by up to 40 m/s;
     - PLACE: the tracer's end lies at the hit's own contact point - `place(hit, shot)` gives the metres from the end to
       the NEAREST of the hit's placed points (a shell that pierces one part and stops on another: the end lies at the last;
       27.11, Pz.Kpfw. Neu -> STK 2 point-blank, 0.23 m from the second point, 3.56 m from the first), or null when no
       point is placed. Measured with the nearest point (3,245 hits in the stop's tick or up to two ticks later): median
       0.07 m, 90 % 0.58, 99 % 1.80, the largest 4.81-5.09 m (three, the replay's pose off the drawn one), none 6-20 m -
       the largest genuine distance is unchanged, so PAIR_PLACE stays at 6 m. Before that (the first point only): on the 3,041 hits with a
       contact, the nearest end among the shooter's tracers of that shell before the hit: 2,917 within 3 m, 7 at 3-6 m (the
       genuine ones - the hit in the stop's tick or the next - at most 5.1 m, where the replay's pose stood 1.2 m off the
       drawn one), none at 6-8 m, then the tail of other shells. PAIR_PLACE is the largest genuine distance rounded up to
       the metre; the pair's cost is that distance;
     - ORDER: the hit comes at or after its tracer's stop (never before: 0 of 2,344; equal clocks in one tick, PAIR_SAME
       the clock's rounding), and one shooter's pairs never cross - a later hit never takes an earlier tracer than an
       earlier hit took; of several valid tracers the nearest end to the contact, then the latest in the sequence (a pair
       resting on a contact point outranks one without);
     - TIME, only where the place is not known: the hit at most PAIR_LAG s after the stop. With the contact placed no time
       bound is needed - on the 40 battles a bound changes no pair (2,299 of 2,301 agree with the reference either way).
       Without the contact, shooter + shell + speed + order alone gave 23 wrong pairs of 2,301 (a hit taking an older
       tracer of the same shell, 12.6 s earlier in one case) where its own tracer never reached the client; the genuine
       lag is whole ticks, at most two (0.2 s: 9 of 2,344; 0.1 s 192, 0 the rest), so PAIR_LAG is that measured largest
       lag, after which 2 wrong pairs remain (two shells of one autocannon stopping in one tick, the same shell and speed).
     A hit whose contact is not placed keeps the shooter, the shell, the speed, the order and this bound (placeKnown false).
     shots[i] = {shooter, end (the stop's time), shell, speed (at the end)}; hits[j] = {t, attacker (null: not named),
     shell, speed}. -> {hitShot[j] (tracer index or -1), shotHit[i] (hit index or -1), hitWhy[j], shotWhy[i] (null when
     paired), placeKnown[j]}. Unpaired hits: 'shooter not named', 'no tracer of this shooter', 'no tracer of this
     shooter with its shell' (shell or speed differ), 'no tracer of its shell stopped before it' (its tracer never reached
     the recording client), 'no tracer of its shell ended at its contact point', 'no tracer of its shell stopped just
     before it (its contact not placed)', 'its candidate tracers belong to other hits'; unpaired tracers: 'no hit' (a miss, or a hit the client was not sent). */
  var PAIR_SPEED=3.6,PAIR_PLACE=6,PAIR_SAME=1e-3,PAIR_LAG=.2;
  function pairShots(shots,hits,place,opts){
    var lagMax=opts&&opts.lag!==undefined?opts.lag:PAIR_LAG;
    var byShooter={},hitsBy={},hitWhy=[],shotWhy=[],placeKnown=[],memo={},i,j;
    shots.forEach(function(s,k){(byShooter[s.shooter]||(byShooter[s.shooter]=[])).push(k);});
    var hitShot=hits.map(function(){return -1;}),shotHit=shots.map(function(){return -1;});
    function shellOk(h,s){return (h.shell==null||s.shell==null||h.shell===s.shell)&&(h.speed==null||s.speed==null||Math.abs(h.speed-s.speed)<=PAIR_SPEED);}
    function after(h,s){return h.t-s.end>=-PAIR_SAME;}
    // a valid pair: {d (metres to the contact, 0 when not known), known}; null: not valid
    function edge(k,si){
      var key=k+':'+si;if(key in memo)return memo[key];
      var h=hits[k],s=shots[si],e=null;
      if(shellOk(h,s)&&after(h,s)){var d=place?place(k,si):null;
        if(d!=null?d<=PAIR_PLACE:lagMax==null||h.t-s.end<=lagMax+PAIR_SAME)e={d:d!=null?d:0,known:d!=null};}
      return (memo[key]=e);
    }
    hits.forEach(function(h,k){
      if(h.attacker==null||h.attacker<0){hitWhy[k]='shooter not named';return;}
      var list=byShooter[h.attacker];
      if(!list){hitWhy[k]='no tracer of this shooter';return;}
      var shell=list.filter(function(si){return shellOk(h,shots[si]);});
      if(!shell.length){hitWhy[k]='no tracer of this shooter with its shell';return;}
      var before=shell.filter(function(si){return after(h,shots[si]);});
      if(!before.length){hitWhy[k]='no tracer of its shell stopped before it';return;}
      if(!before.some(function(si){return edge(k,si);})){hitWhy[k]=place&&before.some(function(si){return place(k,si)!=null;})?'no tracer of its shell ended at its contact point':'no tracer of its shell stopped just before it (its contact not placed)';return;}
      (hitsBy[h.attacker]||(hitsBy[h.attacker]=[])).push(k);
    });
    Object.keys(hitsBy).forEach(function(who){
      var H=hitsBy[who],S=byShooter[who].slice();
      // the two sequences: the tracers by their stop; the hits by their time, those of one instant (a salvo, an
      // autocannon's shells landing in one tick) in the order of the tracers that fit them best
      S.sort(function(a,b){return shots[a].end-shots[b].end||a-b;});
      var rank={};S.forEach(function(si,q){rank[si]=q;});
      // (a hit with its contact: its nearest tracer; one without: its earliest valid one, so it never pushes past a neighbour)
      function near(k){var b=Infinity,at=Infinity,blind=Infinity;S.forEach(function(si){var e=edge(k,si);if(!e)return;if(e.known){if(e.d<b){b=e.d;at=rank[si];}}else if(rank[si]<blind)blind=rank[si];});return at<Infinity?at:blind;}
      var hk={};H.forEach(function(k){hk[k]=near(k);});
      H.sort(function(a,b){return Math.abs(hits[a].t-hits[b].t)>PAIR_SAME?hits[a].t-hits[b].t:hk[a]-hk[b]||a-b;});
      // how many of the shooter's tracers stopped before the hit: a pair's skip = those after its tracer (the latest wins)
      var upto={};H.forEach(function(k){var c=0;S.forEach(function(si){if(shots[si].end<=hits[k].t+PAIR_SAME)c++;});upto[k]=c;});
      // the alignment: F[x][y] = the best over the first x tracers and the first y hits - the most pairs, then the least
      // pairs resting on a contact, then the least metres to the contact, then the fewest tracers skipped
      var n=S.length,m=H.length,F=[],x,y;
      function better(a,b){return a.p>b.p||a.p===b.p&&(a.k>b.k||a.k===b.k&&(a.c<b.c-1e-9||Math.abs(a.c-b.c)<=1e-9&&a.g<b.g));}
      for(x=0;x<=n;x++){F[x]=[];for(y=0;y<=m;y++){
        if(!x||!y){F[x][y]={p:0,k:0,c:0,g:0,from:null};continue;}
        var o=F[x-1][y],r={p:o.p,k:o.k,c:o.c,g:o.g,from:'s'},q=F[x][y-1];
        if(better(q,r))r={p:q.p,k:q.k,c:q.c,g:q.g,from:'h'};
        var e=edge(H[y-1],S[x-1]);
        if(e){var d=F[x-1][y-1],t={p:d.p+1,k:d.k+(e.known?1:0),c:d.c+e.d,g:d.g+Math.max(0,upto[H[y-1]]-x),from:'p'};if(better(t,r))r=t;}
        F[x][y]=r;}}
      for(x=n,y=m;x&&y;){var f=F[x][y].from;
        if(f==='p'){var k=H[y-1],si=S[x-1];hitShot[k]=si;shotHit[si]=k;placeKnown[k]=edge(k,si).known;x--;y--;}
        else if(f==='s')x--;else y--;}
    });
    for(j=0;j<hits.length;j++)if(hitShot[j]<0){if(!hitWhy[j])hitWhy[j]='its candidate tracers belong to other hits';}else hitWhy[j]=null;
    for(i=0;i<shots.length;i++)shotWhy[i]=shotHit[i]<0?'no hit':null;
    return {hitShot:hitShot,shotHit:shotHit,hitWhy:hitWhy,shotWhy:shotWhy,placeKnown:placeKnown};
  }
  /* MAP OBJECTS ON A SHOT'S PATH (28.11.2026, BACKLOG 132; the evidence: outputs/shot-objects-2026-11-28.md). One function
     for both pages (the replay viewer now; Hits once its battle file carries the same raw items): which map objects each
     shell broke or flew through, from what the replay recorded - nothing about an object is guessed.
     - BROKE (at its end): the shell's own explosion list (explodeProjectile damagedDestructibles, decoded by battle.js:
       [chunk, the index's low byte, material kind]) matched to a destruction item of the same chunk, low byte and kind in
       the end's tick or the next (modules land 0.1 s later: measured 2 of 2). 21 of 21 entries matched one item. An entry
       no item matches (the chunk's updates did not reach the recording client: 3 of 21) is kept as explosion-only.
     - PASSED (flown through): a fragile the server broke BY A SHELL (its tuple's 3rd byte 1) that no explosion list names,
       broken while one shell was in flight - from its tracer's tick to its end's tick plus OBJ_LAG - over that item's
       chunk (the straight start-end line on the ground: the shell's x and z are linear in time). A shell that passes an
       object breaks it (destructibles.xml maxHpForShootingThrough 19), so these are the objects that cost it penetration.
       Measured on 8 replays: 12 such items, 8 with exactly one shell, 3 in a burst of 2-3, 1 with none.
     - SHARED: such an item more than one shell in flight could own (a burst) is attached to NONE - not guessed.
     - A shell-broken house module no list names is nobody's: modules (35-80 health) stop a shell; both measured cases
       were the shell's own end. Trees have no shell bit: only an explosion list ties one to a shell.
     shots[i] = {t (its tracer), tEnd, start [x, y, z], end [x, y, z] (game axes), objects (its explosion list or null)};
     destroyed[k] = {t, initial (1: found broken when its chunk came into view - when, unknown), chunk, kind
     ('destroyedFragiles' | 'destroyedModules' | 'fallenTrees' | 'fallenColumns'), tuple}; opts.near(k, i) -> the metres
     from shell i's path to item k's object, or null (unknown): with places, a shell whose path passes more than OBJ_NEAR
     m from the object is no candidate (it cannot have broken it). -> {byShot[i] {broke, passed, shared: item indices},
     items[k] {state 'broke' | 'passed' | 'shared' | 'none' | null (not a shell's), shots}, explosions [{shot, t, chunk,
     low, kind, item (-1: no item)}], stats}. */
  var OBJ_SAME=1e-3,OBJ_LAG=.1,OBJ_NEAR=2,OBJ_STEP=.5;
  var OBJ_KIND={destroyedFragiles:73,fallenTrees:71};
  function objectIndex(tup){return (tup[0]<<8)|tup[1];}
  // the material kind an explosion list names an item by: a fragile 73, a tree 71, module k 73 + k (its tuple's 3rd byte
  // >> 1); a falling column's: not known (not compared)
  function objectKind(d){return d.kind==='destroyedModules'?d.tuple[2]>>1:OBJ_KIND[d.kind];}
  function shotFlagged(d){return d.kind==='destroyedFragiles'?d.tuple[2]===1:d.kind==='destroyedModules'?(d.tuple[2]&1)===1:false;}
  function chunkOf(x,z){return ((Math.floor(x/100)+127)<<8)|(Math.floor(z/100)+127);}
  function chunksOf(s){
    var out=new Set(),a=s.start,b=s.end;
    if(!Array.isArray(a)||!Array.isArray(b))return out;
    var n=Math.max(1,Math.ceil(Math.hypot(b[0]-a[0],b[2]-a[2])/OBJ_STEP));
    for(var j=0;j<=n;j++)out.add(chunkOf(a[0]+(b[0]-a[0])*j/n,a[2]+(b[2]-a[2])*j/n));
    return out;
  }
  function shotObjects(shots,destroyed,opts){
    var near=opts&&typeof opts.near==='function'?opts.near:null,stats={},explosions=[],crossed=[];
    function inc(k){stats[k]=(stats[k]||0)+1;}
    var byShot=shots.map(function(){return {broke:[],passed:[],shared:[]};}),items=destroyed.map(function(){return {state:null,shots:[]};});
    shots.forEach(function(s,i){
      (s.objects||[]).forEach(function(o){
        var found=-1;
        for(var k=0;k<destroyed.length&&found<0;k++){
          var d=destroyed[k],kc=objectKind(d);
          if(d.initial||d.chunk!==o[0]||items[k].state==='broke'||(objectIndex(d.tuple)&255)!==o[1]||kc!==undefined&&kc!==o[2])continue;
          if(d.t>=s.tEnd-OBJ_SAME&&d.t<=s.tEnd+OBJ_LAG+OBJ_SAME)found=k;
        }
        explosions.push({shot:i,t:s.tEnd,chunk:o[0],low:o[1],kind:o[2],item:found});
        if(found>=0){items[found].state='broke';items[found].shots=[i];byShot[i].broke.push(found);inc('broke at its end');}
        else inc('in an explosion list, no destruction item');
      });
    });
    destroyed.forEach(function(d,k){
      if(items[k].state==='broke'||d.initial||!shotFlagged(d)||d.chunk==null)return;
      if(d.kind!=='destroyedFragiles'){items[k].state='none';inc('a module broken by a shell, in no explosion list');return;}
      var cands=[];
      shots.forEach(function(s,i){
        if(!(d.t>=s.t-OBJ_SAME&&d.t<=s.tEnd+OBJ_LAG+OBJ_SAME))return;
        if(!crossed[i])crossed[i]=chunksOf(s);
        if(!crossed[i].has(d.chunk))return;
        var m=near?near(k,i):null;
        if(m!=null&&!(m<=OBJ_NEAR))return;
        cands.push(i);
      });
      items[k].shots=cands;
      if(cands.length===1){items[k].state='passed';byShot[cands[0]].passed.push(k);inc('passed');}
      else if(!cands.length){items[k].state='none';inc('broken by a shell, no shell in flight over it');}
      else{items[k].state='shared';cands.forEach(function(i){byShot[i].shared.push(k);});inc('broken by a shell, several in flight (not attached)');}
    });
    return {byShot:byShot,items:items,explosions:explosions,stats:stats};
  }
  /* An explosion's damagedDestructibles, one UINT32 an object, as [chunk, the index's low byte, material kind] (the layout
     fitted on 21 of 21 entries, outputs/shot-objects-2026-11-28.md B; web/playback/battle.js decodes the same in its worker,
     which does not load this file). Not a list: null (a stopTracer has none). */
  function explosionObjects(list){
    if(!Array.isArray(list))return null;
    return list.map(function(v){v=Number(v)>>>0;return [v>>>16,(v>>>8)&255,v&255];});
  }
  /* HITS' MAP OBJECTS (28.11.2026, BACKLOG 132, stage 6): a replay-made battle's records handed to shotObjects in its plain
     shape - the Hits side of what the replay viewer's shots-panel.js objectInputs does with its decoded battle. The inputs
     are the mod's raw copies of the replay (mod replay_records.py, format 2): every tracer record with its end (stop or
     explosion record of that tracer id; the explosion's raw damagedDestructibles), and the battle's 'destruction' records
     (each AreaDestructibles update: its list name, the chunk entity's create place [x, z], the tuples added), all on the
     replay clock (gameTime). No object places in Hits (no map): the tie by time and chunk only - an item two shells in
     flight could own is attached to neither, as in the replay viewer without its map. A battle without 'destruction'
     (records before format 2, a live-only battle) gives null: no map objects, nothing shown. Kept on the battle object.
     -> {value (shotObjects' result), tracers (the tracer records in its shots' order), byTracer {tracer id: index}} */
  function recordObjects(battle){
    if(!battle||!Array.isArray(battle.destruction))return null;
    if(battle._recordObjects)return battle._recordObjects;
    var events=battle.shotEvents||[],ends={},tracers=[],shots=[],destroyed=[],byTracer={};
    events.forEach(function(e){if((e.event==='stop'||e.event==='explosion')&&e.tracerId!=null&&!ends[e.tracerId])ends[e.tracerId]=e;});
    events.forEach(function(e){
      var end=e.event==='tracer'?ends[e.id]:null;
      if(!end||!Number.isFinite(e.gameTime)||!Number.isFinite(end.gameTime)||!Array.isArray(e.origin)||!Array.isArray(end.position))return;
      byTracer[e.id]=tracers.length;tracers.push(e);
      shots.push({t:e.gameTime,tEnd:end.gameTime,start:e.origin,end:end.position,objects:end.event==='explosion'?explosionObjects(end.damagedDestructibles||[]):null});
    });
    battle.destruction.forEach(function(d){
      if(!d||!Number.isFinite(d.gameTime)||!Array.isArray(d.items))return;
      var a=d.area,chunk=Array.isArray(a)&&Number.isFinite(a[0])&&Number.isFinite(a[1])?chunkOf(a[0],a[1]):null;
      d.items.forEach(function(tup){if(Array.isArray(tup))destroyed.push({t:d.gameTime,initial:0,chunk:chunk,kind:d.event,tuple:tup.map(function(x){return Math.trunc(Number(x));})});});
    });
    var out={value:shotObjects(shots,destroyed,null),tracers:tracers,byTracer:byTracer};
    Object.defineProperty(battle,'_recordObjects',{value:out,enumerable:false,configurable:true});
    return out;
  }
  /* The map objects the shell of `tracer` (a tracer record of `battle`; resolve()'s context.tracer) flew through before the
     vehicle, as BullbaShotShell.onPath takes them: [{name}] (no name in Hits: it has no map), [] when none or unknown. */
  function passedObjects(battle,tracer){
    var R=tracer?recordObjects(battle):null,i=R&&R.byTracer[tracer.id];
    if(i===undefined||i===null)return [];
    return R.value.byShot[i].passed.map(function(){return {name:''};});
  }
  root.ArmorShotContext={shotObjects:shotObjects,explosionObjects:explosionObjects,recordObjects:recordObjects,passedObjects:passedObjects,OBJ_NEAR:OBJ_NEAR,OBJ_LAG:OBJ_LAG,objectIndex:objectIndex,pairShots:pairShots,PAIR_PLACE:PAIR_PLACE,PAIR_SPEED:PAIR_SPEED,PAIR_LAG:PAIR_LAG,resolve:resolve,serverShot:serverShot,pickUpdate:pickUpdate,BURST_ROUND:BURST_ROUND,serverDisc:serverDisc,assume:assume,pick:pick,modeLabel:modeLabel,identical:identical,gunNotes:gunNotes,markOf:markOf,swapStart:swapStart,motionAt:motionAt};
}(typeof window==='undefined'?globalThis:window));
