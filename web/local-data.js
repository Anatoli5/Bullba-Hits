/* Ordinary classic scripts work from file://; no fetch, server or storage API. */
(function () {
  'use strict';
  var pending=Object.create(null), models=Object.create(null), modelOrder=[], serial=0;
  // A momentary read failure is read again this many times, 400 ms apart; a poll that reads again anyway passes it as
  // retryCount (vehicle(id,true): the page waiting for a clicked vehicle's export) and fails at once.
  var RETRIES=2;
  // Where data/ and definitions/ are from the page: '' for Viewer.html (beside them); the replay viewer (web/playback.html,
  // one folder down) sets '../' (setBase, 19.11.2026: its shot view reads Hits' battle and scene through this file).
  var BASE='';
  function filename(key){
    if(key==='index')return 'data/index.js';
    if(/^battle:[-a-zA-Z0-9_]{1,100}$/.test(key))return 'data/battles/'+key.slice(7)+'.js';
    if(/^model:[a-f0-9]{64}$/.test(key))return 'data/models/'+key.slice(6)+'.js';
    // The vehicle browser: one catalogue of every client vehicle, and one file per exported vehicle.
    if(key==='vehicles')return 'data/vehicles.js';
    if(/^vehicle:[-a-zA-Z0-9_]{1,100}$/.test(key))return 'data/vehicles/'+key.slice(8)+'.js';
    // The characteristics of a vehicle type (23.09): every turret and gun on the top modules, one file per type.
    if(/^ttx:[-a-zA-Z0-9_]{1,100}$/.test(key))return 'data/ttx/'+key.slice(4)+'.js';
    if(key==='ttxSweep')return 'data/ttx-sweep.js';
    // The model sweep's progress (25.09): the page's Export all models and its bar.
    if(key==='modelsSweep')return 'data/models-sweep.js';
    // The mod's replay folder (BACKLOG 107, 18.11.2026): its limit and which battles still have their replay.
    if(key==='replays')return 'data/replays.js';
    // What the mod asked the page outside the game to show (23.12.2026, outside.py ask).
    if(key==='open')return 'data/open.js';
    // A battle's replay files the mod wrote for Replays (data/playback/<id>.js): Hits builds a battle the mod did not publish
    // from them in the game (web/battle/build-page.js, 17.12.2026).
    if(/^playback:[-a-zA-Z0-9_]{1,100}$/.test(key))return 'data/playback/'+key.slice(9)+'.js';
    // A definition of the shared store (BACKLOG 27, 12.11.2026): definitions/<kind>/<content hash>.js beside data/.
    var shared=/^definition:(armor|pitch|static):([a-f0-9]{32}(?:[a-f0-9]{32})?)$/.exec(key);
    if(shared)return 'definitions/'+shared[1]+'/'+shared[2]+'.js';
    throw new Error('Invalid record identifier');
  }
  function read(key,retryCount){
    if(pending[key])return pending[key].promise;
    var path;try{path=filename(key);}catch(e){return Promise.reject(e);}
    var entry={value:undefined,received:false,retries:retryCount||0}, script=document.createElement('script');
    entry.promise=new Promise(function(resolve,reject){
      function finish(error){clearTimeout(timer);script.remove();delete pending[key];if(error)reject(error);else resolve(entry.value);}
      var timer=setTimeout(function(){finish(new Error('Could not read the local file.'));},15000);
      script.onload=function(){finish(entry.received?null:new Error('Data file is corrupted: '+path));};
      // A momentary read failure (file being replaced by the recorder, browser hiccup) gets two retries before it is reported.
      script.onerror=function(){if(entry.retries<RETRIES){entry.retries++;clearTimeout(timer);script.remove();delete pending[key];setTimeout(function(){read(key,entry.retries).then(resolve,reject);},400);return;}
        var missing=new Error('Not found '+path+'. Open Viewer.html from mods/configs/local.armor_inspector after running the game with the mod.');missing.missing=true;finish(missing);};
      // A fresh URL avoids reusing a snapshot between polls.
      script.src=BASE+path+'?read='+Date.now()+'-'+(++serial);
    });
    pending[key]=entry;document.head.appendChild(script);return entry.promise;
  }
  // Expand the shared blocks of a battle back into the hits, so app.js, shot-context.js and
  // viewer.js see exactly the objects they saw before. Three kinds, three key spaces, three
  // markers of their own: `staticTables` (the vehicle's passport and live aim block, its static
  // part data, the rest pose, the shell lists), `pitchTables` (the gun's pitch limits, one per
  // configuration) and `armorTables` (materials, since 0.7.17). A file that carries only some of
  // them reads exactly as it did, and no reader ever drops a hit over a marker it does not know.
  // What happened in the battle - points, the target's pose, the verdict, the gun's state - was
  // never shared and stays on its record. Each battle script is self-contained, including after
  // a recorder restart.
  // A material reference is the content hash alone, as it has been since 0.7.17. A battle-level
  // reference is "<configuration>:<half the content hash>": the configuration first, so a global
  // per-configuration catalogue can answer the same references later without this page changing;
  // the content half keeps two different blocks of one configuration apart.
  var ARMOR_REF=/^[a-f0-9]{64}$/,TABLE_REF=/^[^:]{0,120}:[a-f0-9]{32}$/;
  function has(value,key){return Object.prototype.hasOwnProperty.call(value,key);}
  function object(value){return value&&typeof value==='object'&&!Array.isArray(value)?value:null;}
  function definition(tables,ref,pattern){return typeof ref==='string'&&pattern.test(ref)&&has(tables,ref)?tables[ref]:undefined;}
  function warn(hit,text){(hit.warnings||(hit.warnings=[])).push(text);}
  // A missing definition leaves the field unfilled and says so. Nothing is invented: the viewer
  // falls back to its own "limits unknown" on its own, and an empty armour table blocks the
  // exporter's stock fallback by design.
  function expandStatic(hit,tables){
    ['availableShells','shellCandidates'].forEach(function(field){
      if(!has(hit,field+'Ref'))return;
      var rows=definition(tables,hit[field+'Ref'],TABLE_REF);delete hit[field+'Ref'];
      // The lists are handed out as copies, so a consumer that sorts or filters in place cannot
      // reach the shared definition.
      if(Array.isArray(rows))hit[field]=rows.slice();
      else warn(hit,'Recorded shell list unavailable: '+field);
    });
    ['attacker','target'].forEach(function(side){
      var vehicle=object(hit[side]);if(!vehicle)return;
      var poses=vehicle.partPoses;delete vehicle.partPoses;
      if(!has(vehicle,'vehicleRef'))return;
      var block=object(definition(tables,vehicle.vehicleRef,TABLE_REF));delete vehicle.vehicleRef;
      if(!block){warn(hit,'Recorded vehicle data unavailable: '+side);return;}
      Object.keys(block).forEach(function(key){if(key!=='partsRef'&&key!=='posesRef')vehicle[key]=block[key];});
      if(!has(block,'partsRef'))return;
      var rows=definition(tables,block.partsRef,TABLE_REF);
      if(!Array.isArray(rows)){warn(hit,'Recorded vehicle parts unavailable: '+side);vehicle.parts=[];return;}
      if(poses===undefined&&has(block,'posesRef')){
        poses=definition(tables,block.posesRef,TABLE_REF);
        if(!Array.isArray(poses)){warn(hit,'Recorded rest pose unavailable: '+side);poses=undefined;}
      }
      // A part gets its own object per hit: its pose is the battle's, and the armour pass below
      // writes the material table into it.
      vehicle.parts=rows.map(function(part,index){
        if(!object(part))return part;
        var out=Object.assign({},part),pose=poses?poses[index]:undefined;
        if(pose!==undefined&&pose!==null)out.transform=pose;
        return out;
      });
    });
  }
  function expandPitch(hit,tables){
    ['attacker','target'].forEach(function(side){
      var vehicle=object(hit[side]);if(!vehicle||!has(vehicle,'gunPitchRef'))return;
      var table=object(definition(tables,vehicle.gunPitchRef,TABLE_REF));delete vehicle.gunPitchRef;
      if(table)vehicle.gunPitchLimits=table;
      else warn(hit,'Recorded pitch table unavailable: '+side);
    });
  }
  function expandArmor(hit,tables){
    ['attacker','target'].forEach(function(side){
      ((hit[side]||{}).parts||[]).forEach(function(part){
        if(!has(part,'armorRef'))return;
        var table=object(definition(tables,part.armorRef,ARMOR_REF));
        if(table){part.armor=table;}
        else{
          part.armor={};part.armorError='Recorded armor table unavailable';
          warn(hit,'Recorded armor table unavailable: '+(part.name||'?'));
        }
        delete part.armorRef;
      });
    });
  }
  // THE SHARED DEFINITION STORE (BACKLOG 27, 12.11.2026). A battle published since then keeps only its references: its
  // definitions are files of their own, definitions/<kind>/<content hash>.js, shared by every battle that uses them, and
  // the battle lists the keys it uses (sharedDefinitions {armor, pitch, static: [key]}, marker sharedDefinitionsFormat 1)
  // so all of them are read in one round. An entry is named by its content and never changes, so each is read once per
  // session and kept (definitions). One that cannot be read leaves its fields unfilled with the words above, and the
  // battle says which key it lacks. A battle published before carries its own tables and reads as it did.
  var SHARED_KINDS=['armor','pitch','static'],definitions=Object.create(null),battleReads=Object.create(null);
  function definitionName(kind,ref){
    if(typeof ref!=='string')return null;
    if(kind==='armor')return ARMOR_REF.test(ref)?ref:null;
    return TABLE_REF.test(ref)?ref.slice(-32):null;
  }
  // {kind: {key: definition}} of a battle's shared references, through load(kind, name) -> the definition or undefined
  // (sync: offline readers from disk). The keys it could not have go to `missing`.
  function sharedTables(value,load,missing){
    var tables={armor:Object.create(null),pitch:Object.create(null),static:Object.create(null)},lists=object(value&&value.sharedDefinitions)||{};
    SHARED_KINDS.forEach(function(kind){(Array.isArray(lists[kind])?lists[kind]:[]).forEach(function(ref){
      var name=definitionName(kind,ref),found=name?load(kind,name):undefined;
      if(found!==undefined)tables[kind][ref]=found;else if(missing)missing.push(kind+' '+ref);
    });});
    return tables;
  }
  function sharedDefinition(kind,name){
    var key=kind+':'+name;
    if(!definitions[key])definitions[key]=read('definition:'+key).catch(function(e){delete definitions[key];throw e;});
    return definitions[key];
  }
  // The battle as read -> its definitions read (each at most once a session) -> expanded.
  function withShared(value){
    if(!value||value.sharedDefinitionsFormat===undefined)return expandBattle(value);
    var loaded=Object.create(null),lists=object(value.sharedDefinitions)||{};
    return Promise.all(SHARED_KINDS.map(function(kind){
      return Promise.all((Array.isArray(lists[kind])?lists[kind]:[]).map(function(ref){
        var name=definitionName(kind,ref);if(!name)return null;
        return sharedDefinition(kind,name).then(function(found){loaded[kind+':'+name]=found;},function(){});
      }));
    })).then(function(){
      var missing=[],tables=sharedTables(value,function(kind,name){return loaded[kind+':'+name];},missing);
      return expandBattle(value,tables,missing);
    });
  }
  function expandBattle(value,shared,missing){
    if(!value)return value;
    ['staticTableFormat','pitchTableFormat','armorTableFormat','sharedDefinitionsFormat'].forEach(function(marker){
      if(value[marker]!==undefined&&value[marker]!==1)throw new Error('Unsupported battle format: '+marker);
    });
    var hits=value.hits||[];
    if(value.sharedDefinitionsFormat!==undefined&&!shared){missing=[];shared=sharedTables(value,function(){},missing);}
    // A reference the store did not give: the battle names it (the hits say what they lack, below).
    if(missing&&missing.length)value.warnings=(value.warnings||[]).concat(missing.map(function(m){return 'Recorded definition unavailable: '+m;}));
    // Order matters: the static tables hold the parts, so the armour and pitch references they
    // carry are resolved after those parts exist (optimisation plan B5 step 4).
    [['staticTableFormat','staticTables',expandStatic,'static'],
     ['pitchTableFormat','pitchTables',expandPitch,'pitch'],
     ['armorTableFormat','armorTables',expandArmor,'armor']].forEach(function(pass){
      if(value[pass[0]]===undefined)return;
      var tables=value[pass[1]]||Object.create(null);
      if(shared&&shared[pass[3]])tables=Object.assign(Object.create(null),shared[pass[3]],tables);
      hits.forEach(function(hit){if(hit)pass[2](hit,tables);});
      delete value[pass[1]];delete value[pass[0]];
    });
    delete value.sharedDefinitions;delete value.sharedDefinitionsFormat;
    // After the parts have their poses: a recorded prefab pose the rule rejects stands at its default (settlePrefabs).
    hits.forEach(function(hit){if(hit)settlePrefabs(hit);});
    return value;
  }
  // A BATTLE THE MOD HAS NOT PUBLISHED (17.12.2026, BACKLOG 131): its file is not there - the page builds it from its replay
  // (web/battle/build-page.js: the game folder's replay outside the game, the mod's Replays files in it) and reads that as
  // it reads a published one. Neither there: the read fails as before. A published battle is always read from its file: it
  // holds what only the in-battle recorder saw. buildProgress(text): the builder's words while it works (app.js).
  var buildProgress=null;
  function built(id,error){
    if(!(error&&error.missing)||!window.BullbaBuiltBattle)throw error;
    return window.BullbaBuiltBattle.obtain(id,{progress:function(text){if(buildProgress)buildProgress(text,id);}}).then(function(b){
      if(buildProgress)buildProgress('',id);
      if(!b)throw error;
      return expandBattle(b);
    },function(e){if(buildProgress)buildProgress('',id);throw e;});
  }
  function readBattle(id){
    // One expansion per read: two callers asking at once share it.
    if(battleReads[id])return battleReads[id];
    var done=function(){delete battleReads[id];};
    var promise=battleReads[id]=read('battle:'+id).then(withShared,function(error){return built(id,error);});
    promise.then(done,done);
    return promise;
  }
  // The battle list: the mod's index; outside the game also the game folder's replays it lacks (build-page.js list), each
  // a row 'fromReplay' that is built when it is opened.
  function readIndex(){
    return read('index').then(function(index){
      if(!window.BullbaBuiltBattle||!index||!Array.isArray(index.battles))return index;
      return window.BullbaBuiltBattle.list(index).then(function(rows){
        if(!rows.length)return index;
        var battles=index.battles.concat(rows).sort(function(a,b){return (Number(b&&b.startedAt)||0)-(Number(a&&a.startedAt)||0);});
        return Object.assign({},index,{battles:battles});
      },function(){return index;});
    });
  }
  function receive(payload){
    if(!Array.isArray(payload)||payload.length!==2)return;
    var entry=pending[payload[0]];
    // A battle of a format this page does not know reads as a corrupted file, as it always has (expandBattle checks).
    if(entry&&String(payload[0]).indexOf('battle:')===0&&payload[1])['staticTableFormat','pitchTableFormat','armorTableFormat','sharedDefinitionsFormat'].forEach(function(marker){
      if(payload[1][marker]!==undefined&&payload[1][marker]!==1)entry=null;
    });
    if(entry){entry.value=payload[1];entry.received=true;}
  }
  function model(key){
    var previous=modelOrder.indexOf(key);if(previous!==-1)modelOrder.splice(previous,1);
    modelOrder.push(key);
    while(modelOrder.length>16)delete models[modelOrder.shift()];
    if(!models[key])models[key]=read('model:'+key).catch(function(e){delete models[key];throw e;});
    return models[key];
  }
  // THE COLLISION BODY OF A WHEEL (BACKLOG 39, 26.09). A wheeled vehicle's wheel is a collision part of its own, id -k
  // (the client's index maxStaticPartIndex - idx), and its body is procedural, not a model file: a prism of `sides` faces
  // (16, measured on the recorded rim contacts) with its corners on `radius`, one of them on the part's +y axis, `width`
  // along the axle (x), centred on the part's frame - the exporter writes those figures from the client's XML
  // (exporter.wheel_shapes) and the one material the part's armour table has for it. Built here, where every scene gets
  // its models, in the shape of a model file: outward winding, as the client's models have it. Cached by its figures.
  var wheels=Object.create(null);
  function wheelModel(part){
    var w=part&&part.wheel,r=w&&Number(w.radius),h=w&&Number(w.width)/2,n=w&&Math.round(Number(w.sides)),material=part&&part.material;
    if(!(r>0&&h>0&&n>=3&&n<=64)||typeof material!=='string'||!material)return null;
    var key=[r,h,n,material].join('|');if(wheels[key])return wheels[key];
    var vertices=[],indices=[],k,a,b;
    // 0..n-1 the ring at -x, n..2n-1 the ring at +x; the angle runs from +y towards +z.
    for(k=0;k<n;k++){a=2*Math.PI*k/n;vertices.push([-h,r*Math.cos(a),r*Math.sin(a)]);}
    for(k=0;k<n;k++){a=2*Math.PI*k/n;vertices.push([h,r*Math.cos(a),r*Math.sin(a)]);}
    for(k=0;k<n;k++){b=(k+1)%n;indices.push(k,n+b,n+k,k,b,n+b);}
    for(k=1;k<n-1;k++)indices.push(n,n+k,n+k+1,0,k+1,k);
    return (wheels[key]={kind:'client-shot-collision',procedural:'wheel',groups:[{material:material,vertices:vertices,indices:indices}]});
  }
  // THE BODY OF A PART (28.11.2026): the one rule both pages assemble a vehicle by - EVERY listed part with a place is
  // drawn: a wheel (id < 0) by its procedural body above, any other (the four main parts, an outer track pair - part 4
  // of a double-track vehicle -, an armoured prefab) by its model file. sceneFor (Hits) and the replay viewer's
  // playback.js vehicleModel both read a vehicle's parts through it; null: the part has no body to draw.
  function partBody(part){
    if(!part||!part.transform)return null;
    if(part.id<0){var w=wheelModel(part);return w?{wheel:w}:null;}
    return part.modelKey?{modelKey:part.modelKey}:null;
  }
  // WHICH COLLISION MODEL A MODEL FILE HOLDS (28.11.2026): its .havok, the sha256 of that .havok's bytes and the file's
  // format - the mod's own identity of a model file (exporter.py model_identity). A model has more than one file name: a
  // battle of another client names it by that client's version text (model_key), the running client by its content
  // (model_content_key), so two names of one identity are one model. Null: no model document.
  function modelIdentity(doc){
    return doc&&doc.resource&&doc.sha256?doc.resource+'|'+doc.sha256+'|'+(doc.format||1):null;
  }
  // THE POSE OF AN ARMOURED PREFAB (27.09, task prefab-parts): the CAV mod. 71's crest and the AS-XX 40 t's containers are
  // parts of their own (exporter.prefab_statics) that move - the crest through four positions (0, 3.3, 6.6, 9.9 degrees
  // about x), the containers open to 70. `prefabBase` is the slot and the collider at the prefab's default layer in the
  // parent part's frame, so a pose recorded at a hit (the part's transform, poseFrom absent) is parent x base x a turn
  // about x: the turn is read back here, the named layer within 0.25 degrees of it, and `fit` - how far (mm) the recorded
  // origin lies from where that rule puts it (a check of the rule on the first real hits). An export's part stands at the
  // default layer (poseFrom 'default': the game gives the position of no vehicle outside a battle). Null for other parts.
  // A recorded pose more than PREFAB_FIT_MAX off the rule (review of d1b372b: a crit's 'crash' state, a stale index the
  // recorder could not tell) is no pose of the part: settlePrefabs, when the battle is read, stands the part at its
  // default layer instead (poseFrom 'rejected', poseFit the fit it had) - the scene, the ballistics, the anchor of the
  // line and the words all take it from there, and the words say so. The threshold is a HYPOTHESIS until the first
  // battle hits on the crest show the fit the rule really leaves (0 mm expected; the gun's recoil moves the crest too).
  function mul(a,b){var o=new Array(16),r,c,k;for(c=0;c<4;c++)for(r=0;r<4;r++){var v=0;for(k=0;k<4;k++)v+=a[k*4+r]*b[c*4+k];o[c*4+r]=v;}return o;}
  function rigidInverse(m){var o=[0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1],r,c;for(r=0;r<3;r++)for(c=0;c<3;c++)o[c*4+r]=m[r*4+c];
    for(r=0;r<3;r++)o[12+r]=-(m[r*4]*m[12]+m[r*4+1]*m[13]+m[r*4+2]*m[14]);return o;}
  var PREFAB_FIT_MAX=50;
  function prefabPose(part,parts){
    if(!part||!part.prefab)return null;
    var layers=Array.isArray(part.prefabLayers)?part.prefabLayers:[],out={from:'default',layer:part.prefabDefault||null,angle:0,fit:null,layers:layers};
    if(part.poseFrom==='default')return out;
    if(part.poseFrom==='rejected'){out.from='rejected';out.fit=Number(part.poseFit);return out;}
    out.from='hit';out.layer=null;out.angle=null;
    var parent=(parts||[]).find(function(p){return p&&p.id===part.parentPart;});
    if(!parent||!Array.isArray(parent.transform)||!Array.isArray(part.prefabBase)||!Array.isArray(part.transform))return out;
    var R=mul(rigidInverse(mul(parent.transform,part.prefabBase)),part.transform),angle=Math.atan2(R[6],R[5])*180/Math.PI;
    var near=layers.find(function(l){return Math.abs(Number(l.angle)-angle)<=.25;});
    out.angle=angle;out.layer=near?near.name:null;out.fit=1000*Math.sqrt(R[12]*R[12]+R[13]*R[13]+R[14]*R[14]);
    return out;
  }
  function settlePrefabs(hit){
    var parts=(hit.target||{}).parts;if(!Array.isArray(parts))return;
    parts.forEach(function(part){
      if(!part||!part.prefab||part.poseFrom)return;
      var pose=prefabPose(part,parts);if(!pose||pose.fit==null||!(pose.fit>PREFAB_FIT_MAX))return;
      var parent=parts.find(function(p){return p&&p.id===part.parentPart;});
      part.transform=mul(parent.transform,part.prefabBase);part.poseFrom='rejected';part.poseFit=pose.fit;
    });
  }
  // Models for the target of one hit. The hit need not be in the battle's list: the shooter/model swap
  // builds a synthetic hit whose target is the recorded attacker, and its parts load exactly the same way.
  function sceneFor(battle,hit){
    if(!hit)return Promise.reject(new Error('Hit not found'));
    var result={hit:hit,models:{},warnings:(battle.warnings||[]).concat(hit.warnings||[])},parts=(hit.target||{}).parts||[];
    // A vehicle browsed without its model (the page's ttxRecord, 24.09): no geometry by design - its words, no warning.
    if(hit.target&&hit.target.noModel){result.geometryIncomplete=true;result.geometryError=String(hit.target.noModel);return Promise.resolve(result);}
    // A wheel without its body (a record of another client version: the exporter reads only the running client's XML; a
    // hit published during a battle before its type's XML was read) is left out with a word, never withholding the
    // scene: the vehicle is drawn as before the wheels were parts. `partial` lists the ids of such parts, so the
    // Statistics log marks a verdict computed without them (review of 5f2bee5).
    result.partial=[];
    parts=parts.filter(function(part){
      if(!(part&&part.id<0))return true;
      var body=partBody(part);body=body&&body.wheel;
      if(body)result.models[String(part.id)]=body;else{result.warnings.push((part.name||'Wheel')+': wheel body not saved');result.partial.push(part.id);}
      return false;
    });
    // An armoured prefab (27.09) loads its model like any part, but one that is not there - its type's XML not read yet
    // during a battle, a model still on its way, a record of another client - is left out with a word, as a wheel without
    // its body: the vehicle is drawn as before the prefabs were parts, and `partial` names it for the Statistics log.
    // A prefab whose model finally failed (its extraction, its file) is a part without its model, as any: the scene is
    // incomplete (review of d1b372b). What it still waits for, or a statics block the exporter could not fill (its
    // prefabError: the vehicle XML, another client's record), leaves it out with that word.
    function leftOut(part,why){result.warnings.push((part.name||'Prefab')+': '+why);result.partial.push(part.id);}
    return Promise.all(parts.map(function(part){
      var prefab=!!part.prefab;
      if(part.modelError||!part.modelKey||!part.transform||(prefab&&!part.armor)){
        if(prefab&&!part.modelError){leftOut(part,part.prefabError||(part.modelPending?'model on its way':!part.resource?'armoured part not read yet':'Model or part position not saved'));return;}
        result.warnings.push(part.name+': '+(part.modelError||'Model or part position not saved'));return;}
      return model(part.modelKey).then(function(data){
        if(data.kind!=='client-shot-collision'||!Array.isArray(data.groups)||!data.groups.some(function(g){return Array.isArray(g.indices)&&g.indices.length>=3;}))throw new Error('Invalid or empty model');
        result.models[String(part.id)]=data;
      }).catch(function(e){result.warnings.push(part.name+': '+e.message);});
    })).then(function(){
      // A gun/track without its hull is not a usable armour scene. Keep the
      // event, but withhold geometry and calculations until every part is ready.
      var extra=(hit.warnings||[]).indexOf('Additional vehicle parts are not yet rendered')!==-1;
      var complete=[0,1,2,3].every(function(id){return parts.some(function(p){return p.id===id;})&&!!result.models[String(id)];})&&parts.every(function(p){return !!result.models[String(p.id)]||result.partial.indexOf(p.id)!==-1;});
      if(!complete||extra){
        result.models={};result.geometryIncomplete=true;
        result.geometryError=extra?'This vehicle has unsupported collision parts.':'Complete vehicle model unavailable.';
        result.warnings.push(result.geometryError);
      }
      return result;
    });
  }
  // THE TWO SCENES OF A HIT (11.11.2026, docs/PRODUCT.md, the section on the battle log from the replay). A battle made from
  // its replay (battle.source 'replay', mod replay_battle.py) keeps on a hit the recorder's SNAPSHOT of the scene where it
  // always was (target, points, aim, rangeAtImpact) and beside it the scene REBUILT from the replay under the one key
  // 'replayScene' (mod replay_scene.py): the same field names, plus how it was made ('limits', 'problems', 'approximate')
  // and, where both exist, 'comparison'. A hit of the death camera has no snapshot (no target block): the rebuilt scene is
  // its only one. sceneHit(hit, want, battle) is the one place a hit is turned into the scene the page shows:
  //   want 'snapshot' (the default) or 'replay' - the user's choice; the scene that exists is shown when the wanted one
  //   does not. {hit, shown: 'snapshot'|'replay'|null, have: {snapshot, replay}}.
  // The snapshot is the hit object itself, untouched, so every older battle reads exactly as before. The rebuilt scene is
  // a new object: the hit's identity, damage, crits and shells as they are, and its scene fields from the block - the
  // target's parts and pose (a part marked armorFrom 'snapshot' takes the snapshot part's armour table: the mod writes the
  // table once when both are equal), the points (the snapshot point's other fields under the rebuilt geometry), the aim
  // (turret yaw, gun pitch), the range and the shooter's place (none when the replay has none - never the snapshot's).
  // A hit without a target block takes the name, tier, class and limits of the same vehicle from another hit of this
  // battle, else its roster row, and the shooter's block and loadable shells from a hit he fired in this battle
  // (shellsFrom names it): the replay holds neither; nothing else is borrowed, nothing guessed.
  var SECOND_SCENE='replayScene',POINT_GEOMETRY=['start','end','position','direction','normal','status','partBounds'];
  function scenesOf(hit){
    var t=object(hit&&hit.target),r=object(hit&&hit[SECOND_SCENE]);
    return {snapshot:!!t,replay:!!(r&&object(r.target)&&Array.isArray(r.target.parts)&&r.target.parts.length)};
  }
  // A vehicle id's vehicle at a moment (BACKLOG 99, 13.11): in a respawn mode a player comes back in another vehicle
  // under the same id, and the mod's roster row of such an id carries its earlier vehicles ('earlier', oldest first, each
  // with 'until' - the gameTime the next one began; mod roster.py owns it). rosterLife(battle, id, t): {row, index, from,
  // until} of the life in force at gameTime t - the row of that vehicle with the id; the last life without a time. Null
  // when the roster has no row for the id. Every other battle has one life per id, the row itself.
  function rosterLife(battle,id,t){
    if(id===undefined||id===null)return null;
    var row=((battle&&battle.roster)||[]).find(function(r){return r&&r.id===id;});
    if(!row)return null;
    var lives=Array.isArray(row.earlier)?row.earlier.filter(function(e){return object(e)&&Number.isFinite(e.until);}):[],i,from=-Infinity,out;
    if(!lives.length)return {row:row,index:0,from:-Infinity,until:Infinity};
    for(i=0;i<lives.length;i++){
      if(Number.isFinite(t)&&t<lives[i].until){
        out=Object.assign({},lives[i],{id:row.id});delete out.until;
        return {row:out,index:i,from:from,until:lives[i].until};
      }
      from=lives[i].until;
    }
    out=Object.assign({},row);delete out.earlier;
    return {row:out,index:lives.length,from:from,until:Infinity};
  }
  function rosterAt(battle,id,t){var life=rosterLife(battle,id,t);return life?life.row:null;}
  // The same vehicle as the hit's target: another hit on the same id in the same life (a respawn mode's id drives others).
  function borrowedTarget(hit,battle){
    var hits=(battle&&battle.hits)||[],i,h,life=rosterLife(battle,hit.targetId,hit.gameTime),same=function(x){
      var other=life&&rosterLife(battle,x.targetId,x.gameTime);return !life||!other||other.index===life.index;};
    for(i=0;i<hits.length;i++){h=hits[i];if(h&&h!==hit&&h.targetId===hit.targetId&&object(h.target)&&same(h))return h.target;}
    var row=life&&life.row;
    return row?{name:row.name,type:row.type}:{};
  }
  function borrowedShooter(hit,battle){
    var hits=(battle&&battle.hits)||[],i,h,life=rosterLife(battle,hit.attackerId,hit.gameTime),same=function(x){
      var other=life&&rosterLife(battle,x.attackerId,x.gameTime);return !life||!other||other.index===life.index;};
    for(i=0;i<hits.length;i++){h=hits[i];if(h&&h!==hit&&h.attackerId===hit.attackerId&&object(h.attacker)&&h.attacker.name&&same(h))return h;}
    return null;
  }
  function replayHit(hit,battle){
    var s=hit[SECOND_SCENE],st=s.target,base=object(hit.target),snap={},out=Object.assign({},hit),t={};
    ((base&&base.parts)||[]).forEach(function(p){if(object(p))snap[p.id]=p;});
    var who=base||borrowedTarget(hit,battle);
    Object.keys(who).forEach(function(k){if(k!=='parts'&&k!=='worldTransform')t[k]=who[k];});
    // The target's name, tier, class, role, nation and group tags are the rebuilt scene's own since 03.12.2026 (BACKLOG 138, mod
    // exporter.replay_targets: from the descriptor it was built on); an older file keeps the snapshot's or the roster's.
    ['type','compactDescriptor','turretYaw','gunPitch','worldTransform','name','level','class','role','nation','groupTags'].forEach(function(k){if(has(st,k))t[k]=st[k];});
    // Format 3 (20.11, mod replay_scene.py): the pose is the server's at the hit (hull 0.2 s, turret and gun 0.1 s before the
    // hit packet), not the game's drawing - viewer.js shellPath then draws the tracer as it flew, nothing moved.
    if(Number(s.format)>=3)t.poseAt='server';else delete t.poseAt;
    t.parts=st.parts.map(function(p){
      var q=Object.assign({},p);
      if(q.armorFrom==='snapshot'){
        var same=snap[q.id];
        if(same&&object(same.armor)){q.armor=same.armor;if(same.armorError)q.armorError=same.armorError;}
        else{q.armor={};q.armorError='Recorded armor table unavailable';}
        delete q.armorFrom;
      }
      return q;
    });
    out.target=t;
    if(Number.isFinite(st.turretYaw)&&Number.isFinite(st.gunPitch))out.aim=[st.turretYaw,st.gunPitch];else delete out.aim;
    var live=hit.points||[];
    out.points=(s.points||[]).map(function(p,k){
      var q={},lp=object(live[k]);
      if(lp&&lp.part===p.part)Object.keys(lp).forEach(function(key){if(POINT_GEOMETRY.indexOf(key)===-1)q[key]=lp[key];});
      return Object.assign(q,p);
    });
    ['rangeAtImpact','attackerPositionAtImpact'].forEach(function(k){if(has(s,k))out[k]=s[k];else delete out[k];});
    if(!object(hit.attacker)){
      var lend=borrowedShooter(hit,battle);
      if(lend){out.attacker=lend.attacker;out.availableShells=(lend.availableShells||lend.shellCandidates||[]).slice();out.shellsFrom=lend.id;}
    }
    out.sceneSource='replay';
    return out;
  }
  // THE VEHICLE AIMED AT (21.12.2026, BACKLOG 165). The mod gives each own main-gun tracer of a replay-made battle, under
  // AIM_KEY, the block of every vehicle near its crosshair point at the press (mod replay_scene.py aiming; the page's port
  // web/battle/scene.js): a hit's rebuilt scene with no contact point, plus aimedId and aimPoint (the replay's 0x1a cursor
  // point, the client's own ray hit, vehicles included). aimedHit(battle, tracer, block): the scene-shaped hit the viewer
  // draws - the target, its armour and pose from the block, the shooter's block and shells borrowed as for a hit the
  // recorder did not see (replayHit), NO points, NO damage, marked aimed (aimedTracerId: the shot's own tracer, for
  // ArmorShotContext.resolve). aimedOn(hit, models, Model): whether the cursor point lies on the vehicle's collision model
  // as the block poses it - a segment of AIM_ON metres each way along each axis of a part's frame meets a triangle
  // (sure within AIM_ON/sqrt(3) of a face; a guess of the tolerance: the pose is the server's 0.2 s before the press, the
  // client's drawing ~0.21 s; 1 m/s of motion moves it 0.01 m). Model: web/playback/battle.js PlaybackBattle.Model.
  // A point on no vehicle claims none: the shot reads as before.
  var AIM_KEY='aimedScenes',AIM_ON=0.5;
  function aimedHit(battle,tracer,block){
    var hit={id:'aim-'+tracer.id+'-'+block.aimedId,attackerId:tracer.shooterId,targetId:block.aimedId,gameTime:tracer.gameTime,
      effectsIndex:tracer.effectsIndex,aimed:true,aimedTracerId:tracer.id,aimPoint:block.aimPoint,points:[]};
    // a part's armour table is the battle's one copy (aimedArmor, 'armorAt': mod replay_scene.py aiming)
    var tables=(battle&&battle.aimedArmor)||[],target=Object.assign({},block.target);
    target.parts=(target.parts||[]).map(function(p){
      if(!object(p)||!has(p,'armorAt'))return p;
      var q=Object.assign({},p),table=object(tables[p.armorAt]);delete q.armorAt;
      if(table)q.armor=table;else{q.armor={};q.armorError='Recorded armor table unavailable';}
      return q;
    });
    hit[SECOND_SCENE]=Object.assign({},block,{target:target});
    var out=replayHit(hit,battle);delete out[SECOND_SCENE];
    return out;
  }
  function aimedOn(hit,models,Model){
    var P=hit&&hit.aimPoint,t=hit&&hit.target,W=t&&t.worldTransform;
    if(!Array.isArray(P)||P.length!==3||!Array.isArray(W)||W.length!==16||!models)return false;
    return (t.parts||[]).some(function(p){
      var doc=p&&models[String(p.id)];if(!doc||!Array.isArray(p.transform)||!Array.isArray(doc.groups))return false;
      var M=mul(W,p.transform),d=[P[0]-M[12],P[1]-M[13],P[2]-M[14]],q=[0,1,2].map(function(c){return M[c*4]*d[0]+M[c*4+1]*d[1]+M[c*4+2]*d[2];});
      var m=new Model(doc);
      return [0,1,2].some(function(i){var s=q.slice(),e=q.slice();s[i]-=AIM_ON;e[i]+=AIM_ON;return !!m.collide(s,e);});
    });
  }
  // THE CONTACT IS ONE FOR BOTH SCENES (20.11): it lies in the hit part's own frame, no pose in it. Where the rebuilt scene
  // moved a point off the game's re-collision (its 'contact' 'server' or 'tracer', mod replay_scene.py server_contacts), the
  // snapshot shows the same point: its geometry and part from the rebuilt one, everything else its own. Otherwise the
  // snapshot is the hit itself, untouched.
  var CONTACT_FIELDS=['part','position','direction','normal','contact','contactGap','segmentPart'];
  function snapshotHit(hit){
    var r=object(hit[SECOND_SCENE]),rp=r&&Array.isArray(r.points)?r.points:[],live=hit.points||[],moved=false;
    var points=live.map(function(lp,k){
      var p=object(rp[k]);
      if(!object(lp)||!p||(p.contact!=='server'&&p.contact!=='tracer')||(p.segmentPart!==undefined?p.segmentPart:p.part)!==lp.part)return lp;
      var q=Object.assign({},lp);moved=true;
      CONTACT_FIELDS.forEach(function(key){if(has(p,key))q[key]=p[key];});
      return q;
    });
    return moved?Object.assign({},hit,{points:points}):hit;
  }
  function sceneHit(hit,want,battle){
    var have=scenesOf(hit),shown=want==='replay'&&have.replay?'replay':have.snapshot?'snapshot':have.replay?'replay':null;
    return {hit:shown==='replay'?replayHit(hit,battle):shown==='snapshot'?snapshotHit(hit):hit,shown:shown,have:have};
  }
  // A hit with neither scene (the death camera, where the replay could not rebuild one either): its row stands with its
  // damage and parties, and the scene area says why there is nothing to draw.
  var NO_SCENE='No scene for this hit: the recorder did not see it (the death camera), and the replay could not rebuild one.';
  function scene(battle,id,want){
    var hit=(battle.hits||[]).find(function(h){return h.id===id;});
    if(!hit)return sceneFor(battle,hit);
    var pick=sceneHit(hit,want,battle);
    if(!pick.shown&&hit.source==='replay')return Promise.resolve({hit:hit,models:{},warnings:(battle.warnings||[]).concat(hit.warnings||[]),partial:[],geometryIncomplete:true,geometryError:NO_SCENE});
    return sceneFor(battle,pick.hit);
  }
  // THE HIT OF A SHOT GIVEN BY ITS MOMENT (moved out of app.js shotHit 19.11.2026; users: app.js openShot - the replay
  // viewer's row link -, the replay viewer's shot view): the hit of `battle` by `attacker` on `target` whose gameTime is
  // nearest `at` (the server's clock), within HIT_AT seconds - a guess for live-recorded battles. Null: none.
  // With `shotId` the hit's tracer must be that shot: resolved on the hit AS SHOWN (sceneHit - the scene's target pose and
  // resolved points), as Hits resolves it. 18.12.2026 (the user's K-91 -> Dravec replay, a battle built from the replay
  // alone): a replay-made hit holds its target and points only in its rebuilt scene, so resolved on the bare record it had
  // no contact point, no tracer was tied, and every row of the Replays shot view and its Hits link found no hit.
  var HIT_AT=0.5;
  function hitAt(battle,at,attacker,target,shotId){
    var candidates=[],exact=[];
    ((battle&&battle.hits)||[]).forEach(function(h){
      if(h.attackerId!==attacker||h.targetId!==target||!Number.isFinite(h.gameTime))return;
      var d=Math.abs(h.gameTime-at);if(d>HIT_AT)return;
      if(shotId!=null){
        var ctx=ArmorShotContext.resolve(sceneHit(h,'replay',battle).hit,battle.shotEvents||[],battle);
        if(!ctx.tracer||String(ctx.tracer.shotId)!==String(shotId))return;
      }
      candidates.push(h);if(d<=.002)exact.push(h);
    });
    var pool=exact.length?exact:candidates;
    return pool.length===1?pool[0]:null;
  }
  // expandBattle is published so the offline tools that read a battle file straight from disk
  // (tools/check_shot_selection.cjs, tests/test_ballistics.cjs) use this one
  // reader instead of a second copy of the rules.
  window.ArmorInspectorData={receive:receive,index:readIndex,battle:readBattle,playback:function(id){return read('playback:'+id);},buildProgress:function(fn){buildProgress=fn||null;},vehicles:function(){return read('vehicles');},vehicle:function(id,once){return read('vehicle:'+id,once?RETRIES:0);},ttx:function(id){return read('ttx:'+id);},ttxSweep:function(){return read('ttxSweep');},modelsSweep:function(){return read('modelsSweep');},replays:function(){return read('replays');},asked:function(){return read('open',RETRIES);},scene:scene,sceneFor:sceneFor,sceneHit:sceneHit,scenesOf:scenesOf,NO_SCENE:NO_SCENE,wheelModel:wheelModel,partBody:partBody,modelIdentity:modelIdentity,prefabPose:prefabPose,settlePrefabs:settlePrefabs,PREFAB_FIT_MAX:PREFAB_FIT_MAX,expandBattle:expandBattle,sharedTables:sharedTables,rosterAt:rosterAt,rosterLife:rosterLife,hitAt:hitAt,HIT_AT:HIT_AT,AIM_KEY:AIM_KEY,AIM_ON:AIM_ON,aimedHit:aimedHit,aimedOn:aimedOn,setBase:function(prefix){BASE=String(prefix||'');}};
}());
