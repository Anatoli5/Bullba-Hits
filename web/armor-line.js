/* THE READING OF ONE SHOT LINE (20.11.2026; moved out of web/app.js unchanged in its words): a ballistic result
   (ArmorBallistics engine.ray, a viewer's pinResult) as Bullba Hits' panel shows it - the chance or the expected damage
   first, then "pen", "eff <- nominal ∠ angle", a ricochet, screens, the damage parts. One owner for Bullba Hits' panels
   (app.js armorLineOf, shotStats, inspectArmor) and the replay viewer's shot view (its pinned point).
   BullbaArmorLine.line(r, pen, range, c) -> {label, color, groups: [{kind, text, title?}]}; circleFigure(r, shell),
   circleText(figure), circleModel(damage, label), SHARE, NO_ALPHA, CIRCLE_TITLES: a circle's figure and its words;
   c: {damage (the Display is Expected damage and the shell carries an alpha), shell (the shell the line was judged with),
   rgb(r) (the chance colour, CSS), parts (the scene's target parts, for an armoured prefab), prefabTitle(part, parts)}. */
(function (root) {
  'use strict';
  // Expected damage is read as a share of the shell's own alpha, never in HP (user, 19.09): "50 %" says at a
  // glance how much of what this shell can do a shot at this point is worth, and the same number compares two
  // guns whose alphas differ. The alpha in HP appears once per panel, muted, beside the chance (user, 20.09).
  // A shell whose non-penetration damage has no model (the Taschenratte ability shell) shows the penetration part
  // alone as a lower bound, never as the expectation: the recorded shots of that shell do deal damage without piercing.
  function damageShare(r,s){
    var share=r.expectedShare;
    if(share===null||share===undefined)share=s&&s.alpha>0?r.expected/s.alpha:0;
    return (r.damageLaw==='special-unknown'?'≥ ':'')+Math.round(Math.max(0,Math.min(1,share))*100)+' %';
  }
  // What the expected damage is made of, for the panel under the number: the penetration chance it came from,
  // and the non-penetration damage of the ratio law with the three figures behind it. Legacy HE (SPG) says
  // instead that its splash is not modelled - there is no client-side rule for it to show.
  function damageGroups(r,s){
    if(!s)return [];
    if(r.damageLaw==='legacy-unknown')return [{kind:'damage',text:'splash not modelled'}];
    if(r.damageLaw==='special-unknown')return [{kind:'damage',text:'non-pen unknown',title:'Non-penetration damage unknown\nThis shell has its own spall rule and does deal damage without piercing, but no law fits the recorded shots: the figure is a lower bound (penetration only).'}];
    if(r.damageLaw!=='ratio'||!(r.nonPen>0)||r.chance===null||r.chance===undefined)return [];
    var liner=s.liner>0?s.liner:1,pass=r.screenPass===undefined||r.screenPass===null?1:r.screenPass;
    var groups=[{kind:'damage',text:'pen '+Math.round(r.chance)+' %'},
      // The non-penetration part is a share of alpha too, so the two numbers of the expectation read on one
      // scale: "pen 40 % · non-pen 5 %" adds up to the 43 % above it without a unit change in the middle.
      {kind:'damage',text:'non-pen '+Math.round(s.alpha>0?100*r.nonPen/s.alpha:0)+' %',
       // Two decimals: the liner is no longer one device factor but the product of the Target switches (1.725).
       title:'Non-penetration damage, share of alpha\n• Damage: '+Math.round(r.nonPen)+' HP of '+Math.round(s.alpha||0)+' HP\n• Spall: '+Math.round(s.spallDamage||0)+' HP\n• Plate: '+Math.round(r.nominal)+' mm\n• Liner: ×'+liner.toFixed(2)}];
    // A screen on the way: the chance the shell gets through it at all; below it the shell explodes on the screen
    // and deals nothing, so the non-penetration damage only counts in the gap between passing and piercing.
    if(pass<.995)groups.push({kind:'damage',text:'through screen '+Math.round(pass*100)+' %',title:'Chance to pass the screens\nStopped there, the shell deals no damage at all.'});
    return groups;
  }
  // Compact reading of one ballistic result: the chance first, then the numbers that explain it.
  // One ballistic result as readable groups: chance, then "pen" and "effective ← nominal ∠ angle" side by side (12.11, BACKLOG
  // 91: the angle sign, not a dash, binds the plate to its angle; the penetration next to the armour it is read against),
  // then screens.
  // WHERE THE RECORDED LINE'S CONTACT CAME FROM (20.11, mod replay_scene.py server_contacts): the server's segment ends 0.5 m
  // past its own contact; the game re-intersects it with ITS model, which is not the server's. r.contact (viewer.js
  // shotProbability, the recorded line only): {kind, gap} - 'server' (read at the server's contact), 'tracer' (the game's
  // model has no armour there: read on the plate the tracer meets, an estimate), 'client' (the game's point kept). None
  // where the game's point is the server's: nothing to say then.
  var CONTACT={
    server:{text:'server contact',title:'Server contact\nThe game drew this hit at another spot; this reads the plate where the server hit.'},
    tracer:{text:'contact estimated',title:'Estimated contact\nThe game’s model has no armour where the server hit; this reads the plate the shell’s tracer meets.'},
    client:{text:'contact uncertain',title:'Contact uncertain\nThe server hit a spot the game’s model does not have; this reads the point the game drew.'}};
  function contactGroup(contact){
    var w=contact&&CONTACT[contact.kind];if(!w)return null;
    var gap=Number.isFinite(contact.gap)?'\n• The game’s point: '+Math.round(contact.gap*100)+' cm from the server’s':'';
    return {kind:'contact',text:w.text,title:w.title+gap};
  }
  // THE MAP OBJECTS THE SHELL FLEW THROUGH (28.11, BACKLOG 132; ballistics.js outer, outerLoss): their own chip, apart from
  // the vehicle's screens - the loss is the client file's listed value, never a measured one, and the tooltip says so.
  function objectsGroup(r){
    var o=r&&r.outer;if(!Array.isArray(o)||!o.length||!(r.outerLoss>0))return null;
    var n=o.length,each=o[0].loss,names=o.map(function(x){return x.name;}).filter(Boolean);
    return {kind:'objects',text:'+ '+n+' map object'+(n>1?'s':'')+' '+Math.round(r.outerLoss)+' mm',
      title:'Map objects on the path\nThe shell flew through '+(n>1?'these objects':'this object')+' before the vehicle; the replay records '+(n>1?'them':'it')+' broken by this shell.'+
        (names.length?'\n• '+names.join('\n• '):'')+
        '\n\n• Loss: '+Math.round(each)+' mm each, '+Math.round(r.outerLoss)+' mm in all - the value the game client’s file lists for map objects (destructibles.xml); not measured, and whether the server applies the same is not confirmed'+
        '\n• HE: the same loss (no ×3 as on a screen)\n• HEAT: the jet’s loss over distance is not started by them (how the server treats it is not known)'};
  }
  function line(r,pen,range,c){
    var out=reading(r,pen,range,c),where=contactGroup(r&&r.contact);
    if(where)out.groups=out.groups.concat([where]);
    return out;
  }
  function reading(r,pen,range,c){
    c=c||{};var rgb=c.rgb||function(){return '';};
    if(!r)return {label:'—',color:'',groups:[]};
    var prefix=[],hp=!!c.damage&&r.expected!==null&&r.expected!==undefined;
    // After a ricochet (ballistics.js engine.bounced): the chip names what the shell had left at the ricochet and what the
    // bounced leg starts with; `pen` below becomes the leg's own scale, (1 - loss) of the shell's, which `eff` is read against.
    // A negative remainder (screens thicker than the shell) is a figure too: "pen −1 → 0 mm"; only a missing one hides it.
    if(r.bounce){var b=r.bounce,known=typeof b.remaining==='number'&&typeof b.carried==='number',carried=b.loss&&known;pen=b.penetration;
      var spent=b.shell>0&&known?b.shell-b.remaining:0,firstScreens=(b.layers||[]).filter(function(l){return !l.main;});
      prefix.push({kind:'ricochet',text:'ricochet '+Math.round(b.nominal)+' mm ∠ '+Math.round(b.angle)+'°'+(carried?' · pen '+Math.round(b.remaining)+' → '+Math.round(b.carried)+' mm':''),
        title:'Ricochet\nThe shell flies on along the mirrored line'+(b.loss?' with '+Math.round((1-b.loss)*100)+' % of the penetration it had left.':', penetration unchanged (HEAT).')+
          '\n• Plate: '+Math.round(b.nominal)+' mm at '+Math.round(b.angle)+'°'+
          (carried?'\n\n• Shell: '+Math.round(b.shell)+' mm'+(firstScreens.length?'\n• Screens before it: '+firstScreens.map(function(l){return Math.round(l.nominal)+' mm';}).join(' + ')+' (−'+Math.round(spent)+' mm)':'')+
            '\n• Left at the ricochet: '+Math.round(b.remaining)+' mm\n• After it: '+Math.round(b.carried)+' mm (×'+(1-b.loss).toFixed(2)+')'+
            '\n\n• The chance is scaled by '+Math.round(b.penetration)+' mm ('+Math.round((1-b.loss)*100)+' % of the shell)':'')});}
    var layers=r.layers||[],screens=layers.filter(function(l){return !l.main;}),extra=screens.length?[{kind:'screen',text:'+ '+screens.map(function(s){return Math.round(s.nominal)+' mm';}).join(' + ')+' screen'}]:[];
    var objects=objectsGroup(r);if(objects)extra=[objects].concat(extra);
    // The penetration stands on the armour's line, next to the effective armour it is read against (12.11, BACKLOG 91: the
    // block one line shorter); the range it is taken at is no longer written on the line - its tooltip says it.
    // 23.11 (NOTEBOOK Z3): "pen" next to "Ricochet" read as two outcomes. The shell's penetration is no figure of a ricochet
    // (the angle decides it), so a ricochet has no pen chip; after a ricochet whose chip already names the pen the bounced leg
    // carries ("pen 180 → 150 mm"), no second pen chip either. One owner: Bullba Hits' panels and the replay viewer's alike.
    var penShown=!!pen&&!(r.bounce&&carried)&&r.reason!=='ricochet';
    var shell=penShown?[{kind:'pen',text:'pen '+Math.round(pen)+' mm',title:'Penetration\nThe shell’s nominal penetration at the range the line is judged at.'+(range?'\n• Range: '+Math.round(range)+' m':'')}]:[];
    var zero=rgb({chance:0,expectedShare:0}),bounced=rgb({chance:0,expectedShare:0,reason:'ricochet'});
    if(r.reason==='ricochet')return {label:'Ricochet',color:bounced,groups:prefix.concat(shell,[{kind:'armor',text:(r.final?(r.bounce?'again, shell lost: ':'shell lost: '):'')+Math.round(r.nominal)+' mm ∠ '+Math.round(r.angle)+'°'}],extra)};
    if(r.reason==='screen')return {label:hp?'0 %':'0%',color:zero,groups:prefix.concat(shell,[{kind:'armor',text:'explodes on the screen (this HE cannot pass screens)'}],extra)};
    if(r.reason==='no-hull')return r.bounce?{label:hp?'0 %':'0%',color:bounced,groups:prefix.concat(shell)}:{label:'—',color:'',groups:[{kind:'armor',text:'no main armour on this line'}]};
    if(r.reason==='parameters')return {label:'—',color:'',groups:[{kind:'armor',text:'set penetration and calibre'}]};
    if(r.reason==='armor')return {label:'—',color:'',groups:prefix.concat([{kind:'armor',text:'no armour data for this surface'}])};
    if(r.chance===null)return {label:'—',color:'',groups:prefix.concat([{kind:'armor',text:'no estimate for this penetration distribution'}])};
    // The plate on an armoured prefab (27.09): the chip says whose it is and where the part stands, on a click.
    var main=layers[layers.length-1],parts=c.parts||null,
      prefab=main&&parts?parts.find(function(p){return p&&p.id===main.part;})||null:null,armor={kind:'armor',text:'eff '+Math.round(r.effective)+' mm ← '+Math.round(r.nominal)+' mm ∠ '+Math.round(r.angle)+'°'};
    if(prefab&&prefab.prefab&&c.prefabTitle)armor.title=c.prefabTitle(prefab,parts);
    return {label:hp?damageShare(r,c.shell):r.chance+'%',color:rgb(r),groups:prefix.concat(shell,[armor],hp?damageGroups(r,c.shell):[],extra)};
  }
  // THE FIGURE OF A CIRCLE (moved out of web/app.js unchanged, 20.11.2026: shared with the replay viewer's shot view).
  // The figure one sampled circle is worth (user, 22.09: with a MANUAL shell every Circle line read "—").
  // A shell chosen by hand - a type on the shell-type buttons, or a penetration and a calibre with no
  // saved candidate behind them - has no alpha at all, so a share of alpha is meaningless. It then carries
  // the mean PENETRATION CHANCE over the circle instead, which needs no alpha, and the tooltip says so. A
  // saved shell whose penetration or calibre the user edited keeps its own alpha and its damage figure.
  function damagePct(hp,s){return Math.round(s&&s.alpha>0?Math.max(0,Math.min(100,100*hp/s.alpha)):0);}
  function circleFigure(r,shell){
    if(!r)return null;
    if(shell&&shell.alpha>0)return {alpha:true,damage:damagePct(r.damage,shell)};
    return {alpha:false,low:r.low,high:r.high,unknown:!!r.unknown};
  }
  // The figure alone: the word "Circle" is the heading of the tile it is written into (user, 22.09). And no
  // figure to be had is no tile at all - an empty text puts the tile away instead of printing the old dash.
  function circleText(figure){
    if(!figure)return '';
    if(figure.alpha)return figure.damage+' %';
    if(!(figure.low>=0))return '';
    return (figure.unknown?Math.round(figure.low)+'–'+Math.round(figure.high):Math.round(figure.low))+' %';
  }
  var SHARE='\n• Figure: expected damage of a shot inside it, as a share of the shell’s alpha';
  var NO_ALPHA='\n• Figure: penetration chance over the circle (this shell has no alpha)';
  // Every circle's words have one shape (user, 25.09): a heading, its colour word and what it is, then the figure and
  // the model; a recorded circle adds the legend of its rings. The heading takes the tile's colour (data-tip-tint).
  var CIRCLE_TITLES={
    live:'Live aiming circle\nCyan: the emulation’s circle as it is now; the figure is for a shot fired at this moment.',
    shot:'Last shot’s circle\nMagenta: the circle your emulated shot left on the model; the figure is for that shot.',
    // The recorded reticle: the circle the shooter's own client had at the instant of the shot, slid
    // along the shot line onto the impact point - the ring drawn solid magenta on the model.
    saved:'Recorded aiming circle\nMagenta: this hit’s own circles at the press; the figure is over the solid one.',
    // The shot ring of an own shot (BACKLOG 28 step 2, 24.09): the circle the server fired from. The figure is
    // sampled over it while it is on screen (viewer.shotDiscAim), over the solid ring when it is switched off.
    fired:'Shot circle\nMagenta: this hit’s own circles; the figure is over the thick one, the circle the server fired from.',
    // No recorded reticle: the dashed magenta ring is the nominal full-aim estimate, and the figure is
    // an estimate with it. Said on the line itself, so the number is never read as a recorded one.
    estimate:'Nominal full-aim circle\nMagenta: this hit has no recorded reticle, so the circle and its figure are an estimate.',
    // Another vehicle's circle rebuilt from the replay (BACKLOG 82, 12.11): still an estimate, dashed like the nominal one;
    // the figure over it is printed as an estimate too - it is no worse founded than the nominal ring's (both sit near the
    // shell vertically; this one has the shooter's own size and its left/right aim), and the words say what it rests on.
    rebuilt:'Estimated aiming circle\nAn estimate rebuilt from the replay: where this vehicle’s gun pointed at the shot and how wide its circle was; the figure is an estimate with it.'
  };
  // The model line of a circle's tooltip (app.js aimTitle): `damage` the Display is Expected damage; `label` the profile's.
  function circleModel(damage,label){
    return 'Model: '+label+', 256 rays, misses = 0; no map obstacles, target motion or '+
      (damage?'splash onto other parts':'blast damage')+'; server formula not confirmed'+(damage?', the non-penetration part a reconstruction':'');
  }
  root.BullbaArmorLine={line:line,contactGroup:contactGroup,objectsGroup:objectsGroup,damageShare:damageShare,damageGroups:damageGroups,circleFigure:circleFigure,circleText:circleText,
    circleModel:circleModel,SHARE:SHARE,NO_ALPHA:NO_ALPHA,CIRCLE_TITLES:CIRCLE_TITLES};
})(window);
