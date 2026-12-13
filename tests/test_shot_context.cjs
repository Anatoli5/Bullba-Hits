/* Aim fallback: each snapshot source is judged by its own receipt time; reasons name why a circle is absent. */
const path=require('node:path'),assert=require('node:assert/strict');
global.window=global;require(path.join(__dirname,'..','web','shot-context.js'));
const R=ArmorShotContext.resolve;
const target={worldTransform:[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1],parts:[{id:1,transform:[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]}]};
const hit={id:'1',attackerId:7,effectsIndex:3,receivedAt:100,target,points:[{part:1,status:'resolved',position:[0,0,0],shellType:2,caliber:100}],shellCandidates:[{kind:'ARMOR_PIERCING',name:'AP',caliber:100,penetration100:200,speed:900}]};
const marker=(t)=>({position:[0,0,-100],direction:[0,0,1],diameter:1,receivedAt:t});
function events(extra,tracerExtra){return [
  {event:'command',id:'c1',receivedAt:99.9,...extra},
  {event:'tracer',id:'t1',own:true,shooterId:7,effectsIndex:3,gunInstallationIndex:0,isRicochet:false,receivedAt:99.95,origin:[0,0,-100],velocity:[0,0,900],possibleCommandId:'c1',...tracerExtra},
  {tracerId:'t1',position:[0,0,0],receivedAt:100.05}];}
// Stale command snapshot must not hide a fresh aimAtTracer.
let c=R(hit,events({aim:{clientMarker:marker(90)}},{aimAtTracer:{clientMarker:marker(99.9)}}));
assert.ok(c.aim);assert.equal(c.aimSource,'tracer');assert.equal(c.aimReason,null);
// A valid command snapshot is preferred and the tracer copy is untouched.
c=R(hit,events({aim:{clientMarker:marker(99.8)}},{aimAtTracer:{clientMarker:marker(99.9)}}));
assert.equal(c.aimSource,'command');
// Incomplete command marker (no diameter) falls back too.
c=R(hit,events({aim:{clientMarker:{position:[0,0,0],direction:[0,0,1],receivedAt:99.9}}},{aimAtTracer:{clientMarker:marker(99.9)}}));
assert.equal(c.aimSource,'tracer');
// Reasons: no snapshot at all; stale only; no tracer; no endpoint; ambiguous; foreign.
assert.equal(R(hit,events({},{})).aimReason,'no-snapshot');
assert.equal(R(hit,events({aim:{clientMarker:marker(90)}},{})).aimReason,'stale');
assert.equal(R(hit,[]).aimReason,'no-tracer');
assert.equal(R(hit,events({},{}).slice(0,2)).aimReason,'no-endpoint');
// Two own tracers from different commands stay ambiguous; a salvo (one command, two shells) resolves to the latest shell.
const two=events({},{});two.push({event:'command',id:'c2',receivedAt:99.5},{...two[1],id:'t2',possibleCommandId:'c2'},{tracerId:'t2',position:[0,0,0],receivedAt:100.05});assert.equal(R(hit,two).aimReason,'ambiguous');
const salvo=events({aim:{clientMarker:marker(99.3)},shooterId:7},{});salvo.push({...salvo[1],id:'t2',receivedAt:99.98,possibleCommandId:undefined},{tracerId:'t2',position:[0,0,0],receivedAt:100.05});
c=R(hit,salvo);assert.ok(c.aim);assert.equal(c.tracer.id,'t2');assert.equal(c.aimSource,'salvo');
const foreign=events({},{});foreign[1]={...foreign[1],own:false};assert.equal(R(hit,foreign).aimReason,'foreign');assert.equal(R(hit,foreign).aim,null);
// Timestamps stay bound to the source: tracer aim judged by tracer time, not command time.
c=R(hit,events({receivedAt:50,aim:null},{aimAtTracer:{clientMarker:marker(99.9)}}));assert.equal(c.aimSource,'tracer');
// BACKLOG 28 step 2 (24.09), BACKLOG 173 (13.12): the circle the server fired from. The update before the tracer as is when
// its origin is the shell's and nothing after it is recorded; a stale one (origin 1.9 m off) gives no circle (why 'moved'),
// unless the first gunAfterShot update names the shell's origin - then that one, exact.
const L=(o,a)=>({origin:o,vector:[0,0,1],dispersionAngle:a||.002,receivedAt:99.9,gameTime:1});
c=R(hit,events({},{aimAtTracer:{clientMarker:marker(99.9),lastServerGunUpdate:L([0,0,-100.01])}}));
assert.equal(c.serverShot.from,'last');assert.equal(c.serverShot.stale,false);assert.ok(c.serverShot.gap<.05);assert.equal(c.serverShot.source,'snapshot');
c=R(hit,events({},{aimAtTracer:{clientMarker:marker(99.9),lastServerGunUpdate:L([0,0,-101.9])}}));
assert.equal(c.serverShot.update,null);assert.equal(c.serverShot.why,'moved');
const withAfter=events({},{aimAtTracer:{clientMarker:marker(99.9),lastServerGunUpdate:L([0,0,-101.9])}});
withAfter.push({event:'gunAfterShot',tracerId:'t1',updates:[L([0,0,-100],.003),L([0,0,-98.1],.009)]});
c=R(hit,withAfter);assert.equal(c.serverShot.from,'after');assert.equal(c.serverShot.stale,false);assert.equal(c.serverShot.update.dispersionAngle,.003);
// The first update after the shot off the shell's origin too: no circle.
withAfter[withAfter.length-1].updates=[L([0,0,-98.1],.009)];c=R(hit,withAfter);assert.equal(c.serverShot.update,null);assert.equal(c.serverShot.why,'moved');
// Both at the origin (standing still): agreeing within a tenth of the radius -> the one before; disagreeing -> none.
const still=(vec)=>{const e=events({},{aimAtTracer:{clientMarker:marker(99.9),lastServerGunUpdate:L([0,0,-100])}});
  e.push({event:'gunAfterShot',tracerId:'t1',updates:[{...L([0,0,-100],.003),vector:vec}]});return R(hit,e).serverShot;};
let s0=still([0,.0001,1]);assert.equal(s0.from,'last');assert.equal(s0.update.dispersionAngle,.002);assert.ok(Math.abs(s0.turn-.05)<1e-3);
s0=still([0,.001,1]);assert.equal(s0.update,null);assert.equal(s0.why,'turned');assert.ok(Math.abs(s0.turn-.5)<1e-3);
// A dispersion angle under 1e-4 rad (Strv 103B in siege, BACKLOG 174): none.
c=R(hit,events({},{aimAtTracer:{clientMarker:marker(99.9),lastServerGunUpdate:L([0,0,-100],.00001)}}));assert.equal(c.serverShot.update,null);assert.equal(c.serverShot.why,'tiny');
// No field (recorder 0.7.6-0.7.12), another's tracer, a ricochet: no disc.
assert.equal(R(hit,events({},{aimAtTracer:{clientMarker:marker(99.9)}})).serverShot,null);
assert.equal(ArmorShotContext.serverShot({...events({},{})[1],own:false,aimAtTracer:{lastServerGunUpdate:L([0,0,-100])}},[]),null);
assert.equal(ArmorShotContext.serverShot({...events({},{})[1],isRicochet:true,aimAtTracer:{lastServerGunUpdate:L([0,0,-100])}},[]),null);
// Review 24.09: a two-gun salvo - both tracers at one gameTime, the server's origin the middle of the barrels. Measured from
// the middle, not stale; one tracer alone at that origin would be (0.195 m). The salvo's one gunAfterShot names its first
// tracer and is found for the second too.
const salvoEvents=function(Lorigin,after){
  const t=(id,x,gun)=>({event:'tracer',id:id,own:true,shooterId:7,effectsIndex:3,gunInstallationIndex:0,gunIndex:gun,isRicochet:false,receivedAt:99.95,gameTime:50,
    origin:[x,0,-100],velocity:[0,0,900],aimAtTracer:{clientMarker:marker(99.9),lastServerGunUpdate:L(Lorigin)}});
  const list=[t('a',.195,0),t('b',-.19,1)];if(after)list.push({event:'gunAfterShot',tracerId:'a',updates:[L([.0025,0,-100],.003)]});return list;};
// Since 13.12 (BACKLOG 173) a salvo gets no circle (why 'salvo': 136 of 612 outside before); its gap is still measured from the middle.
let ev2=salvoEvents([.0025,0,-100]),s2=ArmorShotContext.serverShot(ev2[1],ev2);
assert.equal(s2.update,null);assert.equal(s2.why,'salvo');assert.equal(s2.salvo,2);assert.ok(s2.gap<.01);
assert.equal(ArmorShotContext.serverShot(ev2[1],[ev2[1]]).why,'moved');
ev2=salvoEvents([1.5,0,-100],true);s2=ArmorShotContext.serverShot(ev2[1],ev2);assert.equal(s2.why,'salvo');
// A later round of a burst (the same gun's previous own tracer 0.1 s before): the update after the tracer, even when the
// one before stands at the origin too and disagrees.
{const tr=(id,t)=>({event:'tracer',id:id,own:true,shooterId:7,gunInstallationIndex:0,isRicochet:false,gameTime:t,receivedAt:t,origin:[0,0,-100],velocity:[0,0,900],
   aimAtTracer:{lastServerGunUpdate:L([0,0,-100])}});
 const e=[tr('p',49.9),tr('q',50),{event:'gunAfterShot',tracerId:'q',updates:[{...L([0,0,-100],.003),vector:[0,.001,1]}]}];
 let s=ArmorShotContext.serverShot(e[1],e);assert.equal(s.from,'after');assert.equal(s.update.dispersionAngle,.003);
 e[0].gameTime=49.5;s=ArmorShotContext.serverShot(e[1],e);assert.equal(s.update,null);assert.equal(s.why,'turned');}
// shot-line-true (24.09): the tracer's stop S is handed out (c.stop), the one nearest the hit point. The recorded point lies on
// the pose the game drew, up to metres from S on the move: a stop 0.75-5 m off is taken when it is the ONLY tracer that can be
// this hit's; a near one still wins as before, two far ones stay ambiguous, and past 5 m nothing is taken.
const far=(d,id,cmd)=>[{event:'command',id:cmd||'c1',receivedAt:99.9},{event:'tracer',id:id||'t1',own:false,shooterId:7,effectsIndex:3,gunInstallationIndex:0,isRicochet:false,receivedAt:99.95,origin:[0,0,-100],velocity:[0,0,900]},
  {event:'stop',tracerId:id||'t1',position:[0,0,d],receivedAt:100.05}];
c=R(hit,far(2));assert.equal(c.tracer&&c.tracer.id,'t1');assert.deepEqual(c.stop.position,[0,0,2]);
c=R(hit,far(.1));assert.deepEqual(c.stop.position,[0,0,.1]);
c=R(hit,far(.1).concat([{event:'stop',tracerId:'t1',position:[0,0,.4],receivedAt:100.06}]));assert.deepEqual(c.stop.position,[0,0,.1],'the nearest of two ends');
c=R(hit,far(.2).concat(far(2,'t2','c2').slice(1)));assert.equal(c.tracer.id,'t1','a near stop wins over a far one, as before');
c=R(hit,far(2).concat(far(3,'t2','c2').slice(1)));assert.equal(c.tracer,null);assert.equal(c.stop,null);assert.equal(c.aimReason,'no-endpoint');
c=R(hit,far(6));assert.equal(c.tracer,null);assert.equal(c.aimReason,'no-endpoint');
// Review 24.09: in a burst the damage message comes a tick after its own shell stopped - the true tracer (its stop 0.2 s
// before the message, 0.02 m off) falls out of the 0.1 s window, and the far rule must not hand the hit to a neighbour
// of the burst; an explosion is no stop for the far rule; the flight range is origin -> S (one owner).
const burst=far(2).concat([{event:'tracer',id:'t0',own:false,shooterId:7,effectsIndex:3,gunInstallationIndex:0,isRicochet:false,receivedAt:99.7,origin:[0,0,-100],velocity:[0,0,900]},
  {event:'stop',tracerId:'t0',position:[0,0,.02],receivedAt:99.85}]);
c=R(hit,burst);assert.equal(c.tracer,null,'a burst neighbour is not taken by the far rule');
const boom=far(2);boom[2]={...boom[2],event:'explosion'};assert.equal(R(hit,boom).tracer,null,'an explosion is no stop for the far rule');
c=R(hit,far(2));assert.ok(Math.abs(c.range-102)<1e-9,'range = |origin - S| with the stop known ('+c.range+')');
// A screen-then-armour hit: the shell stopped at the SECOND contact (z = -1); the stop is carried there, the range is to the
// first contact: |origin - (S - (P1 - P0))|.
const two2={...hit,points:[hit.points[0],{...hit.points[0],position:[0,0,1]}]};
c=R(two2,far(1.05).map((e)=>e.event==='stop'?{...e,position:[0,0,1.05]}:e));
assert.equal(c.stop.position[2],1.05);assert.ok(Math.abs(c.range-(100+.05))<1e-9,'range to the first contact ('+c.range+')');
// unknown-shell-grey (25.09): a shot whose effects id is none of the shooter's shells (the White Tiger boss's stun shell,
// effects 89, HE 128 mm, with only his AP 128 on the list). resolve() names nothing; pick() takes his shell of the shot's
// calibre, else his first, says why and that it was an event vehicle's special shot; an empty list stays -1 (bare type).
const P=ArmorShotContext.pick;
const AP128={kind:'ARMOR_PIERCING',name:'Gungnir',caliber:128,penetration100:999,alpha:750,effectsIndex:90,speed:1440,gravity:6.2784};
const APCR105={kind:'ARMOR_PIERCING_CR',name:'APCR',caliber:105,penetration100:278,alpha:400,effectsIndex:34,speed:800,gravity:6.2784};
const special=(shells,tags)=>({...hit,effectsIndex:89,damage:15,shellCandidates:[],availableShells:shells,attacker:{type:'germany:Boss',tags:tags||['event_battles']},
  points:[{part:1,status:'resolved',position:[0,0,0],shellKind:'HIGH_EXPLOSIVE',caliber:128},{part:1,status:'resolved',position:[0,0,.1],caliber:0}]});
let h89=special([APCR105,AP128]);c=R(h89,[]);
assert.equal(c.index,-1);assert.equal(c.kind,'HIGH_EXPLOSIVE');assert.equal(c.caliber,128,'the shot’s calibre, the blast point’s 0 left out');
let g=P(c,h89);
assert.equal(g.index,1,'his shell of the same calibre, not the first');assert.equal(g.fallback,'caliber');assert.equal(g.reason,'his shell of the same calibre');
assert.equal(g.shotKind,'HIGH_EXPLOSIVE');assert.equal(g.shotCaliber,128);assert.equal(g.special,true);assert.equal(g.event,true);
h89=special([APCR105],['mediumTank']);g=P(R(h89,[]),h89);
assert.equal(g.index,0);assert.equal(g.fallback,'first');assert.equal(g.reason,'his first shell');assert.equal(g.special,true);assert.equal(g.event,false);
h89=special([]);g=P(R(h89,[]),h89);assert.equal(g.index,-1,'no list: the bare type is left to the page');assert.equal(g.special,false);
// A shot of a type he carries is assume()'s as before, and is no special shot when its effects are his.
const heShot={...hit,effectsIndex:48,damage:0,shellCandidates:[],availableShells:[AP128,{...AP128,kind:'HIGH_EXPLOSIVE',name:'HE',penetration100:65,effectsIndex:48}],
  points:[{part:1,status:'resolved',position:[0,0,0],shellKind:'HIGH_EXPLOSIVE',caliber:128}]};
c=R(heShot,[]);g=P(c,heShot);
if(c.index<0){assert.equal(g.index,1);assert.equal(g.fallback,'');}
assert.equal(g.special,false);
// The swapped view's start (26.09): the hit point in the shooter's hull frame at the shot, his turret and gun from motion.
{
  const S=ArmorShotContext.swapStart,F=['gameTime','x','y','z','speed','hullYawRate','hullYaw','turretYaw','gunPitch'];
  const at=(yaw,t)=>({fields:F,samples:[[t-.1,100,0,0,0,0,yaw,.1,-.03],[t+.1,100,0,0,0,0,yaw,.3,-.01]]});
  const near=(a,b)=>a.every((x,i)=>Math.abs(x-b[i])<1e-9);
  // The target at the origin, the point 1 m up; the shooter 100 m out on +x facing it (forward -x: hull yaw -pi/2).
  const base={direction:'incoming',gameTime:10,rangeAtImpact:100,shellVelocity:1000,target:{worldTransform:target.worldTransform,parts:[{id:1,transform:target.parts[0].transform}]},
    points:[{part:1,status:'resolved',position:[0,1,0]}]};
  let st=S({...base,attacker:{motion:at(-Math.PI/2,9.9)}},null);
  assert.ok(st&&near(st.eye,[0,1,100])&&Math.abs(st.pose.yaw-.2)<1e-9&&Math.abs(st.pose.pitch+.02)<1e-9&&st.from==='shooter motion',JSON.stringify(st));
  // An own shot: the linked tracer's motion at the tracer's time (the attacker block's is not read).
  st=S({...base,direction:'outgoing',attacker:{motion:at(0,9.9)}},{tracer:{gameTime:5,motion:at(-Math.PI/2,5)}});
  assert.ok(st&&near(st.eye,[0,1,100])&&st.from==='own tracer',JSON.stringify(st));
  // Nothing of the shooter at the shot: no motion, samples too far in time, no world transform of the target.
  assert.equal(S({...base,attacker:{}},null),null);
  assert.equal(S({...base,attacker:{motion:at(0,20)}},null),null);
  assert.equal(S({...base,target:{parts:base.target.parts},attacker:{motion:at(0,9.9)}},null),null);
  // Review of 5f2bee5: a first point on a wheel (its transform the place at rest, poseFrom 'rest') is no anchor - the
  // eye stands on the hull point after it; a wheel point alone gives none.
  const wheel={id:-3,transform:[1,0,0,0,0,1,0,0,0,0,1,0,5,0,0,1],poseFrom:'rest'};
  const through={...base,attacker:{motion:at(-Math.PI/2,9.9)},target:{...base.target,parts:base.target.parts.concat([wheel])},
    points:[{part:-3,status:'resolved',position:[0,0,0]},{part:1,status:'resolved',position:[0,1,0]}]};
  st=S(through,null);
  assert.ok(st&&near(st.eye,[0,1,100]),JSON.stringify(st));
  assert.equal(S({...through,points:[through.points[0]]},null),null);
}
// BACKLOG 87 (12.11): a shell's stop is linked to its hit on the replay clock in a replay-made battle. A stop one server
// tick before its hit was received 0.092-0.112 s before it live: at the 0.1 s receipt window it linked or not by that
// jitter. On the replay clock (gameTime: whole ticks, 0.099996-0.100006 s on the float32 clock) it links both ways; two
// ticks apart it does not; a battle published from the live record alone keeps the receipt rule, battle or not.
{
  const replay={source:'replay'},live={};
  const gHit={...hit,receivedAt:1000,gameTime:500};
  const gEvents=(stopReceipt,stopGame)=>[
    {event:'tracer',id:'t1',own:false,shooterId:7,effectsIndex:3,gunInstallationIndex:0,isRicochet:false,receivedAt:999.6,gameTime:499.6,origin:[0,0,-100],velocity:[0,0,900]},
    {event:'stop',tracerId:'t1',position:[0,0,0],receivedAt:1000-stopReceipt,gameTime:500-stopGame}];
  for(const receipt of [.092,.112]){
    const ev=gEvents(receipt,.100006);
    assert.equal(!!R(gHit,ev,replay).stop,true,'replay clock, receipt '+receipt);
    assert.equal(!!R(gHit,ev).stop,receipt<=.1,'receipt rule without a battle, receipt '+receipt);
    assert.equal(!!R(gHit,ev,live).stop,receipt<=.1,'an old battle keeps the receipt rule, receipt '+receipt);
  }
  assert.equal(!!R(gHit,gEvents(.092,.099996),replay).stop,true);
  assert.equal(!!R(gHit,gEvents(.0,.0),replay).stop,true);          // the same tick
  assert.equal(R(gHit,gEvents(.092,.2),replay).stop,null);          // two ticks apart: not this hit's
  // A tracer of the hit's own tick counts as before it; one a tick after the hit does not.
  const after=gEvents(0,0);after[0]={...after[0],gameTime:500.1};assert.equal(R(gHit,after,replay).tracer,null);
  // A replay-made hit without a game time (none in the 33 battles) falls back to the receipt rule.
  assert.equal(!!R({...gHit,gameTime:undefined},gEvents(.112,.1),replay).stop,false);
}
// BACKLOG 82 (12.11): the own shot's three circles and where each comes from - the disc from replayAim.shotUpdate whenever
// present; the solid and the dashed rings from the recorder's snapshot while it is usable, from the block only without one
// (aim.rebuilt; no dashed ring when the block has no server marker); a battle without the block as before.
{
  const U=(o,a)=>({origin:o,vector:[0,0,1],dispersionAngle:a,receivedAt:99.9,gameTime:1});
  const block=(server)=>({clientMarker:{...marker(99.9),position:[0,0,-50],approximate:true},
    serverMarker:server?{...marker(99.9),position:[0,0,-60]}:undefined,lastServerGunUpdate:U([0,0,-100],.004),gunOrigin:[0,0,-100],
    shotUpdate:{...U([0,0,-100],.005),from:'origin'},markerSource:server?'server':'client reticle',
    comparison:{snapshot:'tracer',clientMarker:{centreRadii:.09,centreMetres:.05,sizeRatio:.99,same:false},disc:{same:true}}});
  // With the snapshot: the rings are the snapshot's; the disc the replay's pair (13.12, shotUpdates), else the live pair -
  // the old single shotUpdate is not used beside a live record; the block is handed on for the legend.
  c=R(hit,events({},{aimAtTracer:{clientMarker:marker(99.9),lastServerGunUpdate:L([0,0,-100.01])},replayAim:block(true)}));
  assert.equal(c.aimSource,'tracer');assert.ok(!c.aim.rebuilt);assert.deepEqual(c.aim.clientMarker.position,[0,0,-100]);
  assert.equal(c.serverShot.source,'snapshot');assert.equal(c.serverShot.from,'last');assert.equal(c.serverShot.update.dispersionAngle,.002);
  const paired={...block(true),shotUpdates:{before:U([0,0,-100],.005),after:U([0,0,-100],.006)}};
  c=R(hit,events({},{aimAtTracer:{clientMarker:marker(99.9),lastServerGunUpdate:L([0,0,-100.01])},replayAim:paired}));
  assert.equal(c.serverShot.source,'replay');assert.equal(c.serverShot.from,'last');assert.equal(c.serverShot.update.dispersionAngle,.005);
  assert.equal(c.replayAim.comparison.clientMarker.centreRadii,.09);
  // A stale snapshot is no snapshot: the rebuilt rings stand in.
  c=R(hit,events({aim:{clientMarker:marker(90)}},{replayAim:block(true)}));assert.equal(c.aimSource,'replay');
  // Without a snapshot: both rings from the block, marked rebuilt; the disc from the block too.
  c=R(hit,events({},{replayAim:block(true)}));
  assert.equal(c.aimSource,'replay');assert.equal(c.aim.rebuilt,true);assert.equal(c.aimReason,null);
  assert.deepEqual(c.aim.clientMarker.position,[0,0,-50]);assert.deepEqual(c.aim.serverMarker.position,[0,0,-60]);
  assert.deepEqual(c.aim.lastServerGunUpdate.origin,[0,0,-100]);
  // the old block alone (no pair, no live record) does not tell: no circle, why 'old'
  assert.equal(c.serverShot.update,null);assert.equal(c.serverShot.why,'old');assert.equal(c.serverShot.source,'replay');
  c=R(hit,events({},{replayAim:paired}));assert.equal(c.serverShot.source,'replay');assert.equal(c.serverShot.update.dispersionAngle,.005);
  // The block without the server marker (fields 3-10 were the client reticle): no dashed ring.
  c=R(hit,events({},{replayAim:block(false)}));assert.equal(c.aim.serverMarker,null);assert.equal(c.aim.rebuilt,true);
  // A pair whose updates both stand off the shell's origin: no circle by the same gap rule.
  const off={...block(true),shotUpdates:{before:U([0,0,-101.9],.005),after:U([0,0,-98.1],.006)}};
  c=R(hit,events({},{replayAim:off}));assert.equal(c.serverShot.update,null);assert.equal(c.serverShot.why,'moved');
  // No block (every battle published before it): exactly as before.
  c=R(hit,events({},{aimAtTracer:{clientMarker:marker(99.9),lastServerGunUpdate:L([0,0,-100.01])}}));
  assert.equal(c.aimSource,'tracer');assert.equal(c.serverShot.from,'last');assert.equal(c.replayAim,null);
  assert.equal(R(hit,events({},{})).aimReason,'no-snapshot');
  // Another's tracer or a ricochet never reads a block.
  const foreignBlock=events({},{replayAim:block(true)});foreignBlock[1]={...foreignBlock[1],own:false};
  c=R(hit,foreignBlock);assert.equal(c.aim,null);assert.equal(c.serverShot,null);
}
// The circles' legend (web/app.js ringLegend, cut out as the offline tool cuts the verdict code): each circle names its
// source, and the replay's comparison is printed only when the shot has both.
{
  const {takeFunction}=require(path.join(__dirname,'..','tools','verdicts_offline.cjs'));
  const src=require('node:fs').readFileSync(path.join(__dirname,'..','web','app.js'),'utf8');
  const make=new Function('shotContext','viewer',takeFunction(src,'ringLegend')+'\n'+takeFunction(src,'ringCheck')+'\nreturn ringLegend;');
  const cmp={clientMarker:{centreRadii:.09,centreMetres:.05,sizeRatio:.99,same:false},serverMarker:{same:true},disc:{same:true}};
  let words=make({replayAim:{comparison:cmp},serverShot:{source:'replay',from:'last'}},{discAim:{}})({source:'snapshot',server:true},{q:.4,from:'last'});
  assert.ok(/Solid: your reticle as you pressed fire\n/.test(words),words);
  assert.ok(words.includes('Thick: the server’s update the shell left by, read from the replay'),words);
  assert.ok(words.includes('The replay against the battle’s snapshot\n• Solid: centre 0.09 radius (0.05 m) off, size ×0.99'),words);
  assert.ok(words.includes('• Dashed: the same')&&words.includes('• Thick: the same update in both'),words);
  words=make({replayAim:{comparison:null}},{discAim:{}})({source:'replay',server:false},{q:.4,from:'replay'});
  assert.ok(words.includes('rebuilt from the replay, approximate')&&words.includes('No dashed ring: the replay does not hold')&&!words.includes('against'),words);
  words=make({replayAim:null},{discAim:{}})({source:'snapshot',server:true},{q:.4,from:'last'});
  assert.ok(!words.includes('replay'),words);
  // BACKLOG 173 (13.12): no thick ring where the record does not tell which update the shell left by - said in one line
  words=make({replayAim:null},{discAim:null,discWithheld:{update:null,why:'turned',turn:1.21,source:'snapshot'}})({source:'snapshot',server:true},null);
  assert.ok(words.includes('• No thick ring: the record does not tell which aim update this shell left by')&&!words.includes('Thick dashes'),words);
  words=make({replayAim:null},{discAim:null,discWithheld:null})({source:'snapshot',server:true},null);
  assert.ok(words.includes('• No thick ring: the record does not hold the server’s aim at the shot'),words);
}
console.log(JSON.stringify({passed:true,cases:76}));
