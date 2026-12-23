(function(){
  'use strict';
  var $=function(id){return document.getElementById(id);},viewer=null,current=null,selected=null,filter='all',generation=0,battleGeneration=0;
  // The vehicle tile and the hit row are shared with the 3D replay viewer (web/hit-rows.js, BACKLOG 109): its names here.
  var Rows=window.BullbaRows,effects=Rows.effects;
  var shellNames={ARMOR_PIERCING:'AP',ARMOR_PIERCING_CR:'APCR',HOLLOW_CHARGE:'HEAT',HIGH_EXPLOSIVE:'HE'},candidates=[],activeHit=null,shotContext=null,manualPen='',manualAlpha='',lastDistance=null,analysisKey=null,recordsVersion='';
  // Fingerprint of the RECORDED hit the scene was built from - the hit, or the hit a swapped view or a picked
  // shooter was made from - so an index bump that changed nothing does not rebuild it. Set by the scene's one
  // finisher (sceneShown); null for a browsed vehicle, a seat's model and an empty scene.
  var currentHitKey=null;
  // The five parts of the layout pass (scheduleLayout, near the end of this file): the heading row, the toolbar
  // row, the top band over the scene (the model row with the strip beside ⌖, and the modifier group beside it; 23.09),
  // the pose tile and the characteristics panel (23.09). A caller that
  // changed one of them asks for that one; no mask is all of them. Declared up here so a call made while the
  // module is still starting sees them.
  var LAYOUT_HEADING=1,LAYOUT_TOOLBAR=2,LAYOUT_MODS=4,LAYOUT_POSE=8,LAYOUT_TTX=16,LAYOUT_ALL=31;
  // web/host.js: game-host flag, breadcrumb-guarded heavy handlers. Absent in isolated tests.
  var host=window.BullbaHost||{game:false,interrupted:null,guard:function(action,fn){return fn;},done:function(){},
    canSend:function(){return false;},send:function(){return Promise.reject(new Error('No channel to the mod'));}};
  function fragment(){return host.params?host.params():{};}
  var aimReasons={'no-tracer':'No own tracer','no-endpoint':'Tracer did not match the hit point','ambiguous':'Several tracers — the link is ambiguous','foreign':'Someone else’s shot','no-snapshot':'Reticle snapshot not recorded','stale':'Reticle snapshot is stale'};
  function staleEstimate(){if(analysisKey!==null){$('spread-result').textContent='Conditions changed. Press “Estimate” again.';analysisKey=null;}if(viewer)viewer.hideSpread();}
  // An element shown or hidden, written only when that changes (a write of the same value is still a mutation).
  function showEl(el,on){if(el&&el.hidden===!!on)el.hidden=!on;}
  function node(tag,text,cls){var e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;}
  // Vehicle tile (web/hit-rows.js): tier, name, nation flag, class and role.
  var tierRomans=Rows.tierRomans,classNames=Rows.classNames,roleFamilies=Rows.roleFamilies,roleNames=Rows.roleNames,nationNames=Rows.nationNames;
  var vehicleNation=Rows.vehicleNation,vehicleWords=Rows.vehicleWords,vehicleTile=Rows.vehicleTile;
  // THE TOP LINE (BACKLOG 171, the user 12-13.12: Hits and Replays one product at the top): web/topline.js builds it, the
  // same module as in Replays; this page gives its data - the entry icons, its clearance (the left column, 300 px + 8),
  // Display for the quick-settings slot, its Settings box, its help words - and fills the battle tile and its list
  // (renderHeading, renderVehicleHeading, renderBattleList). The hidden #battles stays the battles' state holder, in the tile.
  var topLine=buildTopLine();
  function buildTopLine(){
    var display=$('armor-mode')&&$('armor-mode').closest('label');
    var t=window.BullbaTopLine.build({page:'hits',icons:{hits:'web/menu-icon.png',replays:'web/replays-icon.png'},clearance:308,
      onGo:function(p){if(p==='replays')goReplays();},
      battleTitle:'Recorded battles\nOpens the list of the recorded battles, newest first: the map, the vehicle you played and when the battle started.\n• Vehicles mode (left panel): the vehicle shown here, nothing to open',
      slot:display?[display]:[],settings:$('hits-settings'),
      settingsTitle:'Settings\nOpens or closes the page’s settings, in blocks: Status, Armour colours, Detail, Aim and shots, Camera and model, Panels, Labs, Notes.\n• Status: the statistics log and the preparation of characteristics and models\n• Display stands in the line beside it; with too little room it moves under Quick settings here',
      // as Replays' (the user 29.11: no list of the line's elements here - each explains itself in the help mode)
      helpTitle:'Help mode\nClick an element to get its help. Esc or this ? again leaves.\n• The top line: each of its parts says what it does\n• The page: every cluster has its own ?',
      onSettings:function(){placeAsks();},
      window:{kept:'battle and hit',onStep:function(n){sendCommand('windowSize',{step:n});},onFull:function(){toggleFull();},onClose:function(){closeFull();}}});
    if(display)display.classList.add('bb-tl-label');
    document.body.appendChild(t.root);
    if($('battles'))t.battle.pick.appendChild($('battles'));
    return t;
  }
  // The preparation's question (Start / Later) opens under the Settings button (variant S1 of the preview), the button
  // carrying a thin bar while a preparation runs (sweepWidget paints it, settingsBusy)
  function placeAsks(){
    var r=topLine.settingsButton.getBoundingClientRect();
    ['ttx-sweep-ask','models-sweep-ask'].forEach(function(id){var a=$(id);if(!a||a.hidden)return;
      a.style.top=Math.round(r.bottom+8)+'px';a.style.right=Math.max(8,Math.round(window.innerWidth-r.right))+'px';});
  }
  function settingsBusy(share){
    var b=topLine.settingsButton,bar=b.querySelector('.bb-sum-bar');
    if(share==null){b.classList.remove('bb-busy');if(bar)bar.remove();return;}
    if(!bar){bar=node('span',undefined,'bb-sum-bar');bar.appendChild(node('i'));b.appendChild(bar);}
    b.classList.add('bb-busy');bar.firstChild.style.width=(Math.max(0,Math.min(1,share))*100).toFixed(1)+'%';
  }
  // The removed game modes (brief 2026-12-18 section 5): answered in Bullba Replays' Settings > Replays; this page only
  // marks the Replays entry while one asks (data/replays.js view.review, web/replay-limit.js marked), read at the start
  // and every REVIEW_EVERY ms in the game.
  var REVIEW_EVERY=30000;
  function reviewMark(){
    ArmorInspectorData.replays().then(function(v){
      var on=!!(window.BullbaReplayLimit&&window.BullbaReplayLimit.marked(v));
      topLine.setMark(on?'replays':null,on?'\u2022 Marked: a game update removed a game mode; its files can go to the recycle folder - Bullba Replays, Settings > Replays':null);
    },function(){}).then(function(){if(host.canSend())setTimeout(reviewMark,REVIEW_EVERY);});
  }
  reviewMark();
  function pageVersion(){return document.documentElement.getAttribute('data-version')||'dev';}
  // ============================ Vehicles mode =============================
  // The side panel works in two modes. “Battles” is the recorded history, unchanged to the pixel.
  // “Vehicles” is the client's own catalogue: filter pills at the top, every vehicle of the client below,
  // grouped by class. A click on a row fills one of the two roles - the collision model drawn in the scene,
  // or the shooter whose shells are offered - and the role is chosen by clicking the matching scene tile.
  var SIDEBAR_KEY='bullba-sidebar',VEHICLE_ID=/^[-a-zA-Z0-9_]{1,100}$/;
  var CLASS_ORDER=['lightTank','mediumTank','heavyTank','AT-SPG','SPG'];
  var FLAG_KEYS=['premium','collector','special','exported'];
  var FLAG_NAMES={premium:'Premium',collector:'Collector',special:'Special',exported:'Exported'};
  var FLAG_TITLES={premium:'Premium vehicles only',collector:'Collector vehicles only',special:'Special (reward) vehicles only',exported:'Only vehicles with an exported model'};
  // Flags the client itself draws an icon for (the files are named in style.css). "Exported" is our own
  // idea, not the client's, so that pill keeps its word.
  var FLAG_ICONS={premium:true,collector:true,special:true};
  var SOURCE_TAG={hangar:'from the hangar',battle:'from a battle',catalogue:'from the catalogue',picker:'from this list'};
  var SOURCE_TEXT={hangar:'the hangar',battle:'a battle',catalogue:'the catalogue',picker:'this list'};
  // A vehicle without a model outside the game (24.09): the scene says so, the characteristics panel shows its file.
  var NO_VEHICLE_MODEL='No model yet: models come from the game. Open this viewer in the game and click the vehicle, or use Export all models there.';
  // A vehicle the game client lists without a collision model (04.10, the user's Nameless and Edelweiss; the catalogue row's
  // 'notInClient', exporter.py models_absent): nothing to export and nothing to wait for - its row says so, and a click
  // shows its characteristics with these words instead of asking the game for an export that can only fail.
  var NOT_IN_CLIENT='No model: the game client has no collision model of this vehicle.';
  var NO_VEHICLE_TTX='No characteristics of this vehicle yet: the game writes them in the hangar, in the background.';
  var EXPORT_TIMEOUT='The model did not arrive in 30 s. See game.log.';
  // A click on a vehicle the game has not exported yet (click-export-fast, 26.09; in the game only): the mod exports it at
  // once, the page reads its file every EXPORT_POLL ms until EXPORT_WAIT, and the row clicked and the scene spin meanwhile.
  var EXPORTING='Exporting the model\u2026',EXPORT_WAIT=30000,EXPORT_POLL=400;
  var NO_EXPORT_CHANNEL='The game did not take the export request. See game.log.';
  // A row the page must ask the game for (27.09): no file yet, or a file the mod found out of date at its start ('outdated':
  // a wheeled vehicle without its wheels, a prefab one without its prefabs, an older build) - that one is never shown while
  // the page waits for the new one; the wait counts it as not there yet.
  var OUTDATED_FILE='The file of this vehicle is out of date; the game exports it again.';
  function needsExport(row){return !!row&&!row.notInClient&&(!row.exported||!!row.outdated);}
  // What the page sends the game for such a row: an out-of-date file is exported again from its own request, so its
  // configuration stays (review of 4b1c8c8 #1: exportVehicle made the game build the hangar's or the top one) - 'prioritise'
  // puts that job first; a vehicle without a file is exported as the game has it ('exportVehicle').
  function askExport(row){
    var type=String(row.type||'');
    return row.outdated?sendCommand('prioritise',{vehicleTypes:[type]}):sendCommand('exportVehicle',{vehicleType:type});
  }
  // The help of the pane, as the gold badge's popover shows it: three headings, a few lines each. It used to
  // be a paragraph under the count and a two-line foot under the list; both are gone (user, 19.09: the pane
  // is a list, not a leaflet).
  var VEHICLE_INFO=[
    ['What is listed',['Every vehicle of your client, by class.',
      '\u201cThis battle\u201d: the open battle\u2019s allies and enemies.',
      'Dimmed: no collision model yet, or none in the game client.']],
    ['A click on a row',['Shows it as the model.',
      'After a click on the Shooter tile: as the shooter.',
      'In the game, a dimmed row exports first.',
      'No model in the game client: its characteristics only.']],
    ['Models come from the game',['The vehicle you select in the hangar.',
      'Every vehicle of a battle you play, after it.',
      'Export all models: every regular vehicle; after a game update only the changed ones.']],
    ['In a browser',['Every vehicle: its characteristics.','The model only where the game exported it: open this viewer in the game for more.']]];
  // THE SIDE PANEL'S MODE IS THE PICKER ONLY (user, 03.10): Hits or Vehicles is what the next pick is made FROM. The scene
  // is not its business: a switch changes neither what is on screen nor its camera, pose, shell, Config or pin, and no
  // scene code asks which panel is open. Only a pick changes the scene - a hit, a damage tile, a vehicle, a roster row, a
  // battle, ⇅ - and so does the game's request for a vehicle (applyFragment). What reads the mode: setMode itself (the two
  // lists, the heading tile, which is the picker's own), the lists' painters, and the first read of a battle nobody
  // opened yet, which waits for the Hits list to be shown (battlesDirty) and then fills that list alone.
  var sidebarMode='battles',battlesDirty=false;
  var catalogue=null,catalogueStamp=null,catalogueError=null,catalogueLoading=null;
  var vehicleFilters={tier:[],nation:[],'class':[],role:[],flag:[],text:''},vehicleScope='battle';
  var modelVehicle=null,shooterVehicle=null,activeRole='model';
  // THE LAST SHOOTER USED (user, 26.09): the vehicle type of the shooter of the last scene on screen, in any panel - one
  // owner, sceneShown() - kept with the side panel's state (SIDEBAR_KEY, 'shooter'), so it survives a reload. A model
  // picked with no shooter on screen takes him (the viewer mostly opens in Vehicles on the hangar's vehicle, with nothing
  // on screen); only a page that never showed a shooter makes the model its own.
  var lastShooterType='',SHOOTER_TYPE=/^[\w:.-]{1,64}$/;
  // A vehicle picked and still on its way (its token; 0: none): the game may take seconds to export it. Another PICK takes
  // its place (scenePick) - not a switch of the side panel, which used to end the wait (03.10).
  var vehicleGeneration=0,vehiclePick=0,vehicleCache=Object.create(null),vehicleOrder=[];
  // userPicks: the scene picks the player made since the start (a battle, a hit, a shooter, a swap) - the game folder's
  // late battles move the page to the newest only while it is 0 (askFolder, BullbaShotRoute.newestAfterFolder).
  // folderAsking: the game folder's panel is up (openShot waits for a named battle meanwhile); folderSeq / newestAfter:
  // the folder's allowing, and the list read after it that may go to the newest battle (refresh).
  // folderJump: the page is going to that newest battle - its build from the replay says so over the hit still on screen.
  var userPicks=0,folderAsking=false,folderSeq=0,newestAfter=0,folderJump=false;
  function scenePick(){++vehicleGeneration;vehiclePick=0;userPicks++;}
  // Nothing on the scene and nothing on its way to it: only then a read nobody asked the scene for may fill it.
  function sceneFree(){return !activeHit&&!vehiclePick;}
  var listIds=null,listMarks=null,listRoles=null,lastFragment=null;

  // The game's CEF may refuse storage; the mode and the filters are a convenience, never a requirement.
  function storedSidebar(){try{return JSON.parse(window.localStorage.getItem(SIDEBAR_KEY));}catch(e){return null;}}
  function storeSidebar(){try{window.localStorage.setItem(SIDEBAR_KEY,JSON.stringify({mode:sidebarMode,filters:vehicleFilters,scope:vehicleScope,shooter:lastShooterType,manual:aimManual}));}catch(e){}}

  // ---- filters -----------------------------------------------------------
  // No filter means every vehicle is listed - a filter only takes rows away (user, 19.09: an empty filter
  // used to read as an empty list). The filters narrow the scope that is chosen, "This battle" or "All vehicles";
  // only the scope buttons change the scope (user, 11.11, D-116: a class pill used to move the list to the catalogue).
  function toggleFilter(row,value,button){
    var list=vehicleFilters[row],at=list.indexOf(value);
    if(at<0)list.push(value);else list.splice(at,1);
    button.setAttribute('aria-pressed',String(at<0));storeSidebar();filterSummary();renderVehicles();
  }
  function filtersOn(){
    var f=vehicleFilters;
    return !!(f.tier.length||f.nation.length||f['class'].length||f.role.length||f.flag.length||String(f.text||'').trim());
  }
  // The caret's badge at the right end of the Class row: how many of the secondary pills (Role, Flags) are
  // pressed. They are out of sight in its popover, so the badge is the only sign that they narrow the list.
  function filterSummary(){
    var fold=$('filter-more');if(!fold)return;
    var n=vehicleFilters.role.length+vehicleFilters.flag.length,mark=fold.querySelector('.filter-count');
    if(mark)mark.textContent=n?String(n):'';
    fold.setAttribute('data-on',String(n>0));
    fold.querySelector('summary').title='Role and Flags filters'+(n?'\n'+n+' selected':'');
  }
  // The search is a magnifier at the right end of the Tier row: a click puts the input where the row's label
  // is, Escape or an empty blur puts the label back. A text that stays shows as a chip on the count line and
  // keeps the magnifier gold, so a narrowed list is never a silent one.
  function searchBox(open,focus){
    var input=$('vehicle-search'),toggle=$('vehicle-search-toggle');if(!input||!toggle)return;
    var label=input.parentNode.querySelector('.filter-label');
    input.hidden=!open;if(label)label.hidden=open;
    toggle.setAttribute('aria-expanded',String(!!open));
    if(open&&focus)input.focus();
  }
  function searchText(value){
    vehicleFilters.text=value;
    storeSidebar();renderVehicles();
  }
  function filterChip(){
    var text=String(vehicleFilters.text||'').trim(),chip=$('vehicle-text-chip'),toggle=$('vehicle-search-toggle');
    if(chip){chip.hidden=!text;chip.textContent=text?'\u201c'+text+'\u201d \u00d7':'';}
    if(toggle)toggle.setAttribute('data-on',String(!!text));
  }
  // Nation and flag marks: the client's own icons, embedded in style.css exactly like .vt-class/.vt-role.
  function nationMark(nation){var m=node('span',undefined,'vt-nation');m.setAttribute('data-nation',nation);return m;}
  function flagMark(flag){var m=node('span',undefined,'vt-flag');m.setAttribute('data-flag',flag);return m;}
  // A pill with a mark shows the icon and carries the name in its title; a pill without one shows the word
  // (Tier is Roman numerals, "Exported" has no client icon).
  // The head line of a row carries the label and, at its right end, a tool that belongs with the caption:
  // the magnifier on Tier. `pillTools` instead sits at the end of the row of pills itself - that is where
  // the caret of the secondary filters belongs (user, 19.09), so Role and Flags open directly under the
  // class pills and not under the caption above them.
  function filterRow(row,title,items,tools,pillTools){
    var wrap=node('div',undefined,'filter-row'),head=node('div',undefined,'filter-head');
    head.appendChild(node('span',title,'filter-label'));
    (tools||[]).forEach(function(t){head.appendChild(t);});
    wrap.appendChild(head);
    var pills=node('span',undefined,'filter-pills');pills.setAttribute('role','group');pills.setAttribute('aria-label',title);
    items.forEach(function(item){
      var b=node('button',undefined,'filter-pill');b.type='button';
      b.setAttribute('data-row',row);b.setAttribute('data-value',item.value);b.setAttribute('aria-pressed','false');
      if(item.mark){b.appendChild(item.mark);b.setAttribute('aria-label',item.label);}else b.textContent=item.label;
      b.title=item.title||item.label;
      b.onclick=function(){toggleFilter(row,item.value,b);};
      pills.appendChild(b);
    });
    if((pillTools||[]).length){
      var line=node('div',undefined,'filter-line');
      line.appendChild(pills);
      pillTools.forEach(function(t){line.appendChild(t);});
      wrap.appendChild(line);
    }else wrap.appendChild(pills);
    return wrap;
  }
  function searchTools(){
    var input=document.createElement('input');input.id='vehicle-search';input.type='search';input.className='vehicle-search';
    input.placeholder='Find\u2026';input.setAttribute('aria-label','Find a vehicle by name');input.autocomplete='off';input.hidden=true;
    input.oninput=function(){searchText(this.value);};
    input.onkeydown=function(e){if(e.key==='Escape'||e.key==='Esc'){this.value='';searchText('');searchBox(false,false);}};
    input.onblur=function(){if(!this.value)searchBox(false,false);};
    var toggle=node('button','\ud83d\udd0d','filter-tool');toggle.type='button';toggle.id='vehicle-search-toggle';
    toggle.setAttribute('aria-label','Find a vehicle by name');toggle.setAttribute('aria-expanded','false');
    toggle.title='Find a vehicle by name';
    toggle.onclick=function(){searchBox(input.hidden,true);};
    return [input,toggle];
  }
  // Role and Flags are the rows nobody opens twice a session: they sit in a popover of the kind the toolbar's
  // "More" and the modifier groups use, so the page keeps its one popover mechanism and its one closing
  // handler. The caret that opens it sits at the end of the row of class pills, so the popover hangs
  // directly under the pills instead of under the caption above them.
  function secondaryFilters(){
    var fold=node('details',undefined,'toolbar-more filter-more');fold.id='filter-more';
    var summary=node('summary','\u25be');summary.appendChild(node('span','','filter-count'));
    summary.setAttribute('aria-label','More filters: role and flags');
    fold.appendChild(summary);
    var pop=node('div',undefined,'toolbar-popover');fold.appendChild(pop);
    pop.appendChild(filterRow('role','Role',Object.keys(roleNames).map(function(f){
      var mark=node('span',undefined,'vt-role');mark.setAttribute('data-role',f);return {value:f,label:roleNames[f],mark:mark};})));
    // "Exported" is the switch "only with a model" in both hosts (24.09: the browser lists every vehicle too).
    pop.appendChild(filterRow('flag','Flags',FLAG_KEYS.map(function(f){
      return {value:f,label:FLAG_NAMES[f],title:FLAG_TITLES[f],mark:FLAG_ICONS[f]?flagMark(f):null};})));
    return fold;
  }
  function buildFilters(){
    var box=$('vehicle-filters');box.replaceChildren();
    // Tier, Nation and Class stay on screen: the fold that hid all five (19.09, earlier today) hid exactly
    // the filters that are used. The column is wide enough for Nation in two rows of six.
    var tiers=[],i;for(i=1;i<=11;i++)tiers.push({value:String(i),label:tierRomans[i],title:'Tier '+tierRomans[i]});
    box.appendChild(filterRow('tier','Tier',tiers,searchTools()));
    box.appendChild(filterRow('nation','Nation',Object.keys(nationNames).map(function(n){
      return {value:n,label:nationNames[n],mark:nationMark(n)};})));
    box.appendChild(filterRow('class','Class',CLASS_ORDER.map(function(c){
      var mark=node('span',undefined,'vt-class');mark.setAttribute('data-class',c);return {value:c,label:classNames[c],mark:mark};}),null,[secondaryFilters()]));
  }
  // The gold badge's popover: the help the pane used to print under the count and under the list.
  function buildInfo(){
    var box=document.querySelector('#vehicle-info-box .toolbar-popover');if(!box)return;
    box.replaceChildren();
    VEHICLE_INFO.forEach(function(part){
      var section=node('div');section.appendChild(node('b',part[0]));
      var lines=node('ul');part[1].forEach(function(line){lines.appendChild(node('li',line));});
      section.appendChild(lines);box.appendChild(section);
    });
  }
  function syncFilters(){
    document.querySelectorAll('#vehicle-filters [data-row]').forEach(function(b){
      var list=vehicleFilters[b.getAttribute('data-row')]||[];
      b.setAttribute('aria-pressed',String(list.indexOf(b.getAttribute('data-value'))>=0));});
    var search=$('vehicle-search');if(search)search.value=vehicleFilters.text;
    searchBox(false,false);filterSummary();filterChip();syncScope();
  }
  function vehicleMatches(v){
    var f=vehicleFilters,i;
    if(f.tier.length&&f.tier.indexOf(String(v.level))<0)return false;
    if(f.nation.length&&f.nation.indexOf(v.nation)<0)return false;
    if(f['class'].length&&f['class'].indexOf(v['class'])<0)return false;
    if(f.role.length&&f.role.indexOf(roleFamilies[v.role]||'')<0)return false;
    for(i=0;i<f.flag.length;i++)if(!v[f.flag[i]])return false;
    var text=String(f.text||'').trim().toLowerCase();
    if(text&&String(v.name||'').toLowerCase().indexOf(text)<0)return false;
    return true;
  }

  // ---- the list ----------------------------------------------------------
  // Two scopes (user, 19.09). "This battle" lists the roster of the battle on screen in the two groups the
  // roster picker uses, so a scene tile is filled from the vehicles that actually fought; "All vehicles" is
  // the client's catalogue grouped by class. The filters narrow either (11.11): a roster vehicle whose class or
  // tier the battle did not record matches no filter of that kind. Without a roster there is nothing
  // to scope to: the control is hidden and the catalogue is the only list.
  function scopeReady(){return !!current&&rosterRows().length>0;}
  function activeScope(){return scopeReady()&&vehicleScope==='battle'?'battle':'all';}
  function syncScope(){
    var box=$('vehicle-scope');if(!box)return;
    box.hidden=!scopeReady();
    var scope=activeScope();
    box.querySelectorAll('[data-scope]').forEach(function(b){b.setAttribute('aria-pressed',String(b.getAttribute('data-scope')===scope));});
  }
  // The file id the exporter gives a vehicle type (mod/local_armor_inspector/exporter.py vehicle_id): the
  // first colon becomes a dash, anything outside [-A-Za-z0-9_] an underscore. It is needed for a roster
  // vehicle the catalogue does not carry - in the game a click on it is an export request like any other
  // unexported row, in the browser it is the usual dimmed row with the usual note.
  function typeId(type){return String(type||'').replace(':','-').replace(/[^-A-Za-z0-9_]/g,'_');}
  // What this battle recorded about a vehicle type: its hit descriptor carries the tier, class, role and
  // nation the catalogue would have given.
  function recordedVehicle(type){
    var hits=(current&&current.hits)||[],i,h;
    for(i=0;i<hits.length;i++){h=hits[i];
      if(h.target&&h.target.type===type)return h.target;
      if(h.attacker&&h.attacker.type===type)return h.attacker;}
    return null;
  }
  function rosterVehicle(row){
    var known=catalogueByType(row.type);if(known)return known;
    var d=recordedVehicle(row.type)||{};
    return {id:typeId(row.type),type:row.type,name:row.name||d.name||'Unknown vehicle',level:d.level,'class':d['class'],
      role:d.role,nation:d.nation,premium:false,collector:false,special:false,exported:false,exportedAt:null,source:null};
  }
  // A group is [caption, rows]; a row is the catalogue entry plus the side it fought on. The nickname of the
  // player is not repeated here (user, 19.09): the list is about vehicles, the roster picker about seats.
  function rosterGroups(){
    var groups=pickerList(),out=[];
    [['ALLIES','ally',groups.allies],['ENEMIES','enemy',groups.enemies]].forEach(function(group){
      if(!group[2].length)return;
      var rows=group[2].map(function(r){return {v:rosterVehicle(r),side:group[1]};}).filter(function(item){return vehicleMatches(item.v);});
      if(rows.length)out.push([group[0],rows]);
    });
    return out;
  }
  function catalogueGroups(){
    // Only the vehicles a player can have in the hangar (user, 25.09): the mod marks every event, battle-mode, internet-cafe
    // and onboarding copy regular:false (exporter.regular_vehicle); "This battle" still lists the battle's own vehicles.
    var all=((catalogue&&catalogue.vehicles)||[]).filter(function(v){return v.regular!==false;});
    // Every catalogue row in both hosts (24.09). In the game an unexported one exports on click; in the browser it
    // opens with its characteristics file alone (chooseVehicle). "Exported" among the flags narrows to the models.
    var shown=all.filter(vehicleMatches),out=[];
    CLASS_ORDER.forEach(function(cls){
      var group=shown.filter(function(v){return v['class']===cls;});
      if(!group.length)return;
      group.sort(function(a,b){return (b.level||0)-(a.level||0)||String(a.name||'').localeCompare(String(b.name||''));});
      out.push([String(classNames[cls]).toUpperCase(),group.map(function(v){return {v:v,side:null};})]);
    });
    return out;
  }
  // One row, both scopes: the team stripe of the roster picker when the battle supplies a side, and the gold
  // mark on the vehicle that fills the role a tile click is waiting for.
  function vehicleRow(item){
    var v=item.v,b=node('button',undefined,'vehicle-row');b.type='button';
    var isModel=!!modelVehicle&&modelVehicle.id===v.id,isShooter=!!shooterVehicle&&shooterVehicle.id===v.id;
    b.setAttribute('data-vehicle',v.id);b.setAttribute('data-exported',String(!!v.exported));
    b.setAttribute('aria-pressed',String(isModel));
    if(item.side)b.setAttribute('data-side',item.side);
    if(isShooter)b.setAttribute('data-role','shooter');
    if(loadingVehicle&&loadingVehicle.id===v.id)b.setAttribute('data-loading','true');
    if(activeRole==='shooter'?isShooter:isModel)b.setAttribute('data-active','true');
    b.appendChild(vehicleTile(v,true));
    b.title=vehicleRowWords(item);
    b.onclick=function(){chooseVehicle(v);};
    return b;
  }
  function vehicleRowWords(item){
    var v=item.v;
    return vehicleWords(v)+(item.side==='ally'||item.side==='enemy'?'\n\u2022 Team: '+(item.side==='ally'?'Ally':'Enemy'):'')
      +'\n\u2022 Collision model: '+(v.notInClient?'not in the game client':v.outdated?(host.game?'out of date, a click exports it again':'out of date, the game exports it again'):v.exported?'exported'+(SOURCE_TAG[v.source]?' '+SOURCE_TAG[v.source]:''):'none yet');
  }
  // One DOM node per row, up to about a thousand of them: the list is rebuilt only when the set of rows, the
  // roles or the export marks actually change, so the five-second poll of the catalogue costs nothing.
  function renderVehicles(force){
    var list=$('vehicles'),scope=activeScope();
    syncScope();
    var groups=scope==='battle'?rosterGroups():catalogueGroups(),shown=[];
    groups.forEach(function(group){shown=shown.concat(group[1]);});
    var exported=0;shown.forEach(function(item){if(item.v.exported)exported++;});
    // One line under the filters: how many of the listed vehicles have a model, and how many are listed at
    // all when that is a different figure. The help that used to stand here is behind the badge beside it.
    $('vehicle-count').textContent=catalogue||scope==='battle'
      ?(exported===shown.length?shown.length+' with models':exported+' with models \u00b7 '+shown.length+' total')
      :(catalogueError||'Reading the vehicle list\u2026');
    filterChip();
    var ids=shown.map(function(item){return item.v.id;}).join(','),marks=shown.map(function(item){return item.v.notInClient?'x':item.v.exported?'1':'0';}).join('');
    var roles=(modelVehicle?modelVehicle.id:'')+'/'+(shooterVehicle?shooterVehicle.id:'')+'/'+activeRole+'/'+scope;
    if(!force&&ids===listIds&&roles===listRoles){
      if(marks!==listMarks){listMarks=marks;shown.forEach(function(item){
        var row=list.querySelector('[data-vehicle="'+item.v.id+'"]');
        var words=row?vehicleRowWords(item):'';
        if(row&&(row.getAttribute('data-exported')!==String(!!item.v.exported)||row.title!==words)){row.setAttribute('data-exported',String(!!item.v.exported));row.title=words;}});}
      return;
    }
    listIds=ids;listMarks=marks;listRoles=roles;
    var top=list.scrollTop;list.replaceChildren();
    if(!shown.length){list.appendChild(node('p',scope==='battle'?(filtersOn()?'No vehicles of this battle match the filters.':'No vehicles in this battle.'):catalogue?'No vehicles match the filters.':(catalogueError||'Reading the vehicle list\u2026'),'empty'));return;}
    groups.forEach(function(group){
      list.appendChild(node('div',group[0],'vehicle-group'));
      group[1].forEach(function(item){list.appendChild(vehicleRow(item));});
    });
    list.scrollTop=top;
  }
  function catalogueRow(id){
    var rows=(catalogue&&catalogue.vehicles)||[],i;
    for(i=0;i<rows.length;i++)if(rows[i].id===id)return rows[i];
    return null;
  }
  // A read already under way is the one every caller waits for (its promise), never a second one - and never a promise
  // that resolves before the list is there (27.09: catalogueRead polled a flag this function raised itself, so a page
  // opened on a vehicle whose file arrived before the list re-read the list every 50 ms and stayed on "Preparing the
  // model..." for good - the flaky real_page check 'inherit: the last shooter used').
  function loadCatalogue(){
    if(catalogueLoading)return catalogueLoading;
    return (catalogueLoading=ArmorInspectorData.vehicles().then(function(data){
      if(!data||!Array.isArray(data.vehicles))throw new Error('Invalid vehicle list');
      catalogueError=null;
      var stamp=String(data.updatedAt||'')+':'+data.vehicles.length;
      if(stamp===catalogueStamp&&catalogue)return;
      catalogueStamp=stamp;
      catalogue={updatedAt:data.updatedAt,vehicles:data.vehicles.filter(function(v){return v&&VEHICLE_ID.test(String(v.id||''));})};
      if(sidebarMode==='vehicles'){adoptHitVehicles();renderVehicles();}
    }).catch(function(){
      catalogueError='No vehicle list yet. Run the game once with the mod: the catalogue is written at export setup.';
      if(!catalogue&&sidebarMode==='vehicles')renderVehicles(true);
    }).then(function(){catalogueLoading=null;}));
  }

  // ---- picking a vehicle -------------------------------------------------
  // In the game the mod is right here: a row without a model is a request, not a dead end. The export runs
  // on the mod's own thread, so the page waits for data/vehicles/<id>.js exactly as the '#vehicle=' fragment
  // does - 'Exporting the model…', a retry every 2 s for up to 30 s.
  // In the browser a row without a model is its characteristics alone (24.09): the same pick with the record built
  // from its file (ttxRecord), and the scene says the model is not there.
  // A row the game client has no model of (notInClient), in the game too: its characteristics and the reason - no request.
  function chooseVehicle(v){
    if(v.notInClient||!v.exported&&!host.game)return void pickVehicle(v.id,activeRole,{row:v}).catch(function(e){
      if(e&&e.superseded)return;message(e.message);warnings([e.message]);});
    // A request the game did not take ends the wait at once with its reason, not after EXPORT_WAIT.
    // Outside the game nobody exports: an out-of-date file is shown as it is (review of 4b1c8c8 #2).
    var waiting=host.game&&needsExport(v),refused=null,options=waiting?{deadline:Date.now()+EXPORT_WAIT,waiting:EXPORTING,
      failed:function(){return refused;}}:{};
    if(waiting)askExport(v).then(function(sent){if(!sent)refused=NO_EXPORT_CHANNEL;});
    pickVehicle(v.id,activeRole,options).catch(function(e){
      if(e&&e.superseded)return;   // another pick or scene took its place (audit APP1-02): nothing to say over it
      var text=e&&e.timedOut?EXPORT_TIMEOUT:e.message;message(text);warnings([text]);});
  }
  // The vehicle whose export the page waits for, and the pick that waits ({id, token}; null when none): its row carries
  // data-loading (a spinner) - vehicleRow reads it, so a list painted again meanwhile keeps it.
  var loadingVehicle=null;
  function markLoading(id,token){
    loadingVehicle=id?{id:id,token:token}:null;
    Array.prototype.forEach.call($('vehicles').children,function(b){
      var v=b.getAttribute('data-vehicle');if(v===null)return;
      if(v===id)b.setAttribute('data-loading','true');else b.removeAttribute('data-loading');});
  }
  // The wait of pick `token` is over (the model on screen, a failure, or another scene took its place): the row stops, and
  // so does the scene's spinner if it is still this wait's - a reason or the new scene writes over it anyway.
  function endLoading(token){
    if(!loadingVehicle||loadingVehicle.token!==token)return;
    markLoading(null);
    if($('scene-message').textContent===EXPORTING)message('');   // the words of a wait only
  }
  // The export of a vehicle may still be running when the in-game window opens: retry until the deadline.
  // `alive` (optional, audits APP1-02/APP2-02): a wait another pick or scene has overtaken stops - no spinner over
  // that scene - and ends with an error marked `superseded`, which its callers leave unsaid.
  function superseded(){var e=new Error('Superseded by another scene');e.superseded=true;return e;}
  // `failed` (optional): the reason the wait ends early (a request the game did not take), or null; such an error is
  // marked `refused`, the deadline's own `timedOut`. A read with a deadline is a poll: it fails at once (no read-again
  // of the reader) and is repeated every EXPORT_POLL ms - the page has the file within that of the mod writing it.
  function readVehicle(id,deadline,alive,failed){
    if(!VEHICLE_ID.test(String(id)))return Promise.reject(new Error('Invalid vehicle identifier'));
    var row=catalogueRow(id),key=id+'@'+(row?row.exportedAt:''),outdated=!!(deadline&&row&&row.outdated);
    if(vehicleCache[key]&&!outdated)return Promise.resolve(vehicleCache[key]);
    return ArmorInspectorData.vehicle(id,!!deadline).then(function(record){
      // The out-of-date file itself (its catalogue time) while the page waits for the new one: not there yet.
      if(outdated&&record&&record.exportedAt===row.exportedAt)throw new Error(OUTDATED_FILE);
      return record;
    }).then(function(record){
      if(!record||record.id!==id||!Array.isArray(record.parts))throw new Error('This file is not a collision-model export of '+id+'.');
      vehicleCache[key]=record;vehicleOrder.push(key);
      while(vehicleOrder.length>8)delete vehicleCache[vehicleOrder.shift()];
      return record;
    },function(e){
      if(alive&&!alive())throw superseded();
      var reason=failed&&failed();
      if(reason){var r=new Error(reason);r.refused=true;throw r;}
      if(!deadline)throw e;
      if(Date.now()>=deadline){var t=new Error(e&&e.message||String(e));t.timedOut=true;throw t;}
      message(EXPORTING,true);
      return new Promise(function(resolve){window.setTimeout(resolve,EXPORT_POLL);}).then(function(){
        if(alive&&!alive())throw superseded();
        return readVehicle(id,deadline,alive,failed);});
    });
  }
  // A catalogue row without a model, outside the game (24.09): its characteristics file stands in for the export - the
  // top pair's aim block, shells and health, the gun and turret names that pick that pair - with no parts, and noModel
  // (the words the scene shows; local-data.js sceneFor gives such a hit no geometry and no warning). The page never
  // stores it: it is built again from the file, which readTtx keeps.
  function ttxRecord(row){
    return readTtx(row.type).then(function(t){
      if(!t)throw new Error(NO_VEHICLE_TTX);
      var pair=t.configs[TTX.match(t,{})],turret=(t.turrets||[])[pair.turret]||{};
      var record={id:row.id,type:row.type,name:row.name,level:row.level,'class':row['class'],role:row.role,nation:row.nation,
        premium:row.premium,collector:row.collector,special:row.special,source:null,noModel:row.notInClient?NOT_IN_CLIENT:NO_VEHICLE_MODEL,parts:[],warnings:[],
        shells:ttxShellsOf(t,pair).slice(),aim:pair.aim,gun:pair.gunUserString||pair.gun,gunName:pair.gun,turretName:turret.name,
        gunDispersion:pair.aim&&pair.aim.dispersion,maxHealth:pair.maxHealth};
      // What he may mount, as an export carries it (TTX_FORMAT 4, 26.09): the tags - the device eligibility and the garage's
      // rules for a standard vehicle outside a battle (aimPolicyFor) - and his field modification tree (aimFitment).
      var fit=(t.vehicle&&t.vehicle.fitment)||{};
      ['tagsRead','tags','supplySlots','postProgressionTree','eliteByProgression'].forEach(function(k){if(fit[k]!==undefined)record[k]=fit[k];});
      return record;
    });
  }
  // A browsed vehicle as a hit the scene loader and the viewer already understand: the model is the target
  // (its parts carry the collision models), the shooter is the attacker without parts, and the shooter's own
  // shells are the available ones. No points, so no hit line and no reticle - an inspector without a shot.
  function vehicleHit(model,shooter){
    var target=shallow(model),attacker=shallow(shooter);
    ['shells','warnings','schema','partsAim','seat'].forEach(function(k){delete target[k];});
    ['parts','shells','warnings','schema','gunPitchLimits','turretYawLimits','partsAim','seat'].forEach(function(k){delete attacker[k];});
    // An export's partsFrom is the rest pose, so the turret yaw and gun pitch its parts stand in are both zero: that is the
    // zero the viewer measures turretYawLimits and gunPitchLimits from, and the Turret/Gun readout needs it. The model
    // handed over from a recorded hit on screen (onScreenModel) stands in the record's pose: its partsAim.
    return {id:'vehicle:'+model.id+'/'+shooter.id,synthetic:true,vehicle:true,direction:'outgoing',aim:(model.partsAim||[0,0]).slice(),
      target:target,attacker:attacker,points:[],rawHitPoints:[],warnings:(model.warnings||[]).slice(),
      shellCandidates:[],availableShells:(shooter.shells||[]).slice(),shellStatus:'vehicle browser',receivedAt:model.exportedAt,
      // The model on screen of a recorded hit is still that battle's seat: its health stays (targetRow), as under a shooter
      // picked from the roster (pickShooter: modelVehicleId).
      modelVehicleId:model.seat&&current&&current.id===model.seat.battle?model.seat.id:undefined};
  }
  // how (sceneFrom): 'same' - the same model under another shooter: the camera and the pose as they stand, and with them
  // what belongs to that model (the pinned point, the ⌖ aim on it); 'carry' - ANOTHER model picked by hand (user, 26.09):
  // it inherits the view on screen, or of the last scene; nothing to inherit - the default view.
  function showVehicleScene(how){
    if(!modelVehicle)return Promise.resolve(null);
    // A catalogue row carries no collision parts (adoptHitVehicles hands one over for a role the scene on screen cannot
    // give - a model still being extracted): the target of the scene is then the vehicle's own export, or the viewer is
    // given an empty model. One step only - readVehicle() rejects anything without parts. The model on screen handed over
    // by adoptHitVehicles has its parts and is never read again (keep-onscreen-model, 26.09).
    // The camera rule goes through it (audit APP1-06: a shooter picked in the list lost the camera here).
    if(!modelVehicle.parts)return readVehicle(modelVehicle.id).then(function(record){modelVehicle=record;return showVehicleScene(how);});
    // The shooter inherited from a hit on screen (inherit sweep, 26.09) comes without his shells - a catalogue row, or the
    // recorded model on screen after the Vehicles ⇅: his shells from his own export, else his characteristics file
    // (ttxRecord), else - nothing of his to be had - the model's. A shooter with parts (the model on screen) keeps his record
    // and takes only the shells, so ⇅ back puts the same model on screen again, not the export.
    if(shooterVehicle&&!Array.isArray(shooterVehicle.shells)){var row=shooterVehicle;
      return readVehicle(row.id).catch(function(){return ttxRecord(row);}).catch(function(){return modelVehicle;})
        .then(function(record){
          var full=row.parts||!Array.isArray(record.shells)?shallow(row.parts?row:record):record;
          if(!Array.isArray(full.shells))full.shells=(record.shells||[]).slice();
          if(shooterVehicle===row)shooterVehicle=full;return showVehicleScene(how);});}
    var hit=vehicleHit(modelVehicle,shooterVehicle||modelVehicle);
    var sceneInputs=sceneFrom(how==='same'?'same':'carry'),token=++generation;
    // The same model stays on screen until the new scene replaces it (as another shooter from the roster does): what it
    // keeps is taken over from it by the load itself.
    message('Preparing the model\u2026');if(viewer&&how!=='same')viewer.clear();
    return ArmorInspectorData.sceneFor({warnings:[]},hit).then(function(data){
      if(token!==generation)return null;
      display(data,false,sceneInputs);   // the finisher paints the panel's heading and list too
      return data;
    }).catch(function(e){if(token===generation){sceneCleared();message(e.message);warnings([e.message]);}throw e;});
  }
  // Changing the model carries the view on screen over to it (showVehicleScene 'view'). Changing the shooter alone leaves
  // the model and the orbit centre where they are, so the camera is taken before the reload and put back after it.
  // options.row: a catalogue row without a model, read from its characteristics file (the browser; in the game the row of a
  // vehicle the client has no model of).
  function pickVehicle(id,role,options){
    role=role==='shooter'?'shooter':'model';options=options||{};
    var token=++vehicleGeneration,wait=!!options.deadline;
    vehiclePick=token;
    function over(){if(vehiclePick===token)vehiclePick=0;endLoading(token);}
    // A wait for the game's export (a deadline is given in the game only): the row and the scene spin until it ends.
    message(options.waiting||'Preparing the model\u2026',wait);
    markLoading(wait?id:null,token);
    var read=options.row?ttxRecord(options.row):readVehicle(id,options.deadline,function(){return token===vehicleGeneration;},options.failed);
    return read.then(function(record){
      if(token!==vehicleGeneration)return null;
      // The last shooter used is looked up in the catalogue: at the start (the game's fragment) it may still be on its way.
      if(role==='model'&&!shooterVehicle&&!record.noModel&&lastShooterType&&!catalogue)
        return loadCatalogue().then(function(){return token===vehicleGeneration?place(record):null;});
      return place(record);
    }).then(function(shown){
      // The model on screen: the catalogue the mod wrote right after its file marks the row exported. Read only now - read
      // before, it would hand the list's roles the scene still on screen (adoptHitVehicles).
      if(shown&&wait&&token===vehicleGeneration)loadCatalogue();
      over();return shown;
    },function(e){over();throw e;});
    function place(record){
      var how='carry';
      if(role==='shooter'){
        if(modelVehicle)how='same';else modelVehicle=record;
        shooterVehicle=record;
      }else{
        modelVehicle=record;
        // The shooter on screen stays (inherit sweep, 26.09: the one picked by hand, the model's own gun before, the
        // hit's shooter handed over by the tiles); with none, the last shooter used; only a page that never had one makes
        // the model its own shooter. A vehicle without a model is shown through its characteristics - the shooter's
        // panel: it is its own shooter.
        if(!shooterVehicle&&!record.noModel)shooterVehicle=catalogueByType(lastShooterType);
        if(!shooterVehicle||record.noModel)shooterVehicle=record;
      }
      return showVehicleScene(how);
    }
  }
  function catalogueByType(type){
    var rows=(catalogue&&catalogue.vehicles)||[],i;if(!type)return null;
    for(i=0;i<rows.length;i++)if(String(rows[i].type||'')===type)return rows[i];
    return null;
  }
  function renderVehicleHeading(){
    // Without a browsed vehicle the heading names the hit's target that is still on screen.
    var v=modelVehicle||(activeHit&&!activeHit.vehicle?activeHit.target:null),date=v&&Number.isFinite(v.exportedAt)?new Date(v.exportedAt*1000).toLocaleDateString('en-GB'):'';
    var tag=v?SOURCE_TAG[v.source]||'':'';
    topLine.battle.sub.textContent='Vehicle'+(tag?' \u00b7 '+tag:'')+(date?' \u00b7 '+date:'');
    topLine.battle.title.textContent=v?(v.name||'Unknown vehicle'):'Pick a vehicle';
    var slot=topLine.battle.vehicle;slot.replaceChildren();if(v)slot.appendChild(vehicleTile(v));topLine.fit();
  }

  // ---- the mode switch ---------------------------------------------------
  function setMode(mode){
    scheduleLayout();
    mode=mode==='vehicles'?'vehicles':'battles';
    var changed=mode!==sidebarMode;sidebarMode=mode;followSync();
    document.querySelectorAll('#sidebar-mode [data-mode]').forEach(function(b){b.setAttribute('aria-pressed',String(b.getAttribute('data-mode')===mode));});
    $('battles-pane').hidden=mode!=='battles';$('vehicles-pane').hidden=mode!=='vehicles';
    // One heading tile in both modes: in Battles it is the battle picker, in Vehicles the same slot carries
    // the vehicle name (renderVehicleHeading) with no caret and nothing to open.
    topLine.battle.button.disabled=mode!=='battles';if(mode!=='battles')topLine.battle.open(false);
    storeSidebar();
    // THE SCENE IS NOT TOUCHED (user, 03.10; before him 19.09 and audit APP1-03): no tile is laid again, no scene painter
    // runs, nothing is loaded, cleared or put on screen, and no pick still on its way is dropped - an empty scene stays
    // empty, with the words it has. Only this panel's own things are painted: its list and the heading tile, which read
    // the scene (the Vehicles list marks the scene's vehicles in their roles), and the help dots, whose boxes the two
    // panes show and hide.
    if(mode==='vehicles'){
      loadCatalogue();
      if(!changed)return Promise.resolve();
      adoptHitVehicles();renderVehicleHeading();renderVehicles(true);
      if(window.BullbaTips&&window.BullbaTips.refresh)window.BullbaTips.refresh();
      return Promise.resolve();
    }
    if(!changed)return Promise.resolve();
    if(window.BullbaTips&&window.BullbaTips.refresh)window.BullbaTips.refresh();
    // The Hits list of a battle not read yet (the page opened on a vehicle, or with no battle then): read now, for the
    // list alone ('list': loadBattle puts no hit on the scene - the first click on Hits used to put the newest battle's
    // first hit over the vehicle on screen, 03.10).
    if(battlesDirty||!current){battlesDirty=false;indexStamp=null;return refresh('list');}
    renderHits();
    return Promise.resolve();
  }
  // The catalogue rows of the hit's target and attacker (matched by the client's vehicle type name), so the
  // Vehicles list highlights them and a click on a row replaces one of them.
  // Every scene's (audit APP1-04, 24.09): run by the finisher in this panel, so after ⇅ the heading and the marks show
  // the roles on screen. A role the catalogue has no row for is empty - not the vehicle browsed before; in a browsed
  // vehicle's scene a role held by a vehicle of the same type keeps it (the browser's own record, with its parts).
  // The model of a recorded hit - or of a view made from one: another shooter from the roster, the ⇅ swap - is the model ON
  // SCREEN (keep-onscreen-model, 26.09): the target record itself is handed over, its parts, poses and models, not the
  // catalogue row, whose export may be another model (an event's vehicle exported in the hangar without the event's
  // packages: the gun without its collision model, "Complete vehicle model unavailable"). So another shooter picked in
  // the Vehicles list keeps what is on screen, and with it the pin and the ⌖ shot (viewer.keepSame).
  function adoptHitVehicles(){
    var rows=(catalogue&&catalogue.vehicles)||[],hit=activeHit;if(!hit||!rows.length)return;
    function byType(v){return catalogueByType(v&&v.type?String(v.type):'');}
    function same(held,v){return !!(held&&v&&held.type&&held.type===v.type);}
    if(hit.vehicle){if(!same(modelVehicle,hit.target))modelVehicle=byType(hit.target);}
    else if(!(modelVehicle&&hit.target&&modelVehicle.parts===hit.target.parts))modelVehicle=onScreenModel(hit,byType(hit.target));
    if(!same(shooterVehicle,hit.attacker))shooterVehicle=byType(hit.attacker);
  }
  // The target on screen as a browsed vehicle: its catalogue row's id (the list marks it), the record's own data over
  // the row's, the parts in the pose the scene draws them (partsAim = the hit's aim; vehicleHit keeps it). A model still
  // being extracted is not complete on screen: the row, read from its export as before.
  function onScreenModel(hit,row){
    var t=hit.target,parts=(t&&t.parts)||[];
    if(!parts.length||parts.some(function(p){return p.modelPending;}))return row;
    var v=shallow(row);Object.keys(t).forEach(function(k){v[k]=t[k];});
    v.id=row?row.id:null;v.source='battle';v.exportedAt=hit.receivedAt;
    v.partsAim=Array.isArray(hit.aim)?hit.aim.slice():[0,0];
    var seat=targetRow(hit);if(seat&&current&&seat.id!==undefined&&seat.id!==null)v.seat={battle:current.id,id:seat.id};
    return v;
  }
  // #host=game&vehicle=<id>: open the Vehicles mode on that vehicle. The game window may also be navigated to a
  // new fragment while it is open, so the same path serves 'hashchange'.
  // A fragment the mod sent because the hangar's vehicle changed (BACKLOG 94) carries 'follow=<n>', a count of its own -
  // the key below holds it, so the same vehicle asked again is a new fragment - and is taken only while the page still
  // browses vehicles: a battle on screen stays (followSync).
  function applyFragment(initial){
    var params=fragment(),id=String(params.vehicle||''),follow=params.follow?String(params.follow):'';
    if(params.battle){openShot(params);return;}
    if(!id||!VEHICLE_ID.test(id)){if(!initial)lastFragment=null;return;}
    var key=follow?id+'#'+follow:id;
    if(!initial&&key===lastFragment)return;
    if(!initial&&follow&&!browsingVehicles()){lastFragment=key;if(window.console)console.info('Bullba Hits page: the hangar’s '+id+' is not shown - a battle is on screen');return;}
    lastFragment=key;var list=loadCatalogue();setMode('vehicles');   // the shooter picked stays (inherit sweep, 26.09)
    // In the game the mod exports it if it has to (page_waits puts it first), and so when the mod sent this page here
    // (takeAsked); else nobody will: no wait.
    var made=host.game||sentVehicle===id;
    function open(){
      pickVehicle(id,'model',made?{deadline:Date.now()+EXPORT_WAIT,waiting:EXPORTING}:{})
        .catch(function(e){if(!(e&&e.superseded))message('The model of this vehicle was not exported. See game.log.');});
    }
    if(!made)return void open();
    // In the game the list comes first (27.09): a file the mod found out of date is asked for again, as a click on its
    // row asks, and the wait never takes the old file for the new one. A pick made meanwhile wins.
    var generation=vehicleGeneration;
    message(EXPORTING,true);
    list.then(function(){
      if(generation!==vehicleGeneration||lastFragment!==key)return;
      var row=catalogueRow(id);
      if(host.game&&row&&row.outdated)askExport(row);
      open();
    });
  }
  // A shot sent from the 3D replay viewer's shots panel (19.11, BACKLOG 109): '#[host=game&]battle=<id>&at=<gameTime>&
  // attacker=<vehicle id>&target=<vehicle id>&focus=<vehicle id>' - from the mod ('openHits' with these, an open window
  // told by its fragment, so 'hashchange' brings it here), or the viewer itself outside the game. The battle is opened
  // read from the focus vehicle's seat, and its hit with that attacker and target nearest to 'at' is selected; none
  // within SHOT_AT - the battle stays on that vehicle with no hit selected, never another hit.
  // SHOT_AT, a GUESS (the coordinator's choice, 19.11.2026): a battle made from its replay stamps gameTime = the replay's
  // server start + its clock, the viewer's 'at' the same - equal; a battle recorded live stamps the client's server clock
  // as the hit arrived, its distance from the replay's clock not measured - 0.5 s is taken as the bound.
  // The search itself is local-data.js hitAt (19.11.2026: the replay viewer's shot view finds its hit the same way);
  // SHOT_AT is its HIT_AT.
  var lastShot=null,SHOT_WAIT=15000;
  function shotHit(b,at,attacker,target,shotId){return ArmorInspectorData.hitAt(b,at,attacker,target,shotId);}
  function openShot(params){
    var id=String(params.battle||''),at=Number(params.at),attacker=Number(params.attacker),target=Number(params.target),focus=Number(params.focus);
    if(!VEHICLE_ID.test(id))return;
    var key=[id,params.at,params.attacker,params.target,params.focus,params.shotId,params.entry].join('|');if(key===lastShot)return;lastShot=key;
    setMode('battles');
    var until=Date.now()+SHOT_WAIT;
    // the battle list may still be on its way (the page's first read): its row is waited for
    (function look(){
      if(lastShot!==key)return;
      if(![].some.call($('battles').options,function(o){return o.value===id;})){if(Date.now()<until||folderAsking)setTimeout(look,250);else message('This battle is not in the Bullba Hits list.');return;}
      var picker=$('battles');picker.value=id;syncBattlePick();
      (current&&current.id===id?Promise.resolve():loadBattle(id,false,'pick')).then(function(){
        if(lastShot!==key||!current||current.id!==id)return;
        var h=Number.isFinite(at)?shotHit(current,at,attacker,target,params.shotId):null;
        var seat=Number.isFinite(focus)?focus:h?h.attackerId:null;
        if(seat!=null&&!rosterRow(seat)&&!(current.hits||[]).some(function(x){return x.attackerId===seat||x.targetId===seat;}))seat=null;
        if(!h){if(seat!=null)chooseFocus(seat);return;}
        var wanted=seat==null||seat===playerId()?null:seat;
        if(wanted!==focusVehicle){focusVehicle=wanted;focusScene=null;focusSceneKey=null;focusNote='';}
        selected=h.id;renderHits();
        selectHit(h.id).catch(function(){});
      }).catch(function(e){warnings([e.message]);});
    })();
  }
  function restoreSidebar(){
    buildFilters();buildInfo();
    var saved=storedSidebar();
    if(saved&&saved.filters){
      ['tier','nation','class','role','flag'].forEach(function(k){if(Array.isArray(saved.filters[k]))vehicleFilters[k]=saved.filters[k].filter(function(v){return typeof v==='string';});});
      if(typeof saved.filters.text==='string')vehicleFilters.text=saved.filters.text;
    }
    // 'filtersOpen' of an older state is ignored: the fold it belonged to is gone.
    if(saved&&(saved.scope==='battle'||saved.scope==='all'))vehicleScope=saved.scope;
    if(saved&&typeof saved.shooter==='string'&&SHOOTER_TYPE.test(saved.shooter))lastShooterType=saved.shooter;
    // Manual motion (27.09): the switch and the three shares, whatever shooter comes next (inherit, not reset).
    if(saved&&saved.manual&&typeof saved.manual==='object'){aimManual.on=saved.manual.on===true;
      AIM_MANUAL_KEYS.forEach(function(k){aimManual[k]=aimShare(saved.manual[k]);});paintManual();}
    syncFilters();
    // The page opens on the battles and their hits (user, 14.09: a newcomer must not think the viewer is empty);
    // a fragment naming a vehicle opens the Vehicles mode - the game's mods list button names the hangar's vehicle
    // (user, 25.09), the context menu the vehicle clicked; the button's hangar vehicle that played the newest battle opens
    // that battle's hits instead (BACKLOG 178, openPage). The filters are remembered, the mode is not.
  }
  document.querySelectorAll('#sidebar-mode [data-mode]').forEach(function(b){
    b.onclick=host.guard('Side panel mode',function(){setMode(b.getAttribute('data-mode'));});});
  // Picking "This battle" again clears nothing: the filters stay where they are, they simply do not apply
  // to a roster.
  document.querySelectorAll('#vehicle-scope [data-scope]').forEach(function(b){
    b.onclick=function(){vehicleScope=b.getAttribute('data-scope')==='battle'?'battle':'all';storeSidebar();renderVehicles();};});
  $('vehicle-text-chip').onclick=function(){var input=$('vehicle-search');if(input)input.value='';searchText('');searchBox(false,false);};
  $('model-tile').onclick=function(){chooseRole('model');};
  // ========================== end of Vehicles mode =========================
  // ================= collision models that are still coming =================
  // Since 0.7.11 the exporter publishes a hit the moment it is recorded and
  // extracts the collision models afterwards, one at a time, never during a
  // battle. A part with 'modelPending' is therefore not missing, it is on its
  // way: the page shows a spinner instead of a warning, asks the mod to put this
  // hit's vehicles at the front of its queue, and reads the index every 2 s
  // instead of 5 until the models land (the exporter rewrites the battle and
  // bumps the index stamp, and hitFingerprint then rebuilds the scene).
  var EXTRACTING='Extracting the collision model…',modelsPending=false,prioritisedHit=null;
  function partsOf(vehicle){return (vehicle&&vehicle.parts)||[];}
  function pendingParts(hit){
    var target=partsOf(hit&&hit.target).some(function(p){return p.modelPending;});
    var attacker=partsOf(hit&&hit.attacker).some(function(p){return p.modelPending;});
    return {target:target,attacker:attacker,any:target||attacker};
  }
  // local-data.js turns a part without a modelKey into a warning. A pending part is
  // no fault of the record, so its line is dropped here and the spinner says it.
  function pendingWarnings(lines,hit){
    var dropped={};
    partsOf(hit&&hit.target).forEach(function(p){if(p.modelPending)dropped[p.name+': Model or part position not saved']=true;});
    return lines.filter(function(line){return !dropped[line];});
  }
  // One page -> mod command, fire and forget. Outside the game there is no channel
  // and nothing is attempted; the external browser simply waits for the files.
  // It resolves to false when the command could not be sent (no channel, or the channel refused it), never rejects; the
  // game's answer is not waited for.
  function sendCommand(action,params){
    if(!host.canSend())return Promise.resolve(false);
    var payload={action:action};
    if(params)Object.keys(params).forEach(function(k){payload[k]=params[k];});
    return host.send('bullba_hits',payload).then(function(){return true;},function(e){
      if(window.console)console.warn('Bullba Hits '+action+' command failed: '+e.message);return false;});
  }
  // THE PAGE FOLLOWS THE HANGAR (BACKLOG 94, user 12.11): a vehicle picked in the hangar's carousel while this window is
  // open is shown here - but only while the page browses vehicles: the Vehicles panel, and no recorded hit on screen. A
  // battle being studied is never taken off the screen by a click in the hangar (docs/PRODUCT.md does not say otherwise;
  // the open point is in the backlog row). The mod is told when that changes ('follow'); a fragment it sends with
  // 'follow=<n>' is taken only if the page still browses then (applyFragment), so a late word cannot pull a battle away.
  var followSent=null;
  function browsingVehicles(){return sidebarMode==='vehicles'&&!(activeHit&&!activeHit.vehicle);}
  function followSync(){
    if(!host.game)return;
    var on=browsingVehicles();if(on===followSent)return;
    followSent=on;sendCommand('follow',{on:on});
  }
  // The mod holds its extractions back while the user is working in the page: one
  // message a second is enough for the two-second window on the mod's side.
  var busySentAt=0;
  function sendBusy(){var now=Date.now();if(now-busySentAt<1000)return;busySentAt=now;sendCommand('busy',null);}
  function noteModelsPending(hit,pend){
    var key=(current?current.id:'')+'/'+(hit?hit.id:'');
    if(pend.any&&key!==prioritisedHit){
      prioritisedHit=key;
      var types=[(hit.target||{}).type,(hit.attacker||{}).type].filter(Boolean).slice(0,8);
      if(types.length)sendCommand('prioritise',{vehicleTypes:types});
    }else if(!pend.any&&key===prioritisedHit)prioritisedHit=null;
    if(pend.any!==modelsPending){modelsPending=pend.any;schedulePoll();}
  }
  function message(text,spinner){var e=$('scene-message');e.textContent=text;e.hidden=!text;e.classList.toggle('busy',!!(text&&spinner));}
  function warnings(lines){$('warnings').textContent=lines.map(function(line){return line==='Additional vehicle parts are not yet rendered'?'Extra parts of this vehicle are not shown and not included in the estimate.':line;}).join(' · ');$('warnings').hidden=!lines.length;}
  var result=Rows.result,resultIcon=Rows.resultIcon;
  function clock(seconds){if(!Number.isFinite(seconds))return '—';var d=new Date(seconds*1000);return d.toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit',second:'2-digit'});}
  function detail(label,value,small){var e=node('div');e.appendChild(node('div',label,'detail-label'));e.appendChild(node('div',String(value),'detail-value'));if(small)e.appendChild(node('div',small,'detail-small'));$('details').appendChild(e);}
  // Which of the candidates the page assumed when the record does not say (22.09); -1 when it does say, or
  // when the shooter's list is empty and only the bare type is left. shellAssumedNotes: the points of its tooltip.
  var shellAssumed=-1,shellAssumedWhy='',shellAssumedNotes=[];
  // The tooltip's points on a shell assumed past the hit's own type (ArmorShotContext.pick, 25.09): what the shot was,
  // and when its effects are none of the shooter's shells, that it was an ability's special shot.
  function assumedNotes(g){
    var out=[];
    if(g.fallback)out.push('The shot: '+(shellNames[g.shotKind]||'type unknown')+(g.shotCaliber?', '+g.shotCaliber+' mm':'')+' - none of his shells is '+(shellNames[g.shotKind]||'of it'));
    if(g.special)out.push(g.event?'An event vehicle’s special shot (an ability): the server sets its shell, his gun does not fire it':'Its effects match none of his shells: an ability’s or another gun’s shot');
    if(g.fallback)out.push('The figures are this shell’s, not the shot’s');
    return out;
  }
  // A shell type and the types that stand in for it, nearest first (prepareShell, another shooter).
  var SHELL_NEAR={ARMOR_PIERCING:['ARMOR_PIERCING','ARMOR_PIERCING_CR'],ARMOR_PIERCING_CR:['ARMOR_PIERCING_CR','ARMOR_PIERCING'],
    HIGH_EXPLOSIVE:['HIGH_EXPLOSIVE'],HOLLOW_CHARGE:['HOLLOW_CHARGE']};
  // A SCENE WHOSE SHOOTER HAS A GUN OF HIS OWN AND NO SHOT IN IT - a browsed vehicle, a shooter picked from the roster,
  // the vehicle ⇅ made the shooter (04.10: swapScene gives it his shells; with none of his to be had the shell on screen
  // stays as a manual one). One answer for the shell list (prepareShell) and for its caption (updateShell), which each
  // asked in their own words.
  function ownGunScene(hit){return !!(hit&&(hit.vehicle||hit.chosenShooter||(hit.synthetic&&!hit.damageEvent&&(hit.availableShells||[]).length)));}
  function prepareShell(hit){
    // A swapped view has no shot and therefore no shells: keep the shell that is on screen - type,
    // penetration and calibre - instead of falling back to the empty manual defaults. A browsed vehicle and a
    // shooter picked from the roster do carry a gun of their own, so they take their own shells instead.
    var browsing=ownGunScene(hit),keep=null;
    // What the scene before stood on (26.09): the same shooter over a model picked by hand keeps his shell, below.
    var prev=activeHit,was0=$('shell-choice').value,held=was0.indexOf('saved:')===0?candidates[Number(was0.slice(6))]||null:null;
    if(hit&&hit.synthetic&&!browsing){var was=$('shell-choice').value,c0=was.indexOf('saved:')===0?candidates[Number(was.slice(6))]:null;
      keep={kind:c0?c0.kind:was||'ARMOR_PIERCING',penetration:$('penetration').value,caliber:$('caliber').value,alpha:$('alpha').value};}
    activeHit=hit;shotContext=ArmorShotContext.resolve(hit,hit&&(hit.vehicle||hit.damageEvent)?[]:(current&&current.shotEvents||[]),current);
    // The shooter first (24.09): his gun - the recorded one, or the pair picked for his type (emuSync) - decides which
    // shells the list carries (emuShellList: the record's, then a picked gun's own), so the list is built after him.
    syncTargetMods(hit);syncShooterMods(hit);
    candidates=emuShellList();var choice=$('shell-choice'),recorded=shotContext.choices,value;
    // Nothing determined (139 of 4284 recorded hits, 22.09): the model used to stay grey, which tells the user
    // nothing (owner, 22.09). It is coloured with the likeliest of the shooter's own shells instead - of the type
    // the hit names, else of its calibre, else his first (ArmorShotContext.pick, the one owner; 25.09: the event's
    // special shots fell to a manual type on empty or the previous hit's figures). Every place this shell is shown
    // says "assumed"; it is never counted as the shell that actually flew.
    shellAssumed=-1;shellAssumedWhy='';shellAssumedNotes=[];var autoManual=false;
    if(shotContext.index>=0)value='saved:'+shotContext.index;
    else{
      var guess=ArmorShotContext.pick(shotContext,hit);
      shellAssumed=guess.index;shellAssumedWhy=guess.reason;shellAssumedNotes=assumedNotes(guess);
      // An empty list (no shooter in the record) leaves the bare type: on empty fields, never the figures of the hit
      // before - a manual shell is only ever the user's own.
      autoManual=guess.index<0;value=guess.index>=0?'saved:'+guess.index:shotContext.kind||'ARMOR_PIERCING';
    }
    // A browsed vehicle has no hit to identify a shell, so resolve() leaves the index at -1. The shooter's own
    // list is nevertheless the right set of choices: preselect the first AP-like shell so the model is coloured
    // the moment a vehicle is picked, instead of “pick a shell”.
    // Another shooter inherits the TYPE on screen (inherit sweep, 26.09): the shell of the scene before - picked from the
    // list or a manual type - gives its kind, and the new shooter's first shell of that kind, else of the nearest (AP <->
    // APCR), is taken; the first AP only when nothing matches or nothing was on screen.
    if(browsing&&recorded.length){var onScreen=held?held.kind:shellNames[was0]?was0:'',near=SHELL_NEAR[onScreen]||[],first=-1,k;
      for(k=0;k<near.length&&first<0;k++)first=recorded.findIndex(function(c){return c.kind===near[k];});
      if(first<0)first=recorded.findIndex(function(c){return c.kind==='ARMOR_PIERCING';});
      if(first<0)first=recorded.findIndex(function(c){return c.kind==='ARMOR_PIERCING_CR';});if(first<0)first=0;value='saved:'+first;shellAssumed=-1;}
    // ANOTHER MODEL, THE SAME SHOOTER (user, 26.09: a new target inherits what it can from the scene before): his list is
    // the same, so the shell on screen stays - the same entry of it, or the same manual type with its figures - instead
    // of the first AP. Another shooter (his own list) still starts from his first AP.
    var pa=prev&&prev.attacker,na=hit&&hit.attacker;
    if(hit&&hit.vehicle&&pa&&na&&pa.type&&pa.type===na.type){
      var same=held?candidates.findIndex(function(c){return c.kind===held.kind&&c.name===held.name&&(c.emuGun||'')===(held.emuGun||'')&&(c.vehicleMode||0)===(held.vehicleMode||0);}):-1;
      if(same>=0){value='saved:'+same;shellAssumed=-1;}else if(!held&&shellNames[was0]){value=was0;shellAssumed=-1;autoManual=false;}
    }
    paintShellLists(hit);
    // The shell on screen belongs to the gun the emulation fires (24.09): with a picked gun of the type, its own shell of
    // the same type, else its first; the record's own stays in the list to compare with.
    if(!keep&&emuShellGun){var c1=value.indexOf('saved:')===0?candidates[Number(value.slice(6))]:null,pick=emuShellPick(c1,c1?'':value);if(pick)value=pick;}
    choice.value=value;
    // selectShell keeps the figures on screen for a manual type the USER picks; an automatic one starts from nothing.
    if(autoManual&&!keep&&value.indexOf('saved:')!==0){manualPen='';manualAlpha='';$('penetration').value='';$('alpha').value='';}
    if(keep){choice.value=keep.kind;manualPen=keep.penetration;manualAlpha=keep.alpha;$('penetration').value=keep.penetration;$('caliber').value=keep.caliber;$('alpha').value=keep.alpha;penLabel(false);updateShell();}
    else selectShell();
    // The shooter's chips just changed, so the shell block wants a different width: re-measure the heading.
    scheduleLayout();
  }
  // The shell lists of the scene, all from `candidates`: the heading's select and its chips, and the gun panel's icons
  // (paintGunShells). A new scene (prepareShell) and a new gun with the scene standing (emuShells) build them here.
  function paintShellLists(hit){
    var choice=$('shell-choice');choice.replaceChildren();
    // The list is the one place a word is needed: the five switchers' two sets share the shell's name,
    // calibre, penetration and speed, so without the mode two entries would read exactly alike. A picked gun's
    // shells (24.09) carry its name.
    candidates.forEach(function(c,i){var mode=ArmorShotContext.modeLabel?ArmorShotContext.modeLabel(hit,c):'';
      var o=node('option',(shellNames[c.kind]||c.kind)+' · '+c.name+(mode?' · '+mode:'')+(c.gunInstallation>0?' · ability gun':'')+(c.emuGun?' · '+c.emuGunName:''));o.value='saved:'+i;choice.appendChild(o);});
    Object.keys(shellNames).forEach(function(kind){var o=node('option',shellNames[kind]+' — manual');o.value=kind;choice.appendChild(o);});
    // P2/P4 (22.09): a shooter whose vehicle is built twice brings both sets of shells; a second-mode shell wears ◐ beside
    // the ● of the shell that flew and the ◌ of an assumed one, a picked gun's shell (24.09) ⇆. The heading's chips that wore
    // them left (BACKLOG 175, the user 13.12): the shooter's shell icons are the switches and carry the marks as a badge,
    // the chip's words in their tooltip (paintGunShells; the marks and the words: web/shot-shell.js, the one owner).
    paintGunShells();
  }
  // The spall-liner factor of the vehicle under fire: the hit's target, or the browsed vehicle's own record.
  // Records written before 0.7.13 carry none, and without one the law reads the target as unlined (1.0).
  function linerFactor(hit){return BullbaShotShell.linerFactor(hit||activeHit);}   // web/shot-shell.js since 19.11.2026
  // Target modifiers (19.09): three things of the client multiply miscAttrs/antifragmentationLiningFactor and
  // the record cannot tell them apart - the mounted spall liner, the field modification “Spalling resistance”
  // and the driver's Reliable Placement. C = liner x field x (1 + 0.15 x skill), and the non-penetration
  // damage of HE divides by C. The recorded factor certainly carries the liner, may carry the field
  // modification and never carries the crew skill, so it only sets the switches' starting position. The
  // choice is kept per vehicle type for the session: the next hit on the same vehicle keeps what the user
  // set, a new vehicle starts from its own record. Nothing is written to localStorage in this version.
  var targetMods=null,modsState={},modsType='',modsRecorded=0;
  function modsDefaults(rec){return {liner:rec>=1.55?'1.6':rec>=1.4?'1.5':'1',fieldmod:'1',skill:'0'};}
  function modsFactor(v){var f=Number(v.liner)*Number(v.fieldmod)*(1+.15*Number(v.skill));return f>0?f:1;}
  // Every shell is built for the vehicle it is fired at: the displayed target follows the switches, any other
  // vehicle of the automatic verdict pass keeps the factor its own record carries.
  function targetFactor(hit){
    var t=(hit||activeHit||{}).target,type=t&&t.type?String(t.type):'',state=type?modsState[type]:null;
    return state?modsFactor(state):linerFactor(hit);
  }
  function buildTargetMods(){
    var slot=$('target-mods-slot');
    if(!slot||!window.ModifierGroup)return;
    targetMods=ModifierGroup.create({id:'target-mods',title:'Target',host:slot,
      summary:function(v){var out=['liner ×'+Number(v.liner).toFixed(1)];
        if(Number(v.fieldmod)!==1)out.push('field ×'+Number(v.fieldmod).toFixed(2));
        if(v.skill==='1')out.push('driver +15 %');return out.join(' · ');},
      options:[
        {id:'liner',label:'Liner',kind:'choice',value:'1',
         title:'Spall liner\nEvery size, light to superheavy, gives the same factor.',
         choices:[{value:'1',label:'None',title:'No spall liner · ×1.0'},
           {value:'1.5',label:'Liner ×1.5',title:'Spall liner in an ordinary slot · ×1.5'},
           {value:'1.6',label:'Improved ×1.6',title:'The same liner in the bonus slot (improved) · ×1.6'}]},
        {id:'fieldmod',label:'Field mod.',kind:'choice',value:'1',
         title:'Field modification “Spalling resistance”\n• Only for: HT assault, HT universal and LT roles\n• Pair: its other side takes speed instead',
         choices:[{value:'0.85',label:'−',title:'The other side of the pair · ×0.85'},
           {value:'1',label:'default',title:'No such field modification · ×1.00'},
           {value:'1.15',label:'+',title:'Spalling resistance · ×1.15'}]},
        {id:'skill',label:'Driver skill',kind:'toggle',value:'0',
         title:'Driver skill “Reliable Placement”\n• At 100 % skill: +15 %\n• Scaling per skill point: read from the game files, not verified',
         choices:[{value:'0',label:'Off',title:'Not trained · ×1.00'},
           {value:'1',label:'+15 %',title:'Trained to 100 % · ×1.15'}]}],
      // The collapsed summary is the width of the group's button, so the group is placed again beside the tile.
      onChange:function(){if(modsType)modsState[modsType]=targetMods.values();updateShell();scheduleLayout(LAYOUT_MODS);}});
  }
  // A new vehicle on screen: its own remembered switches, or fresh ones read from the factor of its record.
  function syncTargetMods(hit){
    if(!targetMods)return;
    var t=hit&&hit.target||null,type=t&&t.type?String(t.type):'';
    modsType=type;modsRecorded=t&&t.linerFactor>0?t.linerFactor:0;
    if(type&&!modsState[type])modsState[type]=modsDefaults(modsRecorded);
    targetMods.setDefaults(modsState[type]||modsDefaults(0));
    targetMods.element.title='Target’s spall protection\nThese switches change the HE damage the target takes without a penetration.'+
      '\n• Shown: while an HE shell is drawn in the damage display'+
      '\n• That damage: divided by C = liner × field mod. × (1 + 0.15 × driver skill)'+
      (modsRecorded>0?'\n• Recorded: ×'+modsRecorded.toFixed(2)+' — the liner, maybe the field mod., never the skill':'\n• Recorded: none — the switches start unlined')+
      '\n• Kept: per vehicle type until the page reloads';
  }
  // The switches have something to change only while a model is on screen and the map is drawn in damage: in
  // chance mode the factor is a no-op, so they leave with the damage caption instead of sitting dead.
  function modsVisible(){
    if(sceneBuild)return;   // a scene half built: its finisher (sceneShown) decides it once
    var slot=$('target-mods-slot');
    if(!slot||!targetMods)return;
    // ...and only for a shell whose non-penetration damage the factor divides: modern HE. For AP/APCR/HEAT the
    // switches would change nothing on screen.
    var s=viewer&&viewer.shell,he=!!(s&&s.kind==='HIGH_EXPLOSIVE'&&s.spallDamage>0);
    var show=!!(damageView&&he&&modsType&&modelOnScreen());
    if(slot.hidden===!show)return;
    slot.hidden=!show;if(!show)targetMods.close();
    layoutMods(); // placed in the same task it appears in, so it is never painted at the unpositioned corner
  }
  // --- Aim emulation -----------------------------------------------------------------------------------
  // The shooter's own dispersion circle: radius by the client's formula (ArmorBallistics.aimFactor) from the
  // 'aim' block the record carries, driven by W A S D and by the turret chasing the cursor. The switch and
  // the whole configuration sit next to the Shooter tile; the figures of the last shot sit in the corner of
  // the scene. Two states and nothing else (user, 20.09): aiming, then a click fixes the shot, then a click
  // releases it again.
  //
  // Only the multipliers live here; where each one belongs in the formula is decided in ballistics.js. Every
  // number below was read out of the installed client's own data and is quoted with its source, because the
  // page must never invent an equipment bonus. An option whose number could not be found is left out.
  var DEG = Math.PI / 180;
  var shooterType = '';
  // --- The shooter's configuration -------------------------------------------------------------
  // Laid out the way the garage lays it out (user, 21.09): a SLOT first, then the client's real items
  // grouped BY GRADE - Standard, Bounty, Improved, Experimental - and inside a grade one tile per
  // device. Not by family, which was the first attempt and reads badly: an experimental piece merges
  // two devices and belongs to no family row. And a tile is an icon and its corner badge, nothing
  // else: no name, no grade word, no number. Everything a person might want to read is in the
  // tooltip, which is where the garage keeps it too.
  //
  // Every item, every factor and every restriction below comes from window.AIM_CATALOGUE
  // (web/equipment.js), generated by tools/build_equipment_catalogue.py out of the installed client;
  // the page never invents a bonus and never prints the client's internal word "trophy" - the garage
  // calls those pieces Bounty.
  //
  // Sources, in the research report outputs/equipment-perks-2026-09-20.md: devices and their factors
  // in sections 1-2, the slot rule in section 3, the eligibility filters in section 4, the crew skills
  // in section 6, the directives in section 7 and the consumables in section 8.
  var KMH_TO_MS = 0.27778;   // component_constants.KMH_TO_MS of the client; the record holds m/s
  var CATALOGUE = window.AIM_CATALOGUE || {};
  var AIM_TIERS = CATALOGUE.tiers || [];
  var AIM_FAMILIES = CATALOGUE.families || [];
  var AIM_DEVICES = CATALOGUE.devices || [];
  var AIM_ROLES = CATALOGUE.roles || [];
  var AIM_SKILLS = CATALOGUE.skills || [];
  var AIM_DIRECTIVES = CATALOGUE.directives || [];
  var AIM_CONSUMABLES = CATALOGUE.consumables || [];
  var AIM_SLOTS = [0, 1, 2];               // three plain slots, the most any vehicle in the client has
  var DEVICE_BY_ID = {}, TIER_BY_ID = {}, FAMILY_BY_ID = {}, SKILL_BY_ID = {}, DIRECTIVE_BY_ID = {}, CONSUMABLE_BY_ID = {};
  AIM_DEVICES.forEach(function (d) { DEVICE_BY_ID[d.id] = d; });
  AIM_CONSUMABLES.forEach(function (c) { CONSUMABLE_BY_ID[c.id] = c; });
  AIM_TIERS.forEach(function (t) { TIER_BY_ID[t.id] = t; });
  AIM_FAMILIES.forEach(function (f) { FAMILY_BY_ID[f.id] = f; });
  AIM_SKILLS.forEach(function (s) { SKILL_BY_ID[s.id] = s; });
  AIM_DIRECTIVES.forEach(function (d) { DIRECTIVE_BY_ID[d.id] = d; });
  // THE FIELD MODIFICATION (23.09): the client's role trees by the id the recorder writes (fitment
  // postProgressionTree), each its levels - a standard modification and a pair of Dual Modifications - and every
  // modification with its effects in the devices' own shape (tools/build_equipment_catalogue.py field_rows).
  // FIELD_PARTNER is each pair side's other side.
  var AIM_FIELD = CATALOGUE.field || {};
  var FIELD_TREES = AIM_FIELD.trees || {}, FIELD_MODS = AIM_FIELD.mods || {}, FIELD_PARTNER = {};
  Object.keys(FIELD_TREES).forEach(function (id) {
    (FIELD_TREES[id].levels || []).forEach(function (l) {
      if (l.pair && l.pair.length === 2) { FIELD_PARTNER[l.pair[0]] = l.pair[1]; FIELD_PARTNER[l.pair[1]] = l.pair[0]; }
    });
  });
  // Which page input each effect moves, in words, for the tooltips. The ids are the fields of the
  // recorded aim block (mod/local_armor_inspector/exporter.py aim_block) plus the four the page derives.
  var AIM_INPUT_WORDS = {
    multFactor: 'the whole circle, the fully aimed one included',
    additiveFactor: 'everything the vehicle’s own movement adds to the circle',
    aimingTimeFactor: 'the aiming time, so the circle settles faster',
    reloadTimeFactor: 'the reload',
    turretRotationSpeed: 'the turret’s own rotation speed',
    movementFactor: 'the movement term of the circle',
    rotationFactor: 'the hull-rotation term of the circle',
    turretRotationFactor: 'the turret-rotation term of the circle',
    hullRotationSpeed: 'the hull’s rotation speed',
    magazineReload: 'the reload of the whole magazine - never the interval between its rounds, and not on an autoloader',
    crewLevel: 'crew levels, which tighten the circle and the aiming time, shorten the reload and speed the turret up',
    // The inputs the characteristics panel reads (23.09, spec 3.3): nothing in the circle moves with them.
    enginePower: 'the engine power, on the characteristics panel',
    speedForward: 'km/h on the top speed, which makes the movement term BIGGER, not smaller',
    speedBackward: 'km/h on the reverse speed',
    visionFactor: 'the view range',
    visionStill: 'the view range while the vehicle stands still, in place of the optics',
    visionBoost: 'the view range',
    eagleEye: 'the commander’s view factor',
    finder: 'the view range, on top of everything else',
    invisibilityStill: 'the concealment while standing still (this vehicle’s own figure where its characteristics file has it; with an exhaust fitted the larger of the two counts)',
    invisibilityAdd: 'the concealment, moving or standing',
    terrainResistance: 'the terrain resistance, so the hull turns faster',
    mediumGround: 'the medium ground’s resistance',
    softGround: 'the soft ground’s resistance, brought down to the medium one',
    healthFactor: 'the hit points',
    // Two the field modification moves (23.09): the gun's own factors the client copies into miscAttrs.
    afterShotFactor: 'the term a shot adds to the circle',
    invisibilityAtShot: 'the concealment after a shot'};
  // The archetypes a device occupies (its <incompatibleTags><installed>), in words, for the directive
  // tooltips and for "already fitted in another slot".
  var AIM_ARCHETYPE_WORDS = {
    rammer: 'a Gun Rammer', aimingStabilizer: 'a Vertical Stabilizer',
    enhancedAimDrives: 'an Enhanced Gun Laying Drive', improvedSights: 'Improved Aiming',
    rotationMechanism: 'an Improved Rotation Mechanism', ventilation: 'Improved Ventilation',
    turbocharger: 'a Turbocharger', healthReserve: 'Improved Hardening',
    coatedOptics: 'Coated Optics', additInvisibilityDevice: 'a Low Noise Exhaust System'};
  var AIM_GRADE_WORDS = {deluxe: 'of the Improved grade', trophyUpgraded: 'of the Bounty grade'};
  function aimNum(v) { return String(Math.round(Number(v) * 10000) / 10000); }
  // A tooltip in the page's one markup (web/tooltips.js, 23.09): the lines joined by '\n' - the first the heading,
  // '• Key: text' an item, '' a gap between groups (never two in a row, never at either end); null or false is left out.
  function tipJoin(lines) {
    var out = [];
    lines.forEach(function (l) {
      if (l === '') { if (out.length && out[out.length - 1] !== '') out.push(''); }
      else if (l) out.push(l);
    });
    if (out[out.length - 1] === '') out.pop();
    return out.join('\n');
  }
  // One factor of a device, directive, consumable, skill or field modification, as its tooltip lists it: "×0.9 on the
  // reload", "+1 km/h on the top speed" (the words of AIM_INPUT_WORDS that start with the unit take the number).
  // `short`: the tooltip says what the input does already (a device's family), so its ", which ..." is left out.
  function aimEffText(op, v, input, short) {
    var words = AIM_INPUT_WORDS[input] || input, unit = /^km\/h /.test(words);
    if (unit) words = words.slice(5);
    if (short) words = words.replace(/,\s*(which|so)\s.*$/, '');
    return (op === 'add' ? (v >= 0 ? '+' : '') + aimNum(v) + (unit ? ' km/h' : '') : '×' + aimNum(v)) + (unit ? ' ' : ' on ') + words;
  }
  // The catalogue's notes (web/equipment.js, generated) say what the client's code does in the client's own names; a
  // tooltip keeps the words and drops those names: a sentence built on one goes, a bracket of them goes, a bracket's
  // part after ';' that is one goes. Returns the sentences, each one a line, the first letter raised.
  var AIM_CODE_WORD = /[a-z][A-Z]|\w\.\w/;
  function aimNoteLines(note) {
    var text = String(note || '').replace(/\s*\(([^()]*)\)/g, function (all, inner) {
      var keep = inner.split(/;\s*/).filter(function (s) { return !AIM_CODE_WORD.test(s.replace(/\d\.\d/g, '')); });
      return keep.length ? ' (' + keep.join('; ') + ')' : '';
    });
    return text.split(/\.\s+(?=[A-Z])/).map(function (s) { return s.replace(/\.$/, ''); }).filter(function (s) {
      return s && !AIM_CODE_WORD.test(s.replace(/\d\.\d/g, ''));
    }).map(function (s) { return s.charAt(0).toUpperCase() + s.slice(1) + '.'; });
  }
  // --- The client's own rules, read off the catalogue -------------------------------------------
  // THE SLOT BONUS, and why the page no longer models it (user, 21.09). The client's rule is real:
  // OptionalDevice.defineActiveLevel hands out valueByLevel[1] instead of [0] when the device's
  // categories meet the SLOT's, which only the standard `_tier*` entries can do. But the two figures
  // differ by a couple of per cent at most, and deciding which of three slots is categorised cost a
  // select, a note and a branch through the whole configuration. So every standard piece is counted
  // as if it sat in its own category slot - the LAST figure the client gives - and the three slots
  // hold a device and nothing else. `cat` and `slotTypes` stay in the catalogue as client data.
  // eff is [op, plain] or [op, plain, bonused]; the second figure exists only where the client has two.
  function aimEffValue(eff) {
    if (!eff) return 1;
    return Number(eff[eff.length - 1]);
  }
  // THE ELIGIBILITY FILTER (report section 4). A vehicle passes a device's <vehicleFilter> when it
  // matches at least one <include> clause - no <include> at all means every vehicle - and no
  // <exclude> clause. A clause matches on any of `tags`, all of `mandatoryTags`, and the tier band.
  // The tags are the client's own per-vehicle list from list.xml, which the recorder now writes
  // (exporter.py fitment_block); a record from an older build carries none, and then nothing can be
  // ruled out and everything is offered, with a line under the slots saying so.
  function aimClause(clause, fit) {
    if (!clause) return false;
    if (clause.tags && clause.tags.length) {
      var any = false;
      for (var i = 0; i < clause.tags.length; i++) if (fit.tags[clause.tags[i]]) { any = true; break; }
      if (!any) return false;
    }
    if (clause.mandatoryTags && clause.mandatoryTags.length) {
      for (var j = 0; j < clause.mandatoryTags.length; j++) if (!fit.tags[clause.mandatoryTags[j]]) return false;
    }
    if (clause.minLevel > 0 && !(fit.level >= clause.minLevel)) return false;
    if (clause.maxLevel > 0 && !(fit.level <= clause.maxLevel)) return false;
    return true;
  }
  function aimFits(dev) {
    if (!dev) return false;
    var fit = shooterFit;
    if (!fit || !fit.tags) return true;   // the record does not say; nothing may be ruled out
    var f = dev.fit;
    if (!f) return true;
    var i;
    if (f.include && f.include.length) {
      var ok = false;
      for (i = 0; i < f.include.length; i++) if (aimClause(f.include[i], fit)) { ok = true; break; }
      if (!ok) return false;
    }
    if (f.exclude && f.exclude.length) {
      for (i = 0; i < f.exclude.length; i++) if (aimClause(f.exclude[i], fit)) return false;
    }
    return true;
  }
  // The Class number of a standard device is a VEHICLE TIER BAND, not a strength: Class 1 and Class 2
  // of one device carry exactly the same factors and differ only in their filter (report section 1).
  // So a preset that names Class 1 is honoured on a tier-V vehicle by fitting Class 2 - the same item
  // by another name - instead of silently dropping the piece.
  function aimResolve(id) {
    var dev = DEVICE_BY_ID[id];
    if (!dev) return '';
    if (aimFits(dev)) return dev.id;
    for (var i = 0; i < AIM_DEVICES.length; i++) {
      var d = AIM_DEVICES[i];
      if (d.family === dev.family && d.tier === dev.tier && aimFits(d)) return d.id;
    }
    return '';
  }
  // What this shooter may mount, read off the record the mod wrote. Both fields are optional: a battle
  // recorded by an older build carries neither, and then nothing can be ruled out. The recorder still
  // writes <supplySlots>; the page stopped reading it when the slot bonus went.
  function aimFitment(vehicle) {
    if (!vehicle) return null;
    // `tree`: the field modification tree the record names (fitment_block since 0.7.18, the tree's id as the
    // client keeps it); '' when it names none or the record is older - then no field modification is offered.
    var out = {tags: null, level: Number(vehicle.level) > 0 ? Number(vehicle.level) : 0,
               tree: vehicle.postProgressionTree ? String(vehicle.postProgressionTree) : ''};
    var tags = aimTagList(vehicle);
    if (tags) {
      out.tags = {};
      for (var i = 0; i < tags.length; i++) out.tags[String(tags[i])] = true;
    }
    return out;
  }
  // The field modification this shooter may have: the levels of his tree his tier reaches (a level's tier band is
  // the client's own step vehicleFilter: level 7 from tier IX, level 8 at tier X only), in the tree's order, and
  // which level each of their modifications stands on. Taken once per shooter (shooterFit is a new object then).
  var aimFieldMemo = {fit: undefined, levels: [], mods: {}};
  function aimFieldOffer() {
    var fit = shooterFit;
    if (aimFieldMemo.fit === fit) return aimFieldMemo;
    var tree = fit && fit.tree && Object.prototype.hasOwnProperty.call(FIELD_TREES, fit.tree) ? FIELD_TREES[fit.tree] : null;
    var levels = [], mods = {};
    (tree ? tree.levels || [] : []).forEach(function (l) {
      if (l.min > 0 && !(fit.level >= l.min)) return;
      if (l.max > 0 && !(fit.level <= l.max)) return;
      var row = {level: l.level, base: FIELD_MODS[l.base] ? l.base : '', pair: l.pair && FIELD_MODS[l.pair[0]] && FIELD_MODS[l.pair[1]] ? l.pair : null};
      if (!row.base && !row.pair) return;
      levels.push(row);
      if (row.base) mods[row.base] = row;
      if (row.pair) { mods[row.pair[0]] = row; mods[row.pair[1]] = row; }
    });
    aimFieldMemo = {fit: fit, levels: levels, mods: mods, tree: tree ? tree.name : ''};
    return aimFieldMemo;
  }
  // A list of field modifications as a configuration keeps it: entries the catalogue knows - with `offered`, only
  // the ones this shooter's tree offers him - and one side of a pair at most, the first one named; sorted, so one
  // build is always written the same way.
  function aimFieldList(list, offered) {
    var out = [], seen = {}, offer = offered ? aimFieldOffer().mods : null;
    (Array.isArray(list) ? list : []).forEach(function (raw) {
      var id = String(raw);
      if (!Object.prototype.hasOwnProperty.call(FIELD_MODS, id) || seen[id] || (offer && !offer[id])) return;
      if (FIELD_PARTNER[id] && seen[FIELD_PARTNER[id]]) return;
      seen[id] = true; out.push(id);
    });
    return out.sort();
  }
  // THE LEVELS OPEN IN ORDER (BACKLOG 162, the user 21.12; the client's tree: each step unlocks the next, and a level's pair
  // rides on that level's standard step - outputs/field-modifications-2026-09-20.md 1.3). `levels` is aimFieldOffer's, in
  // the tree's order. A list with something on at a level gets every standard modification up to that level: what a real
  // vehicle with that level researched has. A stored build with a gap (saved before 21.12) is filled the same way.
  function aimFieldFill(list, levels) {
    var on = {}, top = -1;
    list.forEach(function (id) { on[id] = true; });
    levels.forEach(function (l, k) { if ((l.base && on[l.base]) || (l.pair && (on[l.pair[0]] || on[l.pair[1]]))) top = k; });
    var out = list.slice();
    for (var k = 0; k <= top; k++) if (levels[k].base && !on[levels[k].base]) out.push(levels[k].base);
    return out.sort();
  }
  // A click on a tile, by the same rule: a standard modification switched on turns on the ones below it; switched off, it
  // turns off itself and every level above it, their pair sides too; a pair side switched on takes the place of its other
  // side and turns on the standard modifications up to its level; switched off, it goes alone.
  function aimFieldStep(list, id, levels) {
    var at = -1;
    levels.forEach(function (l, k) { if (l.base === id || (l.pair && l.pair.indexOf(id) >= 0)) at = k; });
    if (at < 0) return list.slice();
    var on = list.indexOf(id) >= 0, isBase = levels[at].base === id;
    if (isBase && on) {
      var drop = {};
      levels.forEach(function (l, k) { if (k >= at) { if (l.base) drop[l.base] = true; (l.pair || []).forEach(function (p) { drop[p] = true; }); } });
      return list.filter(function (x) { return !drop[x]; }).sort();
    }
    var out = list.filter(function (x) { return x !== id && x !== FIELD_PARTNER[id]; });
    if (on) return out.sort();
    out.push(id);
    return aimFieldFill(out, levels.slice(0, at + 1));
  }
  // The configuration's field modification is IN FORCE: something is on, and the game does not fix this vehicle's
  // equipment - where it does, the record's own figures stay whole (aimBaseFactors), field modification included.
  function aimFieldOn(cfg) { cfg = cfg || aimInForce(); return !!(cfg.field && cfg.field.length) && !aimForbidden('devices'); }
  // THE CLIENT'S LAW (attributes_helpers AggregatedCollectorHelper 226-267, KNOWLEDGE section 7): for one attribute
  // the deviations of all active modifications ADD UP from 0.0 and the sum is applied once, x (1 + sum) - three
  // x0.99 make x0.97, not 0.99 cubed; an 'add' sums. Summed in the tree's order, base before pair, as the client
  // walks the active steps. {input: [op, value]}, one entry per input, in the devices' own shape for aimEffects.
  function aimFieldEffects(cfg) {
    var on = {}, dev = {}, add = {}, out = {};
    (cfg.field || []).forEach(function (id) { on[id] = true; });
    aimFieldOffer().levels.forEach(function (l) {
      [l.base].concat(l.pair || []).forEach(function (id) {
        if (!id || !on[id]) return;
        var eff = FIELD_MODS[id].eff || {};
        Object.keys(eff).forEach(function (input) {
          var v = Number(eff[input][1]);
          if (!isFinite(v)) return;
          if (eff[input][0] === 'add') add[input] = (add[input] || 0) + v;
          else dev[input] = (dev[input] || 0) + (v - 1);
        });
      });
    });
    Object.keys(dev).forEach(function (k) { out[k] = ['mul', dev[k] + 1]; });
    Object.keys(add).forEach(function (k) { out[k] = ['add', add[k]]; });
    return out;
  }
  // THE CONSUMABLE SLOTS (user, 26.09): three, as in the garage, and the garage's one rule of what may stand together -
  // no item twice, one food (the eleven are one item here: one effect, one per nation) and one fuel (the client's own
  // incompatibleTags installed=fuel; nothing else in vehicle_equipments.xml excludes another consumable). The slot of
  // `list` that `c` clashes with, skipping slot `index`, or -1.
  function aimConsClash(c, list, index) {
    for (var i = 0; i < list.length; i++) {
      var other = i === index ? null : CONSUMABLE_BY_ID[list[i]];
      if (other && (other.id === c.id || (c.slot && other.slot === c.slot))) return i;
    }
    return -1;
  }
  // The slots of a configuration from whatever holds them - the one door for the rule above. A configuration of before
  // 26.09 (food: bool, fuel: id) becomes slots here, food first, then the fuel; the next save writes the slots. `fits`:
  // only what this shooter may carry (a consumable's own vehicleFilter: the governor, the turbocharger, the large repair
  // kit), else the catalogue alone - a stored preset keeps what another vehicle may carry.
  function aimConsList(base, fits) {
    var raw = base.consumables, out = ['', '', ''];
    if (!Array.isArray(raw)) {
      raw = [];
      if (base.food === true || base.food === '1' || base.food === 1) raw.push('food');
      if (base.fuel) raw.push(String(base.fuel));
    }
    AIM_SLOTS.forEach(function (i) {
      var c = CONSUMABLE_BY_ID[String(raw[i] || '')];
      if (c && (!fits || aimFits(c)) && aimConsClash(c, out, i) < 0) out[i] = c.id;
    });
    return out;
  }
  // The recorded tag list, or null when the record does not know it. Since S3 (22.09) the exporter writes
  // `tagsRead`: a list that was read comes even when empty, and tagsRead false says the read failed. A
  // record from before carries a non-empty list or none at all.
  function aimTagList(vehicle) {
    if (!vehicle || vehicle.tagsRead === false || !Array.isArray(vehicle.tags)) return null;
    return vehicle.tags.length || vehicle.tagsRead === true ? vehicle.tags : null;
  }
  // --- Vehicle groups, battle modes and what the client data says about equipment (S3, 22.09) --------
  // outputs/vehicle-classes-modes-2026-09-21.md, with the corrections of its independent check. Two axes,
  // kept apart: the VEHICLE - a type the client ships in an event's own package (web/vehicle-modes.js) or
  // tags as a mode vehicle - and the BATTLE - arena.bonusType, which the recorder writes into the battle
  // header's `mode` block since this build. Unknown stays unknown: a battle recorded before has no mode,
  // not "Random"; and the tag 'special' is no mode marker (100 of the client's 138 'special' vehicles
  // carry no mode tag), so it is not read here at all.
  var VEHICLE_MODES = window.BULLBA_VEHICLE_MODES || {};
  var MODE_LISTED = VEHICLE_MODES.vehicles || {};
  // constants.BATTLE_MODE_VEHICLE_TAGS of the client, plus maps_training (gui Vehicle.isOnlyForMapsTrainingBattles),
  // each with the mode family it makes a vehicle for. event_battles says "an event", not which one.
  var MODE_TAG_FAMILY = {event_battles: 'event', comp7: 'onslaught', comp7_light: 'onslaught_light',
    epic_battles: 'frontline', battle_royale: 'steel_hunter', fun_random: 'fun_random', fallout: 'legacy',
    bob: 'legacy', clanWarsBattles: 'legacy', maps_training: 'maps_training'};
  var MODE_NAMES = {random: 'Random Battle', ranked: 'Ranked Battle', grand_battle: 'Grand Battle',
    onslaught: 'Onslaught', onslaught_light: 'Onslaught Light', frontline: 'Frontline',
    steel_hunter: 'Steel Hunter', white_tiger: 'White Tiger', last_stand: 'Last Stand', story_mode: 'Story Mode',
    fun_random: 'Fun Random', maps_training: 'Topography', mapbox: 'Mapbox', winback: 'Winback',
    training: 'Training Room', tournament: 'Tournament', clan: 'Clan and team battles', event: 'an event',
    legacy: 'a retired mode'};
  // ARENA_BONUS_TYPE by the name the recorder resolved from the client's own constants when it wrote the
  // battle (report 1.2). The ids of an event are injected by its extension and may mean something else in
  // another client, so the name decides and the id table below is only the fallback for this client.
  var BONUS_FAMILY = {REGULAR: 'random', RANDOM_NP2: 'random', RANKED: 'ranked', EPIC_RANDOM: 'grand_battle',
    EPIC_RANDOM_TRAINING: 'grand_battle', TRAINING: 'training', COMP7: 'onslaught', TOURNAMENT_COMP7: 'onslaught',
    TRAINING_COMP7: 'onslaught', COMP7_LIGHT: 'onslaught_light', EPIC_BATTLE: 'frontline',
    EPIC_BATTLE_TRAINING: 'frontline', BATTLE_ROYALE_SOLO: 'steel_hunter', BATTLE_ROYALE_SQUAD: 'steel_hunter',
    BATTLE_ROYALE_TRN_SOLO: 'steel_hunter', BATTLE_ROYALE_TRN_SQUAD: 'steel_hunter', MAPBOX: 'mapbox',
    WINBACK: 'winback', FUN_RANDOM: 'fun_random', MAPS_TRAINING: 'maps_training',
    STORY_MODE_ONBOARDING: 'story_mode', STORY_MODE_REGULAR: 'story_mode', LAST_STAND: 'last_stand',
    LAST_STAND_MEDIUM: 'last_stand', LAST_STAND_HARD: 'last_stand', WHITE_TIGER: 'white_tiger',
    TOURNAMENT: 'tournament', TOURNAMENT_REGULAR: 'tournament', TOURNAMENT_CLAN: 'tournament',
    TOURNAMENT_EVENT: 'tournament', CLAN: 'clan', CYBERSPORT: 'clan', GLOBAL_MAP: 'clan', SORTIE_2: 'clan',
    FORT_BATTLE_2: 'clan', EVENT_BATTLES: 'event', EVENT_BATTLES_2: 'event', FALLOUT_CLASSIC: 'legacy',
    FALLOUT_MULTITEAM: 'legacy', BOB: 'legacy', RTS: 'legacy', RTS_1x1: 'legacy', RTS_BOOTCAMP: 'legacy'};
  var BONUS_ID_FAMILY = {1: 'random', 2: 'training', 22: 'ranked', 24: 'grand_battle', 27: 'frontline',
    29: 'steel_hunter', 30: 'steel_hunter', 37: 'mapbox', 38: 'maps_training', 42: 'fun_random', 43: 'onslaught',
    44: 'winback', 46: 'random', 49: 'onslaught_light', 100: 'story_mode', 104: 'story_mode', 107: 'last_stand',
    108: 'last_stand', 109: 'last_stand', 110: 'white_tiger'};
  // The modes whose client data restricts no ordinary equipment on an ordinary vehicle (report sections
  // 2.4 and 3). That is what the client files say, not proof that the server allows it, and the source
  // line says so. Every other mode - the events, Steel Hunter, Topography - is 'unknown', never 'forbidden':
  // "special modes forbid equipment" is exactly the assumption the page must not make.
  var MODE_EQUIPMENT_OPEN = {random: 1, ranked: 1, grand_battle: 1, onslaught: 1, onslaught_light: 1,
    frontline: 1, mapbox: 1, winback: 1, training: 1, fun_random: 1, tournament: 1, clan: 1};
  // The locks a vehicle's list entry carries, what they fix and whether the client reads them itself
  // (report section 3): a lock means "fixed by the game", not "empty" - the twelve Onslaught rentals come
  // with devices, only which ones is not in the record.
  var LOCK_RULES = {
    lockOptionalDevices: {what: 'devices', reader: 'the client itself reads it (VehicleType.isOptionalDevicesLocked)'},
    lockDevices: {what: 'devices', reader: 'no client code reads it, so what it locks is taken from its name and its place beside lockShells and lockCrewSkills on the event vehicles'},
    lockEquipment: {what: 'consumables', reader: 'the client itself reads it (VehicleType.isEquipmentLocked)'},
    lockCrewSkills: {what: 'crew', reader: 'the client itself reads it (items/tankmen)'}};
  function modeFamilyName(family) {
    var listed = VEHICLE_MODES.families || {};
    return MODE_NAMES[family] || listed[family] || String(family || 'an unknown mode').replace(/_/g, ' ');
  }
  // One recorded vehicle: its group (standard / mode / unknown), the mode family it was made for, its locks.
  // The tags come from the full list the exporter backfills while the client has the type, else from the
  // short `groupTags` list the recorder writes into the record itself since the S3 review (22.09) - its locks
  // and mode tags, all that decides the group - else the locks come from the vehicle table.
  function vehicleClass(vehicle) {
    var type = vehicle && vehicle.type ? String(vehicle.type) : '';
    var listed = type && Object.prototype.hasOwnProperty.call(MODE_LISTED, type) ? MODE_LISTED[type] : null;
    var tags = aimTagList(vehicle);
    if (!tags && vehicle && Array.isArray(vehicle.groupTags)) tags = vehicle.groupTags;
    var out = {group: 'unknown', family: '', listed: !!listed, tags: !!tags, modeTags: [], locks: {}, lockSource: '', client: ''};
    var i;
    if (tags) {
      for (i = 0; i < tags.length; i++) {
        var tag = String(tags[i]);
        if (Object.prototype.hasOwnProperty.call(MODE_TAG_FAMILY, tag)) out.modeTags.push(tag);
        if (/^lock/.test(tag)) out.locks[tag] = true;
      }
      out.lockSource = 'record';
    } else if (listed) {
      // An event vehicle's type leaves the client with its event, and a record made before the recorder wrote
      // groupTags cannot be given its tags any more: its locks come from the table of the client that last
      // listed it (tools/build_vehicle_modes.py keeps every type it has ever seen).
      (listed.locks || []).forEach(function (t) { out.locks[String(t)] = true; });
      out.lockSource = 'table';
      out.client = String(listed.client || VEHICLE_MODES.client || '');
    }
    if (listed) { out.group = 'mode'; out.family = String(listed.mode || ''); }
    else if (out.modeTags.length) { out.group = 'mode'; out.family = MODE_TAG_FAMILY[out.modeTags[0]]; }
    else if (tags) out.group = 'standard';
    return out;
  }
  // The battle's mode: from the header's `mode` block, else guessed from the roster's event vehicles (a
  // guess that only names the mode - it never makes the rules known), else unknown.
  function battleModeOf(battle) {
    var m = battle && battle.mode;
    if (m && typeof m === 'object' && m.read !== false && (m.bonusTypeName || m.bonusType !== undefined)) {
      // The name decides when it was written: an id reused by a later client must not borrow an old event's name.
      var family = (m.bonusTypeName ? BONUS_FAMILY[String(m.bonusTypeName)] : BONUS_ID_FAMILY[m.bonusType]) || 'unknown';
      var name = family === 'unknown' ? 'bonus type ' + (m.bonusTypeName || m.bonusType) : modeFamilyName(family);
      if (family === 'fun_random' && m.guiTypeName && m.guiTypeName !== 'FUN_RANDOM') {
        name += ' (' + String(m.guiTypeName).toLowerCase().replace(/_/g, ' ') + ')';
      }
      return {family: family, source: 'arena', name: name};
    }
    // Why the arena's word is missing: no block (a battle recorded before the mod wrote the mode), a block
    // the mod could not read, or a block whose bonus fields were unavailable.
    var why = !m || typeof m !== 'object' ? 'old' : m.read === false ? 'unreadable' : 'unavailable';
    var counts = {}, best = '';
    ((battle && battle.roster) || []).forEach(function (row) {
      var entry = row && row.type && Object.prototype.hasOwnProperty.call(MODE_LISTED, String(row.type)) ? MODE_LISTED[String(row.type)] : null;
      if (!entry || !entry.mode) return;
      counts[entry.mode] = (counts[entry.mode] || 0) + 1;
      if (!best || counts[entry.mode] > counts[best]) best = entry.mode;
    });
    if (best) return {family: best, source: 'roster', name: modeFamilyName(best), why: why};
    return {family: '', source: 'none', name: '', why: why};
  }
  function aimRule(state, source) { return {state: state, source: source}; }
  var AIM_OPEN_RULE = aimRule('allowed', '');
  var AIM_OPEN_POLICY = {devices: AIM_OPEN_RULE, consumables: AIM_OPEN_RULE, crew: AIM_OPEN_RULE, vehicle: null, mode: null};
  // equipmentPolicy of the shooter on screen, per kind: devices (and the directive, which is fitted like
  // one), consumables and crew skills. allowed / forbidden / unknown, each with the source it rests on.
  // A lock of the vehicle's own is 'forbidden' whatever the battle; otherwise the battle decides: a mode
  // whose client data restricts nothing is 'allowed', anything else - an event, a battle recorded before
  // the mode was written, a vehicle whose tags are not known - 'unknown'.
  function aimPolicyFor(hit) {
    if (!hit || !hit.attacker) return AIM_OPEN_POLICY;
    var klass = vehicleClass(hit.attacker), battle = hit.vehicle ? null : current, mode = battle ? battleModeOf(battle) : null;
    var base;
    if (!battle) {
      base = klass.group === 'standard' ? aimRule('allowed', 'a standard vehicle outside a battle: the garage rules')
        : klass.group === 'mode' ? aimRule('unknown', 'a vehicle made for ' + modeFamilyName(klass.family) + ': what that mode lets it fit is not in the client data')
        : aimRule('unknown', 'this record does not carry the vehicle’s tags, so a mode vehicle cannot be told from a standard one');
    } else if (mode.source !== 'arena') {
      base = aimRule('unknown', (mode.why === 'unreadable' ? 'the mod could not read this battle’s mode'
        : mode.why === 'unavailable' ? 'the client did not give this battle’s mode type'
        : 'this battle was recorded before the mod wrote the battle mode')
        + (mode.source === 'roster' ? ' (its roster has vehicles of ' + mode.name + ')' : ''));
    } else if (!MODE_EQUIPMENT_OPEN[mode.family]) {
      base = aimRule('unknown', 'the client data says nothing about equipment in ' + mode.name);
    } else if (klass.group === 'unknown') {
      base = aimRule('unknown', 'this record does not carry the vehicle’s tags, so a rental with fixed equipment cannot be told from an own vehicle');
    } else {
      base = aimRule('allowed', 'client data: no restriction in ' + mode.name + ' (not proof that the server allows everything)');
    }
    var out = {devices: base, consumables: base, crew: base, vehicle: klass, mode: mode};
    // The tooltip says what the lock means for the player; which tag and which client code carry it (LOCK_RULES'
    // readers, the vehicle table) stay in the code.
    Object.keys(LOCK_RULES).forEach(function (tag) {
      var rule = LOCK_RULES[tag];
      if (!klass.locks[tag] || out[rule.what].state === 'forbidden') return;
      out[rule.what] = aimRule('forbidden', 'the game fixes this for the vehicle; what it fits instead is not in the record');
    });
    return out;
  }
  var shooterPolicy = AIM_OPEN_POLICY;
  function aimForbidden(kind) { return !!(shooterPolicy && shooterPolicy[kind] && shooterPolicy[kind].state === 'forbidden'); }
  var AIM_POLICY_WORDS = {devices: 'Equipment and directive', consumables: 'Consumables', crew: 'Crew skills and perks'};
  // The line the locked tiles carry under their heading.
  function aimPolicyLine(kind) {
    return AIM_POLICY_WORDS[kind] + ' not offered here: ' + shooterPolicy[kind].source + '.';
  }
  // The gun's reloading system, read off the aim block (exporter.py aim_block, S3): the gun's own tags
  // first, the mechanics sections of a block without a tag list second. Says what the emulation does not.
  // It decides nothing about what the vehicle may fit: no data file of this client uses the gun filters of
  // a device's vehicleFilter, and "a clip gun takes no rammer" is false for five clip vehicles and one dual
  // gun of the client - the eligibility tags above stay the only rule.
  // The tooltip markup (tooltips.js): '\n' between lines, '• Key: text' a point, an empty line a group.
  var AIM_MECHANICS_WORDS = {
    autoreload: '• Autoreloader: spent rounds load back one by one, each on its own timer\n• A shot while a round is loading starts that load over\n• ⌖ with ◔: these timers run\n• Otherwise: a hold fires at the clip interval, nothing loads back',
    clip: '• Magazine: rounds at the clip interval, then the whole clip reloads\n• ⌖ with ◔: that reload runs\n• Otherwise: a burst stops when the clip is empty',
    burst: '• Burst gun: one pull fires several rounds\n• Under ⌖: one press, the whole burst; each round but the last widens the circle by the burst’s factor',
    dualGun: '• Dual gun: barrels fire singly or as a charged volley; emulated: single rounds only',
    twinGun: '• Twin gun: two barrels, each with its own reload; emulated: single rounds only',
    autoShoot: '• Automatic gun: fires while held; the circle grows with every round\n• Under ⌖: the n-th round of a hold adds n × its per-round figure, up to the cap; release lets it settle\n• Not modelled: the pause the server may keep after the last round',
    single: '• Single-shot gun'};
  function aimMechanics(a) {
    if (!a) return '';
    var tags = {}, list = Array.isArray(a.gunTags) ? a.gunTags : [], i;
    for (i = 0; i < list.length; i++) tags[String(list[i])] = true;
    if (tags.autoreload || a.autoreload) return 'autoreload';
    if (tags.dualGun || a.dualGun) return 'dualGun';
    if (tags.twinGun || a.twinGun) return 'twinGun';
    if (tags.autoShoot || a.autoShoot) return 'autoShoot';
    if (tags.clip || (a.clip && a.clip[0] > 1)) return 'clip';
    if (a.burst && a.burst[0] > 1) return 'burst';
    return list.length || a.clip ? 'single' : '';
  }
  var AIM_GUN_LOAD_TITLE = 'Reload\nSeconds to the next round; at rest, the gun’s reload time. Blinks when a press comes too early.';
  function paintAimMechanics() {
    var time = $('aim-gun-reload'), load = time && time.parentNode;
    if (!load) return;
    var a = aimBlockData(), kind = aimMechanics(a), extra = '';
    if (kind) extra = '\n\n' + AIM_MECHANICS_WORDS[kind];
    if (kind === 'autoreload' && a.autoreload && Array.isArray(a.autoreload.reloadTime)) {
      // The client keeps the tuple last-round-first and the garage shows it reversed, in loading order (KNOWLEDGE §4).
      extra += '\n• Load-back times, from empty: ' + a.autoreload.reloadTime.slice().reverse().map(function (v) { return aimNum(v); }).join(', ') + ' s';
    }
    if (a && (a.dualAccuracy || (Array.isArray(a.gunTags) && a.gunTags.indexOf('dualAccuracy') >= 0))) {
      // B3: the factor is the client's; how long it lasts is not in the client (the server switches it).
      var dual = dualParams(a);
      extra += (extra ? '\n' : '\n\n') + (dual ? '• Dual accuracy: after a shot the whole circle widens ×' + aimNum(dual.factor) +
        ' (' + aimNum(Math.round(a.dualAccuracy.afterShotDispersionAngle * 1e5) / 1e3) + ' against ' + aimNum(Math.round(a.dispersion * 1e5) / 1e3) +
        ' m at 100 m); under ⌖ for ' + aimNum(dual.delay) + ' s after every round - that length is this page’s assumption'
        : '• Dual accuracy: the circle right after a shot follows its own law; this record lacks its numbers');
    }
    if (a && Array.isArray(a.gunMechanics) && a.gunMechanics.indexOf('chargeableBurst') >= 0) {
      extra += (extra ? '\n' : '\n\n') + '• Burst: only in the Burst mode; under ⌖ the mode button switches it';
    }
    if (a && a.secondaryFrom) extra += (extra ? '\n' : '\n\n') + 'This is the vehicle’s second gun, taken up with the ⌖ mode button.';
    load.title = AIM_GUN_LOAD_TITLE + extra;
    load.setAttribute('data-mechanics', kind || 'unknown');
  }
  // --- The crew --------------------------------------------------------------------------------
  // A crew is a list of tankmen, each the list of the roles he serves in, his main role first - the
  // client's own descr.type.crewRoles, in slot order: [['commander', 'radioman'], ['gunner'], ...]. The
  // crew maths below runs on such a list and on nothing else, so the vehicle's real crew can be fed in
  // the day the record carries it. Since S3 (22.09) it does: aim_block writes descr.type.crewRoles and
  // fix_aim gives it to every older record from its compact descriptor (outputs/brothers-in-arms-2026-09-21.md
  // section 6), so one Brothers in Arms tile stands for each real tankman. Only a record whose descriptor
  // can no longer be rebuilt - an event vehicle whose event has left the client - still gets the five-man
  // crew below, and the Brothers in Arms tooltips say so. aimCrewOf() is the one place that decides.
  var AIM_DEFAULT_CREW = [['commander'], ['gunner'], ['driver'], ['radioman'], ['loader']];
  var AIM_CREW_ROLES = ['commander', 'gunner', 'driver', 'radioman', 'loader'];   // skills_constants ROLES
  var AIM_BIA = SKILL_BY_ID.brotherhood || null;
  // Concealment, the other skill every tankman learns for himself (23.09), and the paint - a switch of its own.
  var AIM_CAMO = SKILL_BY_ID.camouflage || null, AIM_PAINT = CATALOGUE.paint || null;
  // BrotherhoodSkill.crewLevelIncrease (tankmen.xml), read off the catalogue: 5.
  var AIM_BIA_LEVELS = AIM_BIA && AIM_BIA.eff && AIM_BIA.eff.crewLevel ? Number(AIM_BIA.eff.crewLevel[1]) || 0 : 0;
  // A crew list is taken only when it is one the client would accept (vehicles.pyc _readCrew): every
  // role held by somebody, one commander and never as an extra role, no role twice on one tankman.
  function aimCrewOf(a) {
    var list = a && a.crewRoles;
    if (!list || !list.length || list.length > 8) return AIM_DEFAULT_CREW;
    var crew = [], held = {}, commanders = 0;
    for (var i = 0; i < list.length; i++) {
      var roles = list[i], member = [];
      if (!roles || !roles.length || roles.length > AIM_CREW_ROLES.length) return AIM_DEFAULT_CREW;
      for (var j = 0; j < roles.length; j++) {
        var role = String(roles[j]);
        if (AIM_CREW_ROLES.indexOf(role) < 0 || member.indexOf(role) >= 0) return AIM_DEFAULT_CREW;
        if (role === 'commander') { if (j) return AIM_DEFAULT_CREW; commanders++; }
        member.push(role); held[role] = true;
      }
      crew.push(member);
    }
    if (commanders !== 1) return AIM_DEFAULT_CREW;
    for (var r = 0; r < AIM_CREW_ROLES.length; r++) if (!held[AIM_CREW_ROLES[r]]) return AIM_DEFAULT_CREW;
    return crew;
  }
  // The crew of the side in force (aimWith, BACKLOG 162): the shooter's from the block the emulator reads, the target's from
  // the block of its pair on the panel (aimTargetSync / ttxTargetPick).
  function aimCrew() { return aimCrewOf(aimSide && aimSide === AIM_TARGET ? AIM_TARGET.block : aimBlockData()); }
  // A crew member's name in a preset: his main role, numbered from the second of that role on ('loader',
  // 'loader2'). A preset is shared between vehicles whose crews differ, so it cannot name slot indices;
  // the role is what carries over.
  var AIM_MEMBER_KEY = /^(commander|gunner|driver|radioman|loader)[2-9]?$/;
  function aimCrewKeys(crew) {
    var seen = {};
    return crew.map(function (roles) {
      var main = roles[0];
      seen[main] = (seen[main] || 0) + 1;
      return seen[main] > 1 ? main + seen[main] : main;
    });
  }
  // THE CREW LAW, per role, from the client's own crew code (items/VehicleDescrCrew.pyc; the report above,
  // sections 1-5, checked by running that bytecode on built crews):
  //   B      = 5 x sum(Brothers in Arms level of each tankman) / (N x 100)   _calculateLevelIncreaseByBrotherhood
  //   common = B + every other crew-level add                                _buildFactors
  //   inc    = common for the commander,                                     _calcLeverIncreaseForNonCommander
  //            common + (100 + common) / 10 for everybody else               (COMMANDER_ADDITION_RATIO)
  //   eff(r) = mean over the tankmen who hold role r of (100 + inc) / 100    _computeSummSkillLevel
  //   f(r)   = 0.57 + 0.43 x eff(r)                                          _processSkills
  // The gunner's f sets shot dispersion x 1/f, aiming time x 1/f and turret speed x f (_updateGunnerFactors);
  // the loader's sets the reload x 1/f (_updateLoaderFactors). N is the number of TANKMEN, not of roles.
  // Brothers in Arms is neither all-or-nothing nor a bonus of the man who has it: it is ONE crew-wide
  // average. Every tankman who has it adds 5/N levels to everybody; one without it adds nothing but still
  // counts in N. A role the commander holds himself gets no commander's tenth, so it is 1.0 with nothing
  // fitted rather than 1.043 - which is why the gunner and the loader have a factor each.
  // 'levels' is every other crew-level add: the ventilation in a slot, the combat rations (+10), the Vent
  // Purge directive (+2.5) and the six situational crew-level perks (equipment report 2.6, 6.1, 7 and 8).
  //
  // THE CREW IS NOT A SETTING (user, 19.09): every tankman is fully trained (role level 100, skills
  // efficiency 1.0), alive and on his own vehicle, because that is what a real vehicle in a battle has. That
  // is why the baseline f is 1.043 and not 1.0 - the bare descriptor the record carries has no crew at all.
  // Only what a player really trains or fits is switchable, Brothers in Arms per member included. `bia` is
  // each tankman's Brothers in Arms level, 0..100, in crew order; the page only ever passes 0 or 100.
  // CONCEALMENT (23.09, spec 3.3 point 3) is the same law on the group skill `camouflage`, which the client
  // always runs: `camo` is each tankman's level of it, like `bia`, and out.camouflage = 0.57 + 0.43 x eff with
  // eff = the sum over those who have it of (level + inc) / (100 x N) - inc the same commander's-tenth rule. Nobody
  // gives 0.57 (the stock garage shows the XML concealment x 0.57), a whole five-man crew 1.0344
  // (outputs/ttx-formulas-2026-09-22.md 2.3). No new crew maths: the commander, driver and radio operator the
  // law already returned have consumers now too (the view range, the hull, the terrain).
  function crewFactors(crew, bia, levels, camo) {
    var n = crew.length, sum = 0, i;
    for (i = 0; i < n; i++) sum += Math.max(0, Math.min(100, Number(bia[i]) || 0));
    var brotherhood = n ? AIM_BIA_LEVELS * sum / (n * 100) : 0;
    var common = brotherhood + (Number(levels) || 0), others = common + (100 + common) / 10;
    var out = {brotherhood: brotherhood, common: common};
    AIM_CREW_ROLES.forEach(function (role) {
      var total = 0, count = 0;
      crew.forEach(function (roles) {
        if (roles.indexOf(role) < 0) return;
        total += (100 + (roles[0] === 'commander' ? common : others)) / 100; count++;
      });
      // A role nobody holds cannot come out of aimCrewOf; it would count as a non-commander's.
      out[role] = 0.57 + 0.43 * (count ? total / count : (100 + others) / 100);
    });
    var hidden = 0;
    for (i = 0; i < n; i++) {
      var lvl = camo ? Math.max(0, Math.min(100, Number(camo[i]) || 0)) : 0;
      if (lvl > 0) hidden += (lvl + (crew[i][0] === 'commander' ? common : others)) / (100 * n);
    }
    out.camouflage = 0.57 + 0.43 * hidden;
    return out;
  }
  // The factors of the shooter on screen, with the configuration on screen (or `cfg`) and `levels` added crew levels.
  function aimCrewFactors(levels, cfg, crew) {
    // Crew skills the vehicle's own lockCrewSkills fixes (S3) are not the user's to give: nobody has Brothers
    // in Arms then, and the crew is the plain trained one. `crew`: another crew than the side's (a pair's own).
    cfg = cfg || shooterConfig;
    crew = crew || aimCrew();
    var keys = aimCrewKeys(crew), locked = aimForbidden('crew');
    return crewFactors(crew, keys.map(function (k) { return !locked && cfg.bia[k] ? 100 : 0; }), levels,
                       keys.map(function (k) { return !locked && cfg.camo && cfg.camo[k] ? 100 : 0; }));
  }
  // --- The configuration object -----------------------------------------------------------------
  // {slots: [device id, '', ''],      one device id per optional-device slot, '' = empty
  //  directive: '',                   one directive id
  //  consumables: ['food', '', ''],  the three consumable slots, one consumable id each, '' = empty (26.09; until then
  //                                   food: bool and fuel: id, turned into slots once - food first - by aimConsList)
  //  skills: {gunner_smoothTurret: true},  the crew skills and perks that are on, Brothers in Arms apart
  //  bia: {commander: true, gunner: true},  the crew members who have Brothers in Arms, by aimCrewKeys()
  //  camo: {gunner: true},             the crew members who have Concealment, the same way (23.09)
  //  paint: false,                     a camouflage painted on, which adds the vehicle's own bonus (23.09)
  //  field: ['role_heavyTank_base_1', 'role_heavyTank_pair_2_2']}   the field modifications that are on (23.09),
  //                                    by the client's entry name: a preset carries them to every vehicle whose tree
  //                                    has the same entries (levels 2-5 are one set per vehicle class), no further
  // The two keys of 23.09 did not change the store's version either, as `bia` and `custom` did not: an older
  // page does not read them, and a store without them has nobody with Concealment and no paint.
  var AIM_PRESET_LIMIT = 40, AIM_NAME_LIMIT = 48;
  // User presets, the preset last chosen per shooter type and the state of the switch, kept in the
  // page's one settings object under its own key. Storage may be refused (the game's CEF, a private
  // window): everything here works without it and the presets then live for the session only.
  // Version 3 is the real-item model; a version 2 store (the kind/variant slots of 0.7.15) is dropped
  // the way v2 dropped v1, because "stabiliser, variant trophyUp" cannot be turned into a client entry
  // id without guessing which Class band the vehicle takes.
  // Brothers in Arms per crew member (21.09) did NOT change the version: a build that gives it to the
  // whole crew is stored as skills.brotherhood exactly as before, and only a partly trained crew adds a
  // `bia` map beside it - which an older page simply does not read. Nothing saved is dropped.
  // Neither did Custom (user, 22.09): the user's own working build, where every hand edit lands - never in a
  // preset, so a mis-click cannot damage a saved one. It is kept as `custom`, ONE BUILD PER VEHICLE TYPE, in
  // the shape of a stored preset, and an older page ignores the key. Per vehicle because a hand build belongs
  // to the gun it was made for: with one Custom shared by every shooter, an edit made on the next one would
  // write over it without a word, and the first would come back wearing the second's equipment - the very
  // loss Custom exists to end. A store without the key (an older page's) starts Custom empty: that page never
  // kept a hand build, only the name of a preset the build happened to match. A store holding ONE build under
  // the key gives it to every vehicle whose chosen entry is Custom, so nothing made by hand is lost.
  // `on` (BACKLOG 162, 21.12): the vehicle types whose Config is ON - 1 or nothing; a type not in it shows the stock.
  var aimStore = {presets: {}, chosen: {}, custom: {}, pairs: {}, modes: {}, on: {}};
  var AIM_CUSTOM = 'Custom';   // the entry's name, which no preset of the user's may take
  var shooterFit = null;
  // shooterPreset is the entry in force: Custom, a built-in build or one of the user's presets - always one of them.
  var shooterConfig = aimValues(null), shooterPreset = '';
  // The one door every configuration comes through, wherever it came from - a preset, the store, a
  // click or a built-in build. A device the vehicle cannot mount and a device whose archetype another
  // slot already holds are both dropped here and nowhere else.
  function aimValues(base) {
    var out = {slots: ['', '', ''], directive: '', consumables: ['', '', ''], skills: {}, bia: {}, camo: {}, paint: false, field: []};
    if (!base) return out;
    // The field modifications this shooter's tree offers, one side of a pair (23.09); the rest wait in the preset.
    out.field = aimFieldFill(aimFieldList(base.field, true), aimFieldOffer().levels);   // the levels in order (BACKLOG 162)
    var taken = {};
    AIM_SLOTS.forEach(function (i) {
      // A built-in build names what stands in for a piece this vehicle cannot take (`instead`, BACKLOG 101): the first of
      // them it can take fills the slot, so the slot is not left empty. A user's own build carries none.
      var own = base.slots && base.slots[i] ? String(base.slots[i]) : '';
      var tries = [own].concat(own && base.instead && Array.isArray(base.instead[own]) ? base.instead[own] : []);
      for (var k = 0; k < tries.length; k++) {
        var id = aimResolve(tries[k]), dev = DEVICE_BY_ID[id];
        if (!dev || dev.blocks.some(function (tag) { return taken[tag]; })) continue;
        dev.blocks.forEach(function (tag) { taken[tag] = true; });
        out.slots[i] = id;
        return;
      }
    });
    if (DIRECTIVE_BY_ID[String(base.directive || '')]) out.directive = String(base.directive);
    out.consumables = aimConsList(base, true);
    function flag(v) { return v === true || v === '1'; }
    var skills = base.skills && typeof base.skills === 'object' ? base.skills : {};
    AIM_SKILLS.forEach(function (s) {
      if (s.role !== 'each' && flag(skills[s.id])) out.skills[s.id] = true;
    });
    // Brothers in Arms is one switch per crew member now. The whole-crew flag the store and the built-in
    // presets held until 21.09, skills.brotherhood, means "every member has it" and still does - on
    // whatever crew the vehicle on screen has. A partly trained crew comes as the `bia` map; a key that
    // is no crew member's name is dropped, one this crew does not have is kept for a crew that has him.
    if (flag(skills.brotherhood)) aimCrewKeys(aimCrew()).forEach(function (k) { out.bia[k] = true; });
    else if (base.bia && typeof base.bia === 'object') Object.keys(base.bia).forEach(function (k) {
      if (AIM_MEMBER_KEY.test(k) && flag(base.bia[k])) out.bia[k] = true;
    });
    // Concealment is kept exactly like Brothers in Arms: skills.camouflage for the whole crew, a map for some.
    if (flag(skills.camouflage)) aimCrewKeys(aimCrew()).forEach(function (k) { out.camo[k] = true; });
    else if (base.camo && typeof base.camo === 'object') Object.keys(base.camo).forEach(function (k) {
      if (AIM_MEMBER_KEY.test(k) && flag(base.camo[k])) out.camo[k] = true;
    });
    out.paint = flag(base.paint) || base.paint === 1;
    return out;
  }
  // What a preset holds: the build, never the vehicle's slot categories. Brothers in Arms on every member
  // of the crew is written the way it always was, skills.brotherhood, so the preset still means "the whole
  // crew" on a vehicle whose crew is another size; only a partly trained crew needs the `bia` map.
  function aimPresetValues(cfg) {
    var skills = {}, keys = aimCrewKeys(aimCrew());
    Object.keys(cfg.skills).forEach(function (id) { if (cfg.skills[id]) skills[id] = true; });
    var out = {slots: cfg.slots.slice(), directive: cfg.directive, consumables: cfg.consumables.slice(), skills: skills};
    var bia = {}, some = false;
    Object.keys(cfg.bia || {}).sort().forEach(function (k) { if (cfg.bia[k]) { bia[k] = true; some = true; } });
    if (keys.length && keys.every(function (k) { return bia[k]; })) skills.brotherhood = true;
    else if (some) out.bia = bia;
    // Concealment and the paint are written only when set, so a preset without them keeps its old shape.
    var camo = {}, hid = false;
    Object.keys(cfg.camo || {}).sort().forEach(function (k) { if (cfg.camo[k]) { camo[k] = true; hid = true; } });
    if (keys.length && keys.every(function (k) { return camo[k]; })) skills.camouflage = true;
    else if (hid) out.camo = camo;
    if (cfg.paint) out.paint = true;
    if (cfg.field && cfg.field.length) out.field = cfg.field.slice();   // only when set, as the paint (23.09)
    return out;
  }
  // The built-in presets are read-only: they are what a player actually fits, so nobody has to
  // assemble a common build slot by slot every time. They name real items of the client; the Class
  // band is picked for the vehicle on screen by aimResolve. brotherhood: true is Brothers in Arms on
  // every member of the crew (aimValues).
  // THE TWO BASE ENTRIES (BACKLOG 102, user 14.11): Stock - the bare vehicle, the same for every vehicle, so two vehicles
  // are compared on equal terms (it replaced the characteristics panel's switch "stock / this build") - and Current, the
  // vehicle's real build where the page knows it (aimCurrentFor: the garage's, the battle's) and the most common one
  // otherwise, said so. Both head the list; the other built-in builds follow the user's own entries.
  var AIM_STOCK = 'Stock', AIM_CURRENT = 'Current';
  // Names a store may hold from an earlier page (BACKLOG 102: the stock build was "Stock — no equipment" until 14.11).
  var AIM_RENAMED = {'Stock — no equipment': AIM_STOCK};
  var AIM_BUILT_IN = [
    {name: AIM_STOCK, values: {}, base: true},
    {name: AIM_CURRENT, values: null, base: true},
    // The most common build (user, 27.09): rammer, hardening, turbocharger - what Current stands on where the vehicle's
    // own build is not known (AIM_TYPICAL), in each of the three grades.
    // A vehicle the game gives no rammer (BACKLOG 101, user 14.11: the magazine and autoloader guns mostly - the client's
    // eligibility tags say which, aimFits) takes ventilation in its place, else a stabiliser, else a laying drive, in the
    // same grade: ventilation is offered to most of them (363 of the 470 vehicles without a rammer in his files of 14.11,
    // the stabiliser to 158, nearly all of them the same ones) and helps every figure the crew moves, the magazine's
    // reload included; the laying drive is offered by tier alone, to every vehicle from tier II.
    {name: 'Rammer, hardening, turbo',
     values: {slots: ['tankRammer_tier1', 'extraHealthReserve_tier1', 'turbocharger_tier1'],
              instead: {tankRammer_tier1: ['improvedVentilation_tier1', 'aimingStabilizer_tier1', 'enhancedAimDrives_tier1']}}},
    {name: 'Improved — rammer, hardening, turbo',
     values: {slots: ['deluxRammer', 'deluxeExtraHealthReserve', 'deluxeTurbocharger'],
              instead: {deluxRammer: ['deluxImprovedVentilation', 'deluxAimingStabilizer', 'deluxEnhancedAimDrives']}}},
    {name: 'Bounty — rammer, hardening, turbo',
     values: {slots: ['trophyUpgradedTankRammer', 'trophyUpgradedExtraHealthReserve', 'trophyUpgradedTurbocharger'],
              instead: {trophyUpgradedTankRammer: ['trophyUpgradedImprovedVentilation', 'trophyUpgradedAimingStabilizer', 'trophyUpgradedAimDrives']}}},
    {name: 'Rammer, stabiliser, vents',
     values: {slots: ['tankRammer_tier1', 'aimingStabilizer_tier1', 'improvedVentilation_tier1'],
              skills: {brotherhood: true, gunner_smoothTurret: true, driver_smoothDriving: true}}},
    {name: 'Improved Aiming, laying drive, stabiliser',
     values: {slots: ['improvedSights_tier1', 'enhancedAimDrives_tier1', 'aimingStabilizer_tier1'],
              directive: 'improvedSightsBattleBooster',
              skills: {brotherhood: true, gunner_smoothTurret: true, gunner_armorer: true}}},
    {name: 'Bounty — rammer, stabiliser, vents',
     values: {slots: ['trophyUpgradedTankRammer', 'trophyUpgradedAimingStabilizer', 'trophyUpgradedImprovedVentilation'],
              consumables: ['food'],
              skills: {brotherhood: true, gunner_smoothTurret: true, driver_smoothDriving: true}}}];
  var AIM_TYPICAL = AIM_BUILT_IN[2];
  // A shooter with no entry of his own (27.09: the common build; BACKLOG 102, 14.11: Current - his real build where it is
  // known, and that same common build where it is not).
  var AIM_DEFAULT = AIM_CURRENT;
  shooterPreset = AIM_STOCK;   // the stock build, until a shooter is on screen
  function aimBuiltIn(name) {
    for (var i = 0; i < AIM_BUILT_IN.length; i++) if (AIM_BUILT_IN[i].name === name) return AIM_BUILT_IN[i];
    return null;
  }
  function aimPreset(name) {
    if (name === AIM_CUSTOM) return aimValues(aimStore.custom[shooterType]);
    if (name === AIM_CURRENT) return aimValues(aimCurrent.values || aimTypicalValues());
    var built = aimBuiltIn(name);
    if (built) return aimValues(built.values);
    return aimStore.presets[name] ? aimValues(aimStore.presets[name]) : null;
  }
  function aimUserNames() { return Object.keys(aimStore.presets).sort(); }
  // Every entry of the preset list, in its order (BACKLOG 102): the two base entries, Custom and the user's own presets,
  // then the other built-in builds.
  function aimEntryNames() {
    var base = AIM_BUILT_IN.filter(function (p) { return p.base; }), rest = AIM_BUILT_IN.filter(function (p) { return !p.base; });
    function names(list) { return list.map(function (p) { return p.name; }); }
    return names(base).concat([AIM_CUSTOM], aimUserNames(), names(rest));
  }
  // --- Current: the vehicle's real build (BACKLOG 102, user 14.11) -----------------------------------------------
  // What Current holds for the shooter on screen, and what it rests on - `how`:
  //   'hangar'   the player's own vehicle from the Vehicles list, its file written from the garage: the equipment mounted
  //              there, and the directive and consumables when the mod read them (vehicle file `build`, the mod's
  //              vehicle_build); the crew is not read - trained to 100 %, no skills;
  //   'battle'   the player's own vehicle in a battle: the equipment it had in that battle, read by the mod off the
  //              vehicle's own compact descriptor (battle file `ownBuilds`, the mod's own_builds) - or a vehicle file
  //              written from such a battle (`build.from` 'battle'); no consumables, directive or crew: not recorded;
  //   'estimate' another player's vehicle in a battle: his equipment is not recorded (the server strips it from every
  //              other player's descriptor), so the most common build stands in for it, said to be an estimate; where
  //              the battle's own maximum HP (the server's figure, not the descriptor's) is more than his vehicle and
  //              field modifications give, the hit points device is inferred from the difference (aimHpDevice);
  //   'default'  nothing known (a vehicle from the list that is not the player's, a battle file without it): the most
  //              common build, said so.
  // Never an assumed item presented as recorded: the words of each kind say what is the record's and what is not.
  var aimCurrent = {values: null, how: 'default', words: []};
  var AIM_HP_SOURCES = {vehicle: 1, vehiclesInfo: 1};   // the server's maximum HP of the vehicle (targetHp: 'server', 'replay')
  function aimTypicalValues() {
    var v = AIM_TYPICAL.values, out = {slots: v.slots.slice(), instead: v.instead};
    return out;
  }
  // A build named by the mod ({devices: [three client entry names, '' empty], consumables: [...], directive: ''}) as the
  // values of a preset; null when it names nothing the catalogue knows of and is not an empty garage build.
  function aimBuildValues(build) {
    if (!build || typeof build !== 'object' || !Array.isArray(build.devices)) return null;
    var out = {slots: ['', '', ''], directive: '', consumables: ['', '', '']};
    AIM_SLOTS.forEach(function (i) { var id = String(build.devices[i] || ''); if (DEVICE_BY_ID[id]) out.slots[i] = id; });
    if (DIRECTIVE_BY_ID[String(build.directive || '')]) out.directive = String(build.directive);
    if (Array.isArray(build.consumables)) {
      var k = 0;
      build.consumables.forEach(function (id) { id = String(id || ''); if (k < 3 && CONSUMABLE_BY_ID[id]) out.consumables[k++] = id; });
    }
    return out;
  }
  function aimDeviceNames(values) {
    return AIM_SLOTS.map(function (i) { var d = DEVICE_BY_ID[values.slots[i]]; return d ? d.name : ''; }).filter(Boolean);
  }
  // The hit points device of another player's vehicle, read off the battle's own maximum HP (BACKLOG 102): the roster row
  // of the vehicle at that moment names the server's maximum (maxHealthFrom 'vehicle' - the vehicle seen - or the replay's
  // 'vehiclesInfo'), the vehicle's stock figure (defaultMaxHealth) and the factor its descriptor gives (healthFactor: the
  // field modifications; the server strips the equipment from another player's descriptor). The device is the one whose
  // factor turns the stock times that factor into the battle's figure, rounded up to tens as the client does; null when
  // the row has no server figure (nothing can be read), {none: true} when the figure needs no device, {device, others}
  // when it fits one or more devices this vehicle may mount (the first in AIM_HP_ORDER is taken, the others named),
  // {unknown: true} when it fits none.
  var AIM_HP_ORDER = ['standard', 'bounty', 'improved', 'experimental'];
  function aimHpDevice(row) {
    if (!row || !AIM_HP_SOURCES[row.maxHealthFrom]) return null;
    var max = Number(row.maxHealth), base = Number(row.defaultMaxHealth), hf = Number(row.healthFactor) > 0 ? Number(row.healthFactor) : 1;
    if (!(max > 0 && base > 0)) return null;
    function hp(f) { var x = base * hf * f; return f === 1 ? Math.round(x) : Math.ceil(x / 10 - 1e-9) * 10; }
    var fits = AIM_DEVICES.filter(function (d) {
      var e = d.eff && d.eff.healthFactor;
      return e && e[0] === 'mul' && aimFits(d) && hp(Number(e[e.length - 1])) === max;
    });
    // One device a family and grade: its Class bands are one device for three tier bands (aimResolve picks the band).
    var kinds = {};
    fits = fits.filter(function (d) { var k = d.family + '|' + d.tier; if (kinds[k]) return false; kinds[k] = true; return true; });
    fits.sort(function (a, b) { return AIM_HP_ORDER.indexOf(a.tier) - AIM_HP_ORDER.indexOf(b.tier); });
    var out = {max: max, base: base, hf: hf};
    if (fits.length) { out.device = fits[0]; out.others = fits.slice(1); return out; }
    if (hp(1) === max || Math.abs(max - base * hf) < 1.5) { out.none = true; return out; }
    out.unknown = true;
    return out;
  }
  function aimHpWords(inf) {
    if (!inf) return '• Hit points: the battle has no figure of the server’s for this vehicle (it was not seen) - the hardening of the common build is assumed';
    var nums = inf.max + ' HP in the battle, ' + Math.round(inf.base * inf.hf) + ' without equipment';
    if (inf.device) return '• Hit points: ' + nums + ' - inferred from the HP: ' + inf.device.name
      + (inf.others.length ? ' (or ' + inf.others.map(function (d) { return d.name; }).join(', ') + ': the same HP)' : '') + ', not recorded';
    if (inf.none) return '• Hit points: ' + nums + ' - no hit points device, inferred from the HP; that slot is left empty (its device is unknown)';
    return '• Hit points: ' + nums + ' - no device gives this figure; the common build’s hardening is kept';
  }
  // Current for the shooter of `hit` (syncShooterMods, after the fitment: aimHpDevice asks what he may mount).
  function aimCurrentFor(hit) {
    var a = hit && hit.attacker, type = a && a.type ? String(a.type) : '', values, row, inf;
    var typical = '• Equipment: the most common build - rammer, hardening, turbocharger (where no rammer fits: ventilation, else a stabiliser, else a laying drive)';
    var nocrew = '• Crew: trained to 100 %, no skills - the crew is not read';
    // The Vehicles list: the vehicle's own file names its build only for the player's own vehicle (the garage's, or one of
    // his battles' - the server strips another player's equipment).
    if (hit && hit.vehicle && a && a.build && (values = aimBuildValues(a.build))) {
      var garage = a.build.from === 'hangar', names = aimDeviceNames(values);
      return {values: values, how: garage ? 'hangar' : 'battle', words: [
        garage ? 'Your vehicle’s build in the garage, as the mod read it when the vehicle was selected there.'
               : 'The equipment your vehicle had in a battle, as the mod read it then.',
        '• Equipment: ' + (names.length ? names.join(', ') : 'none'),
        garage ? '• Directive and consumables: ' + (a.build.consumables ? 'as mounted' : 'not read by this file’s mod - none counted') : '• Directive and consumables: not recorded - none counted',
        nocrew]};
    }
    if (hit && !hit.vehicle && current && hit.attackerId !== undefined && hit.attackerId !== null) {
      if (hit.attackerId === current.playerVehicleId) {
        var own = current.ownBuilds && type ? current.ownBuilds[type] : null;
        if ((values = aimBuildValues(own))) {
          var have = aimDeviceNames(values);
          return {values: values, how: 'battle', words: ['The equipment your vehicle had in this battle, from the battle’s record.',
            '• Equipment: ' + (have.length ? have.join(', ') : 'none'),
            '• Directive and consumables: not recorded - none counted', nocrew]};
        }
        return {values: aimTypicalValues(), how: 'default', words: ['This battle’s file does not name your vehicle’s equipment (none of its hits carries it, or the file is older): the most common build stands in for it.', typical]};
      }
      row = ArmorInspectorData.rosterAt ? ArmorInspectorData.rosterAt(current, hit.attackerId, hitTime(hit)) : null;
      if (row && row.type && type && String(row.type) !== type) row = null;
      values = aimTypicalValues();
      inf = aimHpDevice(row);
      if (inf && inf.device) values.slots[1] = inf.device.id;
      else if (inf && inf.none) values.slots[1] = '';
      return {values: values, how: 'estimate', words: ['An estimate: another player’s equipment is not recorded (the server does not send it), so the most common build stands in for it.',
        typical, aimHpWords(inf), nocrew]};
    }
    return {values: aimTypicalValues(), how: 'default', words: [
      'No build of this vehicle is known here - it is not your vehicle from the garage or from a battle: the most common build stands in for it.', typical]};
  }
  // "custom" in any case: a preset of that name would read as the entry itself.
  function aimReserved(name) { return String(name).toLowerCase() === AIM_CUSTOM.toLowerCase(); }
  // `base` and the first number `taken` says is free: "Build 1", "Build 2" ...
  function aimFreeName(base, taken) {
    for (var n = 1; ; n++) if (!taken(base + ' ' + n)) return base + ' ' + n;
  }
  // A name the user typed and a preset read back from storage are both data, never markup: they only
  // ever become the text of a list row or of a field, and both are length-capped.
  function aimName(raw) { return String(raw === undefined || raw === null ? '' : raw).trim().slice(0, AIM_NAME_LIMIT); }
  // What came back from localStorage is checked field by field: an unknown key is dropped, an item the
  // catalogue does not know falls away, and a name that collides with a built-in preset is refused, so
  // a corrupted or hand-edited store can never put the page in a state it cannot show.
  function adoptAimStore(box) {
    if (!box || typeof box !== 'object') return;
    aimStore = {presets: {}, chosen: {}, custom: {}, pairs: {}, modes: {}, on: {}};
    if (Number(box.v) !== 3) return;
    if (box.on && typeof box.on === 'object') Object.keys(box.on).forEach(function (type) {
      if (box.on[type] === 1 || box.on[type] === 0) aimStore.on[String(type).slice(0, 64)] = box.on[type];
    });
    // `modes` (23.09): the vehicles whose characteristics panel shows the second mode, off ✸ - 1 or nothing.
    if (box.modes && typeof box.modes === 'object') Object.keys(box.modes).forEach(function (type) {
      if (box.modes[type] === 1) aimStore.modes[String(type).slice(0, 64)] = 1;
    });   // 0.7.15 presets held kinds and variants, not client entries
    if (box.pairs && typeof box.pairs === 'object') Object.keys(box.pairs).forEach(function (type) {
      var key = String(box.pairs[type] || '').slice(0, 160);
      if (/^[^|]+\|[^|]+$/.test(key)) aimStore.pairs[String(type).slice(0, 64)] = key;
    });
    // A store written before Custom existed has no `custom` key, and in it a preset named "Custom" was the
    // user's own: it keeps its build under a free name, and the vehicles that had it chosen follow it there.
    var legacy = !Object.prototype.hasOwnProperty.call(box, 'custom');
    var presets = {}, chosen = {}, moved = {}, count = 0;
    function taken(name) { return !!presets[name] || Object.prototype.hasOwnProperty.call(box.presets, name); }
    // A preset of the user's that bears the name of a base entry added since (BACKLOG 102: Stock, Current) was his own and
    // keeps its build under a free name, the vehicles that had it chosen following it - as one named Custom did.
    var baseNames = {}, renamed = {};
    AIM_BUILT_IN.forEach(function (p) { if (p.base) baseNames[p.name] = true; });
    if (box.presets && typeof box.presets === 'object') Object.keys(box.presets).forEach(function (key) {
      var name = aimName(key), row = box.presets[key];
      if (!name || (aimBuiltIn(name) && !baseNames[name]) || !row || typeof row !== 'object' || count >= AIM_PRESET_LIMIT) return;
      if (aimReserved(name) || baseNames[name]) {
        var free = aimFreeName('My ' + name, taken);
        if (baseNames[name]) renamed[name] = free; else moved[name] = free;
        name = free;
      }
      presets[name] = aimStoredPreset(row); count++;
    });
    if (box.chosen && typeof box.chosen === 'object') Object.keys(box.chosen).forEach(function (type) {
      var name = aimName(box.chosen[type]);
      if (legacy && moved[name]) name = moved[name];
      if (renamed[name]) name = renamed[name];
      else if (AIM_RENAMED[name]) name = AIM_RENAMED[name];
      if (name && (name === AIM_CUSTOM || aimBuiltIn(name) || presets[name])) chosen[String(type).slice(0, 64)] = name;
    });
    aimStore.presets = presets; aimStore.chosen = chosen;
    // A store from before the on/off switch (no `on` key, BACKLOG 162): every type the user had set up - an entry chosen
    // that is not the bare Stock - keeps its build in force; a type he put on Stock stays off (0), its recorded build too.
    if (!Object.prototype.hasOwnProperty.call(box, 'on')) Object.keys(chosen).forEach(function (type) {
      aimStore.on[type] = chosen[type] !== AIM_STOCK ? 1 : 0;
    });
    // Custom is a build per vehicle type. A store that holds ONE build under the key - the first shape of it,
    // recognised by its own `slots` array - gives that build to every vehicle whose chosen entry is Custom.
    if (box.custom && typeof box.custom === 'object') {
      if (Array.isArray(box.custom.slots)) {
        var one = aimStoredPreset(box.custom);
        Object.keys(chosen).forEach(function (type) { if (chosen[type] === AIM_CUSTOM) aimStore.custom[type] = one; });
      } else Object.keys(box.custom).forEach(function (key) {
        var type = String(key).slice(0, 64), row = box.custom[key];
        if (type && row && typeof row === 'object') aimStore.custom[type] = aimStoredPreset(row);
      });
    }
  }
  // A stored preset, checked field by field and kept in the shape it was SAVED in (S3, 22.09). The load used
  // to run it through aimPresetValues(aimValues(row)), which decides "the whole crew or only some" against
  // the crew ON SCREEN at that moment - at start-up the assumed five. A map saved for five members of a
  // six-man crew covered those five completely, came back as skills.brotherhood, and the next persist wrote
  // that over the preset: Brothers in Arms for all six on the very vehicle it was saved for. Nothing here
  // depends on the vehicle on screen now: device ids are checked against the catalogue, not against what
  // this shooter may mount - that, and the crew, are aimValues' business when the preset is APPLIED.
  function aimStoredPreset(row) {
    function flag(v) { return v === true || v === '1'; }
    var out = {slots: ['', '', ''], directive: '', consumables: aimConsList(row, false), skills: {}};
    AIM_SLOTS.forEach(function (i) {
      var id = row.slots && row.slots[i] ? String(row.slots[i]) : '';
      if (DEVICE_BY_ID[id]) out.slots[i] = id;
    });
    if (DIRECTIVE_BY_ID[String(row.directive || '')]) out.directive = String(row.directive);
    var skills = row.skills && typeof row.skills === 'object' ? row.skills : {};
    AIM_SKILLS.forEach(function (s) {
      if (s.role !== 'each' && flag(skills[s.id])) out.skills[s.id] = true;
    });
    if (flag(skills.brotherhood)) out.skills.brotherhood = true;
    else if (row.bia && typeof row.bia === 'object') {
      var bia = {}, some = false;
      Object.keys(row.bia).sort().forEach(function (k) {
        if (AIM_MEMBER_KEY.test(k) && flag(row.bia[k])) { bia[k] = true; some = true; }
      });
      if (some) out.bia = bia;
    }
    if (flag(skills.camouflage)) out.skills.camouflage = true;
    else if (row.camo && typeof row.camo === 'object') {
      var camo = {}, hid = false;
      Object.keys(row.camo).sort().forEach(function (k) {
        if (AIM_MEMBER_KEY.test(k) && flag(row.camo[k])) { camo[k] = true; hid = true; }
      });
      if (hid) out.camo = camo;
    }
    if (flag(row.paint)) out.paint = true;
    // The field modifications as saved, checked against the catalogue only - which of them a vehicle's tree
    // offers is aimValues' business when the preset is applied (23.09).
    var field = aimFieldList(row.field, false);
    if (field.length) out.field = field;
    return out;
  }
  // `pairs` (23.09): the turret and gun the characteristics panel was last set to, per vehicle type, as
  // "turretName|gunName" - written only once there is one, so a store without it keeps its old shape.
  function aimStored() {
    // `on` always written (BACKLOG 162): its absence is what tells a store from before the switch (adoptAimStore).
    var out = {v: 3, presets: aimStore.presets, chosen: aimStore.chosen, custom: aimStore.custom, on: aimStore.on};
    if (Object.keys(aimStore.pairs).length) out.pairs = aimStore.pairs;
    if (Object.keys(aimStore.modes).length) out.modes = aimStore.modes;
    return out;
  }
  // --- Reading the configuration ----------------------------------------------------------------
  // Which slot holds a device that occupies `tag`, or -1. Two devices conflict when their `blocks`
  // lists intersect - the client's own <incompatibleTags><installed> rule, and the reason a Vertical
  // Stabilizer may sit beside a Fire-Control System even though that system also stabilises.
  function aimSlotWith(tag) {
    for (var i = 0; i < AIM_SLOTS.length; i++) {
      var dev = DEVICE_BY_ID[shooterConfig.slots[i]];
      if (!dev) continue;
      for (var b = 0; b < dev.blocks.length; b++) if (dev.blocks[b] === tag) return i;
    }
    return -1;
  }
  function aimConflict(dev, index) {
    if (!dev) return -1;
    for (var b = 0; b < dev.blocks.length; b++) {
      var at = aimSlotWith(dev.blocks[b]);
      if (at >= 0 && at !== index) return at;
    }
    return -1;
  }
  // The tag set a directive's deviceFilter is matched against, PER DEVICE: the archetypes that one
  // piece occupies, plus the grade word the client uses for it (report section 7). Per device and not
  // over the whole build, because battle_boosters.xml asks whether ONE fitted device carries the
  // required tags - over the build, an upgraded Bounty rammer would make the Polished Lens believe the
  // sights were upgraded Bounty as well.
  // The page's Bounty tile IS the client's upgraded piece (one grade, user 21.09), so it carries the
  // trophyUpgraded tag - the one the directives actually ask for.
  var AIM_TIER_TAG = {improved: 'deluxe', bounty: 'trophyUpgraded'};
  function aimDeviceTags(dev) {
    var tags = {};
    dev.blocks.forEach(function (tag) { tags[tag] = true; });
    if (AIM_TIER_TAG[dev.tier]) tags[AIM_TIER_TAG[dev.tier]] = true;
    return tags;
  }
  function aimLevelFits(level, tags) {
    var j;
    for (j = 0; j < (level.needs || []).length; j++) if (!tags[level.needs[j]]) return false;
    for (j = 0; j < (level['not'] || []).length; j++) if (tags[level['not'][j]]) return false;
    return true;
  }
  // An equipment directive picks the first level a fitted device satisfies - the client's own order in
  // battle_boosters.xml. A directive whose device is not fitted has no level at all: it is still
  // offered, and shown inactive.
  function aimDirectiveLevel(dir, cfg) {
    if (!dir || !dir.levels) return null;
    cfg = cfg || shooterConfig;
    for (var i = 0; i < dir.levels.length; i++) {
      for (var s = 0; s < AIM_SLOTS.length; s++) {
        var dev = DEVICE_BY_ID[cfg.slots[s]];
        if (dev && aimLevelFits(dir.levels[i], aimDeviceTags(dev))) return dir.levels[i];
      }
    }
    return null;
  }
  // A crew directive multiplies the boosted skill's TRAINED LEVEL, which doubles that skill's
  // deviation from 1: Snap Shot's x0.925 at skillMult 2 becomes x0.85. It reaches the maths only
  // through a skill that is switched on - what the client grants a crew member who never learned the
  // skill is not in the data (report section 7), so the page does not invent a level for it.
  function aimSkillMult(id, cfg) {
    if (aimForbidden('devices') || aimForbidden('crew')) return 1;   // no directive, or no skill, is in force (S3)
    cfg = cfg || shooterConfig;
    var dir = DIRECTIVE_BY_ID[cfg.directive];
    return dir && dir.skill === id && dir.skillMult > 1 && cfg.skills[id] ? Number(dir.skillMult) : 1;
  }
  function aimBoost(eff, mult) {
    var op = eff[0], v = Number(eff[1]);
    if (mult > 1) v = op === 'add' ? v * mult : 1 - (1 - v) * mult;
    return [op, v];
  }
  // Every multiplier and every added crew level of the configuration, gathered in one pass: the
  // devices in their slots, the crew skills and perks that are on, the directive and the consumables.
  // A kind the vehicle's own lock makes 'forbidden' (S3, aimPolicyFor) is left out here and nowhere else:
  // the configuration itself - and the user's preset - keeps it, so the same build comes back whole on
  // the next vehicle that may fit it.
  // `mul`/`add` are what the emulator has always read: every factor of an input multiplied, every addition
  // summed. The SAME pass also keeps them apart the way the garage orders them (23.09, spec 3.3 point 2), for
  // the characteristics panel: `dev`/`devAdd` the devices, the directive and the consumables, `perk`/`perkAdd`
  // the crew's skills and perks, a perk's deviations from 1 SUMMED (params __calcParamWithSkillFactorAmp) - the
  // garage rounds after the devices and applies the perks last. `devices` are the fitted pieces in force and
  // `weight` their mass in kg, which the garage adds to the vehicle's. `cfg` is shooterConfig unless said.
  function aimEffects(cfg) {
    cfg = cfg || shooterConfig;
    var mul = {}, add = {}, dev = {}, devAdd = {}, perk = {}, perkAdd = {}, fitted = [], weight = 0;
    function apply(input, eff, skill) {
      if (!eff) return;
      var v = Number(eff[1]);
      if (!isFinite(v)) return;
      if (eff[0] === 'add') {
        add[input] = (add[input] || 0) + v;
        if (skill) perkAdd[input] = (perkAdd[input] || 0) + v; else devAdd[input] = (devAdd[input] || 0) + v;
      } else {
        mul[input] = (mul[input] === undefined ? 1 : mul[input]) * v;
        if (skill) perk[input] = (perk[input] || 0) + (v - 1); else dev[input] = (dev[input] === undefined ? 1 : dev[input]) * v;
      }
    }
    var devices = !aimForbidden('devices');
    // THE FIELD MODIFICATION FIRST (23.09), one aggregate per input by the client's own law (aimFieldEffects) and
    // then the devices multiplying it, in the order vehicles __updateAttributes runs them (2685, 2688). It lives in
    // miscAttrs as the devices do, so it goes where they go - `mul` for the emulator, `dev` for the characteristics
    // panel - and both read this one pass: the ring and the panel never count it twice or differently.
    if (aimFieldOn(cfg)) {
      var fieldFx = aimFieldEffects(cfg);
      Object.keys(fieldFx).forEach(function (input) { apply(input, fieldFx[input], false); });
    }
    if (devices) AIM_SLOTS.forEach(function (i) {
      var piece = DEVICE_BY_ID[cfg.slots[i]];
      if (!piece) return;
      fitted.push(piece); weight += Number(piece.weight) || 0;
      Object.keys(piece.eff).forEach(function (input) {
        apply(input, [piece.eff[input][0], aimEffValue(piece.eff[input])], false);
      });
    });
    if (!aimForbidden('crew')) AIM_SKILLS.forEach(function (s) {
      if (!cfg.skills[s.id]) return;
      var mult = aimSkillMult(s.id, cfg);
      Object.keys(s.eff).forEach(function (input) { apply(input, aimBoost(s.eff[input], mult), true); });
    });
    var level = devices ? aimDirectiveLevel(DIRECTIVE_BY_ID[cfg.directive], cfg) : null;
    if (level && level.eff) Object.keys(level.eff).forEach(function (input) { apply(input, level.eff[input], false); });
    if (!aimForbidden('consumables')) AIM_CONSUMABLES.forEach(function (c) {
      if (!c.eff || cfg.consumables.indexOf(c.id) < 0) return;
      Object.keys(c.eff).forEach(function (input) { apply(input, c.eff[input], false); });
    });
    return {mul: mul, add: add, dev: dev, devAdd: devAdd, perk: perk, perkAdd: perkAdd, devices: fitted, weight: weight,
            paint: !!cfg.paint};
  }
  function aimMul(e, input) { return e.mul[input] === undefined ? 1 : e.mul[input]; }
  function aimAdd(e, input) { return e.add[input] === undefined ? 0 : e.add[input]; }
  // The multipliers of the shooter's configuration, each named after the client attribute it
  // multiplies. The gunner and the loader each have their own crew factor: the law is the same, but a
  // role the commander holds himself gets no commander's tenth (crewFactors above).
  // ONE COMPUTATION PER CHANGE (23.09, spec 3.3 point 1). The effects, the crew and these modifiers are taken
  // once per revision of the configuration - aimRev goes up in aimConfigChanged() and syncShooterMods(), the
  // only two doors a change comes through - and per shooter block, and the frame loop, the gun panel and the
  // characteristics panel all read that one result. The stock of the garage (no equipment, the plain trained
  // crew) is the same functions on aimValues(null), taken once per shooter (shooterRev).
  var aimRev = 0, shooterRev = 0, fxMemo = {build: null, stock: null};
  function shooterEffects(stock) {
    var a = aimBlockData(), slot = stock ? 'stock' : 'build', m = fxMemo[slot];
    var rev = stock ? shooterRev : aimRev;
    if (m && m.a === a && m.rev === rev) return m.value;
    var cfg = stock ? aimValues(null) : aimInForce(), e = aimEffects(cfg);   // Config off: the stock (BACKLOG 162)
    var crew = aimCrewFactors(aimAdd(e, 'crewLevel'), cfg);
    fxMemo[slot] = {a: a, rev: rev, value: {e: e, crew: crew, mods: aimModsOf(e, crew)}};
    return fxMemo[slot].value;
  }
  // A copy, because a caller may scale it for the moment (aimHeated multiplies the band of an Ares gun in).
  function aimModifiers() {
    var m = shooterEffects(false).mods, out = {};
    Object.keys(m).forEach(function (k) { out[k] = m[k]; });
    return out;
  }
  function aimModsOf(e, crew) {
    var g = crew.gunner, l = crew.loader;
    return {mult: aimMul(e, 'multFactor') / g,             // multShotDispersionFactor and the gunner
            additive: aimMul(e, 'additiveFactor'),         // additiveShotDispersionFactor: the stabiliser
            movement: aimMul(e, 'movementFactor'),         // chassis/shotDispersionFactors/movement
            rotation: aimMul(e, 'rotationFactor'),         // chassis/shotDispersionFactors/rotation
            turret: aimMul(e, 'turretRotationFactor'),     // gun/shotDispersionFactors/turretRotation
            aimingTime: aimMul(e, 'aimingTimeFactor') / g, // gunAimingTimeFactor and the gunner
            reload: aimMul(e, 'reloadTimeFactor') / l,     // gunReloadTimeFactor and the loader
            turretSpeed: aimMul(e, 'turretRotationSpeed') * g,  // miscAttrs/turretRotationSpeed
            gunSpeed: g,                                   // gun/rotationSpeed, the elevation: the gunner alone (no device)
            hullSpeed: aimMul(e, 'hullRotationSpeed'),     // Clutch Braking and the hull part of the rotation mechanism
            magazineReload: aimMul(e, 'magazineReload'),   // Mag Mastery: the whole magazine (ballistics.js reloadSeconds)
            // miscAttrs gunShotDispersionFactorsAfterShot, a field modification (23.09): its own key, not the tier-XI
            // `afterShot` (xiApply) - the client reads it for the plain after-shot term only (ballistics.js aimFactor).
            afterShotField: aimMul(e, 'afterShotFactor'),
            // forwardMaxSpeedKMHTerm / backwardMaxSpeedKMHTerm are km/h; the record holds m/s. A
            // turbocharger raises the cap the WASD model accelerates to, so the circle gets BIGGER.
            speedForwardAdd: aimAdd(e, 'speedForward') * KMH_TO_MS,
            speedBackwardAdd: aimAdd(e, 'speedBackward') * KMH_TO_MS};
            // enginePower has no home in the circle's model: the movement term reads the speed cap, not the
            // power that gets there. The characteristics panel reads it (web/ttx.js).
            // The driving ramps are constants in ballistics.js now (user, 20.09: no seconds in the UI).
  }
  // One place every change of the configuration goes through, wherever it came from - an edit, a preset
  // chosen, the start: the popover is repainted and the circle is recomputed.
  function aimConfigChanged() {
    // Both sides read one store per vehicle type (BACKLOG 162): the side not edited takes its entry from it again, so a
    // vehicle in both panels, or a preset renamed or deleted, never leaves the other side on a stale build.
    aimWith(aimSide === AIM_TARGET ? AIM_SHOOTER : AIM_TARGET, aimEntryLoad);
    aimRev++;
    paintAimConfig(true);   // a click inside the open popover: its tiles depend on one another, all are redrawn
    // A different build is a different vehicle, not a moment in the life of this one: the running
    // exponential is dropped and the circle is rebuilt for the new modifiers, so the answer to "what
    // would a stabiliser do here" is on screen at once instead of waiting for the next frame.
    // Its figure goes with it: the 120 ms pace of the coarse estimate is for a ring that moves, not for a
    // new one, so it is taken at once, and the loop is woken to take the fine one when the ring rests -
    // a second click inside 120 ms used to leave the figure of the ring before it on the panel.
    // The emulator and the shooter's panel are the shooter's whichever side was edited.
    aimWith(AIM_SHOOTER, function () {
      aimNow = null; aimEstReset();
      updateAim(); startAimLoop(); scheduleLayout();
      ttxPaint();   // the characteristics panel shows the new build (an event, never a frame)
      hpFollow();   // and the HP bar, when the vehicle on screen is the shooter himself (BACKLOG 100)
    });
    ttxPaintTarget();   // the target's panel: its own Config (BACKLOG 162)
  }
  // A hand edit - any tile, chip or slot: it lands in Custom, which becomes the entry in force for this
  // shooter and is kept at once. The preset it started from is left as it was. An edit switches Config on: what is
  // set is what the user wants to see.
  function aimEdited() {
    aimStore.custom[shooterType] = aimPresetValues(shooterConfig);
    shooterPreset = AIM_CUSTOM;
    if (shooterType) { aimStore.chosen[shooterType] = AIM_CUSTOM; aimStore.on[shooterType] = 1; }
    persistSettings();
    aimConfigChanged();
  }
  // An entry of the preset list put in force. Custom is only read here, never written: going to another
  // preset and back gives the hand build back. Choosing one switches Config on, as an edit does.
  function aimChoose(name) {
    var values = aimPreset(name);
    if (!values) return;
    shooterConfig = values; shooterPreset = name;
    if (shooterType) { aimStore.chosen[shooterType] = name; aimStore.on[shooterType] = 1; }
    persistSettings();
    aimConfigChanged();
  }
  // --- Config of either vehicle (BACKLOG 162, the user 10.12 / 21.12) -------------------------------------------------
  // Config belongs to a VEHICLE (its type), not to a seat: the shooter's panel and the target's (the Collision model's
  // vehicle) each have one, the same code and the same popover. Everything of Config reads the variables of the side in
  // force - shooterType, shooterFit, shooterPolicy, aimCurrent, shooterConfig, shooterPreset (their old names: the
  // shooter's is the resting state, as ttxWith does for the panel) - and aimWith swaps the target's in for the time of
  // one synchronous call. The store behind both is one: aimStore.chosen / custom / on / pairs per type, so a vehicle
  // shows the same Config, the same gun and the same figures whichever side it stands on.
  // ON / OFF: aimStore.on[type]. Off - the stock loadout (no equipment, directive, consumables, crew skills, paint or
  // field modification); on - the entry set up. The modules are never Config's: the gun and turret picked for the type,
  // else the record's (top where it names none), on both sides. A type never set up is on with its recorded build where
  // the game recorded one (aimHasRecord), else off.
  function aimSideNew() { return {type: '', fit: null, policy: AIM_OPEN_POLICY, current: {values: null, how: 'default', words: []}, config: aimValues(null), preset: AIM_STOCK, block: null, vehicle: null}; }
  var AIM_SHOOTER = aimSideNew(), AIM_TARGET = aimSideNew(), aimSide = AIM_SHOOTER;
  // The side the one Config popover shows and edits: the one whose Config button opened it.
  var aimHost = AIM_SHOOTER;
  function aimSave(o) { o.type = shooterType; o.fit = shooterFit; o.policy = shooterPolicy; o.current = aimCurrent; o.config = shooterConfig; o.preset = shooterPreset; }
  function aimLoad(o) { shooterType = o.type; shooterFit = o.fit; shooterPolicy = o.policy; aimCurrent = o.current; shooterConfig = o.config; shooterPreset = o.preset; }
  function aimWith(side, fn) {
    if (side === aimSide) return fn();
    var was = aimSide;
    aimSave(was); aimLoad(side); aimSide = side;
    try { return fn(); } finally { aimSave(side); aimLoad(was); aimSide = was; }
  }
  // aimStore.on[type]: 1 - on, 0 - off, both the user's (the switch, an edit, a preset); no value - never set up, and then
  // on only where the game recorded this vehicle's real build (the coordinator's decision 21.12: the product shows what
  // was recorded) - the player's own vehicle, from the garage or a battle (aimCurrentFor 'hangar'/'battle'), whose Current
  // entry is that build; anything else - another player's vehicle, a type never in his garage - opens off, on the stock,
  // never on the common build, which would be an invention.
  // 21.12 after 1.66: named apart from `var aimRecorded` (the recorded circle's figure, below) - one name for both broke the page
  function aimHasRecord() { return !!(aimCurrent && aimCurrent.values && (aimCurrent.how === 'hangar' || aimCurrent.how === 'battle')); }
  function aimConfigOn() {
    if (!shooterType) return false;
    var v = aimStore.on[shooterType];
    if (v === 1 || v === 0) return v === 1;
    return aimHasRecord();
  }
  // On by default: the recorded build in force with nothing of the user's said about it.
  function aimOnByRecord() { return !!shooterType && aimStore.on[shooterType] === undefined && aimHasRecord(); }
  // The configuration IN FORCE: the entry when Config is on, the bare vehicle when it is off.
  function aimInForce() { return aimConfigOn() ? shooterConfig : aimValues(null); }
  // The entry this side's vehicle was last given (aimStore.chosen), else Current (AIM_DEFAULT) - or when its preset has
  // been deleted since. Read again on every new vehicle and after every change on the other side.
  function aimEntryLoad() {
    var name = shooterType && aimStore.chosen[shooterType] ? aimStore.chosen[shooterType] : '';
    var values = name ? aimPreset(name) : null;
    if (!values) { name = AIM_DEFAULT; values = aimPreset(name); }
    shooterConfig = values; shooterPreset = name;
  }
  // The switch beside a Config button: on / off for that side's vehicle.
  function aimToggleOn(side) {
    aimWith(side, function () {
      if (!shooterType) return;
      aimStore.on[shooterType] = aimConfigOn() ? 0 : 1;   // an explicit off is kept (0), so a recorded build does not turn it on again
      persistSettings();
      aimConfigChanged();
    });
  }
  // THE TARGET'S DOOR (ttxTargetSync, with its panel): the vehicle of the Collision model on screen and the hit it stands
  // in. Its fitment, rules and Current are read as the shooter's are (syncShooterMods), from the vehicle's own record and
  // the seat it held in the battle - another player's equipment is not recorded, and Current says so in its words.
  function aimTargetSync(hit, v) {
    var type = v && v.type ? String(v.type) : '', was = AIM_TARGET.type;
    var id = hit && !hit.vehicle ? (hit.targetId !== undefined && hit.targetId !== null ? hit.targetId : hit.modelVehicleId) : undefined;
    var seat = v ? {vehicle: !!(hit && hit.vehicle), synthetic: !!(hit && hit.synthetic), attacker: v, attackerId: id,
                    gameTime: hit && hit.gameTime, damageEvent: hit && hit.damageEvent} : null;
    if (AIM_TARGET.vehicle !== v) AIM_TARGET.block = v && v.aim && v.aim.dispersion > 0 ? v.aim : null;
    AIM_TARGET.vehicle = v;
    aimWith(AIM_TARGET, function () {
      shooterType = type;
      shooterFit = aimFitment(v);
      shooterPolicy = aimPolicyFor(seat);
      aimCurrent = aimCurrentFor(seat);
      aimEntryLoad();
    });
    aimRev++;
    if (aimHost === AIM_TARGET && type !== was) { aimDropLayer(); paintAimConfig(true); }
    else paintAimConfig();
  }
  // The collapsed button says "Config" and nothing else (user, 20.09): no preset name, no "custom" or
  // "stock" - what is fitted is in the tiles one click away, and in the button's own tooltip.
  // What is fitted, one item a section of the menu ('• Equipment: …'), for the Config button's and the characteristics' tooltips;
  // [] when nothing is.
  function aimSummaryLines() {
    // What is IN FORCE: a kind the vehicle's lock forbids (S3) is not listed, although the configuration
    // still holds it for the next vehicle.
    var out = [];
    function item(key, names) { if (names.length) out.push('• ' + key + ': ' + names.join(', ')); }
    if (!aimForbidden('devices')) {
      item('Equipment', AIM_SLOTS.map(function (i) { var dev = DEVICE_BY_ID[shooterConfig.slots[i]]; return dev ? dev.name : ''; }).filter(Boolean));
      var dir = DIRECTIVE_BY_ID[shooterConfig.directive];
      item('Directive', dir ? [dir.name + (aimDirectiveActive(dir) ? '' : ' (inactive)')] : []);
    }
    item('Field modification', aimFieldOn(shooterConfig) ? shooterConfig.field.map(function (id) { return FIELD_MODS[id].name; }) : []);
    var cons = [];
    if (!aimForbidden('consumables')) shooterConfig.consumables.forEach(function (id) {
      if (CONSUMABLE_BY_ID[id]) cons.push(CONSUMABLE_BY_ID[id].name);
    });
    item('Consumables', cons);
    item('Paint', shooterConfig.paint && AIM_PAINT ? [AIM_PAINT.name] : []);
    if (!aimForbidden('crew')) {
      var keys = aimCrewKeys(aimCrew()), have = keys.filter(function (k) { return !!shooterConfig.bia[k]; }).length, crew = [];
      if (have) crew.push('Brothers in Arms' + (have < keys.length ? ' (' + have + ' of ' + keys.length + ')' : ''));
      var hid = keys.filter(function (k) { return !!(shooterConfig.camo && shooterConfig.camo[k]); }).length;
      if (hid && AIM_CAMO) crew.push(AIM_CAMO.name + (hid < keys.length ? ' (' + hid + ' of ' + keys.length + ')' : ''));
      AIM_SKILLS.forEach(function (s) { if (shooterConfig.skills[s.id]) crew.push(s.name); });
      item('Crew', crew);
    }
    return out;
  }
  function aimDirectiveActive(dir) {
    if (!dir) return false;
    return dir.skill ? aimSkillMult(dir.skill) > 1 : !!aimDirectiveLevel(dir);
  }
  // A new shooter on screen gets the entry he was last given, remembered across launches per vehicle type
  // (aimStore.chosen), and the common build (AIM_DEFAULT) when he has none - or when his preset has been deleted since.
  // The entry is applied again every time, and Custom is this vehicle's own hand build: what was made by hand
  // on another shooter stays his, and comes back with him.
  function syncShooterMods(hit) {
    var a = hit && hit.attacker || null, type = a && a.type ? String(a.type) : '';
    shooterType = type;
    aimRev++; shooterRev++;
    // What he may mount is read before anything is normalised: aimValues drops a device this vehicle
    // cannot take, and it has to know which vehicle that is. So is what the battle and the vehicle's own
    // locks allow (S3): it decides which kinds of the configuration are applied at all. The fitment is the
    // vehicle type's (its tags and tier), not the gun's: another gun changes nothing in it.
    shooterFit = aimFitment(a);
    shooterPolicy = aimPolicyFor(hit);
    aimCurrent = aimCurrentFor(hit);   // Current is this shooter's (BACKLOG 102): his real build, or what stands in for it
    aimEntryLoad();   // in force only while his Config is on (aimInForce, BACKLOG 162)
    ttxSync(hit);   // the characteristics panel follows the shooter (read once per type, painted here)
    // A different gun - another shooter, another recorded gun of the same type, a pair picked for this type (24.09,
    // emuSync) - starts the run over: the running exponential, the shot fired and the reload belong to the gun that
    // has just left the screen. After ttxSync, whose file says which gun a pick is.
    emuSync();
    paintAimMechanics();
    paintAimConfig();
  }
  // --- The Configuration popover ----------------------------------------------------------------
  // The one editor of the configuration, on the page's own popover mechanism: a <details> with a
  // .toolbar-popover, closed by the document click handler like every other one. It hangs under the
  // Shooter tile, so it opens upward. The preset row, then four sections in the garage's own order:
  // Equipment, Directive, Consumables, Crew.
  // SUB-PANELS ARE A LAYER OF THEIR OWN (user, 22.09): the equipment picker, the directive picker and the
  // preset list open OVER the popover, on a light scrim, and the element they belong to - the slot row, the
  // preset control - is lifted above the scrim and lit (its aria-expanded, in the stylesheet). No heading:
  // the lit element says what the panel is for. aimLayer is which one is open: 'slot0'..'slot2',
  // 'directive', 'field' (the levels of the field modification), 'cons0'..'cons2' (a consumable slot), 'presets' or ''.
  var aimConfigControls = {}, aimLayer = '';
  // The icons ship with the page in web/icons (user, 20.09: interface art belongs to the page, a fresh
  // install must look right before the first game start). A missing file still falls back to a short
  // text label instead of a broken image.
  //
  // `badge` is the grade mark the client lays over the icon's corner. All grades of one device share
  // ONE picture in the client - checked over all 47 gunnery entries, 21.09: not one has art of its own
  // - so the badge is the only thing that tells a Bounty rammer from a standard one, and the page
  // copies that rather than captioning the tile. A badge whose file is not there yet simply goes: the
  // grade is still on the tile as the frame colour, and a word in its place is exactly what the tiles
  // are not allowed to carry (user, 21.09). `label` is the last resort for a missing DEVICE icon,
  // which would otherwise leave a blank square nobody can identify; every icon the page names ships
  // with it, so it is a broken-art net and not a caption.
  // 28.11 (NOTEBOOK R23c): the one owner is web/hit-rows.js icon (shared with the Replays shot view's shell tiles)
  function aimIcon(name, label, badge) { return Rows.icon(name, label, badge); }
  // The badge of a device's grade. The experimental tier has three of them, one per level, and the
  // level is the trailing digit of the client's own entry id (modernizedAimDrivesAimingStabilizer2 is
  // T2); the catalogue carries the stem and the flag that says to complete it.
  function aimDeviceBadge(dev) {
    var tier = TIER_BY_ID[dev.tier] || {};
    if (!tier.badge) return '';
    if (!tier.badgeLevel) return tier.badge;
    var level = /(\d)$/.exec(dev.id);
    return level ? tier.badge + level[1] : '';
  }
  function aimShort(name) {
    var word = String(name || '').split(' ')[0];
    return word.length > 6 ? word.slice(0, 6) : word;
  }
  // The tooltip of a device: the garage name, what the family does, the grade, every factor with the input it moves
  // and the weight. The tile itself says none of this; the hover does.
  function aimDeviceTitle(dev) {
    var tier = TIER_BY_ID[dev.tier] || {}, fam = FAMILY_BY_ID[dev.family] || {};
    var effs = Object.keys(dev.eff).map(function (input) { var eff = dev.eff[input]; return '• ' + aimEffText(eff[0], aimEffValue(eff), input, !!fam.what); });
    // Every device of the client is offered since 23.09: one whose effect the page does not model still weighs
    // something, and the characteristics panel counts that mass.
    // The experimental families' "what" is a noun phrase ("a laying drive and a stabiliser in one slot"), the others'
    // a verb phrase ("shortens the reload").
    var what = fam.what ? (/ in one slot$/.test(fam.what) ? 'Combines ' : 'It ') + fam.what + '.' : null;
    return tipJoin([dev.name, what, '• Grade: ' + (tier.name || dev.tier)].concat(effs, [
      effs.length ? null : 'Its effect is not shown here; its weight counts.',
      Number(dev.weight) > 0 ? '• Weight: ' + aimNum(dev.weight) + ' kg, added to the vehicle on the characteristics panel' : null]));
  }
  // A tile of a kind the vehicle's own lock forbids (S3): shown empty, not pressable, and its tooltip says
  // why under the tile's heading `what`. aria-disabled rather than `disabled`, so the tooltip still shows on hover.
  function aimLockTile(tile, kind, what) {
    tile.setAttribute('aria-disabled', 'true');
    tile.setAttribute('aria-pressed', 'false');
    tile.setAttribute('data-tier', 'none');
    tile.title = tipJoin([what, aimPolicyLine(kind)]);
    tile.onclick = function (e) { e.stopPropagation(); };
    return tile;
  }
  function aimSlotTile(index) {
    var dev = DEVICE_BY_ID[shooterConfig.slots[index]], key = 'slot' + index;
    var tile = node('button', undefined, 'aim-tile aim-slot');
    tile.type = 'button';
    if (aimForbidden('devices')) {
      tile.setAttribute('aria-label', 'Slot ' + (index + 1) + ': not offered for this vehicle');
      tile.appendChild(aimIcon('empty_slot', '—'));
      return aimLockTile(tile, 'devices', 'Slot ' + (index + 1));
    }
    tile.setAttribute('data-tier', dev ? dev.tier : 'none');
    tile.setAttribute('aria-expanded', String(aimLayer === key));
    var what = 'Slot ' + (index + 1) + '. ';
    tile.title = dev ? tipJoin([aimDeviceTitle(dev), '', '• Click: change it or take it out of slot ' + (index + 1)])
                     : tipJoin(['Empty slot', '• Click: fit a piece of equipment in slot ' + (index + 1)]);
    tile.setAttribute('aria-label', what + (dev ? dev.name : 'Empty'));
    tile.appendChild(dev ? aimIcon(dev.icon, aimShort((FAMILY_BY_ID[dev.family] || {}).name || dev.name),
                                   aimDeviceBadge(dev))
                         : aimIcon('empty_slot', '—'));
    tile.onclick = function (e) { e.stopPropagation(); aimOpenLayer(key); };
    return tile;
  }
  // A click on the element a sub-panel belongs to: its panel opens, or closes when it is the one open. A
  // click on another slot of the lifted row moves the panel - and the light - to that slot.
  // The kind of the configuration a sub-panel sets (aimForbidden): the consumable slots theirs, the preset list none.
  function aimLayerKind(key) { return key === 'presets' || !key ? '' : /^cons/.test(key) ? 'consumables' : 'devices'; }
  function aimOpenLayer(key) {
    if (aimForbidden(aimLayerKind(key))) key = '';   // nothing to pick for a vehicle whose devices the game fixes (S3)
    var next = aimLayer === key ? '' : key;
    aimDropLayer(!next); aimLayer = next;
    paintAimConfig(true);
  }
  // A tile of the picker: the client's own icon with the client's own grade badge over the corner, and
  // not one word (user, 21.09). `art` is {icon, label, badge}: the label is the tile's accessible name,
  // because a button made of a decorative picture has none otherwise, and everything that used to be
  // printed on the tile is in `title`.
  function aimPickTile(art, title, pressed, disabled, tier) {
    var tile = node('button', undefined, 'aim-pick');
    tile.type = 'button';
    tile.setAttribute('data-tier', tier || 'none');
    tile.setAttribute('aria-pressed', String(!!pressed));
    tile.setAttribute('aria-label', art.label);
    tile.disabled = !!disabled;
    tile.title = title;
    tile.appendChild(aimIcon(art.icon, aimShort(art.short || art.label), art.badge));
    return tile;
  }
  // The picker's four groups, in the garage's own order. The game groups by GRADE and shows the items
  // inside it; Bounty is one grade here and its piece is the upgraded one (user, 21.09), because that
  // is the state a Bounty piece ends up in.
  var AIM_GRADE_GROUPS = [
    {name: 'Standard', tiers: ['standard'], collapse: true},
    {name: 'Bounty', tiers: ['bounty']},
    {name: 'Improved', tiers: ['improved']},
    {name: 'Experimental', tiers: ['experimental']}];
  // What a group offers this vehicle, in catalogue order. In the Standard group the Class bands of one
  // family COLLAPSE into a single tile: tankRammer_tier1 and tankRammer_tier2 are the same item for a
  // different vehicle tier and carry identical factors, so three rammers in a row are three names for
  // one piece. The tooltip names the bands instead. Experimental is not collapsed - T1, T2 and T3 are
  // three genuinely different items.
  function aimGroupItems(group) {
    var out = [], byFamily = {};
    AIM_DEVICES.forEach(function (dev) {
      if (group.tiers.indexOf(dev.tier) < 0 || !aimFits(dev)) return;
      var seen = group.collapse ? byFamily[dev.family] : null;
      if (seen) { seen.band.push(dev); return; }
      var item = {dev: dev, band: [dev]};
      if (group.collapse) byFamily[dev.family] = item;
      out.push(item);
    });
    return out;
  }
  // Everything the tile no longer prints: the device, the collapsed Class bands and the reason a piece is greyed
  // out. The grade's note is the grade heading's tooltip (aimPicker), not repeated on every tile of the grade.
  function aimPickTitle(item, clash) {
    return tipJoin([aimDeviceTitle(item.dev),
      item.band.length > 1 ? '• Names: ' + item.band.map(function (d) { return d.name; }).join(', ') + ' - one item for this vehicle' : null,
      '', clash >= 0 ? 'Already fitted in another slot.' : null]);
  }
  // The equipment picker: one dense grid of icons per grade. Only the pieces THIS vehicle may mount are
  // listed (report section 4); a piece whose archetype another slot already holds is shown disabled
  // instead of vanishing, so the conflict is visible.
  // THE EMPTY SLOT IS BACK (user, 23.09: "there is no option to clear the cell... put an empty slot there... let it
  // be"), as the garage has it: the first tile of the picker, in a row of its own above the grades, wearing the empty
  // slot's art; pressed while the slot is empty, and a click on it empties the slot. The piece fitted in THIS slot is
  // still the pressed tile of its grade, and a click on it still takes it out. A collapsed Standard tile is pressed
  // for any Class band it stands for, since a preset may have fitted the other band.
  // The same tile heads the directive picker (aimDirectivePicker): one widget for "nothing in this slot".
  // `what` names the slot in a sentence: 'slot 1', 'the directive slot'.
  function aimEmptyPick(empty, what, run) {
    var row = node('div', undefined, 'aim-pick-row aim-pick-clear');
    var tile = aimPickTile({icon: 'empty_slot', label: 'Empty slot'},
                           tipJoin(['Empty slot', empty ? what.charAt(0).toUpperCase() + what.slice(1) + ' is empty now.'
                                                        : '• Click: take out what is fitted and leave ' + what + ' empty']),
                           empty, false, 'none');
    // Already empty: nothing to change, so nothing lands in Custom - the picker just closes.
    tile.onclick = function (e) { e.stopPropagation(); if (empty) aimCloseLayer(); else run(); };
    row.appendChild(tile);
    return row;
  }
  function aimPicker(index) {
    var box = node('div', undefined, 'aim-picker'), fitted = shooterConfig.slots[index];
    box.appendChild(aimEmptyPick(!fitted, 'slot ' + (index + 1), function () { aimSetSlot(index, ''); }));
    AIM_GRADE_GROUPS.forEach(function (group) {
      var items = aimGroupItems(group);
      if (!items.length) return;
      // The grade's note, once, on its heading: its first sentence, the client's code names left out.
      var head = node('div', group.name, 'aim-pick-grade'), note = aimNoteLines((TIER_BY_ID[group.tiers[0]] || {}).note)[0];
      if (note) head.title = tipJoin([group.name, note]);
      box.appendChild(head);
      var row = node('div', undefined, 'aim-pick-row');
      items.forEach(function (item) {
        var dev = item.dev, clash = aimConflict(dev, index);
        var here = !!fitted && item.band.some(function (d) { return d.id === fitted; });
        var tile = aimPickTile({icon: dev.icon, label: dev.name, badge: aimDeviceBadge(dev),
                                short: (FAMILY_BY_ID[dev.family] || {}).name || dev.name},
                               tipJoin([aimPickTitle(item, clash), '', here ? '• Click: take it out of slot ' + (index + 1) : null]),
                               here, clash >= 0, dev.tier);
        tile.onclick = function (e) { e.stopPropagation(); aimSetSlot(index, here ? '' : dev.id); };
        row.appendChild(tile);
      });
      box.appendChild(row);
    });
    return box;
  }
  function aimSetSlot(index, id) {
    var dev = DEVICE_BY_ID[id];
    // The client's own rule: two devices whose `blocks` intersect cannot sit together, so fitting this
    // one takes the piece it clashes with out of wherever it was.
    if (dev) {
      var clash = aimConflict(dev, index);
      if (clash >= 0) shooterConfig.slots[clash] = '';
    }
    shooterConfig.slots[index] = dev ? dev.id : '';
    aimDropLayer(true);   // fitting the slot is the picker's whole job
    aimEdited();
  }
  // The directive: one slot, in force for the whole battle. An equipment directive without its device
  // is offered but inactive - the client would not apply it either - and says which device it wants.
  function aimDirectiveTitle(dir) {
    var level = aimDirectiveLevel(dir);
    if (dir.skill) {
      var skill = SKILL_BY_ID[dir.skill] || {}, name = skill.name || dir.skill;
      return tipJoin([dir.name, 'A crew directive: it multiplies ' + name + '’s trained level by ' + aimNum(dir.skillMult)
        + ', which doubles the skill’s deviation (×0.925 becomes ×0.85).',
        shooterConfig.skills[dir.skill] ? '• Active: the skill is trained here'
          : '• Inactive: switch ' + name + ' on in Crew below',
        shooterConfig.skills[dir.skill] ? null
          : 'The client also grants the skill to a crew member who never learned it, but at a level the data does not give, so the page does not guess one.']);
    }
    var base = (dir.levels && dir.levels[0]) || {};
    var needs = (base.needs || []).map(function (tag) {
      return AIM_ARCHETYPE_WORDS[tag] || AIM_GRADE_WORDS[tag] || tag;
    }).join(' ');
    return tipJoin([dir.name, 'An equipment directive, in force for the whole battle.'].concat(level
      ? Object.keys(level.eff).map(function (input) { var eff = level.eff[input]; return '• ' + aimEffText(eff[0], Number(eff[1]), input); })
      : ['• Inactive: it needs ' + (needs || 'its own device') + ' in a slot']));
  }
  function aimDirectiveTile() {
    var dir = DIRECTIVE_BY_ID[shooterConfig.directive];
    var tile = node('button', undefined, 'aim-tile aim-slot');
    tile.type = 'button';
    if (aimForbidden('devices')) {
      tile.setAttribute('aria-label', 'Directive: not offered for this vehicle');
      tile.appendChild(aimIcon('empty_slot', '—'));
      return aimLockTile(tile, 'devices', 'Directive slot');
    }
    tile.setAttribute('data-tier', dir ? (aimDirectiveActive(dir) ? 'improved' : 'none') : 'none');
    tile.setAttribute('aria-expanded', String(aimLayer === 'directive'));
    tile.title = dir ? tipJoin([aimDirectiveTitle(dir), '', '• Click: change the directive or take it out'])
                     : tipJoin(['Empty directive slot', '• Click: fit a directive']);
    tile.setAttribute('aria-label', 'Directive. ' + (dir ? dir.name : 'Empty'));
    tile.appendChild(dir ? aimIcon(dir.icon, aimShort(dir.name)) : aimIcon('empty_slot', '—'));
    tile.onclick = function (e) { e.stopPropagation(); aimOpenLayer('directive'); };
    return tile;
  }
  // The directive picker is the same grid of icons, without badges - a directive has no grade, and its
  // own art already tells the nine of them apart. The frame says whether it is active here. As in the
  // equipment picker, the fitted directive is the pressed tile and a click on it empties the slot, and the
  // empty slot's own tile heads the list (user, 23.09).
  function aimDirectivePicker() {
    var box = node('div', undefined, 'aim-picker');
    box.appendChild(aimEmptyPick(!DIRECTIVE_BY_ID[shooterConfig.directive], 'the directive slot', function () { aimSetDirective(''); }));
    var row = node('div', undefined, 'aim-pick-row');
    AIM_DIRECTIVES.forEach(function (dir) {
      var active = aimDirectiveActive(dir), here = shooterConfig.directive === dir.id;
      var tile = aimPickTile({icon: dir.icon, label: dir.name},
                             tipJoin([aimDirectiveTitle(dir), '', here ? '• Click: take it out' : null]),
                             here, false, active ? 'improved' : 'none');
      tile.onclick = function (e) { e.stopPropagation(); aimSetDirective(here ? '' : dir.id); };
      row.appendChild(tile);
    });
    box.appendChild(row);
    return box;
  }
  function aimSetDirective(id) {
    shooterConfig.directive = DIRECTIVE_BY_ID[id] ? id : '';
    aimDropLayer(true);
    aimEdited();
  }
  // Consumables and crew are the same tile as the equipment (user, 21.09): the client's own icon,
  // pressed or not, and the words in the tooltip. A perk is situational - it holds only while its
  // condition does - and is marked by art, a dimmed tile with a dot in the corner, never by a word;
  // a skill is always on for a fully trained crew, which is the crew the page models. `plain` is a
  // grade the frame colours say nothing about: these tiles have no grade.
  function aimChip(icon, label, title, pressed, onclick, situational) {
    var chip = aimPickTile({icon: icon, label: label}, title, pressed, false, 'plain');
    if (situational) chip.setAttribute('data-situational', '1');
    chip.onclick = function (e) {
      e.stopPropagation();
      if (e && e.target && e.target.closest && e.target.closest('.aim-info')) return;   // its ⓘ shows words, nothing else
      onclick();
    };
    return chip;
  }
  // THE ⓘ OF A CHIP (BACKLOG 162, the user's idea 21.12: as in the game's interface): a small mark in the chip's corner whose
  // click shows what the thing changes - the page's one tooltip (web/tooltips.js: an icon with words of its own inside a
  // control, data-tip-own), the chip itself not toggled. The chip keeps its whole words for the help mode.
  function aimInfo(chip, words) {
    var i = node('span', 'i', 'aim-info');
    i.setAttribute('data-tip-own', '');
    i.setAttribute('aria-label', 'What it changes');
    i.title = words;
    chip.appendChild(i);
    return chip;
  }
  // THE CONSUMABLES ARE THREE SLOTS (user, 26.09), as in the garage: the equipment slots' own widget - a slot tile, a
  // click opens the picker of the client's consumables under it (aimConsPicker), the empty slot's tile heads it. What
  // may stand together is aimConsClash's rule; a consumable that changes nothing the page draws is offered too, and its
  // tooltip says so.
  function aimConsTitle(c) {
    var effs = Object.keys(c.eff || {});
    return tipJoin([c.name, c.slot === 'food' ? 'Food: one per vehicle, for the whole battle.'
                            : c.slot === 'fuel' ? 'Fuel: one per vehicle, for the whole battle.' : 'Changes no characteristic.']
      .concat(effs.map(function (input) { var eff = c.eff[input]; return '• ' + aimEffText(eff[0], Number(eff[1]), input); }),
              aimNoteLines(c.note).map(function (line) { return '• ' + line; })));
  }
  function aimConsTile(index) {
    var c = CONSUMABLE_BY_ID[shooterConfig.consumables[index]], key = 'cons' + index, n = index + 1;
    var tile = node('button', undefined, 'aim-tile aim-slot');
    tile.type = 'button';
    if (aimForbidden('consumables')) {
      tile.setAttribute('aria-label', 'Consumable slot ' + n + ': not offered for this vehicle');
      tile.appendChild(aimIcon('empty_slot', '—'));
      return aimLockTile(tile, 'consumables', 'Consumable slot ' + n);
    }
    tile.setAttribute('data-tier', c ? 'plain' : 'none');
    tile.setAttribute('aria-expanded', String(aimLayer === key));
    tile.title = c ? tipJoin([aimConsTitle(c), '', '• Click: change it or take it out of slot ' + n])
                   : tipJoin(['Empty slot', '• Click: fit a consumable in slot ' + n]);
    tile.setAttribute('aria-label', 'Consumable slot ' + n + '. ' + (c ? c.name : 'Empty'));
    tile.appendChild(c ? aimIcon(c.icon, aimShort(c.name)) : aimIcon('empty_slot', '—'));
    tile.onclick = function (e) { e.stopPropagation(); aimOpenLayer(key); };
    return tile;
  }
  // The client's consumables this vehicle may carry, in the catalogue's order (food, the fuels, then the rest). One that
  // clashes with another slot is shown disabled with the reason, as a device is; the one in this slot is the pressed tile
  // and a click on it takes it out.
  function aimConsPicker(index) {
    var box = node('div', undefined, 'aim-picker'), list = shooterConfig.consumables, here = list[index], n = index + 1;
    box.appendChild(aimEmptyPick(!here, 'consumable slot ' + n, function () { aimSetCons(index, ''); }));
    var row = node('div', undefined, 'aim-pick-row');
    AIM_CONSUMABLES.forEach(function (c) {
      if (!aimFits(c)) return;
      var mine = here === c.id, clash = aimConsClash(c, list, index), other = clash >= 0 ? CONSUMABLE_BY_ID[list[clash]] : null;
      var tile = aimPickTile({icon: c.icon, label: c.name}, tipJoin([aimConsTitle(c), '',
        !other ? null : other.id === c.id ? 'Already in slot ' + (clash + 1) + '.' : 'One ' + c.slot + ' per vehicle: slot ' + (clash + 1) + ' has ' + other.name + '.',
        mine ? '• Click: take it out of slot ' + n : null]), mine, !!other, 'plain');
      tile.onclick = function (e) { e.stopPropagation(); aimSetCons(index, mine ? '' : c.id); };
      row.appendChild(tile);
    });
    box.appendChild(row);
    return box;
  }
  function aimSetCons(index, id) {
    var next = shooterConfig.consumables.slice();
    next[index] = id;
    shooterConfig.consumables = aimConsList({consumables: next}, true);
    aimDropLayer(true);
    aimEdited();
  }
  // The consumable row: the three slots.
  function aimConsumableRow() {
    var row = node('div', undefined, 'aim-slots');
    AIM_SLOTS.forEach(function (i) { row.appendChild(aimConsTile(i)); });
    return row;
  }
  // THE CAMOUFLAGE PAINT (23.09) is no consumable: it stood as a fourth tile beside the slots until 21.12 and, off, read as a
  // fitted consumable (BACKLOG 162, the user 10.12). Now a section of its own with a plain on/off switch in words: it adds
  // this vehicle's camouflage bonus (the client's camouflageBonus, 2-4 %) to its concealment figures and nothing else.
  function aimPaintSwitch() {
    var on = !!shooterConfig.paint, file = shooterType && TTX ? ttxCache[typeId(shooterType)] : null;
    var bonus = file && file.vehicle && file.vehicle.camouflageBonus > 0 ? Number(file.vehicle.camouflageBonus) : 0;
    var b = node('button', undefined, 'aim-switch aim-paint');
    b.type = 'button'; b.id = 'aim-cfg-paint';
    b.setAttribute('aria-pressed', String(on));
    b.appendChild(node('span', 'Camouflage paint', 'aim-switch-name'));
    b.appendChild(node('b', on ? 'On' : 'Off', 'aim-switch-state'));
    b.title = tipJoin(['Camouflage paint: ' + (on ? 'on' : 'off'),
      'Adds this vehicle’s camouflage bonus to its concealment figures' + (bonus ? ': +' + aimNum(Math.round(bonus * 1000) / 10) + ' %.' : ' (2-4 % by the vehicle).'),
      '• Changes nothing else: not the circle, not the other figures', '• Any camouflage gives the same bonus',
      '', '• Click: ' + (on ? 'take the paint off' : 'paint it')]);
    b.onclick = function (e) { e.stopPropagation(); shooterConfig.paint = !shooterConfig.paint; aimEdited(); };
    return b;
  }
  // A skill whose catalogue note mostly repeats its effect item: null drops the note, a string keeps only what the
  // effect item does not say already.
  var AIM_SKILL_NOTE = {
    gunner_smoothTurret: null, driver_virtuoso: null, radioman_finder: null,
    loader_magMastery: 'Not on an automatic gun either.',
    driver_motorExpert: 'The garage shows no engine-power figure for it in this client.'};
  function aimSkillTitle(s) {
    var mult = aimSkillMult(s.id);
    var note = s.id in AIM_SKILL_NOTE ? [AIM_SKILL_NOTE[s.id]] : aimNoteLines(s.note);
    return tipJoin([s.name, s.kind === 'perk' ? 'A perk: it holds only ' + (s.when || 'in its own situation') + '.'
                                              : 'A skill: always on for the fully trained crew the page models.']
      .concat(Object.keys(s.eff).map(function (input) { var eff = aimBoost(s.eff[input], mult); return '• ' + aimEffText(eff[0], eff[1], input); }),
              note, [mult > 1 ? 'A crew directive is doubling its trained level here.' : null]));
  }
  // A crew member by his roles, for the tooltips: "Commander", "Commander and Radio Operator", "Loader 2".
  function aimMemberName(crew, keys, i) {
    var names = crew[i].map(function (r) {
      for (var j = 0; j < AIM_ROLES.length; j++) if (AIM_ROLES[j].id === r) return AIM_ROLES[j].name;
      return r;
    });
    var number = /(\d)$/.exec(keys[i]);
    return names.join(' and ') + (number ? ' ' + number[1] : '');
  }
  // Brothers in Arms, one tile per crew member, first in his main role's group (user, 21.09). The tile
  // is the skill's icon and nothing else; what one member is worth - and why it is not +5 on its own -
  // is the tooltip's job.
  function aimBiaTitle(crew, keys, i) {
    var n = crew.length, per = AIM_BIA_LEVELS / n;
    var have = keys.filter(function (k) { return !!shooterConfig.bia[k]; }).length;
    var who = crew === AIM_DEFAULT_CREW
      ? 'The record does not carry this vehicle’s crew yet, so the page assumes five tankmen: commander, gunner, driver, radio operator and loader.'
      : 'This vehicle’s crew, from the record: ' + crew.map(function (r, j) { return aimMemberName(crew, keys, j); }).join(', ') + '.';
    return tipJoin(['Brothers in Arms: ' + aimMemberName(crew, keys, i),
      'Each crew member learns it for himself; the client averages it over the whole crew.',
      '• Each member with it: +' + aimNum(AIM_BIA_LEVELS) + '/' + n + ' = ' + aimNum(per) + ' crew level' + (per === 1 ? '' : 's') + ' to everybody',
      '• A member without it: adds nothing, but still counts',
      '• The full +' + aimNum(AIM_BIA_LEVELS) + ': only when all ' + n + ' have it',
      '• Now: ' + have + ' of ' + n + ', +' + aimNum(per * have) + ' crew level' + (per * have === 1 ? '' : 's'),
      'Crew levels tighten the circle and the aiming time, shorten the reload and speed the turret up.', '', who]);
  }
  function aimBiaTile(crew, keys, i) {
    var key = keys[i];
    return aimChip(AIM_BIA.icon || AIM_BIA.id, AIM_BIA.name + ', ' + aimMemberName(crew, keys, i),
                   aimBiaTitle(crew, keys, i), !!shooterConfig.bia[key], function () {
      if (shooterConfig.bia[key]) delete shooterConfig.bia[key];
      else shooterConfig.bia[key] = true;
      aimEdited();
    }, false);
  }
  // Concealment, one tile per crew member after his Brothers in Arms (23.09): the same kind of skill, the same
  // widget. What one member is worth is the tooltip's job.
  function aimCamoTitle(crew, keys, i) {
    var n = crew.length, have = keys.filter(function (k) { return !!(shooterConfig.camo && shooterConfig.camo[k]); }).length;
    var f = aimCrewFactors(aimAdd(shooterEffects(false).e, 'crewLevel')).camouflage;
    return tipJoin([AIM_CAMO.name + ': ' + aimMemberName(crew, keys, i)].concat(aimNoteLines(AIM_CAMO.note),
      ['• Now: ' + have + ' of ' + n + ', the concealment factor ' + aimNum(f), 'It moves nothing in the circle; the characteristics panel shows it.']));
  }
  function aimCamoTile(crew, keys, i) {
    var key = keys[i];
    return aimChip(AIM_CAMO.icon || AIM_CAMO.id, AIM_CAMO.name + ', ' + aimMemberName(crew, keys, i),
                   aimCamoTitle(crew, keys, i), !!(shooterConfig.camo && shooterConfig.camo[key]), function () {
      if (!shooterConfig.camo) shooterConfig.camo = {};
      if (shooterConfig.camo[key]) delete shooterConfig.camo[key];
      else shooterConfig.camo[key] = true;
      aimEdited();
    }, false);
  }
  function aimCrewSection(body) {
    var crew = aimCrew(), keys = aimCrewKeys(crew), locked = aimForbidden('crew');
    AIM_ROLES.forEach(function (role) {
      var rows = AIM_SKILLS.filter(function (s) { return s.role === role.id; });
      var members = [];
      if (AIM_BIA || AIM_CAMO) crew.forEach(function (roles, i) { if (roles[0] === role.id) members.push(i); });
      if (!rows.length && !members.length) return;
      body.appendChild(node('div', role.name, 'aim-role'));
      var chips = node('div', undefined, 'aim-chips');
      members.forEach(function (i) {
        if (AIM_BIA) {
          var tile = aimBiaTile(crew, keys, i);
          chips.appendChild(locked ? aimLockTile(tile, 'crew', 'Brothers in Arms: ' + aimMemberName(crew, keys, i)) : tile);
        }
        if (AIM_CAMO) {
          var camo = aimCamoTile(crew, keys, i);
          chips.appendChild(locked ? aimLockTile(camo, 'crew', AIM_CAMO.name + ': ' + aimMemberName(crew, keys, i)) : camo);
        }
      });
      rows.forEach(function (s) {
        var chip = aimChip(s.icon || s.id, s.name, aimSkillTitle(s), !!shooterConfig.skills[s.id], function () {
          if (shooterConfig.skills[s.id]) delete shooterConfig.skills[s.id];
          else shooterConfig.skills[s.id] = true;
          aimEdited();
        }, s.kind === 'perk');
        chips.appendChild(locked ? aimLockTile(chip, 'crew', s.name) : chip);
      });
      body.appendChild(chips);
    });
  }
  // --- The field modification (user, 23.09) -----------------------------------------------------------------
  // The shooter's own tree (aimFieldOffer), one column per level in the tree's order, as the garage's grid runs: on
  // top the level's standard modification - the garage's hexagon of that level - and under it the level's two Dual
  // Modifications in one frame. A pair has three states, exactly as the user put it: nothing on - a click switches
  // the clicked side on; one side on - a click on the other swaps them; a click on the side that is on switches it
  // off, and the pair is neutral again. A standard modification is the same widget on its own: on or off. The
  // three loadout and slot "features" of the tree are not here: none of them changes a characteristic.
  // Everything starts off, the bare vehicle. No word on a tile: the name and the garage's own lines of what it
  // changes are its tooltip, and one help dot under each level gathers the three.
  // The garage's own lines of what it changes, one item each, then what of it the page counts.
  function aimFieldWords(id) {
    var m = FIELD_MODS[id], parts = Object.keys(m.eff || {}).map(function (input) { var e = m.eff[input]; return aimEffText(e[0], Number(e[1]), input); });
    return (m.kpi || []).map(function (k) { return '• ' + k; }).concat(parts.length
      ? ['• Counted here: ' + parts.join('; '), m.rest ? 'The rest is not shown here.' : null] : ['Nothing of it is shown here.']);
  }
  function aimFieldTitle(id, row) {
    var m = FIELD_MODS[id], on = shooterConfig.field.indexOf(id) >= 0, level = tierRomans[row.level] || String(row.level);
    var partner = FIELD_PARTNER[id], other = partner && shooterConfig.field.indexOf(partner) >= 0;
    var what = partner ? 'Dual Modification, level ' + level + ': one of two with ' + FIELD_MODS[partner].name + '.'
                       : 'Standard Modification, level ' + level + '.';
    // The levels open in order (BACKLOG 162): the click says what it takes with it.
    var act = '• Click: ' + (on ? (partner ? 'take it off; the pair is then neutral' : 'take it off, with every level above it')
                                    : (other ? 'it takes the place of ' + FIELD_MODS[partner].name : 'switch it on') + ', with the standard modifications of the levels below');
    return tipJoin([m.name, what].concat(aimFieldWords(id), ['', act]));
  }
  function aimFieldTile(id, row, key) {
    var m = FIELD_MODS[id], on = shooterConfig.field.indexOf(id) >= 0;
    var tile = aimChip(m.icon || 'fm_level_' + row.level, m.name, aimFieldTitle(id, row), on, function () { aimFieldSet(id); }, false);
    tile.id = 'aim-fm-' + row.level + '-' + key;
    if (!m.icon) tile.children[0].setAttribute('data-level-art', '1');   // the level's numeral: muted (user, 26.09)
    aimInfo(tile, tipJoin([m.name].concat(aimFieldWords(id))));
    if (!aimForbidden('devices')) return tile;
    // Where the game fixes the equipment the record's own figures stay whole, the field modification with them.
    aimLockTile(tile, 'devices', '');
    tile.title = tipJoin([m.name, 'Not set here: the game fixes this vehicle’s equipment, so the record’s own figures - its field modification with them - stay as they are.']);
    return tile;
  }
  // A click on a tile: off - on, and the other side of its pair off (the swap); on - off.
  function aimFieldSet(id) {
    shooterConfig.field = aimFieldList(aimFieldStep(shooterConfig.field, id, aimFieldOffer().levels), true);
    aimEdited();
  }
  // THE SECTION IS ONE TILE (user, 26.09), as Equipment and Directive are slot tiles: what is on, as the modifications'
  // own icons in the tree's order (a standard one wears its level's hexagon), the empty slot's art while nothing is; a
  // click opens the levels in a sub-panel under it (aimFieldSection, the layer 'field'). A click there sets a modification
  // and the panel stays, so a level after level is one click each.
  function aimFieldSummary() {
    var offer = aimFieldOffer(), on = [];
    offer.levels.forEach(function (l) {
      [l.base].concat(l.pair || []).forEach(function (id) { if (id && shooterConfig.field.indexOf(id) >= 0) on.push({id: id, level: l.level}); });
    });
    var tile = node('button', undefined, 'aim-tile aim-slot aim-fm-sum');
    tile.type = 'button'; tile.id = 'aim-fm-summary';
    if (aimForbidden('devices')) {
      tile.setAttribute('aria-label', 'Field modification: not set here');
      tile.appendChild(aimIcon('empty_slot', '—'));
      aimLockTile(tile, 'devices', '');
      tile.title = tipJoin(['Field modification', 'Not set here: the game fixes this vehicle’s equipment, so the record’s own figures - its field modification with them - stay as they are.']);
      return tile;
    }
    tile.setAttribute('data-tier', on.length ? 'plain' : 'none');
    tile.setAttribute('aria-expanded', String(aimLayer === 'field'));
    tile.setAttribute('aria-label', 'Field modification. ' + (on.length ? on.length + ' on' : 'Nothing on'));
    tile.title = tipJoin(['Field modification', on.length ? 'What is on in this vehicle’s tree.' : 'Nothing on: the bare vehicle.']
      .concat(on.map(function (x) { return '• ' + (tierRomans[x.level] || x.level) + ': ' + FIELD_MODS[x.id].name; }), ['', '• Click: open the levels']));
    if (!on.length) tile.appendChild(aimIcon('empty_slot', '—'));
    on.forEach(function (x) {
      var art = aimIcon(FIELD_MODS[x.id].icon || 'fm_level_' + x.level, aimShort(FIELD_MODS[x.id].name));
      if (!FIELD_MODS[x.id].icon) art.setAttribute('data-level-art', '1');
      tile.appendChild(art);
    });
    tile.onclick = function (e) { e.stopPropagation(); aimOpenLayer('field'); };
    return tile;
  }
  function aimFieldSection(box) {
    aimFieldOffer().levels.forEach(function (row) {
      var col = node('div', undefined, 'aim-fm-level'), ids = [];
      col.setAttribute('data-level', String(row.level));
      if (row.base) { var b = aimFieldTile(row.base, row, 'b'); ids.push(b.id); col.appendChild(b); }
      if (row.pair) {
        var frame = node('div', undefined, 'aim-fm-pair');
        row.pair.forEach(function (id, k) { var t = aimFieldTile(id, row, String(k + 1)); ids.push(t.id); frame.appendChild(t); });
        if (row.pair.some(function (id) { return shooterConfig.field.indexOf(id) >= 0; })) frame.setAttribute('data-set', 'true');
        col.appendChild(frame);
      }
      // The page's one help dot (web/tooltips.js): the three tooltips of this level, and the help mode.
      col.appendChild(helpDotFor(ids));
      box.appendChild(col);
    });
  }
  // A help dot made by the page (web/tooltips.js): its click shows the tooltips of the elements it lists and turns the
  // help mode on, where a click on any control shows its tooltip instead of acting.
  function helpDotFor(ids) {
    var dot = node('button', '?', 'help-dot');
    dot.type = 'button';
    dot.setAttribute('data-help-for', ids.join(' '));
    dot.setAttribute('aria-label', 'Help');
    return dot;
  }
  function buildAimConfig() {
    var body = $('aim-config-body');
    if (!body) return;
    body.replaceChildren();
    // The sections scroll in a box of their own, so the layer over them - the scrim and a sub-panel - stays
    // over the popover wherever they are scrolled to. While a sub-panel is open they do not scroll (the one
    // wheel handler of the popover, at the foot of this file): the wheel on the lifted row would pull it away
    // from the panel under it.
    var main = node('div', undefined, 'aim-config-main');
    // The second click of a double-click that closed a sub-panel falls on whatever lay under the panel: it is
    // dropped, so a double-click on a preset or a picker tile never toggles a tile of the menu by accident.
    main.addEventListener('click', function (e) {
      if (e.detail > 1 && aimSeconds() - aimShutAt < AIM_DOUBLE_CLICK) { e.stopPropagation(); e.preventDefault(); }
    }, true);
    // Preset first: most of the time it is the only row anybody touches. One control that names the entry in
    // force: a click opens the list (aimPresetList), the arrow keys step through it without opening it.
    var grid = node('div', undefined, 'aim-config-grid');
    var preset = node('button', undefined, 'aim-preset'); preset.type = 'button'; preset.id = 'aim-cfg-preset';
    preset.setAttribute('aria-haspopup', 'true');
    preset.onclick = function () { aimOpenLayer('presets'); };
    preset.onkeydown = aimPresetKey;
    // Config's own "?" at the top of its box (user 23.09): the shooter row's dot is outside the popover, and a click
    // there closes it - this one keeps Config open, shows its summary and turns the help mode on for its tiles.
    var top = node('div', undefined, 'aim-config-top'), dot = helpDotFor(['aim-config']);   // the host's Config (aimHostTo)
    top.appendChild(preset); top.appendChild(dot);
    aimRow(grid, 'Preset', top);
    // The turret of the characteristics panel (panel v2, user 23.09): picked here, beside the build it is read with,
    // for a vehicle with more than one turret - the tiles are ttxPaintTurrets', the state the panel's own stored pair.
    var turretLabel = node('span', 'Turret'), turrets = node('div', undefined, 'aim-pick-row aim-cfg-turrets');
    turrets.id = 'aim-cfg-turrets'; turretLabel.hidden = turrets.hidden = true;
    grid.appendChild(turretLabel); grid.appendChild(turrets);
    main.appendChild(grid);

    main.appendChild(node('div', 'Equipment', 'aim-config-head'));
    var slots = node('div', undefined, 'aim-slots'); slots.id = 'aim-cfg-slots';
    main.appendChild(slots);
    // Nothing is written under the slots any more (user, 22.09): what that note said is in the Config
    // button's tooltip (aimConfigTitle), and a kind the vehicle's lock keeps out says why on its dimmed tiles.

    main.appendChild(node('div', 'Directive', 'aim-config-head'));
    var directive = node('div', undefined, 'aim-slots'); directive.id = 'aim-cfg-directive';
    main.appendChild(directive);

    // The field modification (23.09), there only for a shooter whose record names his tree: one tile (26.09), its levels
    // in a sub-panel.
    var fieldHead = node('div', 'Field modification', 'aim-config-head');
    var field = node('div', undefined, 'aim-slots'); field.id = 'aim-cfg-field';
    fieldHead.hidden = field.hidden = true;
    main.appendChild(fieldHead); main.appendChild(field);

    main.appendChild(node('div', 'Consumables', 'aim-config-head'));
    var cons = node('div'); cons.id = 'aim-cfg-consumables';
    main.appendChild(cons);

    main.appendChild(node('div', 'Crew', 'aim-config-head'));
    var crew = node('div'); crew.id = 'aim-cfg-crew';
    main.appendChild(crew);
    // The camouflage paint, after the crew and its Concealment skill - the other thing that moves the concealment figures
    // (BACKLOG 162: out of the consumables row).
    var paintHead = node('div', 'Concealment', 'aim-config-head'), paint = node('div', undefined, 'aim-slots');
    paint.id = 'aim-cfg-paint-row';
    paintHead.hidden = paint.hidden = !AIM_PAINT;
    main.appendChild(paintHead); main.appendChild(paint);
    // No "Fitted: ..." line under the crew any more (user, 21.09): the tiles above already show what is
    // fitted, and the list lives on in the Config button's own tooltip.
    body.appendChild(main);
    // The layer. A click on the scrim closes the sub-panel and nothing else: it is inside the popover.
    var scrim = node('div', undefined, 'aim-scrim'); scrim.id = 'aim-cfg-scrim'; scrim.hidden = true;
    scrim.onclick = function () { aimCloseLayer(); };
    var layer = node('div', undefined, 'aim-layer'); layer.id = 'aim-cfg-layer'; layer.hidden = true;
    var close = node('button', '×', 'aim-layer-close'); close.type = 'button';
    close.title = 'Close'; close.setAttribute('aria-label', 'Close');
    close.onclick = function () { aimCloseLayer(); };
    var picker = node('div'); picker.id = 'aim-cfg-picker'; picker.hidden = true;
    layer.appendChild(close); layer.appendChild(picker);
    body.appendChild(scrim); body.appendChild(layer);
    aimConfigControls = {body: body, main: main, preset: preset, slots: slots, directive: directive,
                         consumables: cons, crew: crew, scrim: scrim, layer: layer, picker: picker,
                         turretLabel: turretLabel, turrets: turrets, field: field, fieldHead: fieldHead, paint: paint, dot: dot};
    paintAimConfig();
    ttxPaintTurrets();
  }
  function aimRow(grid, label, control) { grid.appendChild(node('span', label)); grid.appendChild(control); }
  // The corner readout and its ⓘ popover are gone (user, 20.09): the mode's one-line explanation is the
  // switch's own tooltip, and the figures of the two rings live on the two info panels.
  // `force`: repaint even with the popover closed. Without it a closed popover is only marked out of date and
  // is painted on the click that opens it (the summary's own click handler, which runs before <details>
  // opens): showing a hit rebuilt all of it - about a hundred nodes and two dozen icons - for a menu nobody
  // had open. The button's tooltip lists what is fitted and is on screen either way, so it is always written.
  var aimConfigDirty = false;
  function paintAimConfig(force) {
    var c = aimConfigControls;
    aimPaintSwitches();   // both Config buttons and their on/off switches (BACKLOG 162)
    if (!c.preset) return;
    if (!force && !aimConfigBox().open) { aimConfigDirty = true; return; }
    aimConfigDirty = false;
    aimWith(aimHost, aimPaintBody);
    aimBindSide(c.body);
  }
  // The popover's content, on the side it shows (aimHost).
  function aimPaintBody() {
    var c = aimConfigControls;
    // A picker left open on the previous shooter goes (S3), and the levels of a tree this shooter does not have.
    if (aimForbidden(aimLayerKind(aimLayer)) || (aimLayer === 'field' && !aimFieldOffer().levels.length)) aimDropLayer();
    c.preset.textContent = shooterPreset;
    c.preset.title = aimPresetTitle(shooterPreset);
    c.preset.setAttribute('aria-expanded', String(aimLayer === 'presets'));
    c.slots.replaceChildren();
    AIM_SLOTS.forEach(function (i) { c.slots.appendChild(aimSlotTile(i)); });
    c.directive.replaceChildren();
    c.directive.appendChild(aimDirectiveTile());
    c.consumables.replaceChildren();
    c.consumables.appendChild(aimConsumableRow());
    c.crew.replaceChildren();
    aimCrewSection(c.crew);
    c.field.replaceChildren();
    var fieldShown = aimFieldOffer().levels.length > 0;
    c.field.hidden = c.fieldHead.hidden = !fieldShown;
    if (fieldShown) c.field.appendChild(aimFieldSummary());
    c.paint.replaceChildren();
    if (AIM_PAINT) c.paint.appendChild(aimPaintSwitch());
    aimPaintLayer();
  }
  // --- One popover, two vehicles (BACKLOG 162) ------------------------------------------------------------------------
  // Each characteristics panel has its own Config button (#aim-config, #aim-config-target) and its on/off switch
  // (#aim-config-on, -target); the popover's content is ONE (buildAimConfig) and moves into the button that opens it.
  function aimConfigBox() { return $(aimHost === AIM_TARGET ? 'aim-config-target' : 'aim-config') || $('aim-config'); }
  function aimHostTo(side) {
    var c = aimConfigControls, holder = $(side === AIM_TARGET ? 'aim-config-body-target' : 'aim-config-body');
    if (!c.main || !holder) return false;
    var moved = aimHost !== side;
    if (moved) { aimDropLayer(); aimHost = side; }
    if (c.main.parentNode !== holder) { holder.appendChild(c.main); holder.appendChild(c.scrim); holder.appendChild(c.layer); c.body = holder; }
    c.dot.setAttribute('data-help-for', side === AIM_TARGET ? 'aim-config-target' : 'aim-config');
    if (moved) ttxWith(TTX_SHOOTER, function () { ttxPaintTurrets(); });   // the Turret row is the shooter's
    return moved;
  }
  // Every handler of the content acts on the side the popover shows: the tiles' closures read the variables aimWith swaps,
  // so each is wrapped once to run under aimWith(aimHost) - the handlers stay functions (web/tooltips.js reads onclick).
  var AIM_HANDLERS = ['onclick', 'ondblclick', 'onkeydown', 'oninput', 'onblur'];
  function aimBindSide(root) {
    if (!root) return;
    [root].concat([].slice.call(root.querySelectorAll('*'))).forEach(function (el) {
      AIM_HANDLERS.forEach(function (k) {
        var fn = el[k];
        if (typeof fn !== 'function' || fn.aimBound) return;
        var bound = function (e) { var self = this; return aimWith(aimHost, function () { return fn.call(self, e); }); };
        bound.aimBound = true;
        el[k] = bound;
      });
    });
  }
  // The two Config buttons: their tooltips (what is set and whether it is in force) and the switch beside each - "On" lit,
  // "Off" plain; the switch stands while its panel does and has a vehicle.
  function aimPaintSwitches() {
    [AIM_SHOOTER, AIM_TARGET].forEach(function (side) {
      var t = side === AIM_TARGET ? '-target' : '', box = $('aim-config' + t), sw = $('aim-config-on' + t), panel = $('ttx-panel' + t);
      aimWith(side, function () {
        var on = aimConfigOn(), state = on ? 'On' : 'Off';
        if (box) {
          var sum = box.querySelector('summary');
          ttxSetTitle(sum, aimConfigTitle());
          if (sum.getAttribute('data-on') !== String(on)) sum.setAttribute('data-on', String(on));
        }
        if (!sw) return;
        showEl(sw, !!(shooterType && panel && !panel.hidden && box && !box.hidden));
        if (sw.textContent !== state) sw.textContent = state;
        if (sw.getAttribute('aria-pressed') !== String(on)) sw.setAttribute('aria-pressed', String(on));
        // On by itself (never set up, a real build recorded): the old Current entry's own words say which build it is.
        var byRecord = aimOnByRecord() && shooterPreset === AIM_CURRENT;
        ttxSetTitle(sw, tipJoin(['Config: ' + (on ? 'on' : 'off'), 'Whether this vehicle’s Config counts in its figures.',
          byRecord ? '• On: ' + aimCurrent.words[0] : '• On: the build set in Config - ' + shooterPreset, '• Off: the stock - no equipment, directive, consumables, crew skills, paint or field modification',
          '• Either way: the same gun and turret', '', 'Kept for this vehicle, on either panel. A change made in Config switches it on.',
          '', '• Click: ' + (on ? 'off' : 'on')]));
      });
    });
  }
  // The layer's own state beside aimLayer: the name of a preset being renamed in place ({from, draft, error})
  // and its field, the timer that closes the preset list after a click on a preset of the user's own, and
  // when a sub-panel last went (the double-click guard in buildAimConfig).
  var aimRenaming = null, aimNameInput = null, aimCloseTimer = 0, aimShutAt = -Infinity;
  var AIM_DOUBLE_CLICK = 0.5;   // s, Windows' own double-click time
  function aimCancelClose() { if (aimCloseTimer) window.clearTimeout(aimCloseTimer); aimCloseTimer = 0; }
  // The sub-panel goes; whoever calls this repaints. `shut` is "a panel really went, and the menu under it is
  // bare again": only then is the moment stamped for the double-click guard. A panel MOVED from one slot to
  // the next leaves another panel in its place, so the second click of a double-click there is the user's own.
  function aimDropLayer(shut) {
    if (aimLayer && shut) aimShutAt = aimSeconds();
    aimCancelClose(); aimLayer = ''; aimRenaming = null;
  }
  // Its ×, the scrim, Escape: the sub-panel closes and the popover stays. The preset list hands the keys back
  // to the preset control, so the arrows go on stepping through the presets.
  function aimCloseLayer() {
    if (!aimLayer) return;
    var presets = aimLayer === 'presets';
    aimDropLayer(true); paintAimConfig(true);
    if (presets) aimConfigControls.preset.focus();
  }
  // A preset of the user's own is also renamed by a double-click on its name, so a click on it leaves the list
  // up for the length of a double-click; the preset is in force at once all the same.
  function aimCloseSoon() {
    aimCancelClose();
    aimCloseTimer = window.setTimeout(function () {
      aimCloseTimer = 0;
      if (aimLayer === 'presets' && !aimRenaming) aimCloseLayer();
    }, AIM_DOUBLE_CLICK * 1000);
  }
  // The layer as aimLayer says: the scrim, the panel and its content, the owner lifted over the scrim. The
  // owner is the whole slot row, so the other slots stay clickable and move the panel to themselves.
  function aimPaintLayer() {
    var c = aimConfigControls, key = aimLayer;
    var owner = key === 'presets' ? c.preset : key === 'directive' ? c.directive : key === 'field' ? c.field
      : /^cons/.test(key) ? c.consumables : key ? c.slots : null;
    [c.preset, c.slots, c.directive, c.field, c.consumables].forEach(function (el) {
      if (el === owner) el.setAttribute('data-owner', 'true'); else el.removeAttribute('data-owner');
    });
    c.scrim.hidden = c.layer.hidden = c.picker.hidden = !key;
    c.picker.replaceChildren(); aimNameInput = null;
    if (!key) return;
    var levels = key === 'field' ? node('div', undefined, 'aim-fm') : null;
    if (levels) aimFieldSection(levels);
    c.picker.appendChild(key === 'presets' ? aimPresetList() : key === 'directive' ? aimDirectivePicker() : levels
      || (/^cons/.test(key) ? aimConsPicker(Number(key.slice(4))) : aimPicker(Number(key.slice(4)))));
    aimBindSide(c.picker);   // the picker acts on the side the popover shows (BACKLOG 162)
    aimPlaceLayer(owner);
    if (aimNameInput) { aimNameInput.focus(); if (aimRenaming.draft === aimRenaming.from) aimNameInput.select(); }
  }
  // THE SUB-PANEL'S ONE PLACEMENT RULE (user, 22.09): straight under the element it belongs to, across the
  // popover's width (the stylesheet), down to the popover's bottom at most - so it never covers that element
  // and never opens above it for one slot and below it for the next. The sections are scrolled first when the
  // element is out of sight or the panel wants more room under it than there is, never past the element's own
  // top; what still does not fit scrolls inside the panel.
  function aimPlaceLayer(owner) {
    var c = aimConfigControls, edge = 8;
    var pop = c.body.getBoundingClientRect(), o = owner.getBoundingClientRect();
    // The top of the popover may be off screen: it is bottom-anchored and #viewport clips it. Scrolling the
    // element up to a strip nobody can see would hide the very thing the panel belongs to, so the sections
    // are never scrolled past whichever of the two tops is really on screen.
    var lid = Math.max(pop.top, $('viewport').getBoundingClientRect().top);
    // What the panel WANTS is its content's height plus the panel's own 10px top and bottom padding: the panel
    // itself does not scroll (its × is pinned in the corner), the content box inside it does.
    var shift = o.top - lid - edge;
    if (shift > 0) shift = Math.min(shift, Math.max(0, c.picker.scrollHeight + 20 + 6 + edge - (pop.bottom - o.bottom)));
    if (shift) { c.main.scrollTop = Math.max(0, (c.main.scrollTop || 0) + shift); o = owner.getBoundingClientRect(); }
    var top = Math.round(o.bottom - pop.top + 6);
    c.layer.style.top = top + 'px';
    c.layer.style.maxHeight = 'calc(100% - ' + (top + edge) + 'px)';
  }
  // Arrow Up / Down on the preset control step through the list and put each entry in force, the list open or
  // not - the quick way to compare two builds on the circle. Kept from the viewer, whose arrows orbit.
  function aimPresetKey(e) {
    var step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    if (!step) return;
    e.preventDefault(); e.stopPropagation();
    var names = aimEntryNames(), at = names.indexOf(shooterPreset) + step;
    if (at >= 0 && at < names.length) aimChoose(names[at]);
  }
  // The preset list: Custom first, then the built-in builds, then the user's own, the entry in force marked. A
  // click on a name puts that entry in force and closes the list; the popover stays. Only what can be managed
  // has icons: Custom saves itself as a preset, a preset of the user's own is renamed in place (the pencil, or
  // a double-click on its name) and deleted. The built-in builds are read-only.
  function aimPresetList() {
    var list = node('div', undefined, 'aim-presets');
    var full = aimUserNames().length >= AIM_PRESET_LIMIT;
    aimEntryNames().forEach(function (name) {
      var kind = name === AIM_CUSTOM ? 'custom' : aimBuiltIn(name) ? 'builtin' : 'user';
      // A row is not a listbox option: it holds buttons of its own. The mark on it is the stylesheet's, and
      // what a screen reader is told is the pick button's own aria-current.
      var row = node('div', undefined, 'aim-preset-row');
      row.setAttribute('data-selected', String(name === shooterPreset));
      row.setAttribute('data-kind', kind);
      if (name === AIM_CURRENT) row.setAttribute('data-current', aimCurrent.how);   // Current's source (aimCurrentFor)
      // The pencil and the bin read the name out of `ref` when they are PRESSED, not when they are made. The
      // mousedown of either takes the focus off an open name field, which commits the rename there and then:
      // a closure holding the old name would look up a preset that no longer answers to it and do nothing.
      var ref = {name: name};
      if (aimRenaming && aimRenaming.from === name) aimRenaming.ref = ref;
      row.appendChild(aimRenaming && aimRenaming.from === name ? aimNameField() : aimPresetPick(name, kind));
      if (kind === 'custom') {
        row.appendChild(aimPresetAct('save', 'Save as a preset', aimSaveCustom,
                                     full ? 'That is as many presets as the page keeps. Delete one first.'
                                     : !aimStore.custom[shooterType] ? 'Nothing to save yet: change something in the menu first.' : ''));
      }
      if (kind === 'user') {
        row.appendChild(aimPresetAct('rename', 'Rename', function () { aimStartRename(ref.name); }, ''));
        row.appendChild(aimPresetAct('delete', 'Delete', function () { aimDeletePreset(ref.name); }, ''));
      }
      list.appendChild(row);
    });
    return list;
  }
  function aimEntryTitle(name) {
    if (name === AIM_STOCK) return tipJoin([name, 'The vehicle as the garage shows it bare, the same for every vehicle - to compare vehicles on equal terms.',
      '• Top modules, a crew at 100 % with no skills (+10 % commander’s bonus on every role he does not hold himself)',
      '• No equipment, directive, consumables, paint or field modification', '• Tier XI: the skill tree stays counted in full',
      '', 'A change made to it lands in Custom.']);
    if (name === AIM_CURRENT) return tipJoin([aimCurrent.how === 'estimate' ? 'Current - an estimate' : name].concat(aimCurrent.words, ['', 'A change made to it lands in Custom.']));
    return tipJoin([name, name === AIM_CUSTOM ? 'Your own build: every change made in this menu lands here and is kept; the presets stay as they are.'
      : aimBuiltIn(name) ? 'A built-in build: a change made to it lands in Custom.'
      : 'Your preset: a change made to it lands in Custom.']);
  }
  // The preset control's own: the entry in force and how to step through the list.
  function aimPresetTitle(name) { return tipJoin([aimEntryTitle(name), '', '• Click: the list', '• Arrow keys: step through it']); }
  function aimPresetPick(name, kind) {
    var b = node('button', name, 'aim-preset-pick');
    b.type = 'button';
    if (name === shooterPreset) b.setAttribute('aria-current', 'true');
    b.title = tipJoin([aimEntryTitle(name), '', kind === 'user' ? '• Double-click: rename it' : null]);
    b.onclick = function (e) {
      if (kind === 'user' && e && e.detail > 1) { aimStartRename(name); return; }
      if (kind === 'user') aimCloseSoon(); else aimDropLayer(true);
      aimChoose(name);
      if (!aimLayer) aimConfigControls.preset.focus();
    };
    b.ondblclick = function () { if (kind === 'user') aimStartRename(name); };
    return b;
  }
  // An icon of a row: the glyph is the stylesheet's (data-act), the words are its tooltip. `off` is why it
  // cannot act now, which is then the tooltip.
  function aimPresetAct(act, words, run, off) {
    var b = node('button', undefined, 'aim-preset-act');
    b.type = 'button';
    b.setAttribute('data-act', act); b.setAttribute('aria-label', words);
    b.title = off || words;
    if (off) b.setAttribute('aria-disabled', 'true');
    b.onclick = function () { if (!off) run(); };
    return b;
  }
  // The name of a preset of the user's own, edited in place. Enter or leaving the field keeps it, Escape goes
  // back to the old one; a name that cannot be taken keeps the field open, outlined red, the reason in its
  // tooltip. Every key typed here is the field's own: the viewer's arrows and +/- and the popover's Escape
  // never see it. The name is typed here, never in window.prompt: the game's CEF may not show one at all.
  function aimNameField() {
    var r = aimRenaming, field = node('input', undefined, 'aim-preset-field');
    field.type = 'text'; field.maxLength = AIM_NAME_LIMIT; field.value = r.draft;
    field.setAttribute('aria-label', 'Name of the preset');
    if (r.error) { field.setAttribute('aria-invalid', 'true'); field.title = r.error; }
    field.oninput = function () {
      r.draft = field.value; r.error = '';
      field.removeAttribute('aria-invalid'); field.title = '';
    };
    field.onkeydown = function (e) {
      e.stopPropagation();
      if (e.key === 'Enter') { e.preventDefault(); aimRenameCommit(field); }
      else if (e.key === 'Escape' || e.key === 'Esc') { e.preventDefault(); aimRenaming = null; aimPaintLayer(); }
    };
    // A field a repaint took away is not a field the user left.
    field.onblur = function () { if (field.isConnected && aimRenaming === r) aimRenameCommit(field); };
    aimNameInput = field;
    return field;
  }
  function aimStartRename(name) {
    if (!aimStore.presets[name]) return;
    aimCancelClose();
    if (!(aimRenaming && aimRenaming.from === name)) aimRenaming = {from: name, draft: name, error: ''};
    aimPaintLayer();
  }
  function aimNameProblem(name, from) {
    return !name ? 'Give the preset a name.'
      : aimReserved(name) ? '“Custom” is the name of your own working build. Pick another one.'
      : aimBuiltIn(name) ? 'That is the name of a built-in preset. Pick another one.'
      : name !== from && aimStore.presets[name] ? 'You already have a preset with that name.' : '';
  }
  function aimRenameCommit(field) {
    var r = aimRenaming, c = aimConfigControls;
    if (!r) return;
    var name = aimName(r.draft), why = aimNameProblem(name, r.from);
    if (why) { r.error = why; field.setAttribute('aria-invalid', 'true'); field.title = why; return; }
    aimRenaming = null; aimNameInput = null;
    if (name !== r.from) {
      aimStore.presets[name] = aimStore.presets[r.from]; delete aimStore.presets[r.from];
      Object.keys(aimStore.chosen).forEach(function (type) { if (aimStore.chosen[type] === r.from) aimStore.chosen[type] = name; });
      if (shooterPreset === r.from) shooterPreset = name;
      persistSettings();
    }
    // THE ROW IS MENDED IN PLACE, NOT REPAINTED. What usually commits a name is the mousedown of the next
    // thing the user presses - the bin of another row - and a repaint here builds every row again, so that
    // button is off the page before its own click is delivered and the press does nothing at all. Only the
    // field becomes a name again; the list finds its new order the next time it is opened.
    if (r.ref) r.ref.name = name;
    var pick = aimPresetPick(name, 'user');
    field.replaceWith(pick);
    aimBindSide(pick);
    if (shooterPreset === name) {   // the preset control carries the name
      c.preset.textContent = name;
      c.preset.title = aimPresetTitle(name);
    }
  }
  // Custom saved as a preset of its own under the first free "Build N", whose name opens for typing at once.
  // The entry in force stays what it was.
  function aimSaveCustom() {
    if (aimUserNames().length >= AIM_PRESET_LIMIT) return;
    var name = aimFreeName('Build', function (n) { return !!aimStore.presets[n]; });
    aimStore.presets[name] = aimStoredPreset(aimStore.custom[shooterType] || {});
    persistSettings();
    aimStartRename(name);
  }
  // A preset of the user's own deleted: the vehicles that had it chosen go back to the stock build, the one on
  // screen at once. The list stays open.
  function aimDeletePreset(name) {
    if (!aimStore.presets[name]) return;
    aimCancelClose();   // the list stays up to be read: the timer of a preset clicked a moment ago is dropped
    delete aimStore.presets[name];
    Object.keys(aimStore.chosen).forEach(function (type) { if (aimStore.chosen[type] === name) delete aimStore.chosen[type]; });
    if (aimRenaming && aimRenaming.from === name) aimRenaming = null;
    persistSettings();
    if (shooterPreset === name) { shooterPreset = AIM_DEFAULT; shooterConfig = aimPreset(shooterPreset); aimConfigChanged(); }
    else aimPaintLayer();
  }
  // Escape takes the top layer of the popover away: the sub-panel first, the popover itself next. Listened for
  // on the document while the popover is open and at no other time; a key typed into a field is the field's.
  function aimConfigKey(e) {
    if ((e.key !== 'Escape' && e.key !== 'Esc') || aimTyping(e)) return;
    var box = aimConfigBox();
    if (!box.open) return;
    e.preventDefault();
    if (aimLayer) { aimCloseLayer(); return; }
    box.open = false;
    box.querySelector('summary').focus();
  }
  // Run on the popover's toggle and on every updateAim, which may close it: the Escape listener comes and goes
  // with the popover, and a popover closed with a sub-panel open opens again without it.
  var aimConfigHeld = false;
  function aimConfigListen() {
    var open = !!aimConfigBox().open;
    if (open === aimConfigHeld) return;
    aimConfigHeld = open;
    if (open) { document.addEventListener('keydown', aimConfigKey); return; }
    document.removeEventListener('keydown', aimConfigKey);
    if (aimLayer || aimRenaming) { aimDropLayer(); aimConfigDirty = true; }
  }
  // The Config button's tooltip: what is fitted, then - only when there is something to say - what the record
  // does not let the page know. The note under the slots and the "?" on the button went here (user, 22.09):
  // nothing in them changes what can be clicked, so none of it is printed in the menu.
  function aimConfigTitle() {
    var fitted = aimSummaryLines(), target = aimSide === AIM_TARGET, on = aimConfigOn();
    var out = ['Config', target ? 'The equipment, directive, consumables and crew of the target - the Collision model’s vehicle - with presets.'
                                : 'This shooter’s equipment, directive, consumables and crew, with presets.',
      on ? (aimOnByRecord() && shooterPreset === AIM_CURRENT ? '• On: ' + aimCurrent.words[0] : '• On: its figures count this build')
         : '• Off: its figures are the stock; the build below waits (the switch beside this button)', ''];
    out = out.concat(fitted.length ? fitted : ['Nothing fitted.'], ['']);
    // What the record does not give for a vehicle (BACKLOG 162: never guessed - said).
    if (!(shooterFit && shooterFit.tree) && !aimForbidden('devices')) out.push('Field modification: the record names no tree for this vehicle, so none is offered.');
    if (target && aimCrew() === AIM_DEFAULT_CREW) out.push('Crew: the record does not carry this vehicle’s crew - five tankmen are assumed.');
    var fixed = ['devices', 'consumables', 'crew'].filter(aimForbidden)
      .map(function (kind) { return AIM_POLICY_WORDS[kind].toLowerCase(); });
    if (fixed.length) out.push('The game fixes this vehicle’s ' + fixed.join(', ') + ': what is set here for them is not applied.');
    var unknown = '', why = [];
    ['devices', 'consumables', 'crew'].forEach(function (kind) {
      if (!unknown && shooterPolicy[kind].state === 'unknown') unknown = shooterPolicy[kind].source;
    });
    if (unknown) why.push(unknown);
    if (!(shooterFit && shooterFit.tags) && !/tags/.test(unknown)) why.push('the record does not carry the vehicle’s tags');
    if (why.length) out.push('Everything is offered, which may be more than the game allowed here: ' + why.join('; ') + '.');
    var kept = aimKept();
    if (kept) out.push('• Kept from the record: ' + kept + ' (field modifications)'
      + (aimFieldOffer().levels.length ? ' - until anything in the Field modification block is on, which takes their place' : ''));
    // The law, once, where the whole build is listed (23.09).
    if (aimFieldOn(shooterConfig)) out.push('Field modification by the client’s law: the deviations of its modifications add up and are applied once (three ×0.99 make ×0.97), and the equipment multiplies on top.');
    return tipJoin(out.concat([''], target ? [] : aimModifierLines()));
  }
  // --- The battle's own modifiers (Onslaught and the other special modes) -------------------------
  // A special mode changes vehicle parameters through BATTLE MODIFIERS the server sends with the arena;
  // the recorder writes the raw descriptor into the battle header as mode.battleModifiersDescr (0.7.20
  // and later). The wire shape, read out of battle_modifiers.pkg in this client, 22.09:
  //   descr      = [modifier, ...]
  //   modifier   = [paramId, gameplayImpact, tree]   paramId is the parameter's own name, e.g.
  //                                                  'shotDispersionRadius' (BattleParam.readId = config.name)
  //   tree       = [node, ...]; node = ['root', nodeDescr] | ['shell', keys, nodeDescr]
  //                                                       | ['vehicle', keys, nodeDescr]
  //   nodeDescr  = [packed, value, (min), (max)]     useType = (packed >> 2) & 3: 1 val, 2 mul, 3 add;
  //                                                  packed & 2 -> a min follows, packed & 1 -> a max
  // WHAT IS APPLIED HERE and why so little. Measured on the owner's own records, 22.09
  // (outputs/onslaught-modifiers-2026-09-22.md): in the twenty 7v7 battles of 20-21.09 every shooter's
  // gun dispersion is exactly 0.0015 BELOW the same gun's value in a random battle - one additive
  // modifier on shotDispersionRadius - while the aiming time, all four dispersion factors, the rotation
  // and top speeds and the reload are untouched, and so are the shell's penetration, alpha, speed,
  // normalisation and ricochet angle. Only the aiming group is applied (the owner, 22.09: the collision
  // calculation is the same as in a random battle), and a parameter this page does not model is counted
  // and named instead of being applied silently.
  // A LIVE shooter block already carries all of it: ClientArena.getVehicleType builds the attacker's
  // descriptor with the battle's modifiers, which is how they were measured. So the modifiers are applied
  // only to a block REBUILT from the compact descriptor (aimFrom 'compact'), which has none of them.
  var AIM_MODIFIER_FIELD = {shotDispersionRadius: 'dispersion', aimingTime: 'aimingTime',
    dispFactorChassisMovement: 'movementFactor', dispFactorChassisRotation: 'rotationFactor',
    dispFactorTurretRotation: 'turretRotationFactor', dispFactorAfterShot: 'afterShotFactor'};
  var AIM_MODIFIER_WORDS = {dispersion: 'the circle', aimingTime: 'the aiming time',
    movementFactor: 'the movement term', rotationFactor: 'the hull-rotation term',
    turretRotationFactor: 'the turret term', afterShotFactor: 'the term after a shot'};
  var aimModsFrom = null, aimMods = null;
  // One node of a modification tree: [packed, value, (min), (max)]. Returns null for anything else,
  // so a descriptor of a shape this build does not know can never throw and never changes a number.
  function aimModifierNode(descr) {
    if (!Array.isArray(descr) || descr.length < 2) return null;
    var packed = Number(descr[0]), value = Number(descr[1]), at = 2, out;
    if (!isFinite(packed) || !isFinite(value)) return null;
    out = {use: (packed >> 2) & 3, value: value, min: null, max: null};
    if (packed & 2) { out.min = Number(descr[at]); at++; }
    if (packed & 1) out.max = Number(descr[at]);
    return out.use >= 1 && out.use <= 3 ? out : null;
  }
  // The modifiers of a battle, read once per battle object. {rules: [{field, param, node}], unknown: [param]}.
  function aimBattleModifiers(battle) {
    if (aimMods && battle === aimModsFrom) return aimMods;
    aimModsFrom = battle;
    aimMods = {rules: [], unknown: [], any: false};
    var list = battle && battle.mode && battle.mode.battleModifiersDescr;
    if (!Array.isArray(list) || !list.length) return aimMods;
    aimMods.any = true;
    list.forEach(function (mod) {
      if (!Array.isArray(mod) || mod.length < 3) { aimMods.unknown.push('a modifier of an unknown shape'); return; }
      var param = String(mod[0]), tree = mod[2], field = AIM_MODIFIER_FIELD[param];
      if (!field) { aimMods.unknown.push(param); return; }
      // Only the tree's root node is applied: a node under a shell or a vehicle filter selects by
      // something the record does not carry (the shell kind the modifier was written for, the vehicle's
      // class or level), so it is named as unknown rather than applied to everything.
      var root = null, filtered = false;
      (Array.isArray(tree) ? tree : []).forEach(function (node) {
        if (!Array.isArray(node) || !node.length) return;
        if (node[0] === 'root') root = aimModifierNode(node[1]);
        else filtered = true;
      });
      if (!root) { aimMods.unknown.push(param); return; }
      if (filtered) aimMods.unknown.push(param + ' (a filtered node of it)');
      aimMods.rules.push({field: field, param: param, node: root});
    });
    return aimMods;
  }
  // The client's own three ways of using a value (UseType: 1 VAL, 2 MUL, 3 ADD), with the parameter's
  // own limits applied exactly as the client's value limiter does.
  function aimModifierApply(rule, value) {
    var node = rule.node, out = node.use === 1 ? node.value : node.use === 2 ? value * node.value : value + node.value;
    if (!isFinite(out)) return value;
    if (node.min !== null && isFinite(node.min)) out = Math.max(out, node.min);
    if (node.max !== null && isFinite(node.max)) out = Math.min(out, node.max);
    return out;
  }
  // The lines the Config tooltip carries when the battle has modifiers of its own ([] when it has none).
  function aimModifierLines() {
    var battle = activeHit && activeHit.vehicle ? null : current;
    var mods = aimBattleModifiers(battle);
    if (!mods.any) return [];
    var mode = battle ? battleModeOf(battle) : null, name = mode && mode.name ? mode.name : 'This mode';
    var at = emuAttacker(activeHit), a = at && at.aim;
    var live = a && a.aimFrom !== 'compact';
    var applied = mods.rules.map(function (r) { return AIM_MODIFIER_WORDS[r.field]; });
    return [name + ' sent this battle ' + (mods.rules.length + mods.unknown.length) + ' modifier'
      + (mods.rules.length + mods.unknown.length === 1 ? '' : 's') + ' of its own.',
      live ? 'The numbers above are the ones this battle was fought with, so they already carry them.'
        : applied.length ? 'This block was rebuilt from the vehicle descriptor, so they are applied here.'
        : 'This block was rebuilt from the vehicle descriptor and carries none of them.',
      !live && applied.length ? '• Applied: ' + applied.join(', ') : null,
      mods.unknown.length ? '• Not applied: ' + mods.unknown.join(', ') + ' - the page does not model '
        + (mods.unknown.length === 1 ? 'it' : 'them') + ' and shows the numbers without' : null];
  }
  // THE CONFIGURATOR TAKES OUT WHAT IT APPLIES ITSELF, AND NOTHING ELSE (S3, 22.09 - the open item "equipment
  // double-counted in the recorded aim block"; corrected by the S3 review the same day). The four miscAttrs
  // factors of a recorded block are not always 1.0 (outputs/vehicle-classes-modes-2026-09-21.md 2.5):
  //   aimFrom 'arena'   a LIVE shooter block (recorder 0.7.14 and later), read from the arena's descriptor: the
  //                     battle's field modifications and, for the player's own shots only, his devices - the
  //                     server strips them from everybody else's descriptor (0 of 1938 enemy blocks carry any).
  //   aimFrom 'compact' a block REBUILT from the compact descriptor (every older record, the target side, a
  //                     browsed vehicle): the devices that descriptor packs, no field modifications.
  // The configuration below applies the user's devices, and applying them on top of recorded ones counted a
  // stabiliser twice - the circle on the move some 23 % too tight. Field modifications are another matter:
  // the configurator has none, so a factor they put in must stay, or an enemy's pair (×1.03 on the circle,
  // ×0.95 on the aiming time, found in 445 enemy blocks) is simply lost. So per factor (aimBaseFactors):
  //   - the vehicle's own lock fixes its devices (aimPolicyFor): the configurator applies none, so what the
  //     record holds is what fought, preset devices included - kept as recorded;
  //   - 'compact': the packed devices alone - 1.0;
  //   - 'arena' with `compactFactors` (the exporter's rebuild of the same compact descriptor, stamp_aim_origin):
  //     live / compact - the packed devices out, the field modifications kept;
  //   - otherwise (the descriptor could not be rebuilt, or data published before aimFrom existed): the
  //     player's own shots cannot be split and start from 1.0; anybody else's hold no devices and stay.
  // The component values - the gun's dispersion and aiming time, the chassis and turret factors, the speeds,
  // the reload, where a mode's battle modifiers act - always stay as recorded. That is the configurator's
  // view alone: the recorded reticle rings come from the shot's own telemetry, and the record itself is
  // never changed. The view inherits everything else from the recorded block, so a field the page reads
  // later still comes through.
  var aimBareFrom = null, aimBareKey = '', aimBare = null;
  var AIM_BARE_FACTORS = ['multFactor', 'additiveFactor', 'aimingTimeFactor', 'reloadTimeFactor'];
  // True when the shooter on screen is the player himself: a recorded hit's own direction says it (the
  // recorder sets 'outgoing' when the attacker is the player's vehicle). A browsed vehicle or a swapped view
  // counts as his too: its block is a rebuild, and his garage vehicle is the one that packs devices.
  function aimShooterIsPlayer(hit) { return !!(hit && (hit.synthetic || hit.direction === 'outgoing')); }
  // THE FIELD MODIFICATION OF CONFIG TAKES THE RECORD'S PLACE (23.09): once anything in its block is on (`field`), the
  // record's own field modification - what the rules above keep - goes too, so the page never counts a field
  // modification on top of one the record already carries; every factor is then the bare vehicle's 1.0. With the
  // block all off, the record's is kept exactly as before.
  function aimBaseFactors(a, own, fixed, field) {
    var packed = a.compactFactors && typeof a.compactFactors === 'object' ? a.compactFactors : null, out = {};
    AIM_BARE_FACTORS.forEach(function (k) {
      var v = Number(a[k]), c = packed ? Number(packed[k]) : NaN;
      if (!(v > 0 && isFinite(v))) out[k] = 1;
      else if (fixed) out[k] = v;
      else if (field || a.aimFrom === 'compact') out[k] = 1;
      else if (c > 0 && isFinite(c)) out[k] = v / c;
      else out[k] = own ? 1 : v;
    });
    return out;
  }
  // ===== THE SHOOTER'S EMULATED GUN: ONE OWNER (24.09) =====
  // The user, 24.09: "WZ-55 has two guns, a single-shot one and a magazine one; I change the gun in the middle of the
  // mode and the gun type does not change... on a gun change everything must be reset and rebuilt for the new gun". The
  // emulation read the RECORDED gun (hit.attacker) while the characteristics panel's gun chip and Config's Turret row
  // picked a pair of their own (aimStore.pairs, per type): two sources of one fact. Now the pair picked for this type is
  // THE input of the emulation - the recorded gun where none is picked, or the pick is the recorded gun itself:
  //   - emuIndexes(): the recorded pair (TTX.match) and the pair the emulation fires, counted once per file, shooter
  //     and pick (the panel, the chip, the Turret row and every block read take them from here);
  //   - emuAttacker(hit): the attacker every emulation reader takes - the record's own, or a view of it carrying the
  //     picked pair's gun and turret (emuAimView), memoised, so its block is one object until the input changes;
  //   - emuSync()/emuChanged(): the one door a change comes through - a new shooter (syncShooterMods), his file coming
  //     (ttxSync, ttxRefresh), a gun or a turret picked (ttxChoose): a new gun starts the run over (resetAimRun: loaded,
  //     cold, aimed, the mechanic from its record), its shells come into the list (emuShellList) and the one finisher
  //     paints the scene (sceneShown).
  // The recorded shot keeps its own figures: the recorded and the nominal ring, the tracer, the hit's shell and result.
  var emuIdx = {t: null, at: null, key: null, rec: -1, i: -1}, emuMemo = null, emuKey = '';
  function emuIndexes() {
    var at = activeHit && activeHit.attacker || null, t = TTX && ttxData && at && String(at.type || '') === ttxType ? ttxData : null;
    var key = t ? aimStore.pairs[ttxType] || '' : '';
    if (emuIdx.t !== t || emuIdx.at !== at || emuIdx.key !== key) {
      var rec = t ? TTX.match(t, at) : -1, i = key && rec >= 0 ? TTX.pairIndex(t, key) : -1;
      emuIdx = {t: t, at: at, key: key, rec: rec, i: i >= 0 ? i : rec};
    }
    return emuIdx;
  }
  // The fields of the HULL, not of the gun or the turret: the recorded vehicle's own. It keeps its chassis when its gun
  // changes (the file's pairs all stand on the best one), and a live block carries the battle's modifiers on them.
  var EMU_HULL_FIELDS = ['movementFactor', 'rotationFactor', 'hullRotationSpeed', 'speedForward', 'speedBackward', 'hullAiming'];
  // One block of the picked pair as the emulation reads it: the file's (the gun, the turret, the reload, the mechanics -
  // aim_block of that very pair), with the record's hull fields (`hull`, when the record has a block of this mode) and
  // the record's four miscAttrs factors, aimFrom and compactFactors (`rec`) - the field modifications, the devices and the
  // battle are the vehicle's, not the gun's; the same overlay modeAimOf lays on the file's second block. A live record
  // already carries the battle's modifiers and aimBlockData adds them only to a rebuilt block, so here they go on the
  // file's own fields. No second formula: every reader reads this block as it reads a recorded one.
  function emuAimView(src, rec, hull, mods) {
    if (!(src && src.dispersion > 0)) return null;
    var view = Object.assign({}, src);
    if (hull) EMU_HULL_FIELDS.forEach(function (k) { if (hull[k] !== undefined) view[k] = hull[k]; else delete view[k]; });
    AIM_BARE_FACTORS.forEach(function (k) { if (rec[k] !== undefined) view[k] = rec[k]; else delete view[k]; });
    if (rec.aimFrom) view.aimFrom = rec.aimFrom; else delete view.aimFrom;
    if (rec.compactFactors) view.compactFactors = rec.compactFactors; else delete view.compactFactors;
    if (mods && rec.aimFrom !== 'compact') mods.rules.forEach(function (r) {
      if (hull && EMU_HULL_FIELDS.indexOf(r.field) >= 0) return;
      var v = Number(view[r.field]);
      if (isFinite(v)) view[r.field] = aimModifierApply(r, v);
    });
    return view;
  }
  function emuAttacker(hit) {
    var at = hit && hit.attacker;
    if (!at || hit !== activeHit || !(at.aim && at.aim.dispersion > 0)) return at;
    var x = emuIndexes();
    if (x.i < 0 || x.i === x.rec) return at;
    var battle = activeHit.vehicle ? null : current, mods = aimBattleModifiers(battle);
    mods = mods && mods.rules.length ? mods : null;
    if (!emuMemo || emuMemo.at !== at || emuMemo.t !== x.t || emuMemo.i !== x.i || emuMemo.mods !== mods) {
      var pair = x.t.configs[x.i], mode = at.vehicleMode === 1 ? 1 : 0, second = pair.modeAim && pair.modeAim.dispersion > 0 ? pair.modeAim : null;
      // The recorded block is the recorded mode's (vehicleMode), the record's modeAim the other's: the pair's blocks go
      // the same way, each with the hull of the record's block of its mode. A record without a second block gets none
      // here either: modeAimOf then takes the pair's from the file under ✸, exactly as it does for the recorded gun.
      var own = mode === 1 && second ? second : pair.aim, other = second ? (mode === 1 ? pair.aim : second) : null;
      var recOther = at.modeAim && at.modeAim.dispersion > 0 && (at.modeAimMode === 0 || at.modeAimMode === 1) ? at.modeAim : null;
      var view = Object.assign({}, at, {aim: emuAimView(own, at.aim, at.aim, mods), gunName: pair.gun, gun: pair.gunUserString || pair.gun,
        turretName: ((x.t.turrets || [])[pair.turret] || {}).name || at.turretName, emuPair: x.i});
      var otherView = other && recOther ? emuAimView(other, at.aim, recOther, mods) : null;
      if (otherView) { view.modeAim = otherView; view.modeAimMode = 1 - mode; }
      else { delete view.modeAim; delete view.modeAimMode; }
      emuMemo = {at: at, t: x.t, i: x.i, mods: mods, view: view.aim ? view : at};
    }
    return emuMemo.view;
  }
  // What the run is for: the shooter's type and the gun it fires - the picked pair, else the recorded gun.
  function emuKeyNow() {
    var at = activeHit && activeHit.attacker, x = emuIndexes();
    if (!at) return '';
    return String(at.type || '') + '|' + (x.i >= 0 && x.i !== x.rec ? 'pair:' + TTX.pairKey(x.t, x.i)
      : 'rec:' + String(at.gunName || at.gun || '') + '|' + String(at.turretName || ''));
  }
  // A new gun: the run starts over for it, exactly as for a new shooter. True when the gun changed.
  function emuSync() {
    var key = emuKeyNow();
    if (key === emuKey) return false;
    emuKey = key;
    resetAimRun();
    return true;
  }
  // The gun changed with the scene standing - a gun or a turret picked, the shooter's file come: the run starts over,
  // the words of the reload and the shells follow the new gun, and the one finisher paints everything that depends on it.
  function emuChanged() {
    hpFollow();   // the shooter's file or pair came: the HP of a vehicle that is the shooter himself follows (BACKLOG 100)
    if (!activeHit || !emuSync()) { ttxPaint(); return; }
    sceneBuild = true;
    try { paintAimMechanics(); emuShells(); }
    finally { sceneBuild = false; }
    sceneShown();
  }
  // THE SHELLS OF THE EMULATED GUN (24.09). A picked gun that is not the recorded one brings its own shells - the file's
  // (shells[gun], or the pair's own list), the same objects a record's availableShells are - after the record's in the
  // list, each tagged with its gun; the record's stay, so the hit's own shell is still there to compare. The same gun on
  // another turret brings none: it fires the same shells. emuShellGun names the gun whose shells were added ('' none).
  var emuShellGun = '';
  function emuShellList() {
    var base = shotContext ? shotContext.choices : [], x = emuIndexes();
    var pair = x.i >= 0 && x.i !== x.rec ? x.t.configs[x.i] : null, recPair = pair ? x.t.configs[x.rec] : null;
    var shells = pair ? ttxShellsOf(x.t, pair) : [];
    if (!pair || !shells.length || (pair.gun === recPair.gun && shells === ttxShellsOf(x.t, recPair))) { emuShellGun = ''; return base; }
    emuShellGun = pair.gun;
    return base.concat(shells.map(function (s) { return Object.assign({}, s, {emuGun: pair.gun, emuGunName: pair.gunUserString || pair.gun}); }));
  }
  // The shell on screen belongs to the gun the emulation fires. With another gun's shells in the list, a shell of the
  // record's gun gives way to that gun's of the same type, else to its first; back on the recorded gun, a shell of the
  // gun that went gives way to the hit's own, else to the record's of the same type, else to its first. '' when the
  // shell `was` (or the manual `kind`) already belongs to it, or the gun has no shell to take.
  function emuShellPick(was, kind) {
    var gun = emuShellGun, mine = function (c) { return (c.emuGun || '') === gun && !(Number(c.gunInstallation) > 0); };
    if (was && (was.emuGun || '') === gun) return '';
    if (!was && !gun) return '';
    if (!gun && shotContext && shotContext.index >= 0) return 'saved:' + shotContext.index;
    var want = was ? was.kind : kind, k = candidates.findIndex(function (c) { return mine(c) && c.kind === want; });
    if (k < 0) k = candidates.findIndex(mine);
    return k >= 0 ? 'saved:' + k : '';
  }
  // The gun changed with the scene standing (emuChanged): the list is taken again and the shell on screen follows it.
  function emuShells() {
    var choice = $('shell-choice'), value = choice.value, was = value.indexOf('saved:') === 0 ? candidates[Number(value.slice(6))] || null : null;
    candidates = emuShellList();
    paintShellLists(activeHit);
    var k = was ? candidates.indexOf(was) : -1;
    if (k < 0 && was && was.emuGun) k = candidates.findIndex(function (c) { return c.emuGun === was.emuGun && c.kind === was.kind && c.name === was.name && c.caliber === was.caliber; });
    // A manual shell is the user's own figures: it stays whatever the gun.
    var pick = was ? emuShellPick(k >= 0 ? candidates[k] : was, '') : '';
    choice.value = pick || (k >= 0 ? 'saved:' + k : was ? (shotContext && shotContext.index >= 0 ? 'saved:' + shotContext.index : candidates.length ? 'saved:0' : 'ARMOR_PIERCING') : value);
    selectShell();
  }
  // THE SHOOTER'S CIRCLE IN THE MODE THE SHOT WAS FIRED IN (B5, 23.09). A vehicle built twice changes its circle in
  // the second mode far more often than its shells - 34 of the client's 79 siege files (the Strv 107-12 0.29 -> 0.24
  // m/100 m and 3.0 -> 1.0 s, the Contriver's salvo 0.33 -> 1.1 and afterShot 4 -> 8) - while the recorded block is the
  // one of the descriptor the client handed over, DEFAULT for anybody else's vehicle. Since the build after 0.7.28 the
  // recorder writes the other descriptor's block beside it (attacker.modeAim, the mode in modeAimMode); the shot's own
  // mode is its siege state - the tracer's, the instant it left the barrel, before the one the impact carries, the
  // precedence the shell's mode already uses (shot-context.js). With or without ✸ (23.09: the recorded ring of a
  // siege shot is the siege circle too); for every record without the block, the recorded block exactly as before. The configurator reads the mode block with the recorded
  // block's provenance (aimFrom, compactFactors): both come from the same descriptor and the same devices.
  // `want` (BACKLOG 37): the mode the ✸ layer puts the shooter in - the Strv 107-12's pillbox is the siege mode whatever
  // the shot was recorded in (xiSiegeMode); undefined, the recorded mode decides as before.
  var aimModeFrom = null, aimModeView = null, modeTtxView = null;
  // THE OTHER MODE'S BLOCK (23.09, outputs/second-modes-2026-09-23.md 5.2 p. 3): {block, mode, from}, or null.
  //   1. the record's own attacker.modeAim (the recorder since the build after 0.7.28; an older record gets it at
  //      publish, exporter.fix_mode_blocks);
  //   2. under ✸, or with `file` (the mode button pressed in plain view, or asked whether a second block exists at all,
  //      27.09), the second block of the shooter's pair in his characteristics file (configs[k].modeAim, the pair
  //      the emulator fires - ttxEmuIndex), with the recorded block's own four miscAttrs factors, aimFrom and
  //      compactFactors laid over it: the field modifications and the battle's modifiers are the same in both modes.
  //      A shot recorded in the siege mode (vehicleMode 1) gets the file's first block as its other one. A recorded
  //      hit in plain view, the button untouched, keeps the recorded block exactly as before.
  // The block carries everything itself - circle, aiming, stabilisation, after-shot term, top speed, hull and turret
  // traverse, reload, burst - so there is no second formula anywhere: whoever reads a block reads this one too.
  function modeAimOf(hit, file) {
    var at = emuAttacker(hit), a = at && at.aim, m = at && at.modeAim;
    if (!(a && a.dispersion > 0)) return null;
    if (m && m.dispersion > 0 && (at.modeAimMode === 0 || at.modeAimMode === 1)) return {block: m, mode: at.modeAimMode, from: 'record'};
    if (!(file || funOn()) || hit !== activeHit || !ttxData || !TTX) return null;
    // The pair is looked up once per file, shooter and pick (emuIndexes), not on every read of the block (several a frame).
    var i = emuIndexes().i, pair = i >= 0 ? ttxData.configs[i] : null;
    if (!pair || !(pair.modeAim && pair.modeAim.dispersion > 0) || !(pair.aim && pair.aim.dispersion > 0)) return null;
    var own = at.vehicleMode === 1 ? 1 : 0, src = own === 1 ? pair.aim : pair.modeAim;
    if (!modeTtxView || modeTtxView.a !== a || modeTtxView.src !== src) {
      var view = Object.assign({}, src);
      AIM_BARE_FACTORS.forEach(function (k) { if (a[k] !== undefined) view[k] = a[k]; else delete view[k]; });
      if (a.aimFrom) view.aimFrom = a.aimFrom;
      if (a.compactFactors) view.compactFactors = a.compactFactors; else delete view.compactFactors;
      modeTtxView = {a: a, src: src, view: view};
    }
    return {block: modeTtxView.view, mode: 1 - own, from: 'ttx'};
  }
  // The shooter's mode at the recorded shot: the tracer's siege state, else the one at the impact; null unknown.
  // VEHICLE_SIEGE_STATE: 0 and 1 are the default mode, 2 and up the siege one (constants.pyc 4166-4182).
  function recordedMode(hit, at) {
    var tracer = hit === activeHit && shotContext ? shotContext.tracer : null;
    var siege = tracer && Number.isFinite(tracer.siegeState) ? tracer.siegeState : at && at.siegeStateAtImpact;
    return Number.isFinite(siege) ? (siege <= 1 ? 0 : 1) : null;
  }
  // Where the RECORDED shot left from the recorded shooter's joint: the block of its mode then (the record's 'aim' or
  // its 'modeAim'), the second gun's block for a round of installation 1, the barrel of the tracer's gunIndex (0
  // without one). The record view's camera stands at that shot's position; the viewer takes this off it (aimMuzzle).
  function recordedOffset(hit) {
    var at = hit && hit.attacker, tracer = hit === activeHit && shotContext ? shotContext.tracer : null;
    if (!at || !tracer) return null;
    var mode = recordedMode(hit, at), block = at.aim;
    if (mode !== null && mode !== at.vehicleMode && at.modeAimMode === mode && at.modeAim) block = at.modeAim;
    if (block && Number(tracer.gunInstallationIndex) === 1) block = block.secondary;
    var list = block && Array.isArray(block.shotOffsets) && block.shotOffsets.length ? block.shotOffsets : null;
    var i = Number.isFinite(Number(tracer.gunIndex)) ? Number(tracer.gunIndex) : 0;
    return list ? list[((i % list.length) + list.length) % list.length] : null;
  }
  function aimOfHit(hit, want, file) {
    var at = emuAttacker(hit), a = at && at.aim, sec = modeAimOf(hit, file), m = sec && sec.block;
    if (!m || !(m.dispersion > 0) || !(a && a.dispersion > 0)) return a;
    var mode = want;
    if (mode !== 0 && mode !== 1) {
      mode = recordedMode(hit, at);
      if (mode === null) return a;
    }
    if (mode !== sec.mode || mode === at.vehicleMode) return a;
    if (aimModeFrom !== m || !aimModeView || aimModeView.base !== a) {
      aimModeFrom = m;
      aimModeView = {base: a, view: Object.assign({}, m, {aimFrom: m.aimFrom || a.aimFrom, compactFactors: m.compactFactors || a.compactFactors})};
    }
    return aimModeView.view;
  }
  function aimBlockData() {
    // The mode button's mode or second gun may be in force (xiSiegeMode, xiAim: BACKLOG 37; in plain view too since
    // 27.09, starting from the recorded mode - so an untouched recorded hit gets the recorded block as before).
    var xm = xiNow(), a = xiAim(xiAimOfHit(activeHit, xm), xm);
    if (!(a && a.dispersion > 0)) return null;
    var own = aimShooterIsPlayer(activeHit), fixed = aimForbidden('devices'), field = aimFieldOn();
    var key = (own ? 'own' : 'other') + (fixed ? '|fixed' : '') + (field ? '|field' : '');
    // A block REBUILT from the compact descriptor knows nothing of the battle's own modifiers, so they go
    // on here (aimModifiers above); a live block was already built with them and is left alone.
    var battle = activeHit && activeHit.vehicle ? null : current;
    var mods = a.aimFrom === 'compact' ? aimBattleModifiers(battle) : null;
    if (mods && !mods.rules.length) mods = null;
    key += mods ? '|mods' : '';
    if (a !== aimBareFrom || key !== aimBareKey) {
      var base = aimBaseFactors(a, own, fixed, field);
      aimBareFrom = a; aimBareKey = key; aimBare = Object.create(a);
      AIM_BARE_FACTORS.forEach(function (k) { aimBare[k] = base[k]; });
      if (mods) mods.rules.forEach(function (r) {
        var v = Number(aimBare[r.field]);
        if (isFinite(v)) aimBare[r.field] = aimModifierApply(r, v);
      });
    }
    return aimBare;
  }
  // What the configuration KEEPS of the record's own four factors - the field modifications it does not set
  // itself (aimBaseFactors above) - in words, for the Config button's tooltip, or ''. Nothing when the game
  // fixes this vehicle's equipment: the record's own then stays in whole, and the tooltip says so already.
  var AIM_CARRIED_WORDS = {multFactor: 'the circle', additiveFactor: 'the movement terms',
    aimingTimeFactor: 'the aiming time', reloadTimeFactor: 'the reload'};
  function aimKept() {
    if (aimSide === AIM_TARGET) return '';   // the target's figures are its file's: no recorded block to keep from
    var base = aimBlockData(), kept = [];
    if (!base || aimForbidden('devices')) return '';
    AIM_BARE_FACTORS.forEach(function (k) {
      var b = Number(base[k]);
      if (b > 0 && isFinite(b) && Math.abs(b - 1) > 1e-6) kept.push('×' + aimNum(b) + ' on ' + AIM_CARRIED_WORDS[k]);
    });
    return kept.join(', ');
  }
  // --- Driving the shooter ----------------------------------------------------------------------
  // With the emulation on, W A S D move the vehicle, the turret chases the cursor at its own rotation
  // speed and a click is a shot. A frame loop runs only while something is actually changing - a key
  // held, the vehicle still rolling, the circle still settling, the turret still catching up, a
  // reload running - and stops itself as soon as everything is at rest. It never touches the GPU
  // composition: only the circle's line and the figures on the two info panels are redrawn.
  var aimOn = false, aimKeys = {}, aimClock = 0, aimMove = null, aimNow = null;
  // The aim block the ring was last computed on (sceneShown compares it with the block of a new scene, audit PD-03).
  var aimNowBlock = null;
  var aimReload = null, aimClip = 0, aimClipSize = 1, aimShot = null, aimLastState = null;
  // The barrel the next round leaves (26.09, fields audit P4): a multi-barrel gun's rounds take its barrels in turn
  // (the records' own tracers: gunIndex 0, 1, 0, 1 - 100 of 127 successive pairs, the rest a tracer not seen), from 0.
  var aimBarrel = 0;
  // The virtual hull heading, in radians, kept for this session only (user, 20.09): A and D turn it,
  // the gun goes with it and the turret chases back to the crosshair. Reset whenever the run is reset.
  var aimHeading = 0;
  // The live figure of the aiming ring (user, 20.09: 'see the percentage in the circle all the time'). A
  // full integral is 1024 rays - tens of milliseconds - so while anything moves it is a coarse 256-ray one
  // at most every 120 ms, and the fine one runs once when the shooter, the turret and the cursor rest.
  // SLICED (27.09, frame-smoothness): on a heavy model a ray costs ~80 us, so the coarse figure took ~20 ms of one frame
  // every 120 ms and the fine one ~80 ms - the ring stuttered. A figure is now a job (viewer.liveAimSampler: the ring as it
  // stood when the job began, the running sums) taken AIM_EST_SLICE ms per animation frame at most, the first slice at
  // once - on a light model the whole figure, as before. It lags a few frames on a heavy one; the rays, their order and the
  // sums are the one-piece integral's, so the figure it lands on is the same to the bit. aimEstAt is when the last job began.
  var aimEst = null, aimEstAt = 0, aimEstFine = false;
  var AIM_EST_SLICE = 3;
  // aimJob: {s: sampler, fine, shell} of the live figure being taken; aimShotJob: the same for the last shot's own figure.
  // aimFrameT is the animation frame now running (its timestamp), aimSliceT the frame the last slice ran in: one slice a frame.
  var aimJob = null, aimShotJob = null, aimFrameT, aimSliceT;
  // The shot's figure while its job runs: no text, so its tile stays away for those few frames (circleText).
  var AIM_FIGURE_PENDING = {alpha: false, low: NaN};
  // The figure of the STANDING ring of the hit on screen - the recorded reticle, or the nominal estimate
  // when the hit has no reticle of its own (user, 20.09). Computed in shotStats(), where the saved circle
  // is sampled anyway for the reticle tile, and printed on the hit-line panel whenever that ring is the
  // one on the model: an emulated shot replaces the ring and the line together.
  var aimRecorded = null;
  // The pointer: aimDown says the button is down on a shot (not on a drag), aimBurst that the press has
  // grown into a held burst, aimClipDry that the clip ran out and nothing more fires until the release.
  var aimDown = false, aimBurst = false, aimHoldTimer = 0, aimClipDry = false;
  var aimLive = false, aimCursor = '';
  // aimCentred: the Config popover is open and the viewer holds the aim on the middle of the model.
  var aimCentred = false;
  // A press longer than this is a burst, a shorter one a single shot (user, 20.09) - in the ✸ mode only: with it
  // off a held button never fires, so a hesitant orbit does not shoot and move the tracer (user, 25.09). Milliseconds
  // of wall clock through window.setTimeout, not a count of frames, so a slow scene does not lengthen the tap.
  var AIM_HOLD_MS = 250;
  var AIM_KEYS = {KeyW: 'forward', KeyS: 'back', KeyA: 'left', KeyD: 'right'};
  // MANUAL MOTION (user, 27.09): the drive tile's popover sets the shooter's motion by hand, to compare what the equipment does
  // to the circle on the move in a steady, repeatable state instead of driving with W A S D. Two shares, 0-100 %, of the
  // shooter's CURRENT top figures - the forward speed and the hull traverse (ArmorBallistics.motionLimits, with Config and the
  // mode in force) - so 100 % stays the top whatever Config or a second mode makes it. The shares are the one fact kept (per
  // viewer, SIDEBAR_KEY 'manual') and every next shooter inherits them; the absolute figures are derived. They feed the circle's
  // movement and hull terms only: the model on screen neither drives nor turns, and the turret follows the cursor as always
  // (no turret slider: a set rate would fight the mouse). Any of W A S D ends it (the shares stay for the next time). No
  // reverse and no sign: the direction changes none of the circle's terms.
  var aimManual = {on: false, speed: 0, hull: 0};
  var AIM_MANUAL_KEYS = ['speed', 'hull'];
  // The game's CEF and a non-Latin keyboard layout both have to work, so the physical key is preferred
  // and the typed character is the fallback for a browser without KeyboardEvent.code.
  function aimKeyName(e) {
    if (e.code && AIM_KEYS[e.code]) return AIM_KEYS[e.code];
    var k = String(e.key || '').toLowerCase();
    return k === 'w' ? 'forward' : k === 's' ? 'back' : k === 'a' ? 'left' : k === 'd' ? 'right' : '';
  }
  function aimHeld() { return !!(aimKeys.forward || aimKeys.back || aimKeys.left || aimKeys.right); }
  function aimSeconds() { return (window.performance && performance.now ? performance.now() : Date.now()) / 1000; }
  function aimReloadLeft() { return aimReload ? Math.max(0, aimReload.until - aimSeconds()) : 0; }
  // How much of the running reload (or clip interval) is behind us, 0..1 - and that is how much of the
  // aiming ring is drawn (user, 20.09). null means the gun is loaded, so the ring is whole; a reload that
  // has run out is null too, even before the frame loop drops it.
  function aimReloadPart() {
    if (!aimReload || !(aimReload.until > aimReload.at)) return null;
    var part = (aimSeconds() - aimReload.at) / (aimReload.until - aimReload.at);
    return part >= 1 ? null : part > 0 ? part : 0;
  }
  function aimClipRounds() { return clipRoundsOf(ArmorBallistics.reloadSeconds(aimBlockData(), aimModifiers())); }
  // The rounds the emulation loads, off a reload the caller has: a clip needs a gap between its rounds, or it
  // is fired as a single-shot gun.
  function clipRoundsOf(rl) { return rl && rl.shots > 1 && rl.interval > 0 ? rl.shots : 1; }
  // The gun loaded in full with nothing loading: a new shooter, the emulation starting over, a rule switched, a
  // press under the simplified rule. `rounds` when the caller has the clip size already. Every reset of the load ends
  // here, so this is where the sound is told of one (aimSoundTell, 08.10).
  function aimLoadFull(rounds) { aimClipSize = rounds || aimClipRounds(); aimClip = aimClipSize; aimRefill = null; aimSoundTell(); }
  // THE AIM LOOP AND THE FIGURE'S SLICES ARE TASKS OF THE PAGE'S ONE FRAME LOOP (28.09, frame-sync; web/frame.js): they run
  // after the camera and the hover of their frame and before its render, so the ring a frame draws is the one computed in it.
  // Made when first asked for: the module may ask before it has run down to here.
  var aimLoopTask = null, aimSliceTask = null;
  function aimLoop() { return aimLoopTask || (aimLoopTask = window.BullbaFrame.task('aim', 'aimTick', aimTick)); }
  function aimSlices() { return aimSliceTask || (aimSliceTask = window.BullbaFrame.task('figure', 'aimEstTick', aimEstTick)); }
  function startAimLoop() {
    if (!aimOn) return;
    aimLoop().want();
  }
  function stopAimLoop() { aimLoop().cancel(); aimClock = 0; }
  // `hullMax` rides along for the turn indicator only: it is the hull's top rotation speed with this
  // build, which is what the arc's length is measured against. The ballistics read speed/hullTurn/turretTurn.
  // Manual motion (27.09) stands in for the keys' motion; its turret term is the one the frame loop's chase gives a hull
  // turning under a cursor at rest (the same ArmorBallistics.turretChase).
  function aimState() {
    if (aimManual.on) {
      var a = aimBlockData(), mods = aimHeated(aimModifiers()), mv = aimManualMove(a, mods);
      return {speed: mv.speed, hullTurn: mv.hullTurn, hullMax: mv.hullMax,
              turretTurn: mv.hullTurn ? ArmorBallistics.turretChase(0, mv.hullTurn, a, mods, 1 / 60, false).turretTurn : 0};
    }
    return {speed: aimMove ? aimMove.speed : 0, hullTurn: aimMove ? aimMove.hullTurn : 0,
            hullMax: aimMove ? aimMove.hullMax : 0, turretTurn: 0};
  }
  // Where the next round leaves, from the gun's joint (the camera): the block's shotOffsets, one per barrel, taken in
  // turn (aimBarrel) - the viewer's aimMuzzle turns it with the turret. null for a gun without one (exporter.shot_offsets).
  function aimOffsetNow(a) {
    var list = a && Array.isArray(a.shotOffsets) && a.shotOffsets.length ? a.shotOffsets : null;
    return list ? list[aimBarrel % list.length] : null;
  }
  // aimFrameT names the animation frame while its callbacks run, and only then: the figure takes one slice a frame, and an
  // event between two frames (a press, a key) is a task of its own.
  function aimTick(t) { aimFrameT = t; if (host.activity) host.activity('emulation'); try { aimTickRun(); } finally { aimFrameT = undefined; } }
  function aimTickRun() {
    var a = aimBlockData();
    if (!aimLive || !a || !viewer || !viewer.liveRadius100) { aimClock = 0; return; }
    if (viewer.setAimOffset) viewer.setAimOffset(aimOffsetNow(a));
    // A DRAG PAUSES THE EMULATION (user, 20.09). While the user turns the model, the turret or the gun,
    // no time passes for the shooter: no key is acted on, the turret does not chase and the circle is
    // left alone. The keys themselves are still tracked, or a key released during the drag would stay
    // down for ever; dropping the clock makes the first frame after the drag a zero-length one, so
    // everything resumes from exactly the state it was paused in.
    // A pointer held for a burst keeps the viewer's `dragging` flag up although nothing is being dragged,
    // so the hold is excluded here or the shooter would freeze for the whole burst.
    if (viewer.dragging && !viewer.aimHold) { aimClock = 0; startAimLoop(); return; }
    // The step is the FRAME's time (28.09, frame-sync): the animation frame's own time stamp, not the clock read somewhere inside
    // it - that one moved with whatever ran before this task in the frame, and the turret's chase and the ring then went by
    // uneven steps at an even 60 frames/s. Outside a frame (a harness calling the loop directly) the clock, as before.
    var now = aimFrameT !== undefined ? aimFrameT / 1000 : aimSeconds(), dt = aimClock ? Math.max(0, now - aimClock) : 0; aimClock = now;
    // The first frame after the loop slept (settled and caught) has no time span: chasing the cursor over a
    // zero-length step would ask the turret for its full speed and bloom the ring as if it had fired (user,
    // 20.09: 'a shot without a shot, exactly when it had settled and I moved the mouse'). Count that frame
    // as one nominal frame instead.
    if (!dt) dt = 1 / 60;   // one nominal frame, never a zero step
    var mods = aimHeated(aimModifiers());
    // The gun's sector of this frame (under ✸ a static gun is held on the hull's axis while driving or switching the
    // mode) and the keys the vehicle drives by (aimKeysNow: the second modes' rules and the autorotation past the sector).
    var yawLimits = aimYawLimits(a), manual = aimManual.on;
    // Manual motion: the motion set by hand, with no ramp - it is a steady state, and the circle settles to it by the client's
    // own law below (aimStep: an instant rise, a fall by the aiming time).
    aimMove = manual ? aimManualMove(a, mods) : ArmorBallistics.moveStep(aimMove, aimKeysNow(yawLimits), a, mods, dt);
    xiMotion(aimMove.speed);   // the Leopard 120 V's stacks build only below their speed (nothing for other vehicles)
    // The hull turns first and TAKES THE GUN WITH IT (user, 20.09): the aim point swings around the
    // shooter by hullTurn·dt, opening a gap to the crosshair, and the turret below spends what the hull
    // left it on closing that gap again. So holding A with the cursor still drags the ring sideways and
    // the turret pulls it back.
    var swung = false;
    // A hull turned by hand does not carry the gun round (27.09): the model stands, and a hull turning for ever would make the
    // scene unusable. The turret chase below still sees the hull's turn, unswung: holding the aim against it costs the turret
    // its rate - the term the keys give a turning hull - and the rest of the turret's speed follows the cursor.
    if (aimMove.hullTurn && !manual) {
      aimHeading += aimMove.hullTurn * dt;
      swung = !!(viewer.turnAim && viewer.turnAim(aimMove.hullTurn * dt));
    }
    // The gun turns only within the shooter's horizontal sector (BACKLOG 40): the gap is the one to the point it can
    // reach, so a gun stopped at its limit has none to close and puts no turret term into the circle - the hull,
    // turned by A or D, carries it on (viewer.aimReach), under ✸ the autorotation too.
    // The yaw is the turret's and the only part the circle's turret term sees; the elevation goes at the gun's own
    // speed (26.09, fields audit P2: VehicleGunRotator.__rotate, getNextGunPitch).
    var chase = ArmorBallistics.turretChase(viewer.aimGap(yawLimits), aimMove.hullTurn, a, mods, dt, swung);
    // `turned`: the gun really moved in this frame (chaseAim says so for anything above a micro-radian).
    var turned = (chase.step > 0 || chase.pitchStep > 0) && !!viewer.chaseAim(chase.step, yawLimits, chase.pitchStep);
    var state = {speed: aimMove.speed, hullTurn: aimMove.hullTurn, hullMax: aimMove.hullMax, turretTurn: chase.turretTurn};
    autoHold(a, state);   // ✸: an automatic gun's stream keeps its term in the circle (nothing otherwise)
    aimNow = ArmorBallistics.aimStep(aimNow, state, a, mods, dt); aimNowBlock = a;
    // ✸: the rest of a gun's burst goes out on its own, one round per burst interval, button down or not.
    if (burstLeft > 0) { if (aimReloadLeft() <= 0 && !heatLocked()) burstNext(); }
    // The next shot of a held burst, the moment the cooldown is over. The recoil of the shot just fired is
    // already in `aimNow`, so a gun that cannot settle between two rounds fires the second one wider -
    // which is the whole point of the feature for autoloaders.
    else if (aimBurst && aimDown && !aimClipDry && aimReloadLeft() <= 0 && gunFree()) fireShot();
    // Under ✸ real reload the reload runs on after the release (without it a released button has no reload
    // at all, so this never happens). A shooter at rest with a settled ring and nothing but that countdown
    // running needs only the ring's fill and the panel each frame: the ring's figure cannot have changed, so
    // the coarse integral paintAim takes every 120 ms is not taken again and again for nothing.
    if (!aimDown && !aimHeld() && aimReloadLeft() > 0 && aimMove.resting && chase.caught && !turned && aimNow && aimNow.settled) {
      if (viewer.setAimReload) viewer.setAimReload(aimReloadPart());
      viewer.setLiveAim(aimNow.radius100);
      paintGunLoad();
      startAimLoop();
      return;
    }
    paintAim(state);
    var reloading = aimReloadLeft() > 0;
    // A frame in which the turret caught the cursor is not a resting frame, although it reads as one: the
    // turret's speed of this frame rose the ring INSTANTLY to that state's ideal, and aimStep calls a
    // factor sitting on its ideal `settled`. Sleeping here left the ring bloomed and its figure stale
    // until the next mouse move (optimisation plan 21.09, §8.3). So the loop runs on for as long as the
    // gun moves; the next frame has no turret speed, the ring decays from the bloom, and the fine figure
    // is taken once, when it is really at rest - the coarse one keeps its 120 ms pace meanwhile.
    if (aimHeld() || !aimMove.resting || reloading || !chase.caught || turned || (aimBurst && aimDown && !aimClipDry) || burstLeft > 0 || (aimNow && !aimNow.settled)) startAimLoop();
    else { aimClock = 0; if (reloadJustFinished()) paintAim(state); if (!aimEstFine) { estimateLive(true); paintCircleLines(); } }
  }
  // The shooter's horizontal sector, [left, right] radians with the left one negative - gun.turretYawLimits of the
  // block in force (exporter.aim_block since 23.09; an older record gets it at publish from its compact descriptor) -
  // or null for a gun that turns all the way round. A pair that spans the whole circle (nine turrets carry -180 180)
  // is no limit either.
  // UNDER ✸, A GUN WITH A STATIC YAW (23.09, the 14 tank destroyers with gun.staticTurretYaw) is held on the hull's
  // axis while a key of W A S D is held or the mode switches - the client's VehicleGunRotator collapses its limits to
  // (staticTurretYaw, staticTurretYaw) then (hasMovingFlags, SWITCHING; a dead engine or track too, not modelled) - and
  // moves in its sector standing. The chase brings it there at the turret's speed, its term in the circle by the block.
  var AIM_STATIC_YAW = [0, 0];
  function aimYawLimits(a) {
    var st = a && funOn() && a.staticTurretYaw !== undefined && a.staticTurretYaw !== null ? Number(a.staticTurretYaw) : NaN;
    if (isFinite(st) && (aimHeld() || aimManualMoving() || xiSwitching())) { AIM_STATIC_YAW[0] = st; AIM_STATIC_YAW[1] = st; return AIM_STATIC_YAW; }
    var l = a && a.turretYawLimits;
    if (!Array.isArray(l) || l.length !== 2) return null;
    var lo = Number(l[0]), hi = Number(l[1]);
    return isFinite(lo) && isFinite(hi) && hi > lo && hi - lo < 2 * Math.PI - 1e-6 ? l : null;
  }
  // THE KEYS THE VEHICLE DRIVES BY (23.09, outputs/second-modes-2026-09-23.md 5.2 p. 4, 6, 10). The second modes' rules
  // are ✸ only; the autorotation is the game's own mechanic and runs with ✸ off too (user, 25.09: off ✸ the gun stopped at
  // its sector and the ring stood still against an invisible wall while the cursor went on).
  //   - a mode switch with stopEngineOnSwitch stops the vehicle: no key at all (the speed dies by the brake, the turn by
  //     its own ramp) - updateSiegeStateStatus drops the movement keys;
  //   - a French wheeled vehicle that cannot turn on the spot does not turn standing (below 0.1 km/h A and D do nothing,
  //     the client's help);
  //   - THE AUTOROTATION: with a sector and neither A nor D held, the hull turns itself towards a cursor past the sector -
  //     the client sends the aim to the server (trackRelativePointWithGun) and the server turns the hull, at the hull's
  //     own traverse (derived: the client has no other). A virtual key of moveStep, so the ramp, the fall and the turn's
  //     term in the circle are the keys' own; `auto` is what is left past the sector, so the hull never overshoots it,
  //     and it stops the moment it is there (autoStop). Measured by the viewer (aimBeyond: two directions, no ray).
  var AIM_NO_KEYS = {}, AIM_AUTO_KEYS = {}, aimAutoTurn = false;
  function aimNoSpotTurn() {
    var modes = ttxData && ttxData.vehicle && ttxData.vehicle.modes, at = emuAttacker(activeHit), a = at && at.aim;
    if (modes && modes.wheeled !== undefined) return !!modes.wheeled && !modes.onSpotRotation;
    return !!(a && a.siegeMode && a.siegeMode.kind === 'wheeled');
  }
  // The two rules both ways of driving obey (the keys here, manual motion in aimManualMove): a mode switch that stops the
  // vehicle, and a wheeled hull that does not turn standing.
  function aimSwitchStops() { var m = funOn() && xiMech ? xiNow() : null; return !!(m && m.spec.kind === 'siege' && m.to !== null && m.spec.stop); }
  function aimSpotLocked(speed) { return funOn() && !(Math.abs(Number(speed) || 0) >= 0.1 * KMH_TO_MS) && aimNoSpotTurn(); }
  function aimKeysNow(limits) {
    if (aimSwitchStops()) { aimAutoTurn = false; return AIM_NO_KEYS; }
    var turn = !!(aimKeys.left || aimKeys.right), keys = aimKeys;
    if (turn && aimSpotLocked(aimMove && aimMove.speed)) turn = false;
    if (!turn && limits && viewer && viewer.aimBeyond) {
      var over = Number(viewer.aimBeyond(limits)) || 0;
      if (Math.abs(over) > 1e-4) aimAutoTurn = true;
      else if (aimAutoTurn) { aimAutoTurn = false; over = 0; AIM_AUTO_KEYS.autoStop = true; }
      else over = NaN;
      if (!isNaN(over)) {
        AIM_AUTO_KEYS.forward = aimKeys.forward; AIM_AUTO_KEYS.back = aimKeys.back; AIM_AUTO_KEYS.auto = over;
        if (over) AIM_AUTO_KEYS.autoStop = false;
        return AIM_AUTO_KEYS;
      }
    } else aimAutoTurn = false;
    if (!turn && (aimKeys.left || aimKeys.right)) { AIM_AUTO_KEYS.forward = aimKeys.forward; AIM_AUTO_KEYS.back = aimKeys.back; AIM_AUTO_KEYS.auto = 0; AIM_AUTO_KEYS.autoStop = false; return AIM_AUTO_KEYS; }
    return keys;
  }
  // The reload is over: drop it so the ring is drawn whole again.
  function reloadJustFinished() {
    if (!aimReload || aimReloadLeft() > 0) return false;
    aimReload = null; return true;
  }
  // The circle, the speed tile and the panel figures for one state. No ray is cast here - the only integral this mode
  // runs is the one a shot asks for.
  function paintAim(state) {
    var a = aimBlockData();
    if (!a || !viewer || !aimNow) return;
    aimLastState = state;
    // The reload first: it decides how much of the ring the redraw below draws.
    if (viewer.setAimReload) viewer.setAimReload(aimReloadPart());
    viewer.setLiveAim(aimNow.radius100);   // the live ring never stops aiming (user, 20.09)
    paintDrive(state);
    paintGunLoad();   // the countdown of a held burst, per frame
    estimateLive(false);
    paintCircleLines();
  }
  // What one shot inside the LIVE ring is worth: ONE figure (user, 20.09), the expected damage over the
  // circle as a share of the shell's alpha, misses counted as 0. `alpha` says whether the shell has one
  // at all - without it the share means nothing and the line prints a dash instead of a false zero.
  // This starts the figure's job (the caller paints the lines after it): a coarse one at most every 120 ms while the ring moves -
  // one already running is let finish, or on a heavy model no figure would ever land - and the fine one at rest, which a
  // moving ring drops again.
  function estimateLive(fine) {
    var shell = viewer && viewer.shell, now = aimSeconds();
    if (!shell || !viewer.liveRadius100) { aimEst = null; aimJob = null; return; }
    if (aimJob && aimJob.shell !== shell) aimJob = null;
    if (aimJob) {
      if (aimJob.fine === !!fine) return;   // this very figure is being taken
      if (!fine) aimEstFine = false;        // the ring moves again: the fine figure of the ring at rest is dropped
      aimJob = null;
    }
    if (!fine && aimEstAt && now - aimEstAt < 0.12) return;
    var s = viewer.liveAimSampler ? viewer.liveAimSampler(shell, fine ? 1024 : 256, false, 'live') : null;
    aimEstAt = now;
    if (!s) { aimEst = null; aimEstFine = !!fine; return; }
    aimJob = {s: s, fine: !!fine, shell: shell};
    aimEstSlice();
  }
  // Every change that makes the figure on the panel another ring's: it is taken again at once, finely once at rest.
  function aimEstReset() { aimEstAt = 0; aimEstFine = false; aimJob = null; }
  // One slice of the running jobs - the shot's figure first - at most one per animation frame, AIM_EST_SLICE ms at most;
  // true when a figure landed in it. A live job whose viewer has built another engine since (a new model or pose) is
  // dropped and the loop woken to take the figure again.
  function aimEstSlice() {
    if (!aimJob && !aimShotJob) return false;
    if (aimFrameT !== undefined && aimFrameT === aimSliceT) { aimEstLater(); return false; }
    aimSliceT = aimFrameT;
    var until = aimSeconds() * 1000 + AIM_EST_SLICE, landed = false, r;
    // The shot's figure is its ring's at the instant it left, against the engine it left into: it finishes there even if the
    // scene has moved on (a shot kept under another shooter of the same model); a scene that drops the shot drops the job.
    if (aimShotJob && (r = aimShotJob.s.step(until))) { aimShot = circleFigure(r, aimShotJob.shell); aimShotJob = null; landed = true; }
    if (aimJob && !aimShotJob) {
      if (aimJob.s.engine !== viewer.engine) { aimEstReset(); startAimLoop(); }
      else if ((r = aimJob.s.step(until))) {
        aimEst = circleFigure(r, aimJob.shell); aimEstFine = aimJob.fine; aimJob = null; landed = true;
      }
    }
    if (aimJob || aimShotJob) aimEstLater();
    return landed;
  }
  // The emulation off: no figure is taken any more, and no frame is left asked for; the worker drops the circles' jobs and
  // engines (ArmorBallistics.release).
  function aimEstStop() { aimEstReset(); aimShotJob = null; aimSlices().cancel(); ArmorBallistics.release('circles'); }
  function aimEstLater() { aimSlices().want(); }
  function aimEstTick(t) { aimFrameT = t; try { if (aimEstSlice()) paintCircleLines(); } finally { aimFrameT = undefined; } }
  // The figure one sampled circle is worth (user, 22.09: with a MANUAL shell every Circle line read "—").
  // A shell chosen by hand - a type on the shell-type buttons, or a penetration and a calibre with no
  // saved candidate behind them - has no alpha at all, so a share of alpha is meaningless. It then carries
  // the mean PENETRATION CHANCE over the circle instead, which needs no alpha, and the tooltip says so. A
  // saved shell whose penetration or calibre the user edited keeps its own alpha and its damage figure.
  // The figure of a circle, its text and its words: web/armor-line.js (BullbaArmorLine, 20.11.2026: shared with the replay
  // viewer's shot view), moved there unchanged.
  function circleFigure(r, shell) { return BullbaArmorLine.circleFigure(r, shell); }
  function circleText(figure) { return BullbaArmorLine.circleText(figure); }
  var SHARE = BullbaArmorLine.SHARE, NO_ALPHA = BullbaArmorLine.NO_ALPHA, CIRCLE_TITLES = BullbaArmorLine.CIRCLE_TITLES;
  // One tile per ring, in the colour of the ring it belongs to (user, 20.09; a column of its own at the top
  // RIGHT of the scene since 22.09, each tile on the row of the panel it belongs to): the live cyan one
  // beside "Under the cursor", the STANDING magenta ring beside the hit-line panel above it. That ring is
  // the recorded reticle of the hit (or its nominal estimate) until the user fires, and the ring of his
  // own last shot afterwards - which is exactly what has replaced it on the model. No figure twice.
  // `id` names the VALUE element, `<id>-tile` the tile around it: the tile takes the hidden flag, the ring's
  // colour class and the tooltip, the value element the figure alone. The class is written only when it
  // really changes - the markup already ships each tile with the right one.
  // The colour of the FIGURE (user, 22.09): the heading keeps the ring's colour, the number takes the one
  // the chance scale gives that percentage - the very mapping the armour map and the panels are drawn with,
  // so a tile and the armour under it read as the same scale. ArmorBallistics.color picks the quantity by
  // mode, so both fields are handed in and one percentage means one colour in either Display mode.
  function circleColor(figure) {
    var pct = figure.alpha ? figure.damage : figure.low;
    if (!(pct >= 0)) return '';
    return chanceRgb({chance: pct, expectedShare: pct / 100});
  }
  var circleRgb = {};   // what was last written into each figure: an unchanged colour is not written again per frame
  function circleLine(id, figure, kind) {
    var e = $(id), tile = $(id + '-tile');
    if (!e || !tile) return;
    var text = figure ? circleText(figure) : '';
    // Every write below only when it changes: this runs on every frame of the emulation (27.09).
    if (e.textContent !== text) e.textContent = text;
    if (tile.hidden !== !text) tile.hidden = !text;
    // The sampling sentence of the recorded ring (it used to hang on the toolbar's reticle box, removed on
    // 22.09) is composed by aimTitle() once per hit, not here per frame.
    var extra = kind === 'saved' || kind === 'fired' || kind === 'estimate' || kind === 'rebuilt' ? aimExtra : '';
    var tip = text ? (CIRCLE_TITLES[kind] || CIRCLE_TITLES.live) + (figure.alpha ? SHARE : NO_ALPHA) + aimModel + extra : '';
    if (tile.title !== tip) tile.title = tip;
    if (!text) return;
    var rgb = circleColor(figure);
    if (circleRgb[id] !== rgb) { circleRgb[id] = rgb; e.style.color = rgb; }
    var cls = kind === 'live' ? 'aim-circle-tile live' : 'aim-circle-tile shot';
    if (tile.className !== cls) tile.className = cls;
    var tint = kind === 'live' ? 'cyan' : 'magenta';
    if (tile.getAttribute('data-tip-tint') !== tint) tile.setAttribute('data-tip-tint', tint);
  }
  function paintCircleLines() {
    circleLine('probe-circle', aimLive ? aimEst : null, 'live');
    var fired = aimLive && aimShot;
    circleLine('shot-circle', fired ? aimShot : aimRecorded, fired ? 'shot' : aimRecorded ? aimRecorded.kind : 'saved');
  }
  // The small tile at the left end of the shooter row: how fast the shooter is going right now, signed -
  // forward positive, reverse negative - the arc of the hull turn, and the W A S D glyph, which lights
  // the caps that are actually held so the keys read as live.
  function paintDrive(state) {
    var e = $('aim-speed');
    if (!e) return;
    paintManual();
    var ms = state && Number.isFinite(state.speed) ? state.speed : 0;
    var speed = Math.round(ms / KMH_TO_MS) + ' km/h';
    if (e.textContent !== speed) e.textContent = speed;   // per frame: written only when it changes (27.09)
    ['forward', 'left', 'back', 'right'].forEach(function (name) {
      var cap = $('aim-key-' + name);
      if (!cap || cap.hasAttribute('data-down') === !!aimKeys[name]) return;
      if (aimKeys[name]) cap.setAttribute('data-down', '1'); else cap.removeAttribute('data-down');
    });
    paintTurn(state);
  }
  // The hull turn as a compact arc with an arrowhead (user, 20.09): clockwise for D, counter-clockwise
  // for A, and the longer the arc the faster the hull is coming round - nothing at all when it stands,
  // up to 270° at the hull's top rotation speed. SVG y points down, so a growing angle runs clockwise on
  // screen and the sweep flag is 1 for the D direction.
  var TURN_R = 8, TURN_C = 12, TURN_MAX = 270;
  function turnPoint(deg, radius) {
    var a = deg * Math.PI / 180;
    return [TURN_C + radius * Math.cos(a), TURN_C + radius * Math.sin(a)];
  }
  function paintTurn(state) {
    var box = $('aim-turn'), arc = $('aim-turn-arc'), head = $('aim-turn-head');
    if (!box || !arc || !head) return;
    var rate = state && Number.isFinite(state.hullTurn) ? state.hullTurn : 0;
    var max = state && state.hullMax > 0 ? state.hullMax : 0;
    var span = max > 0 ? Math.min(1, Math.abs(rate) / max) * TURN_MAX : 0;
    if (!(span > 1)) { if (!box.hidden) { box.hidden = true; arc.setAttribute('d', ''); head.setAttribute('d', ''); } return; }
    var sign = rate > 0 ? 1 : -1, a0 = -90, a1 = a0 + sign * span;
    var p0 = turnPoint(a0, TURN_R), p1 = turnPoint(a1, TURN_R), r = a1 * Math.PI / 180;
    // The arrowhead sits at the far end, pointing the way the hull is coming round: `t` is the tangent
    // there, `n` the radius, and the head is a triangle two units to either side of the line.
    var tx = -Math.sin(r) * sign, ty = Math.cos(r) * sign, nx = Math.cos(r), ny = Math.sin(r);
    var tip = [p1[0] + tx * 3.6, p1[1] + ty * 3.6];
    var b1 = [p1[0] - tx * 1.2 + nx * 2.4, p1[1] - ty * 1.2 + ny * 2.4];
    var b2 = [p1[0] - tx * 1.2 - nx * 2.4, p1[1] - ty * 1.2 - ny * 2.4];
    var fix = function (v) { return v.toFixed(2); };
    var dArc = 'M' + fix(p0[0]) + ' ' + fix(p0[1]) + 'A' + TURN_R + ' ' + TURN_R + ' 0 ' +
      (span > 180 ? 1 : 0) + ' ' + (sign > 0 ? 1 : 0) + ' ' + fix(p1[0]) + ' ' + fix(p1[1]);
    var dHead = 'M' + fix(tip[0]) + ' ' + fix(tip[1]) + 'L' + fix(b1[0]) + ' ' + fix(b1[1]) + 'L' + fix(b2[0]) + ' ' + fix(b2[1]) + 'Z';
    if (arc.getAttribute('d') !== dArc) arc.setAttribute('d', dArc);   // per frame: written only when it changes (27.09)
    if (head.getAttribute('d') !== dHead) head.setAttribute('d', dHead);
    if (box.hidden) box.hidden = false;
  }
  // --- Manual motion: the drive tile's popover (user, 27.09) -------------------------------------------
  // What aimManual (above) stands for: the motion for this block and these modifiers, the shares of the top figures of
  // ArmorBallistics.motionLimits - the owner the WASD model and the turret chase read too - under the second modes' own rules.
  // `resting`: nothing of it changes from one frame to the next, so the loop sleeps once the circle has settled.
  function aimManualMove(a, mods) {
    var lim = ArmorBallistics.motionLimits(a, mods), m = aimManual;
    var speed = lim.forward * m.speed / 100, hull = lim.hull * m.hull / 100;
    if (aimSwitchStops()) speed = hull = 0;
    else if (hull && aimSpotLocked(speed)) hull = 0;
    return {speed: speed, hullTurn: hull, forward: lim.forward, back: lim.back, hullMax: lim.hull, resting: true};
  }
  // The shooter moves by hand at this moment (a gun with a static yaw is held on the hull's axis then, as on the keys).
  function aimManualMoving() { return !!(aimManual.on && aimMove && (aimMove.speed || aimMove.hullTurn)); }
  function aimShare(v) { v = Math.round(Number(v)); return isFinite(v) ? Math.max(0, Math.min(100, v)) : 0; }
  // The switch: its checkbox, and any of W A S D, which ends it (aimKeyDown).
  function aimManualSwitch(on) {
    on = !!on;
    if (on === aimManual.on) return;
    aimManual.on = on;
    aimManualChanged();
  }
  // A slider: its share, and manual motion on - a slider moved is what the user wants to see.
  function aimManualSet(key, value) {
    var v = aimShare(value);
    if (v === aimManual[key] && aimManual.on) return;
    aimManual[key] = v; aimManual.on = true;
    aimManualChanged();
  }
  // Every change goes here: the tile and the popover show it, the loop takes the new motion - the circle rises at once or
  // settles by the aiming time, the client's own law (aimStep) - and it is kept a moment later, once (a drag or a wheel
  // sends an input per step, and a store per step is a synchronous disk write).
  var aimManualTimer = 0;
  function aimManualChanged() {
    aimEstReset();
    paintDrive(aimState());
    startAimLoop();
    if (!aimManualTimer) aimManualTimer = window.setTimeout(aimManualSave, 300);
  }
  function aimManualSave() { aimManualTimer = 0; storeSidebar(); }
  var AIM_MANUAL_TITLE = 'Manual motion\nThe circle as if the shooter drove steadily like this; the model stands still.' +
    '\n• On: the sliders set the speed and the hull turn; shots fired take them too\n• A slider moved: turns it on' +
    '\n• Tile: shows the speed and the turn; gold frame while on\n\n• Turret: follows the cursor as always' +
    '\n• W A S D: end it; the sliders stay for the next time\n• Recorded hits: unchanged';
  // The two rows: the TTX panel's own glyph and the share of the top figure (0-100 %). The hull traverse alone prints its
  // figure (°/s, read-only) - the tile shows the speed in km/h already and the turn only as an arc.
  var AIM_MANUAL_ROWS = {
    speed: {glyph: 'speedLimits', lim: 'forward',
      title: 'Hull speed\nThe speed the circle is taken at: a share of the top forward speed.' +
        '\n• 100 %: the top speed with Config and the mode in force; the share holds when they change it\n• km/h: on the tile'},
    hull: {glyph: 'chassisRotationSpeed', lim: 'hull', scale: 1 / DEG, unit: '°/s',
      title: 'Hull traverse\nThe hull’s turn the circle is taken at: a share of its top traverse.' +
        '\n• 100 %: the top traverse with Config and the mode in force\n• Figure: that rate, °/s\n\n• The model on screen does not turn' +
        '\n• The turret holds the aim against it, as on the keys'}
  };
  // Built once, the first time the popover opens; paintManual keeps it current.
  function buildManual(body) {
    var top = node('div', undefined, 'aim-manual-top'), label = node('label'), box = node('input'), ids = ['aim-manual-label'], rows = [];
    label.id = 'aim-manual-label'; label.title = AIM_MANUAL_TITLE;
    box.type = 'checkbox'; box.id = 'aim-manual-on';
    box.onchange = function () { aimManualSwitch(this.checked); };
    label.appendChild(box); label.appendChild(document.createTextNode('Manual motion'));
    top.appendChild(label);
    AIM_MANUAL_KEYS.forEach(function (k) {
      var spec = AIM_MANUAL_ROWS[k], row = node('label', undefined, 'aim-manual-row'), range = node('input');
      row.id = 'aim-manual-' + k + '-row'; row.title = spec.title; ids.push(row.id);
      range.type = 'range'; range.id = 'aim-manual-' + k; range.min = '0'; range.max = '100'; range.step = '1';
      range.setAttribute('aria-label', spec.title.split('\n')[0] + ', % of the top');
      // The one owner of the value is aimManual: the slider's input and the wheel's (the page's slider handler dispatches it).
      range.oninput = function () { aimManualSet(k, this.value); };
      row.appendChild(ttxGlyph(spec.glyph)); row.appendChild(range);
      if (spec.unit) { var out = node('output'); out.id = 'aim-manual-' + k + '-value'; row.appendChild(out); }
      rows.push(row);
    });
    top.appendChild(helpDotFor(ids));   // the popover's own "?": the switch and the two rows
    body.appendChild(top);
    rows.forEach(function (r) { body.appendChild(r); });
  }
  // The gold frame on the tile while manual motion is on, and - with the popover open - the switch, the sliders and the
  // hull's figure, from the limits in force now. Run from paintDrive (every paint of the tile) and on the popover's toggle;
  // each write is made only when its value changes.
  function paintManual() {
    var tile = $('aim-drive'), on = !!aimManual.on;
    if (!tile) return;
    if (tile.getAttribute('data-manual') !== String(on)) tile.setAttribute('data-manual', String(on));
    var body = $('aim-manual-body');
    if (!body || !tile.open) return;
    if (!body.children.length) buildManual(body);
    var box = $('aim-manual-on');
    if (box.checked !== on) box.checked = on;
    if (body.getAttribute('data-off') !== String(!on)) body.setAttribute('data-off', String(!on));
    var lim = ArmorBallistics.motionLimits(aimBlockData(), aimHeated(aimModifiers()));
    AIM_MANUAL_KEYS.forEach(function (k) {
      var spec = AIM_MANUAL_ROWS[k], range = $('aim-manual-' + k), have = lim[spec.lim] > 0;
      if (String(range.value) !== String(aimManual[k])) range.value = String(aimManual[k]);
      if (range.disabled !== !have) range.disabled = !have;   // no figure in the record: nothing to take a share of
      if (!spec.unit) return;
      var out = $('aim-manual-' + k + '-value'), text = have ? String(Math.round(lim[spec.lim] * spec.scale * aimManual[k] / 10) / 10) + ' ' + spec.unit : '—';
      if (out.textContent !== text) out.textContent = text;
    });
  }
  // WHERE THE POPOVER OPENS (user, 27.09): to the LEFT of the tile, where the scene is free by default (the stylesheet); when
  // the page is too narrow for that, above the tile, slid along to stay inside the window. Never over the tile itself. Run when
  // it opens and when the window changes size - a measure, so never per frame.
  var MANUAL_EDGE = 8;
  function placeManual() {
    var tile = $('aim-drive'), pop = $('aim-manual-body');
    if (!tile || !pop || !tile.open) return;
    if (pop.hasAttribute('data-place')) pop.removeAttribute('data-place');
    pop.style.left = '';
    var width = document.documentElement.clientWidth || window.innerWidth || 0, p = pop.getBoundingClientRect();
    if (p.left >= MANUAL_EDGE) return;
    pop.setAttribute('data-place', 'below');   // the shooter's row is on top since BACKLOG 175
    p = pop.getBoundingClientRect();
    var shift = p.right > width - MANUAL_EDGE ? width - MANUAL_EDGE - p.right : 0;
    if (p.left + shift < MANUAL_EDGE) shift = MANUAL_EDGE - p.left;
    if (shift) pop.style.left = Math.round(shift) + 'px';
  }
  // --- The gun panel beside the Shooter tile (user, 20.09) ---------------------------------------
  // The shooter's own shells as the client's own icons, and the gun's load state the way the in-game
  // reticle shows it. The shells are the very list the heading's shell chips are built from, and an
  // icon click goes through the SAME selectShell() a chip does, so the two are never out of step: the
  // pressed state of both is set in updateShell(), which marks every [data-shell] control on the page.
  // The icon files ship with the page (web/icons); a missing one falls back to a short text badge.
  // The client names the icon after the shell type, and modern HE has one of its own; the record
  // carries no gold/premium flag, so a premium shell shows the base icon of its kind.
  // the icon's name: web/hit-rows.js shellIconName (one owner with the Replays shot view's shell tiles)
  function shellIconName(c) { return Rows.shellIconName(c); }
  function shellIconTitle(c) {
    return tipJoin([c.name, 'One of the gun’s shells: pressed, the scene and the ⌖ shots use it.', '• Type: ' + (shellNames[c.kind] || c.kind), '• Penetration: ' + Math.round(c.penetration100) + ' mm',
      c.alpha > 0 ? '• Damage: ' + Math.round(c.alpha) + ' HP' : null,
      c.gunInstallation > 0 ? '• Ability gun' + (c.gun ? ': ' + c.gun : '') : null, c.emuGun ? '• Gun: ' + c.emuGunName : null, '', '• Click: use this shell']);
  }
  // THE SHOOTER'S SHELL ICONS ARE THE SWITCHES OF THE SHOWN SHELL (BACKLOG 175, the user 13.12): every shell of `candidates`
  // (the one list - the record's, a picked gun's with ⇆), with the emulation or without it; the marks the heading's chips
  // wore (● the hit's, ◌ assumed, ◐ second mode, ✦ ability gun, ⇆ picked gun) as a badge, the chip's words in the tooltip.
  function gunShellFlags(c, i) {
    return {actual: !!shotContext && i === shotContext.index, assumed: i === shellAssumed, second: c.vehicleMode === 1,
      mode: ArmorShotContext.modeLabel ? ArmorShotContext.modeLabel(activeHit, c) : '', assumedWhy: shellAssumedWhy, assumedNotes: shellAssumedNotes, gunNotes: shotContext ? shotContext.gunNotes : []};
  }
  function paintGunShells() {
    var box = $('aim-gun-shells');
    if (!box) return;
    box.replaceChildren();
    var shown = 0;
    candidates.forEach(function (c, i) {
      shown++;
      var f = gunShellFlags(c, i), mark = BullbaShotShell.marks(c, f);
      // The tile (web/hit-rows.js shellTile, the Replays shot view's too): the type's icon, pressed by aria-pressed.
      var b = Rows.shellTile(c, { pressed: $('shell-choice').value === 'saved:' + i, mark: mark,
        title: shellIconTitle(c) + '\n\n' + BullbaShotShell.chipTitle(c, f), label: shellNames[c.kind] || c.kind,
        onclick: function () { $('shell-choice').value = 'saved:' + i; selectShell(); } });
      b.dataset.shell = 'saved:' + i;
      box.appendChild(b);
    });
    box.hidden = !shown;
    // The row stands by its tile (layoutShooterRow): more or fewer icons change what lies right of it.
    if (box.shownCount !== shown) { box.shownCount = shown; scheduleLayout(LAYOUT_POSE | LAYOUT_TTX); }
  }
  // The load state, small and iconic, no prose: the countdown while the next round is loading, otherwise the
  // gun's own reload time, and the magazine beside it. A record with no reload at all says so with a dash - the
  // cooldown is unknown, and the emulation fires once. Returns the heat it painted, for the panel timer.
  function paintGunLoad() {
    var h = heatNow();
    paintHeat(h);   // the heat bar of an Ares gun under ✸; nothing but a hidden check otherwise
    var time = $('aim-gun-reload');
    if (!time) return h;
    // The reload of a tier-XI mode in force (the Szakal's fight ability, the pillbox, the T803's fury) is the reload.
    var a = aimBlockData(), rl = ArmorBallistics.reloadSeconds(a, xiApply(aimModifiers()));
    paintXi();   // the tier-XI mode button (BACKLOG 37): a hidden check off ✸ and for every other vehicle
    paintMag(a, rl);   // first: it brings an autoloader's load up to now, which the figure below reads
    if (!rl) { time.textContent = '—'; return h; }
    var left = aimReloadLeft(), running = left > 0;
    // An autoloader under real reload counts down the round loading back too, as the reticle does, while the
    // gun may already fire the rounds it has.
    if (!running && aimRefill) { left = Math.max(0, aimRefill.until - aimSeconds()); running = left > 0; }
    var shown = (running ? left : restReload(a, rl)).toFixed(1) + ' s', flag = running ? '1' : '0';
    if (time.textContent !== shown) time.textContent = shown;   // per frame: written only when it changes (27.09)
    if (time.getAttribute('data-running') !== flag) time.setAttribute('data-running', flag);
    return h;
  }
  // The gun's own reload at rest. An autoloader has no single one: the client stands the load of the first round
  // into an empty magazine - the LAST entry of its tuple - in for gun.reloadTime (items/utils getFirstReloadTime,
  // ammo_ctrl _GunSettings), scaled by the same factors, and so does this.
  function restReload(a, rl) {
    var list = a && a.autoreload && a.autoreload.reloadTime;
    var last = Array.isArray(list) && list.length ? Number(list[list.length - 1]) : 0;
    return last > 0 && a.reloadTime > 0 ? last * rl.reload / a.reloadTime : rl.reload;
  }
  // THE MAGAZINE (user, 22.09 ~24:15): the rounds of the gun as a row of slots beside the reload figure -
  // graphics only, every number in its tooltip. It shows the emulation's own load, under whichever rule runs it:
  //   - a single-shot gun is one slot, which empties on the shot and fills with the reload;
  //   - a clip empties slot by slot, and while the whole clip reloads (✸ real reload) every slot shows the one
  //     shared fill, then they are all loaded together;
  //   - an autoloader under real reload loads its spent rounds back one at a time, the loading slot filling;
  //   - under the simplified rule (✸ or ◔ off) a hold empties the clip and nothing loads back; the release
  //     leaves the gun full, as the next press will find it;
  //   - more than MAG_SLOTS rounds (an Ares carries hundreds) is one bar: the rounds left, or the reload.
  // The next round to fire is lit, dimmed while the gap between rounds still runs. It is painted with the panel
  // - every frame while the loop runs, at 10 Hz from the panel timer otherwise - and writes only what changed:
  // the fills are quantised to 2 % and move by transform, so a running reload costs no layout.
  var MAG_SLOTS = 12, magShape = '', magParts = [], magSeen = [], magTitleKey = '';
  // The strip beside ⌖ (23.09) changed its width - a magazine of another size, the heat bar or the health bar coming or
  // going, ◔ and ↺ with ⌖: the top band is laid out again, only while the strip is on screen (the strip coming lays it
  // out anyway). An event, never a frame.
  function stripLayout() { var s = $('fun-strip'); if (s && !s.hidden) scheduleLayout(LAYOUT_MODS); }
  function paintMag(a, rl) {
    var box = $('aim-gun-mag');
    if (!box) return;
    var n = rl ? clipRoundsOf(rl) : 0;
    if (box.hidden !== !n) { box.hidden = !n; stripLayout(); }
    if (!n) { magTitleKey = ''; return; }
    var now = aimSeconds(), real = realReload(), gate = aimReloadLeft();
    refillSettle(now);
    // loaded: the rounds in; filling: the slot loading (-1 none, n all of them - the clip reload); fill: its share.
    var loaded, filling = -1, fill = 0, wait = false, loadLeft = 0;
    // A gun whose clip the emulation has not taken yet (a new shooter before the first press) is loaded in full:
    // the press will find it so (beginShot).
    if (n !== aimClipSize) loaded = n;
    else if (n === 1) {
      loaded = gate > 0 ? 0 : 1;
      if (gate > 0) { filling = 0; fill = aimReloadPart() || 0; loadLeft = gate; }
    } else if (aimRefill) {
      loaded = aimClip; filling = aimClip; loadLeft = aimRefill.until - now;
      fill = Math.max(0, Math.min(1, (now - aimRefill.at) / (aimRefill.until - aimRefill.at)));
      wait = gate > 0 && aimClip > 0;
    } else if (aimClip <= 0 && gate > 0 && aimReload && !aimReload.clip) {
      loaded = 0; filling = n; fill = aimReloadPart() || 0; loadLeft = gate;
    } else {
      // A clip emptied under real reload and reloaded since is taken full by the next shot (fireShot): it is full.
      loaded = aimClip <= 0 && real ? n : Math.max(0, Math.min(n, aimClip));
      wait = gate > 0 && loaded > 0;
    }
    var bar = n > MAG_SLOTS, shape = (bar ? 'bar' : 'slots') + n, i;
    if (shape !== magShape) {
      magShape = shape; magParts = []; magSeen = [];
      for (i = 0; i < (bar ? 1 : n); i++) {
        var part = node('i', undefined, bar ? 'aim-mag-bar' : 'aim-mag-slot');
        var inner = node('i', undefined, bar ? 'aim-mag-bar-fill' : 'aim-mag-fill');
        part.appendChild(inner);
        magParts.push({box: part, fill: inner});
      }
      box.replaceChildren.apply(box, magParts.map(function (p) { return p.box; }));
      stripLayout();   // another gun: the strip beside ⌖ has another width
    }
    var q = Math.round(fill * 50) / 50;
    if (bar) {
      var share = filling === n ? q : Math.round((loaded + (filling >= 0 ? fill : 0)) / n * 500) / 500;
      magSet(0, filling === n ? 'fill' : 'on', 'scaleX(' + share + ')');
    } else {
      for (i = 0; i < n; i++) {
        var st = i < loaded ? (i === loaded - 1 ? (wait ? 'wait' : 'next') : 'on') : filling === n || i === filling ? 'fill' : 'off';
        magSet(i, st, 'scaleY(' + (st === 'fill' ? q : 0) + ')');
      }
    }
    var key = shape + '|' + loaded + '|' + filling + '|' + Math.ceil(loadLeft) + '|' + Math.ceil(gate) + '|' + real;
    if (key !== magTitleKey) { magTitleKey = key; box.title = magTitle(a, rl, n, loaded, filling, loadLeft, gate, real); }
  }
  // One slot (or the bar): its state and its fill, each written only when it has changed.
  function magSet(i, state, transform) {
    var p = magParts[i], seen = magSeen[i] || (magSeen[i] = {});
    if (seen.state !== state) { seen.state = state; p.box.setAttribute('data-s', state); }
    if (seen.transform !== transform) { seen.transform = transform; p.fill.style.transform = transform; }
  }
  // The numbers behind the slots, composed only when one of them has changed (paintMag keys it).
  function magTitle(a, rl, n, loaded, filling, loadLeft, gate, real) {
    var sec = function (v) { return aimNum(Math.round(v * 10) / 10); };
    var list = a && a.autoreload && a.autoreload.reloadTime, auto = n > 1 && Array.isArray(list) && list.length > 0;
    // Tooltip markup (tooltips.js): the state is the heading, the figures are points.
    var out = n > 1 ? 'Magazine ' + loaded + ' / ' + n
      : filling === 0 ? 'Loading: ' + Math.ceil(loadLeft) + ' s left of ' + sec(rl.reload) + ' s' : 'Loaded\n• Reload: ' + sec(rl.reload) + ' s';
    if (n > 1) {
      if (filling === n) out += '\n• Clip reloading: ' + Math.ceil(loadLeft) + ' s left';
      else if (filling >= 0) out += '\n• Round loading back: ' + Math.ceil(loadLeft) + ' s left';
      if (gate > 0 && loaded > 0) out += '\n• Next round: in ' + Math.ceil(gate) + ' s';
      out += '\n• Rounds: ' + sec(rl.interval) + ' s apart';
      if (auto) {
        var k = a.reloadTime > 0 ? rl.reload / a.reloadTime : 1, boost = Number(a.autoreload.boostFraction);
        out += '\n• Load back: one round at a time, each on its own timer — from empty ' +
          list.slice().reverse().map(function (v) { return sec(Number(v) * k); }).join(', ') + ' s' +
          '\n• A shot while a round is loading starts that load over';
        if (boost > 0 && boost < 1) out += '\n• Improved autoreloader: a round fired while another is loading cuts the next load by up to ' + Math.round((1 - boost) * 100) + ' % (⌖ with ◔)' +
          '\n• The cut grows from ' + sec(rl.interval + (Number(a.autoreload.boostStartTime) || 0)) + ' s into that load to its most ' +
          sec(Number(a.autoreload.boostResidueTime) || 0) + ' s before its end; none from a full magazine' +
          '\nThe game’s numbers; the even growth in between is this page’s assumption.';
      } else out += '\n• Clip reload: ' + sec(rl.reload) + ' s once it is empty';
    }
    if (!real) out += n > 1 ? '\n\n• Simplified (⌖ or ◔ off): a hold fires what the magazine holds, nothing loads back, the next press starts full'
      : '\n\n• Simplified (⌖ or ◔ off): the reload runs only while the button is held';
    return out;
  }
  // One shot (user's decision, 19.09: no Alt - it may never reach the page inside the game). The tracer
  // goes exactly down the middle of the LIVE circle, where the gun points: the random offset a real shot
  // gets is the server's, and this page shows the odds, not a rolled die. What the circle was worth at
  // that instant is integrated there and then with 1024 rays and stands on the pinned-shot panel, and a
  // copy of the circle stays on the model beside the tracer until the next shot replaces it (user, 20.09).
  // The live circle itself is never frozen: it goes on aiming through the shot and past it.
  // Whether the gun MAY fire is decided by the caller, not here. `cont`: a round of a burst already on its way (✸).
  function fireShot(cont) {
    var a = aimBlockData();
    if (!aimLive || !a || !viewer || !viewer.liveRadius100) return false;
    var centre = viewer.spreadAim || viewer.liveAimPoint;
    if (!centre) return false;
    // Off the ⌖ mode a shot is the centre shot, and one whose centre is off the model is not fired at all: no tracer
    // into empty space, no reload, the last shot stays (user, 25.09). In the ⌖ mode shots miss as in a battle.
    if (!funOn() && viewer.onModel && !viewer.onModel(centre)) return false;
    var now = aimSeconds();
    if (viewer.setAimOffset) viewer.setAimOffset(aimOffsetNow(a));   // this round's barrel (P4)
    dualShot(a, now);   // ✸: a dual-accuracy gun is wider from this very round on (nothing otherwise)
    var mods = aimHeated(aimModifiers()), shell = viewer.shell;
    // The shot's own figure (27.09): a job over the ring as it stands at this instant, sliced like the live one
    // (aimEstSlice) - the tile fills a few frames later on a heavy model, with the figure the one-piece integral gives. (The
    // fine figure at rest is never the same ring: the press wakes the loop, and the ring's decay moves it by a hair.)
    aimShotJob = null;
    var sampler = shell && viewer.liveAimSampler ? viewer.liveAimSampler(shell, 1024, false, 'shot') : null;
    if (sampler) aimShotJob = {s: sampler, shell: shell};
    // The fun layer (user, 22.09): with the mode on the shot lands at a point DRAWN inside
    // the live circle instead of at its middle, and the shot line, the pinned panel and the reticle then
    // show that point - it is the same pin, cast down the same line by the same caster. The switch off and
    // this is the centre shot of 0.7.24, call for call.
    var fun = funOn(), point = fun && viewer.liveAimSample ? viewer.liveAimSample(rng) || centre : centre;
    // A pin that refused (no engine, no point) left no verdict of its own, and a shot no line was cast for
    // must not roll damage off the stale one.
    var pinned = viewer.pinAtPoint(point);
    aimBarrel++;   // the next round leaves the next barrel; the live ring takes it from the next frame
    var landed = fun && pinned ? funShot(shell) : null;
    if (viewer.setAimShot) viewer.setAimShot();   // the ring left behind, drawn before the recoil widens the live one
    // The shot's own figure, on the pinned-shot panel and in the colour of its ring (user, 20.09): the
    // same single number the live ring prints - the expected damage over the circle, share of alpha.
    aimShot = aimShotJob ? AIM_FIGURE_PENDING : null;
    if (aimShotJob) aimEstSlice();
    // The reload first (it names the burst), then the circle: the round's place in a burst decides its term.
    var rl = ArmorBallistics.reloadSeconds(a, mods), real = realReload();
    var times = autoreloadTimes(a, rl);   // an autoloader under real reload, or null
    // Real reload (✸ sub-switch): a clip emptied earlier has been reloaded in full by now - the caller let this
    // round through only once that reload was over - so it starts again from a full clip.
    magazineSettle(times, real, now);
    // ✸: the round's place in the gun's burst (a pull starts one of what the magazine holds); the gap after it.
    // A single-shot gun that fires a burst - the Black Rock in its Burst mode, the one such gun of the client - fires the
    // whole burst: its magazine of one does not cap it (BACKLOG 37).
    var burst = burstRule(a, rl), more = burstRound(burst, cont, aimClipSize > 1 ? aimClip : burst ? burst.count : 1);
    var gap = rl ? (more ? burst.interval : rl.interval) : 0;
    // The recoil enters the factor for this very instant and the exponential restarts from it, so the
    // next round of a held burst leaves a wider circle unless the gun had time to settle. Under ✸ the term is
    // the one the client takes for this round (roundState: an automatic gun's stream, a round inside a burst).
    var state = roundState(a, aimLastState || aimState(), more);
    aimNow = ArmorBallistics.aimShot(aimNow, state, a, mods); aimNowBlock = a;
    // The round heats an Ares gun under ✸ (gunHeat below) - after the recoil, which is taken in the band
    // the gun was in when it fired; the new band shows from the next frame. Nothing off the ✸ layer.
    heatShot();
    // A tier-XI mechanic takes the round in (BACKLOG 37): the stacks go, the armed designator marks what it hit, a
    // damaging hit feeds the energy or the fury. The reload below was set by the level the round was fired at.
    xiShot(now, landed);
    // The cooldown to the next round of the same hold.
    aimClipDry = false;
    // No reload in the record: the cooldown is unknown, so a hold fires once and waits for the release
    // instead of emptying a magazine at the frame rate.
    if (!rl) { aimReload = null; aimClipDry = true; }
    else if (aimClipSize > 1) magazineShot(a, rl, times, gap, real, now);
    else aimReload = more ? {at: now, until: now + gap, clip: true} : {at: now, until: now + rl.reload, clip: false};
    aimSoundTell(true);   // the load as this round left it: every readiness ahead is scheduled, the next round's first
    return true;
  }
  // --- The pointer: a tap is one shot, a hold is a burst on the gun's own cooldown (user, 20.09) ------
  // pointerdown only arms the press - it may still become an orbit or turret drag, and a drag never
  // shoots. Claiming the press here is what tells the viewer this is not a drag.
  function beginShot() {
    if (!aimLive || !aimBlockData() || !viewer || !viewer.liveRadius100) return false;
    // With the Config popover open the aim is parked on the model centre, not under the cursor, so a
    // press in the scene fires nothing: it only closes the popover (the document click handler). It is
    // still claimed, or the viewer would pin a point on its release; a drag still orbits (cancelShot).
    if (aimCentred) return true;
    cancelHoldTimer();
    aimDown = true; aimBurst = false; aimClipDry = false;
    // A fresh press is never blocked by a running reload and starts with a full clip: the reload paces
    // the shots INSIDE one hold and nothing else. Under ✸ real reload (the sub-switch) the gun keeps its
    // load between presses instead - the clip is refilled here only when this gun's clip size is new.
    // A burst still on its way (✸) keeps its magazine: the press cannot fire before it is out anyway (gunFree).
    var rounds = aimClipRounds();
    if (!(burstLeft > 0) && (!realReload() || rounds !== aimClipSize)) aimLoadFull(rounds);
    aimAutoRounds = 0;   // ✸: an automatic gun's stream starts with the press
    if (funOn()) aimHoldTimer = window.setTimeout(holdFire, AIM_HOLD_MS);
    return true;
  }
  // Held long enough without moving: the burst starts with its first shot at this instant - or, when the
  // gun may not fire yet (✸: reloading under real reload, locked by heat), the moment it may: the held
  // burst of aimTick fires it.
  function holdFire() {
    aimHoldTimer = 0;
    if (!aimDown) return;
    aimBurst = true;
    // A hold the gun cannot start yet says why at once (gunBalk), and fires the moment it may, as before.
    var why = gunBlock();
    if (why) gunBalk(why);
    else if (fireShot()) paintAim(aimLastState || aimState());
    startAimLoop();
  }
  // Let go. A short press fires its single shot here; a burst has been firing all along and just stops,
  // leaving the ring and the figures of the LAST shot on screen.
  function endShot() {
    cancelHoldTimer();
    if (!aimDown) return;
    var single = !aimBurst, why = single ? gunBlock() : '';
    aimDown = false; aimBurst = false; aimClipDry = false;
    if (why) gunBalk(why);   // a tap the gun refused: what is in the way blinks, and the circle with it
    if (single && !why && fireShot()) paintAim(aimLastState || aimState());
    else paintCircleLines();
    // The reload is shown only while the button is held and the gun fires on its cooldown; a released
    // button leaves a whole ring - the recoil bloom stays, the fill does not (user, 20.09) - and a full clip,
    // which is what the next press starts from (the magazine shows it so). Under ✸ real reload the release
    // changes nothing: the reload runs on and its fill stays on the ring. A gun's burst on its way (✸) runs on
    // through the release, and does this itself once its last round is out (burstNext).
    if (!realReload() && !(burstLeft > 0)) { aimReload = null; aimClip = aimClipSize; }
    aimSoundTell();
    aimAutoRounds = 0;   // ✸: the release ends an automatic gun's stream, and its term leaves the circle
    paintAim(aimLastState || aimState());
    startAimLoop();
  }
  // The pointer moved past the drag threshold. Before the first round that is an orbit, turret or gun
  // drag: no shot at all, and the emulation pauses as it did before. Once the burst is firing nothing
  // stops it but the release (user, 20.09) - the mouse then aims it, exactly as it does in the game -
  // so this refuses with false and the viewer keeps the press instead of handing it to the drag.
  function cancelShot() {
    if (aimDown && aimBurst) return false;
    cancelHoldTimer(); aimDown = false; aimBurst = false; aimClipDry = false; paintCircleLines();
    return true;
  }
  function cancelHoldTimer() { if (aimHoldTimer) window.clearTimeout(aimHoldTimer); aimHoldTimer = 0; }
  // --- ✸: real reload and the heat of an Ares gun (user, 22.09 ~23:30) -----------------------------
  // Both belong to the ✸ layer and nothing of them runs with it off: every entry below asks funOn() first
  // and answers exactly what the page did before (fire at will, no heat, no factor).
  //
  // REAL RELOAD is a sub-switch of ✸, ON by default, kept in the settings box as #real-reload. On, the gun
  // loads as in the game: the reload and the gap between rounds run on after the release, a press before the
  // gun is loaded does not fire, a clip keeps its rounds between presses and is reloaded in full once empty, and
  // an autoloader loads its spent rounds back one at a time (below). Off, the simplified emulation of 20.09: the
  // release resets the cooldown, every press a full clip.
  function realReload() { if (!funOn()) return false; var e = $('real-reload'); return !!(e && e.checked); }
  // May the gun fire at this instant? Asked by the three callers of fireShot() - the tap, the start of a
  // hold and the held burst - beside what they already ask about the reload.
  function gunFree() { return !gunBlock(); }
  // What keeps the gun from firing now, or '' (23.09: the tap and the start of a hold name it with gunBalk):
  // 'burst', 'mode', 'heat' or 'reload'. The same checks gunFree always made, in the same order.
  function gunBlock() {
    if (!funOn()) return '';
    // A burst already on its way takes no second pull of the trigger (burstLeft, below): its own rounds go out
    // on their own.
    if (burstLeft > 0) return 'burst';
    // A vehicle switching its mode does not fire, whatever the mode (PlayerAvatar.shoot, siegeState in SWITCHING; 23.09).
    if (xiSwitching()) return 'mode';
    var h = heatNow();
    if (h && h.locked) return 'heat';
    return realReload() && aimReloadLeft() > 0 ? 'reload' : '';
  }
  // A PRESS THE GUN REFUSED (user, 23.09: the reload at the bottom of the scene went unnoticed, and the gun seemed not
  // to fire for no reason). The indicator in the way, in the strip beside ⌖, pulses twice in red (style.css
  // [data-balk]) and so does the live aiming circle (viewer.flashAim); the indicator's tooltip says why. In the way:
  // the heat bar of a locked gun, the mode button while the mode switches, otherwise the time to the next round - and
  // the magazine beside it when that is what the gun waits for (an empty one reloading, the rounds of a burst going
  // out). A refusal only: nothing here runs on a frame, and one timeout takes the attribute off after the pulse.
  // The two values alternate so a second refusal during the pulse starts it again (a new animation name).
  var balkEls = [], balkTimer = 0, balkFlip = '2', BALK_MS = 650;
  function gunBalk(why) {
    var els = why === 'heat' ? [$('aim-gun-heat')] : why === 'mode' ? [$('ttx-mode')] : [$('aim-gun-load')];
    if (why === 'burst' || (why === 'reload' && aimClipSize > 1 && aimClip <= 0)) els.push($('aim-gun-mag'));
    balkClear();
    balkFlip = balkFlip === '1' ? '2' : '1';
    els.forEach(function (e) { if (e && !e.hidden) { e.setAttribute('data-balk', balkFlip); balkEls.push(e); } });
    balkTimer = window.setTimeout(balkClear, BALK_MS);
    if (viewer && viewer.flashAim) viewer.flashAim();
  }
  function balkClear() {
    if (balkTimer) window.clearTimeout(balkTimer);
    balkTimer = 0;
    balkEls.forEach(function (e) { e.removeAttribute('data-balk'); });
    balkEls = [];
  }
  // The sub-switch moved: the load starts over under the new rule (a full clip, nothing running).
  function realReloadSettings() {
    aimReload = null; aimClipDry = false; burstLeft = 0;
    if (xiMech && xiMech.stash) xiMech.stash = [null, null];   // a second gun put away starts over too (BACKLOG 37)
    // ◔ is the switch time too (27.09): turned off mid-switch the switch ends now; the button's words follow.
    xiRetime(false); xiNow(); paintXi(); xiModePanel(); xiWake();
    aimLoadFull();
    paintFun();
    if (aimLive && aimNow) paintAim(aimLastState || aimState());
    startAimLoop();
  }
  // AN AUTOLOADER under real reload (user, 22.09 ~24:15): every spent round loads back on its own timer, one
  // round at a time, and the gun fires whatever the magazine holds - a gap of the clip interval between rounds,
  // and with the magazine empty the wait for the round loading. The times are the gun's own tuple,
  // aim.autoreload.reloadTime, scaled by the factors of the reload (rammer, crew: items/utils getClipReloadTime
  // multiplies each entry by the factor of getReloadTime), which is rl.reload / aim.reloadTime here.
  // CLIENT RULE for the order (getFirstReloadTime, ammo_ctrl _GunSettings.fromVehicle, the garage's
  // VehicleParams.autoReloadTime): the LAST entry is the first round into an empty magazine and the garage lists
  // the tuple reversed, in loading order - so with k rounds in, the next one takes reloadTime[N-1-k].
  // THE GAME'S RULE for a round fired while another is loading (Wargaming, "Update 1.0.1: Lowdown on Tier VIII-X
  // Italian Tanks"; C:/Projects/WoT-Base/KNOWLEDGE-mechanics.md): the next shell starts loading right after a shot,
  // and "If you fire again, before the shell is reloaded, reloading is interrupted and starts anew" - the load is
  // dropped and begins from zero, in the time of the new count. (Until 09.10 this page kept the share of the load
  // already done - our approximation of 22.09, which the game contradicts: D-111.) Not known and not emulated:
  // autoreload/revertFraction, which five guns carry (Carro 45 t, Caliban, AMBT, Object 590, Cavalier SH) and the
  // client never reads.
  var aimRefill = null;   // {at, until, times} of the round loading now, or null with the magazine full
  // The gun's per-round times, scaled, in the tuple's own order - or null: not under real reload, not an
  // autoloader, no times in the record. `a` and `rl` come from the caller, who has them already.
  // The scaling itself is ArmorBallistics.autoreloadScaled, shared with the characteristics panel (23.09).
  function autoreloadTimes(a, rl) {
    if (!realReload() || !(aimClipSize > 1)) return null;
    return ArmorBallistics.autoreloadScaled(a, rl);
  }
  // The time of the round loaded next with `k` rounds in.
  function refillSeconds(times, k) { var n = times.length; return times[Math.max(0, Math.min(n - 1, n - 1 - k))]; }
  // The magazine brought up to `now`: every round whose load has run out is in, and the next one began loading
  // the instant the last went in. A function of the time alone, so nothing has to run for the rounds to come in.
  function refillSettle(now) {
    while (aimRefill && now >= aimRefill.until) {
      aimClip = Math.min(aimClipSize, aimClip + 1);
      if (aimClip >= aimClipSize) aimRefill = null;
      else aimRefill = {at: aimRefill.until, until: aimRefill.until + refillSeconds(aimRefill.times, aimClip), times: aimRefill.times};
    }
  }
  // A round has just left the magazine (fireShot, after the count went down): a round starts loading back from
  // zero, in the time of the new count - whether or not one was loading; what that one had done is lost (the game's
  // rule above). `fraction` (boostAt below) is the share of that load the improved autoloader keeps, 1 or nothing for every
  // other round.
  function refillShot(times, now, fraction) {
    var d = refillSeconds(times, aimClip) * (fraction > 0 && fraction < 1 ? fraction : 1);
    aimRefill = {at: now, until: now + d, times: times};
    panelWake();
  }
  // THE IMPROVED AUTOLOADER (C2, 23.09; reworked 17.12 - GUESS 03.12 in docs/DEFECTS.md, backlog 158; autoLoaderGunBoost -
  // the seven guns whose aim.autoreload.boostFraction is below 1: Progetto 54 and 66, Bisonte C45, Stone Sentinel, Toro,
  // Rinoceronte, Bélier). THE GAME'S RULE (Wargaming's article on update 1.11.1; the client's own text): a round fired
  // WHILE another is loading cuts the time of the load that shot starts; the cut grows the longer that round has been
  // loading and is at its most boostResidueTime before the round is in. boostFraction is the share of the time KEPT at the
  // greatest cut: a plain autoloader carries 1 and the client takes "below 1" as "has the boost" (ammo_ctrl), so 1 is "no
  // change" - the Italians' 0.5 is their 50 %, the Bélier's 0.25 a 75 % cut (3.75 s of a 15 s round; the user, 17.12: the
  // game shows it growing 25 - 50 - 75 %, as the article's 16 - 33 - 50 % of a 0.5 gun). The tankopedia site prints the
  // Bélier's as "25 % Maximum autoreloading boost" - the raw fraction, not the cut. CLIENT RULE for the indicator
  // (ammo_ctrl._AutoReloadingBoostStateCtrl): from the start of a round's load it WAITS until the clip interval +
  // boostStartTime, CHARGES until the end of that load - boostResidueTime, and is CHARGED from there on. With the magazine
  // FULL nothing is loading, so there is no cut (inferred from the rule; until 17.12 this page gave the full cut there,
  // so unhurried single shots never emptied the Bélier's magazine).
  // OUR ASSUMPTION: between WAITS and CHARGED the cut grows evenly.
  // Returns the share of the load's time KEPT by the round this shot starts loading: 1 - no cut. Read before the round
  // leaves the magazine.
  function boostAt(a, interval, now) {
    var r = a && a.autoreload, f = r ? Number(r.boostFraction) : 1;
    if (!(f > 0 && f < 1) || !aimRefill) return 1;
    var from = aimRefill.at + (Number(interval) || 0) + (Number(r.boostStartTime) || 0),
        most = aimRefill.until - (Number(r.boostResidueTime) || 0);
    if (now < from) return 1;
    return 1 - (1 - f) * (most > from ? Math.min(1, (now - from) / (most - from)) : 1);
  }
  // THE MAGAZINE AT A SHOT - the one owner of what a round does to the load of a gun of more than one round (fireShot calls
  // the two in this order; tests/test_magazine_reload.cjs drives the same two). `times`: the autoloader's per-round times
  // under real reload (autoreloadTimes), or null; `real`: realReload(); `gap`: the wait to the next round of this pull.
  // Before the round: the magazine brought up to `now` - an autoloader's rounds come in on their own timers; a drum
  // emptied under real reload has been reloaded in full by now (the caller let this round through only once that reload
  // was over), so it starts again from a full clip.
  function magazineSettle(times, real, now) {
    if (times) refillSettle(now);
    else if (aimClipSize > 1 && real && aimClip <= 0) aimClip = aimClipSize;
  }
  // The round leaves the magazine.
  function magazineShot(a, rl, times, gap, real, now) {
    if (times) {
      // An autoloader under real reload: the round leaves the magazine and one starts loading back - the one already
      // loading starts over - and the next round waits for the gap between rounds or, with the magazine empty, for that
      // load, whose progress the ring then shows. An improved autoloader fired while a round was loading loads that round faster (boostAt).
      var cut = boostAt(a, rl.interval, now);
      aimClip = Math.max(0, aimClip - 1);
      refillShot(times, now, cut);
      aimReload = aimClip > 0 ? {at: now, until: now + gap, clip: true}
        : {at: aimRefill.at, until: Math.max(aimRefill.until, now + gap), clip: false};
      return;
    }
    aimClip = Math.max(0, aimClip - 1);
    if (aimClip > 0) aimReload = {at: now, until: now + gap, clip: true};
    // The last round of the clip. By default an empty clip simply stops the burst: the clip reload is NOT
    // emulated (user, 20.09 - it would only annoy), letting go and pressing again starts from a full clip.
    // Under real reload the whole reload runs instead, as in the game, and a held burst goes on after it.
    else if (real) aimReload = {at: now, until: now + rl.reload, clip: false};
    else { aimClipDry = true; aimReload = null; }
  }
  // THE HEAT of the five Ares guns (outputs/gun-overheat-2026-09-22.md; the record carries the gun's own
  // numbers since the build after 0.7.26: aim.temperatureGun and aim.overheatGun). The client's rule:
  //   - every round adds heatingPerShot, and the temperature stays within 0 .. maxTemperature;
  //   - for coolingDelay seconds after a round it stands, then it falls by coolingPerSec a second;
  //   - at tempOverheatOnThreshold the gun is LOCKED: it cools at coolingPerSec × coolingPerSecFactor and
  //     fires again only once it is down to tempOverheatOffThreshold (0 on every Ares);
  //   - the band of thermalStates the temperature lies in multiplies multShotDispersionFactor - the full-aim
  //     circle: none up to 50, ×1.25, then ×1.5 over 88..93 - with the hysteresis on the way down.
  // The simulation is the server's; the numbers and the shape of the rule are the client's
  // (params_utils.getTemperatureRateOfFire, TemperatureMechanicState, OverheatGunAmmoState). Penetration and
  // alpha are untouched.
  // A GUN THAT HEATS WITHOUT EVER LOCKING (B4, 23.09): the STK-2 has temperatureGun and no overheatGun. Its bands
  // are the client's all the same (docs/KNOWLEDGE.md section 4: ×1.227 up to 20 - on the cold gun already -, then
  // ×1.455, ×1.682, ×1.909 and ×2.136; +50 a round, 1 s of rest, 2.8 a second), so it runs the same rule with no
  // lock at all. The choice of 22.09 to leave it alone was caution, not the owner's decision, and the bands are
  // checked against the XML now.
  var gunHeat = null, heatFrom = null, heatSpec = null, panelTimer = 0, heatPaintKey = '', heatTitleKey = '', heatWarnAt = '';
  // A modifier's attribute name as the XML spells it, whatever number of slashes the record joined it with.
  function modName(m) { return String(m && m.name || '').replace(/\/+/g, '/'); }
  // The gun's numbers, normalised once per shooter block.
  function heatParams() {
    var a = aimBlockData();
    if (a === heatFrom) return heatSpec;
    heatFrom = a; heatSpec = null;
    var t = a && a.temperatureGun, o = (a && a.overheatGun) || null;
    if (!t) return null;
    var max = Number(t.maxTemperature), per = Number(t.heatingPerShot), cool = Number(t.coolingPerSec);
    if (!(max > 0) || !(per > 0) || !(cool > 0)) return null;
    // One multiplier of the circle per band, ascending as the client sorts them; a band with no modifier is ×1.
    // Every record since 0.7.27 spells the name 'dynAttrs//multShotDispersionFactor' (the client keeps the kind with its
    // own slash and the mod joined another one on - fixed in the mod 23.09): until then no band was ever applied.
    var states = (Array.isArray(t.thermalStates) ? t.thermalStates : []).map(function (s) {
      var f = 1;
      (s && Array.isArray(s.modifiers) ? s.modifiers : []).forEach(function (m) {
        if (m && m.op === 'mul' && modName(m) === 'dynAttrs/multShotDispersionFactor' && Number(m.value) > 0) f *= Number(m.value);
      });
      return {top: Number(s && s.maxTemperature), factor: f};
    }).filter(function (s) { return s.top > 0; }).sort(function (x, y) { return x.top - y.top; });
    // No overheatGun: no lock (`on` is never reached), no warning mark, and the plain cooling throughout.
    var lock = !!o;
    var on = !lock ? Infinity : Number(o.tempOverheatOnThreshold) > 0 ? Math.min(max, Number(o.tempOverheatOnThreshold)) : max;
    var off = lock && Number(o.tempOverheatOffThreshold) >= 0 ? Math.min(on, Number(o.tempOverheatOffThreshold)) : 0;
    var warn = !lock ? max : Number(o.tempOverheatWarnThreshold) > 0 ? Math.min(on, Number(o.tempOverheatWarnThreshold)) : on;
    var delay = Number(t.coolingDelay) >= 0 ? Number(t.coolingDelay) : 0;
    var slow = lock && Number(o.coolingPerSecFactor) > 0 ? Number(o.coolingPerSecFactor) : 1;
    var hyst = Number(t.thermalStateHysteresis) >= 0 ? Number(t.thermalStateHysteresis) : 0;
    heatSpec = {max: max, per: per, cool: cool, delay: delay, slow: slow, on: on, off: off, warn: warn, hyst: hyst, states: states,
                lock: lock, key: [max, per, cool, delay, slow, on, off].join('|')};
    return heatSpec;
  }
  // The temperature and the lock at `now`, from what the last round left (h.t at h.at) - a pure function of
  // the time, so nothing has to run between two rounds for the gun to cool.
  function heatAt(h, p, now) {
    var t = h.t, locked = h.locked, run = now - h.at - p.delay;
    if (run > 0 && t > 0 && locked) {
      var speed = p.cool * p.slow, need = speed > 0 ? (t - p.off) / speed : Infinity;
      if (run < need) { t -= speed * run; run = 0; }
      else { t = p.off; locked = false; run -= need; }
    }
    if (run > 0 && t > 0 && !locked) t -= p.cool * run;
    return {t: Math.max(0, Math.min(p.max, t)), locked: locked};
  }
  // The band the temperature lies in: up as soon as a band's top is passed, down only once the temperature is
  // the hysteresis below the top of the band beneath. -1 for a gun with no bands.
  function heatBand(p, t, prev) {
    var n = p.states.length;
    if (!n) return -1;
    var i = prev >= 0 && prev < n ? prev : 0;
    while (i < n - 1 && t > p.states[i].top) i++;
    while (i > 0 && t < p.states[i - 1].top - p.hyst) i--;
    return i;
  }
  // The gun's heat right now, or null: off the ✸ layer, and for every gun that does not overheat.
  function heatNow() {
    var p = funOn() ? heatParams() : null;
    if (!p) { gunHeat = null; return null; }
    if (!gunHeat || gunHeat.key !== p.key) gunHeat = {key: p.key, t: 0, at: -Infinity, locked: false, band: -1};
    var now = aimSeconds(), s = heatAt(gunHeat, p, now);
    gunHeat.band = heatBand(p, s.t, gunHeat.band);
    return {p: p, t: s.t, locked: s.locked, band: gunHeat.band, now: now};
  }
  // A round has left the barrel (fireShot).
  function heatShot() {
    var h = heatNow();
    if (!h) return;
    var t = Math.min(h.p.max, h.t + h.p.per);
    gunHeat.t = t; gunHeat.at = h.now; gunHeat.locked = h.locked || t >= h.p.on;
    gunHeat.band = heatBand(h.p, t, gunHeat.band);
    panelWake();
  }
  // The circle's multiplier of the present band, applied where the client applies it: on the full-aim factor
  // (the `mult` of ArmorBallistics.aimFactor). The same object comes back untouched off ✸ or for a cold band.
  // The dual-accuracy factor (dualNow, below) is a factor on the same ideal and goes on the same `mult`. A damaged gun's
  // whileGunDamaged is not emulated (user's decision 26.09: damaged guns are not emulated, now or likely ever).
  function aimHeated(mods) {
    if (!funOn()) return xiApply(mods);   // no heat off ⌖, but the mode button's mode is in force in plain view too (27.09)
    var h = heatNow(), f = (h && h.band >= 0 ? h.p.states[h.band].factor : 1) * dualNow();
    if (f !== 1 && mods) mods.mult *= f;
    return xiApply(mods);   // a tier-XI mode or ability in force (BACKLOG 37); nothing for every other vehicle
  }
  // THE GUN PANEL'S OWN TIMER, a light 10 Hz one for what moves on the panel with the frame loop asleep: a warm
  // gun cooling, and a round of an autoloader loading back. It repaints the bar - the whole panel while a round
  // loads, each part of it skipping what has not changed - wakes the loop only when the heat band, and with it
  // the circle, has changed, and stops by itself once the gun is cold and the magazine full. With the emulation
  // off a loading round no longer keeps it going: the load is a function of the time, taken up at the next paint.
  function panelWake() { if (!panelTimer) panelTimer = window.setTimeout(panelTick, 100); }
  function panelTick() {
    panelTimer = 0;
    var band = gunHeat ? gunHeat.band : -1, h;
    if (aimRefill && aimLive) h = paintGunLoad();
    else { h = heatNow(); paintHeat(h); }
    if (h && h.band !== band) startAimLoop();
    if ((h && (h.t > 0 || h.locked)) || (aimRefill && aimLive)) panelWake();
  }
  // ✸ switched, a new shooter, the emulation reset: a cold gun and no timer - and nothing left of a burst, an
  // automatic gun's stream or a dual-accuracy penalty (circleReset, below).
  function gunHeatReset(keepMode) {
    gunHeat = null;
    if (panelTimer) window.clearTimeout(panelTimer);
    panelTimer = 0;
    paintHeat(null);
    circleReset(keepMode);
    aimSoundTell();   // every reset of the heat ends here: no lock is left to wait for
  }
  // Seconds until a locked gun fires again: what is left of the delay, then the slow fall to the unlock mark.
  function heatUnlockIn(h) {
    if (!h || !h.locked || !gunHeat) return 0;
    var speed = h.p.cool * h.p.slow;
    return Math.max(0, gunHeat.at + h.p.delay - h.now) + (speed > 0 ? Math.max(0, h.t - h.p.off) / speed : Infinity);
  }
  var HEAT_COLD = [120, 170, 210], HEAT_WARM = [234, 195, 110], HEAT_HOT = [251, 133, 128];
  function heatRgb(h) {
    if (h.locked || h.t >= h.p.warn) return 'rgb(' + HEAT_HOT.join(',') + ')';
    var k = h.p.warn > 0 ? Math.max(0, Math.min(1, h.t / h.p.warn)) : 0;
    return 'rgb(' + HEAT_COLD.map(function (c, i) { return Math.round(c + (HEAT_WARM[i] - c) * k); }).join(',') + ')';
  }
  // The bar in the gun panel: graphics only, the figures in its tooltip (the owner's rule). Every write is
  // skipped when nothing it shows has changed, so the per-frame call of paintGunLoad costs a comparison.
  function paintHeat(h) {
    var box = $('aim-gun-heat'), fill = $('aim-gun-heat-fill');
    if (!box || !fill) return;
    if (box.hidden !== !h) { box.hidden = !h; stripLayout(); }   // the strip beside ⌖ changes width (an event)
    if (!h) { heatPaintKey = ''; heatTitleKey = ''; return; }
    var p = h.p, width = (h.t / p.max * 100).toFixed(1) + '%', key = width + (h.locked ? '|L' : '');
    if (key !== heatPaintKey) {
      heatPaintKey = key;
      fill.style.width = width;
      fill.style.backgroundColor = heatRgb(h);
      box.setAttribute('data-locked', h.locked ? '1' : '0');
    }
    // A gun that never locks has no warning either: the mark is put away (B4).
    var mark = $('aim-gun-heat-warn'), at = p.lock ? (p.warn / p.max * 100).toFixed(1) + '%' : 'none';
    if (mark && at !== heatWarnAt) { heatWarnAt = at; mark.hidden = !p.lock; if (p.lock) mark.style.left = at; }
    var left = heatUnlockIn(h), title = Math.round(h.t) + '|' + h.band + '|' + (h.locked ? Math.ceil(left) : '') + '|' + p.key;
    if (title === heatTitleKey) return;
    heatTitleKey = title;
    var bands = [];
    // The first band carries a factor too on a gun that is wider from the first round (the STK-2's ×1.227).
    p.states.forEach(function (s, i) {
      if (s.factor === 1) return;
      bands.push('×' + aimNum(s.factor) + (i > 0 ? ' above ' + aimNum(p.states[i - 1].top) : ' up to ' + aimNum(s.top)));
    });
    var now = h.band >= 0 ? p.states[h.band].factor : 1;
    box.title = 'Gun heat ' + Math.round(h.t) + ' / ' + aimNum(p.max) + (h.locked ? '\n• Overheated: fires again in ' + Math.ceil(left) + ' s' : '') +
      '\n• Per round: +' + aimNum(p.per) + '\n• Cooling: ' + aimNum(p.cool) + ' a second after ' + aimNum(p.delay) + ' s without firing' +
      (p.lock ? '\n• Overheat: at ' + aimNum(p.on) + ' the gun locks, cools at ×' + aimNum(p.slow) + ' (' + aimNum(p.cool * p.slow) +
      ' a second) and fires again only at ' + aimNum(p.off) + '; a press meanwhile blinks this bar\n• Mark: the warning at ' + aimNum(p.warn)
        : '\n• Overheat: never — this gun has no lock') +
      (bands.length ? '\n• Aiming circle: ' + bands.join(', ') + ' — now ×' + aimNum(now) : '') +
      '\nThe game’s own numbers for this gun; the server keeps the real temperature.';
  }
  // --- ✸: the circle after a round, and one pull = the whole burst (23.09, BACKLOG 35-36) --------------------------
  // The client's formula takes the after-shot term by three branches (ArmorBallistics.shotTerm) and multiplies the
  // ideal of a dual-accuracy gun after a shot; the game fires a burst gun's whole burst on one pull of the trigger.
  // All of it belongs to the ✸ layer: every entry asks funOn() first and leaves the old call exactly as it was off
  // the layer and for every gun without the mechanic.
  //
  // THE BURST (C1; gun.burst, 57 vehicles: Donnola 3 × 0.3 s, Char Mle. 75 3 × 0.5 s, Durendal and MBT-B 2 × 0.5 s,
  // 121-2 Ziqiang 2 × 0.75 s, the autocannons of tiers I-IV). One pull fires min(burst count, rounds in the magazine)
  // rounds burst.interval apart, whether the button is still down or not; a pull during it is refused. Every round
  // with more of the burst after it takes afterShotInBurst (B1), the last one afterShot. The next pull waits the clip
  // interval after the last round, or the reload of an empty magazine - OUR READING of the client's two rates (the
  // server times the rounds). `syncReloading` (the Black Rock only) is not modelled: the client stores it and reads
  // it nowhere. The Black Rock fires its burst only in the Burst mode of its chargeableBurst, which the ✸ mode button
  // switches (BACKLOG 37, xiBurstOn below); single rounds otherwise.
  var burstLeft = 0;   // rounds of the running burst still to go after the one just fired
  // The gun's burst under ✸, {count, interval} (ArmorBallistics.reloadSeconds reads it off the record), or null.
  function burstRule(a, rl) {
    var b = rl && rl.burst;
    if (!b || !(b.count > 1) || !funOn()) return null;
    var mech = a && Array.isArray(a.gunMechanics) ? a.gunMechanics : [];
    return mech.indexOf('chargeableBurst') >= 0 && !xiBurstOn() ? null : b;
  }
  // This round's place in the burst: a pull (`cont` false) starts one of what the magazine holds (`have`), a round
  // of a running burst (`cont` true) counts it down. True while more of the burst follow this round.
  function burstRound(b, cont, have) {
    if (!b) { burstLeft = 0; return false; }
    burstLeft = cont ? Math.max(0, burstLeft - 1) : Math.max(0, Math.min(b.count, have > 0 ? have : 1) - 1);
    return burstLeft > 0;
  }
  // THE AUTOMATIC GUN (B2; aim.autoShoot - the five Ares, PGZ-70, Blesk, Šelma, Squall, Tesák): its controller's term
  // grows n·shotDispersionPerShot with the n-th round of a stream (Ares 90: ×1.10 after the first round, ×4.6 after
  // the tenth; the page drew ×4.12 from the first) and stays in the circle while the stream goes on. The stream is
  // one press: it ends with the release, a lock or an empty magazine. The aimingDelay (0.3 s on the Ares) the server
  // may keep the term after the last round has no reader in the client and is not modelled.
  var aimAutoRounds = 0;
  function autoGun(a) { return !!(a && a.autoShoot && Number(a.autoShoot.shotDispersionPerShot) > 0); }
  // The state a round is fired in: the frame's own state when nothing of the above applies (exactly the old call),
  // else a copy with the round's term (and `hold` for an automatic gun).
  function roundState(a, base, more) {
    var s = base || {}, fun = funOn(), auto = fun && autoGun(a);
    if (!auto && !(fun && more && a.afterShotInBurstFactor >= 0)) {
      // A frame state that still carries a stream's term (✸ switched off in the middle of one) is not handed on.
      return s.hold || s.shotTerm !== undefined ? {speed: s.speed, hullTurn: s.hullTurn, hullMax: s.hullMax, turretTurn: s.turretTurn} : base;
    }
    if (auto) aimAutoRounds++;
    var r = ArmorBallistics.shotTerm(a, aimAutoRounds, more);
    return {speed: s.speed, hullTurn: s.hullTurn, hullMax: s.hullMax, turretTurn: s.turretTurn, shotTerm: r.term, hold: r.hold};
  }
  // Every frame of a stream the controller's term stays in the ideal; it goes the moment the stream stops.
  function autoHold(a, state) {
    if (!(aimAutoRounds > 0)) return;
    var h = funOn() && autoGun(a) ? heatNow() : null;
    if (!funOn() || !autoGun(a) || !aimDown || !aimBurst || aimClipDry || (h && h.locked)) { aimAutoRounds = 0; return; }
    state.shotTerm = ArmorBallistics.shotTerm(a, aimAutoRounds, false).term; state.hold = true;
  }
  // DUAL ACCURACY (B3; aim.dualAccuracy - SZDV Vz. 50, Type 63 HT, Type 57, Type 68, Type 71, Kame, Ashigaru,
  // Headshaker). CLIENT RULE (Avatar.getOwnVehicleShotDispersionAngle 3327-3331, DualAccuracy._collectComponentParams):
  // while the component is ACTIVE the ideal factor is multiplied by afterShotDispersionAngle / shotDispersionAngle -
  // Type 71 0.22 -> 0.38 m/100 m, ×1.73; Kame ×2.0. That ACTIVE follows a shot is derived (the factor is above 1 on all
  // nine); that it lasts dualAccuracy.coolingDelay seconds after every round is OUR ASSUMPTION - the server switches
  // the state. It starts with the round itself, so its own bloom is wider by the factor too. A timer wakes the frame
  // loop when it runs out, so a ring that has settled at the wider circle narrows again without a mouse move.
  var dualUntil = -Infinity, dualTimer = 0;
  function dualParams(a) {
    var d = a && a.dualAccuracy, f = d && a.dispersion > 0 ? Number(d.afterShotDispersionAngle) / a.dispersion : 0;
    var delay = d ? Number(d.coolingDelay) : 0;
    return f > 0 && isFinite(f) && f !== 1 && delay > 0 ? {factor: f, delay: delay} : null;
  }
  function dualNow() {
    if (!(dualUntil > -Infinity)) return 1;
    var d = dualParams(aimBlockData());
    return d && aimSeconds() < dualUntil ? d.factor : 1;
  }
  function dualShot(a, now) {
    var d = funOn() ? dualParams(a) : null;
    if (!d) return;
    dualUntil = now + d.delay;
    if (dualTimer) window.clearTimeout(dualTimer);
    dualTimer = window.setTimeout(function () { dualTimer = 0; startAimLoop(); }, d.delay * 1000 + 20);
  }
  function heatLocked() { var h = heatNow(); return !!(h && h.locked); }
  // A round of the running burst (aimTick). Under the simplified reload a burst whose button is already up leaves
  // the gun as a release does - full, nothing running - once its last round is out.
  function burstNext() {
    if (!fireShot(true)) { burstLeft = 0; return; }
    if (!(burstLeft > 0) && !aimDown && !realReload()) { aimReload = null; aimClip = aimClipSize; aimClipDry = false; aimSoundTell(); }
  }
  // Nothing of the above survives ✸ switching, a new shooter or the emulation starting over (gunHeatReset). The mode
  // button's mode survives ⌖ switching (`keepMode`, xiRetime); a new shooter starts it over from the record (xiReset).
  function circleReset(keepMode) {
    burstLeft = 0; aimAutoRounds = 0; dualUntil = -Infinity;
    if (dualTimer) window.clearTimeout(dualTimer);
    dualTimer = 0;
    if (keepMode) xiRetime(true); else xiReset();
    paintXi();
  }
  // --- ⌖: the sound of the load (08.10) --------------------------------------------------------------------------------
  // NOT A FEATURE OF BULLBA HITS (user, 10.10: "the sound is a demonstration for the emulation ... it is not the standard
  // function of this mod; if it goes in, it must be hidden and switched on in the settings, in some developer's
  // section, by a checkbox of its own"): the whole of it stands behind Settings -> Developer -> Countdown sound (demo),
  // OFF by default (aimSoundSettings, the one owner of that condition).
  // A LISTENING BENCH for the countdown scheme of the mod Bullba Countdown (user, 08.10: here "it will be more or less
  // clear how it would really be in the game", and the logic is checked "in conditions close to the field"): the
  // emulated gun's load, as it runs here on real vehicles' own timings, is played by web/aim-sound.js - the ONE owner
  // of the sound, which holds the rule (the bell by the stock, the time ticks, the signals) and alone schedules, cancels
  // and plays. This block only TELLS it the state of the load, in the scheme's terms, whenever something other than
  // the passing of time changes it: a round fired (fireShot), the release or a burst's end under the simplified rule,
  // every reset of the load (aimLoadFull) and of the heat (gunHeatReset) - a new shooter, another gun or build, a rule
  // switched, ↺ and the emulation going off all end in those two - the second gun taken up, the CAV's surge, the
  // emulation leaving or joining the scene (updateAim), the page hidden or shown. Telling twice costs nothing: the
  // owner plans from the state and touches only what differs. Nothing here runs on a frame, and with the switch off
  // (the default) a call is one test of a flag.
  //
  // THE STATE TOLD (the head of web/aim-sound.js). The STOCK is how many shots can be fired now, the CRITICAL one - the
  // shot that brings the penalty - counted: a gun that locks by heat (the Ares) its shots left before the lock by the
  // live temperature, the one that overheats included; a magazine (a drum, an autoreloader) its rounds, the last
  // included - its PULLS where one pull fires a burst (aimSoundPer); a single-shot gun 1; a gun with both (an Ares
  // magazine holds 250 rounds) the smaller of the two. So a
  // stock of 1 - the double bell - is "the critical shot is ready" (user, 08.10, after trying a signal of its own for
  // it: "the extra sound is one too many, it will confuse ... the offset as in the classic: if the three last ones are
  // marked it comes out ideal - they set the interval").
  // ONLY THE READINESS OF A SHOT IS MARKED, never the shot (user, 08.10: "only the readiness of a round is marked; the
  // triggers differ - the gun cooling, or the shot before ... not at the moment of the shot before, but when the next
  // one is ready"). What is told is every readiness ahead:
  //   - a WAIT: the reload or the gap between rounds running (aimReload), the lock of an overheated gun, a round of an
  //     autoreloader loading back (aimRefill, and the rounds after it, each on its own timer). The gap between two
  //     rounds - of a magazine, and of an automatic gun: its fire interval - is a readiness "while firing" (`zone`): its
  //     bell only within the signals, the firing side's count - and that only where the gap is too short for a
  //     countdown (the owner decides: a counted gap always ends in its sound). Every other wait is one the player sat
  //     through;
  //   - a shot BACK: a gun that locks by heat cools (after its delay, at its rate), and each time the temperature
  //     falls under an edge of the stock one more shot is there - the same event, the other trigger, the same tone of
  //     the same stock (aimSoundBack). The way back is told whole, to the full stock (user, 08.10: "back it may count
  //     as long as you like"), and so is every round of an autoreloader coming in;
  //   - `full`: the stock when everything is back - a cold gun's, a full magazine's - which has a sound of its own.
  // Firing and cooling read ONE function of the temperature, aimSoundStock, so they cannot disagree about the stock.
  // WHERE THE RULE MEETS A GUN IT DOES NOT FIT, and what is done there:
  //   - the simplified rule (◔ off) has no reload and no interval a player waits through - every press fires, a hold
  //     fires on the cooldown, the release leaves the gun loaded - so nothing of the reload or the magazine sounds, no
  //     time tick either. The heat runs under both rules: there the next round is ready the instant the one before has
  //     left, so its bell falls on that instant (`shot`); the cooling and the lock sound as under ◔;
  //   - a gun's burst (one pull, several rounds) IS ONE SHOT (user, 10.10: "in essence one shot ... it has one
  //     readiness: you pressed, and two rounds went at once - no sense in splitting them"): the rounds go out by
  //     themselves in silence, only the readiness after the last of them sounds, and the stock is a count of PULLS -
  //     the bursts the magazine still holds (aimSoundPer). So the last burst is the high double and a full magazine
  //     the low one (the Char Mle. 75: two pulls; the MBT-B: three), and a gun whose one burst is its whole magazine
  //     (the Donnola) sounds as the single-shot gun it is to the player;
  //   - a round of an autoreloader that comes in while the gun waits anyway (the gap, the lock) has no bell of its own:
  //     the bell at the end of that wait carries the new stock, and always sounds; a round that comes in with the gun
  //     ready rings although a shot was ready already (the stock grew), with its own time ticks before it;
  //   - a fast automatic gun with a magazine and no heat (the Blesk: a round every 0.03 s): the readiness bells of its
  //     last rounds fall 30 ms apart and run together (user, 10.10: "the three last ticks for a machine gun, as it
  //     was" - an option that rang the whole magazine was tried and taken out);
  //   - an Ares gun at the end of its magazine: the last rounds ring like the last shots before the lock - the stock
  //     is the smaller of the two counts;
  //   - a gun that heats and never locks (the STK-2) has no shot its heat forbids, so its heat tells nothing;
  //   - the second gun of a two-gun vehicle, put away, loads on in silence: the gun in hand is the one that sounds;
  //   - a mode switch that holds the gun (◔), the charged volley of a dual gun, the salvo of a twin gun are not in the
  //     scheme: the emulation fires those guns as single-shot ones, and that is how they sound.
  var aimSoundOn = false;
  function aimSoundTell(shot) {
    if (!aimSoundOn) return;
    window.BullbaAimSound.tell(aimSoundState(aimSeconds(), !!shot));
  }
  // THE STOCK OF A GUN THAT LOCKS BY HEAT at the temperature `t`: the shots left before the lock, the one that
  // overheats counted - its safe shots (the most rounds k with t + k × per < on, the lock's threshold: heatShot locks
  // at >=) and one more. The one function both triggers read: the readiness after a round (aimSoundHeat) and the shots
  // coming back as the gun cools (aimSoundBack).
  function aimSoundStock(p, t) { return Math.max(1, Math.ceil((p.on - t) / p.per - 1e-9)); }
  // That stock at the second `at`, by the live temperature; 0 while the gun is locked; Infinity for a gun that never locks.
  function aimSoundHeat(p, at) {
    if (!p || !gunHeat) return Infinity;
    var s = heatAt(gunHeat, p, at + 1e-6);
    return s.locked ? 0 : aimSoundStock(p, s.t);
  }
  // THE ROUNDS ONE PULL FIRES: the count of the gun's burst under ✸ (burstRule: its one owner - the Black Rock only in
  // its Burst mode), 1 for every other gun. The burst is the record's own: no build changes it.
  function aimSoundPer(a) { var b = burstRule(a, ArmorBallistics.reloadSeconds(a)); return b ? b.count : 1; }
  // The pulls `rounds` of the magazine make at `per` rounds a pull: the last pull fires what is left of it (fireShot).
  function aimSoundPulls(rounds, per) { return per > 1 ? Math.ceil(rounds / per) : rounds; }
  // THE STOCK OF THE MAGAZINE at the second `at` under real reload: its rounds, as pulls of `per` rounds (a single-shot
  // gun: 1). `chain` is the round of an autoreloader loading back, each next one on its own timer after it
  // (refillSettle's rule); a drum emptied and reloaded is taken full by its next shot (fireShot), so it counts as full.
  function aimSoundRounds(chain, at, per) {
    if (!(aimClipSize > 1)) return 1;
    if (!chain) return aimSoundPulls(aimClip > 0 ? aimClip : aimClipSize, per);
    var k = aimClip, t = chain.until;
    while (k < aimClipSize && t <= at + 1e-6) { k++; t += refillSeconds(chain.times, k); }
    return aimSoundPulls(k, per);
  }
  // THE SHOTS A COOLING GUN GETS BACK, pushed on `out` as {at, stock}, every one up to a cold gun's: k shots are there
  // once the temperature is under on - (k - 1) × per - the edges of aimSoundStock - and the gun cools from what its
  // last round left (gunHeat.t at gunHeat.at) after the delay, at its rate: at = last round + delay + (its temperature
  // - the edge) / rate. A locked gun announces nothing until it unlocks (the wait of the lock has its own bell) and
  // cools on from there. Only the moments after `after` (the gun may fire again) and only where the magazine holds
  // that many shots (`real`; `per`: the rounds of one pull).
  function aimSoundBack(p, h, after, chain, real, per, out) {
    var from = h.locked ? h.now + heatUnlockIn(h) : gunHeat.at + p.delay, t0 = h.locked ? p.off : gunHeat.t, k, edge, at;
    for (k = aimSoundStock(p, t0) + 1; ; k++) {
      edge = p.on - (k - 1) * p.per;
      if (!(edge > 0)) break;
      at = from + (t0 - edge) / p.cool;
      if (at > after + 1e-6 && (!real || aimSoundRounds(chain, at, per) >= k)) out.push({at: at, stock: k});
    }
  }
  // The state of the load at `now` (null: nothing to sound). `shot`: a round has just left the barrel.
  function aimSoundState(now, shot) {
    var a = aimLive && funOn() && !document.hidden ? aimBlockData() : null;
    if (!a) return null;
    var real = realReload(), h = heatNow(), p = h && h.p.lock ? h.p : null;
    if (real) refillSettle(now);
    var chain = real ? aimRefill : null, per = real ? aimSoundPer(a) : 1;
    var unlock = p && h.locked ? now + heatUnlockIn(h) : 0;
    var gate = real && aimReload && aimReload.until > now ? aimReload : null;
    // The full stock: a cold gun's shots, a full magazine's rounds (its pulls), the smaller of the two.
    var state = {now: now, shot: null, waits: [], back: [],
      full: Math.min(real ? (aimClipSize > 1 ? aimSoundPulls(aimClipSize, per) : 1) : Infinity, p ? aimSoundStock(p, 0) : Infinity)}, ready = unlock;
    // The simplified rule: the next round is ready at once - the stock of a gun that locks by heat, now. A round that
    // has locked the gun leaves no shot ready: the wait of the lock is told below.
    if (shot && !real && p && !h.locked) state.shot = aimSoundHeat(p, now);
    if (gate) {
      ready = Math.max(gate.until, unlock);
      // Not a readiness of its own: a round of a burst on its way.
      if (!(burstLeft > 0)) {
        state.waits.push({from: unlock > gate.until ? gunHeat.at : gate.at, at: ready,
          stock: Math.min(aimSoundRounds(chain, ready, per), aimSoundHeat(p, ready)),
          zone: gate.clip && !(unlock > 0) && !(chain && chain.until <= ready + 1e-6)});
      }
    } else if (unlock > 0) {
      state.waits.push({from: gunHeat.at, at: unlock, zone: false,
        stock: Math.min(real ? aimSoundRounds(chain, unlock, per) : Infinity, aimSoundHeat(p, unlock))});
    }
    // The rounds of an autoreloader that come in after the gun may fire again: each ends a wait of its own.
    if (chain) {
      var k = aimClip, t = chain.until, from = chain.at;
      while (k < aimClipSize) {
        k++;
        if (t > Math.max(ready, now) + 1e-6) state.waits.push({from: from, at: t, stock: Math.min(aimSoundPulls(k, per), aimSoundHeat(p, t)), zone: false});
        from = t; t += refillSeconds(chain.times, k);
      }
    }
    if (p) aimSoundBack(p, h, Math.max(ready, now), chain, real, per, state.back);
    return state;
  }
  // THE SWITCH AND ITS THREE CHOICES, in the strip beside ⌖ after the gun's load: sound on / off (OFF by default, and
  // not remembered - a browser gives a page sound only from a user's action, which is this click: the owner makes the
  // audio context then), and, remembered: Signals 2 / 3 / 4 - the firing side's count, 3 by default (user, 08.10: "the
  // three last ones set the interval"); Countdown 3 / 4 / 5 - the sounds of a wait, its final one counted, 4 by default
  // as the mod has it (user, 08.10: "no more than 5 for sure, most likely 4 or 3"); Time ticks shot / one - how a
  // counted wait sounds: the tone of the shot, the default (user, 09.10: "the doubled one must mark exactly the
  // readiness of the next round - it must differ from the preliminary ticks not by tone but by form") - the bell of
  // the coming readiness once a second and twice at the end; or one dry tone before any shot and the ordinary sound
  // of the stock at the end (web/aim-sound.js holds the rule). Their state is four hidden controls of the Settings
  // menu, as ◔'s is; this is their one handler (wired at the foot of this file). A value that is not one of a
  // choice's own - the stores of the first previews held other names for the ticks' sound - is its default.
  // THE DEVELOPER'S CHECKBOX (user, 10.10; the head of this block) is the fifth control this handler reads, a plain
  // visible control of the menu - Settings -> Developer -> Countdown sound (demo), #aim-sound-dev, OFF by default, kept
  // and reset by the settings machinery like any other. THIS HANDLER IS THE ONE OWNER OF WHAT IT GATES: unticked, the
  // whole cluster #aim-sound is hidden (it takes no room in the strip), the switch is put out and the owner of the
  // sound is off - no click, no stored value and no other handler can make a sound; ticked, everything is as it was,
  // the switch dark until it is clicked.
  var AIM_SOUND_NONE = '\n• This browser gives the page no sound';
  function aimSoundSettings() {
    var S = window.BullbaAimSound, box = $('aim-sound-on'), toggle = $('aim-sound-toggle'), cluster = $('aim-sound');
    if (!S || !box || !toggle) return;
    var dev = !!($('aim-sound-dev') || {}).checked;
    if (!dev) box.checked = false;
    var n = Number(($('aim-sound-signals-value') || {}).value), count = Number(($('aim-sound-count-value') || {}).value);
    var kind = ($('aim-sound-ticks-value') || {}).value;
    if (kind !== 'one') kind = 'shot';
    if (n !== 2 && n !== 4) n = 3;
    if (count !== 3 && count !== 5) count = 4;
    S.set('signals', n); S.set('countdown', count); S.set('ticks', kind);
    var on = S.on(!!box.checked);
    if (box.checked && !on) {
      box.checked = false;
      if (String(toggle.title).indexOf(AIM_SOUND_NONE) < 0) toggle.title += AIM_SOUND_NONE;
    }
    aimSoundOn = on;
    var wide = false;
    if (cluster && cluster.hidden !== !dev) { cluster.hidden = !dev; wide = true; }
    aimSoundPress(toggle, on);
    ['aim-sound-signals', 'aim-sound-count', 'aim-sound-ticks'].forEach(function (id) { var g = $(id); if (g && g.hidden !== !on) { g.hidden = !on; wide = true; } });
    [2, 3, 4].forEach(function (v) { aimSoundPress($('aim-sound-signals-' + v), v === n); });
    [3, 4, 5].forEach(function (v) { aimSoundPress($('aim-sound-count-' + v), v === count); });
    ['one', 'shot'].forEach(function (v) { aimSoundPress($('aim-sound-ticks-' + v), v === kind); });
    if (wide) stripLayout();   // the strip beside ⌖ changed its width (an event)
    aimSoundTell();            // switched on in the middle of a wait: what is left of it sounds
  }
  function aimSoundPress(el, on) { var v = String(!!on); if (el && el.getAttribute('aria-pressed') !== v) el.setAttribute('aria-pressed', v); }
  // --- The fun layer: target HP, a rolled shot and Hitmarks (user, 22.09) --------------------------
  // ONE switch, and it stands ON THE SCENE beside the collision-model tile, not in Settings (user, 22.09:
  // the health bar appears there, and it has to be plain that the switch turns on more than the bar). It
  // lights in the page's accent while it is down and turns the health bar, the RNG shot and the Hitmarks
  // on together; its state is kept by the settings machinery in a hidden control of the Settings menu
  // (#fun-mode), OFF by default. With it off nothing below runs at all and a shot is exactly the shot of
  // 0.7.24, call for call.
  // With it on a shot stops flying through the middle of the ring: the impact point is DRAWN inside the
  // circle from the very law that circle's own figure is integrated with (viewer.liveAimSample -> the
  // profile's quantile), the line is cast and judged by the one path a shot has always taken (pinAtPoint
  // -> refreshPin -> engine.ray, whose result comes back on viewer.pinResult), and the verdict is then
  // rolled instead of read as odds.
  function funOn() { var e = $('fun-mode'); return !!(e && e.checked); }
  // The random source of this layer, Math.random by default. A harness puts its own seeded function on
  // window.BullbaHitsRng and every draw below takes it - one lookup per roll, nothing per frame.
  function rng() { var f = window.BullbaHitsRng; return typeof f === 'function' ? f() : Math.random(); }
  // WHOSE health the bar shows: the vehicle ON SCREEN, which is the target of the hit being displayed -
  // never the hit itself (user, 22.09: picking another shooter does not change the target, so the bar
  // must not go and the ↺ must still fill it). The roster of the battle carries the hit points since
  // 0.7.20: `maxHealth` is the value of THIS battle - Onslaught writes its own through the battle
  // modifiers - and `defaultMaxHealth` the stock one. The row is found, in this order:
  //   - a recorded hit names the vehicle outright (targetId);
  //   - a shooter picked from the roster leaves the model where it is, and pickShooter carries the id of
  //     the vehicle already on screen over on the synthetic hit (modelVehicleId); so does the model of a seat
  //     with no hits (showFocusEmpty);
  //   - a swapped view has no ids of its own and names the hit it was made from: the vehicle now on
  //     screen is that hit's SHOOTER;
  //   - failing all of them, for a recorded hit only, the roster row of the same vehicle type when the battle
  //     holds exactly one (a browsed vehicle is no seat of the battle beside it).
  // ONE ORDER FOR EVERY PATH (targetHp, 24.09): the row's figure; with no row, or a row WITHOUT a figure (the
  // enemies of an Onslaught battle, every row before 0.7.20), the vehicle's OWN export (`maxHealth` of the
  // configuration it was exported in), then its characteristics file - read for the TARGET too (hpAsk), not only
  // for the shooter. Neither: no bar rather than a made-up number.
  function targetRow(hit) {
    var rows = current && Array.isArray(current.roster) ? current.roster : null;
    if (!rows || !hit) return null;
    var id = hit.targetId;
    if (id === undefined || id === null) id = hit.modelVehicleId;
    if ((id === undefined || id === null) && hit.synthetic && hit.base && !hit.chosenShooter) {
      var base = (current.hits || []).find(function (h) { return h.id === hit.base; });
      if (base) id = base.attackerId;
    }
    // The vehicle the id drove at the hit (BACKLOG 99: a respawn mode brings a player back in another one).
    var row = id === undefined || id === null ? null : ArmorInspectorData.rosterAt(current, id, hitTime(hit));
    if (row) return row;
    // A browsed vehicle is no seat of the battle open beside it (audit PD-01 г, 24.09): it took the Onslaught figure
    // of a same-type row of whatever battle was loaded. The model of a seat with no hits names its row by id
    // (showFocusEmpty: modelVehicleId) and keeps it.
    if (hit.vehicle) return null;
    var type = String((hit.target || {}).type || '');
    var same = type ? rows.filter(function (r) { return String(r.type || '') === type; }) : [];
    return same.length === 1 ? same[0] : null;
  }
  // The figure and where it came from: the battle's roster row first; a row WITHOUT a figure (the enemy team of an
  // Onslaught battle is listed with its id, player and team only - the client does not tell the vehicle; every row of
  // a record before 0.7.20, audit PD-01) no longer ends the search (user 24.09: after ⇅ the bar went). Then the
  // vehicle's own export and its characteristics file, not this battle's figure: `from` says which, and the bar's
  // tooltip says it.
  function targetHp(hit) {
    var row = targetRow(hit), t = hit && hit.target, hp;
    // A roster row speaks for this vehicle only when it names the same type: Onslaught records up to 0.7.42 kept an
    // ally's row on the vehicle he had before switching, with that vehicle's health (recorder fix 24.09).
    var same = row && (!row.type || !t || !t.type || String(row.type) === String(t.type));
    // 11.11 (user: is the figure the battle's own or a nominal one?): the stock `defaultMaxHealth` of a row without a
    // battle figure is said to be the stock (`default`, a nominal), and a row the replay wrote (`vehiclesInfo`) says so.
    if (row && same && Number(row.maxHealth) > 0) {
      var by = row.maxHealthFrom;
      return {hp: Number(row.maxHealth), from: by === 'vehicle' ? 'server' : by === 'descriptor' ? 'descriptor' : by === 'vehiclesInfo' ? 'replay' : 'roster'};
    }
    if (row && same && Number(row.defaultMaxHealth) > 0) return {hp: Number(row.defaultMaxHealth), from: 'default'};
    // The vehicle on screen IS the shooter (a browsed vehicle under itself, BACKLOG 100): its HP is this build's - the
    // shooter's Config on its characteristics file, the characteristics panel's own figure - so equipment put in or taken out shows.
    hp = ttxOwnHp(hit);
    if (hp > 0) return {hp: hp, from: 'build'};
    if (t && Number(t.maxHealth) > 0) return {hp: Number(t.maxHealth), from: 'export'};
    hp = t ? ttxHealth(t) : 0;
    return hp > 0 ? {hp: hp, from: 'ttx'} : {hp: 0, from: ''};
  }
  function targetMaxHp(hit) { return targetHp(hit).hp; }
  // What the health belongs to, so a NEW vehicle can be told from the same one under another shooter:
  // the battle plus the roster row, or the vehicle's own type and name when the record has no row for it.
  function targetKey(hit) {
    var row = targetRow(hit), t = (hit && hit.target) || {};
    // Another life of the same id (a respawn mode) is another vehicle, with its own full health.
    var life = row ? lifeOf(row.id, hitTime(hit)) : null;
    return (current ? String(current.id) : '-') + '|' +
      (row ? 'r' + row.id + (life && life.index ? '@' + life.index : '') : 't' + String(t.type || '') + '/' + String(t.name || ''));
  }
  var hpMax = 0, hpLeft = 0, hpRoll = '', hpTitleKey = '', hpKey = '', hpPressed = '', hpFrom = '', hpText = '';
  // Whether the kept Hitmarks are on the viewer's scene: display() clears it with viewer.load(), funModel lays them.
  var funLaid = true;
  // The health of the vehicle on screen, full: a new vehicle, ↺, the switch going on. When only its characteristics
  // file can tell the figure and the page has not read that file yet, it is asked for (hpAsk).
  function hpFill() {
    var h = targetHp(activeHit);
    hpKey = targetKey(activeHit); hpMax = h.hp; hpFrom = h.from; hpLeft = hpMax; hpRoll = '';
    if (!(hpMax > 0)) hpAsk();
  }
  // The bar stands off ⌖ too since 11.11, so the figure is asked for either way. The file is read once per type (readTtx:
  // the shooter's own read is the same promise), and the bar is filled when it comes, if the same vehicle is still on
  // screen without a figure.
  function hpAsk() {
    var t = activeHit && activeHit.target, type = t && t.type ? String(t.type) : '', key = hpKey;
    if (!type) return;
    readTtx(type).then(function (file) {
      if (!file || hpKey !== key || hpMax > 0) return;
      var h = targetHp(activeHit);
      if (!(h.hp > 0)) return;
      hpMax = h.hp; hpFrom = h.from; hpLeft = hpMax; hpRoll = '';
      paintFun();
    });
  }
  var HP_FROM = {roster: '• Source: this battle’s roster',
    server: '• Source: this battle, the server’s own figure (equipment included)',
    replay: '• Source: this battle’s replay, the server’s own figure (equipment included)',
    descriptor: '• Source: this battle’s roster, before the vehicle was seen - without equipment that adds health',
    'default': '• Source: the roster’s stock figure - this battle’s own is not in the record',
    export: '• Source: the vehicle’s own export - its figure then, not this battle’s',
    ttx: '• Source: the vehicle’s characteristics, stock - this battle’s own figure is not in the record',
    build: '• Source: this build - the vehicle’s characteristics with the equipment in Config, as the garage counts it'};
  // A figure that is not the one the vehicle had in this battle (11.11, docs/RULES.md B7: a nominal is never shown as
  // the recorded one): the bar wears a dashed frame and its tooltip says so.
  var HP_NOMINAL = {descriptor: 1, 'default': 1, export: 1, ttx: 1, build: 1};
  // The figure of the vehicle on screen moved under it (BACKLOG 100: Config changed, the shooter's file or pair came,
  // while the bar stands for the same vehicle): the new maximum, and the damage the emulation dealt stays dealt.
  // `quiet`: the caller paints the layer itself (funModel).
  function hpFollow(quiet) {
    if (!activeHit || !(hpMax > 0) || hpKey !== targetKey(activeHit)) return;
    var h = targetHp(activeHit);
    if (!(h.hp > 0) || (h.hp === hpMax && h.from === hpFrom)) return;
    hpLeft = hpLeft > 0 ? Math.max(0, h.hp - (hpMax - hpLeft)) : 0; hpMax = h.hp; hpFrom = h.from;
    if (!quiet) paintFun();
  }
  // The damage this battle logged against the vehicle on screen (11.11, user: the damage of all its hits adds up to its
  // HP if nothing was lost): every recorded hit on it and every other damage row (ram, fire, ...) of the log, as the
  // list shows them (eventsOf). Null when the vehicle is no seat of the open battle.
  function hpLogged() {
    var row = targetRow(activeHit);
    if (!current || !row) return null;
    // Of the vehicle on screen only: in a respawn mode the same id's other lives are other vehicles (BACKLOG 99).
    var id = row.id, hits = 0, other = 0, life = lifeOf(id, hitTime(activeHit));
    (current.hits || []).forEach(function (h) { if (h && h.targetId === id && !h.synthetic && Number(h.damage) > 0 && inLife(life, h.gameTime)) hits += Number(h.damage); });
    eventsOf(current).forEach(function (e) { if (e && e.targetId === id && Number(e.damage) > 0 && inLife(life, eventTime(e))) other += Number(e.damage); });
    return {hits: hits, other: other, sum: hits + other};
  }
  function hpLoggedLines(log) {
    if (!log) return [];
    var out = ['• Logged damage taken: ' + hpNumber(log.sum) + ' HP' + (log.other > 0 ? ' (hits ' + hpNumber(log.hits) + ', other ' + hpNumber(log.other) + ')' : '')];
    var gap = hpMax - log.sum;
    if (gap > 0) out.push('• Not in the log: ' + hpNumber(gap) + ' HP - kept, or missed by the log if it was destroyed');
    else if (gap < 0) out.push('• Log over its HP by ' + hpNumber(-gap) + ' - a respawn, or a wrong maximum');
    else out.push('• The log adds up to its HP: destroyed, nothing missing');
    return out;
  }
  // What the Hitmarks are made of, kept so they can be laid again on a scene the viewer has rebuilt under
  // the SAME vehicle: viewer.load() drops everything the viewer holds, and picking another shooter loads
  // the model again although the target has not changed. ONE record per SHOT (funMark) - every plate it
  // met, each in the coordinates of its own part - handed straight to the viewer and kept as it is:
  // nothing about a mark is worked out or stored twice.
  var funMarks = [];
  // The spread of the damage roll. The shell carries its own `damageRandomization` (0.25 on the stock
  // shells, 0.12 in the Onslaught records), and shellAt puts it on the shell object for a saved candidate
  // as for a manual one, so this is the record's number and not a constant.
  function funRandomization(shell) {
    var s = shell ? Number(shell.damageRandomization) : NaN;
    return s >= 0 && s <= 1 ? s : .25;
  }
  // ASSUMPTION, said out loud in the bar's tooltip and in docs/KNOWLEDGE.md §2: the roll is drawn
  // UNIFORMLY over the band. The client stores the KIND of the roll (`damageRandomizationType`, NORMAL on
  // every shell of this build) but not its arithmetic - the damage roll is made on the cellapp - so the
  // shape of the spread is this page's guess. Nothing else on the page depends on it.
  function funRoll(base, shell) { return base * (1 + (rng() * 2 - 1) * funRandomization(shell)); }
  var FUN_PEN = 'pen', FUN_NONE = 'no-pen', FUN_RICOCHET = 'ricochet', FUN_UNKNOWN = 'unknown';
  // One shot, ONE penetration roll - the very model the figures on screen are built on (ballistics.js
  // withDamage): the shell passes a screen when the roll beats that screen's own plate and pierces the
  // hull when it beats the main plate too. So a uniform u below `chance` is a penetration, u between
  // `chance` and the screen-pass chance is a non-penetration on the main armour (the page's HE law gives
  // what that is worth, `nonPen`), and above it the shell was stopped on a screen and does nothing at all.
  // `u` rides along with the verdict so the Hitmarks can tell WHICH screen stopped a shell (the first whose
  // own pass chance the roll did not beat); nothing else reads it.
  function funVerdict(r, shell) {
    if (!r) return {outcome: FUN_UNKNOWN, base: 0};
    // A shell that glanced off and flew clear of the hull ends as 'no-hull' with the bounce on record: that is
    // a ricochet, not a shot without an estimate (the bar's tooltip said 'no estimate' for it until 22.09).
    if (r.reason === 'ricochet' || (r.reason === 'no-hull' && r.bounce)) return {outcome: FUN_RICOCHET, base: 0};
    if (r.reason === 'screen') return {outcome: FUN_NONE, base: 0};
    if (r.reason === 'no-hull' || r.chance === null || r.chance === undefined) return {outcome: FUN_UNKNOWN, base: 0};
    var p = Math.max(0, Math.min(1, r.chance / 100));
    var pass = r.screenPass === undefined || r.screenPass === null ? 1 : r.screenPass;
    var u = rng();
    if (u < p) return {outcome: FUN_PEN, base: shell && shell.alpha > 0 ? shell.alpha : 0, u: u};
    return {outcome: FUN_NONE, base: u < pass && r.nonPen > 0 ? r.nonPen : 0, u: u};
  }
  // A Hitmark carries NO colour of the chance palette (user, 22.09: the discs of 0.7.26 were painted in the
  // very colours of the hit map and melted into it). The outcome is handed to the viewer as it stands and
  // the viewer cuts the decal that belongs to it - a hole, a scrape or a graze - so there is one outcome
  // word in this page and no second palette beside the map's.
  var FUN_WORDS = {pen: 'penetration', 'no-pen': 'no penetration', ricochet: 'ricochet', unknown: 'no estimate'};
  function hpNumber(v) { return String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ' '); }
  // What one emulated shot does once its line has been cast and judged. Everything here reads the result
  // of the ONE ray pinAtPoint has just cast: nothing is cast, sampled or evaluated a second time.
  // Returns what the round did - {v, damage, kill} - for the tier-XI mechanics that count hits (xiShot).
  // A Borkenkäfer's mark on the target (BACKLOG 38, xiMarkNow) multiplies the roll by its stock ×1.1.
  function funShot(shell) {
    if (!viewer) return null;
    var r = viewer.pinResult, pin = viewer.pinned, mark = xiMarkNow();
    var v = funVerdict(r, shell), damage = v.base > 0 ? funRoll(v.base, shell) * (mark ? mark.factor : 1) : 0, kill = false;
    if (hpMax > 0) {
      kill = hpLeft > 0 && hpLeft - damage <= 0;
      hpLeft = Math.max(0, hpLeft - damage);
      hpRoll = '• Last shot: ' + FUN_WORDS[v.outcome] + (damage > 0 ? ', ' + hpNumber(damage) + ' HP' + (mark ? ' (×' + mark.factor + ': the target carries a Borkenkäfer mark)' : '') : ', no damage');
    }
    if (pin && pin.point) funMark(v, shell);
    paintFun();
    return {v: v, damage: damage, kill: kill};
  }
  // One shot's Hitmarks: ONE record, made by the viewer out of the ray this shot has already cast (every
  // plate the path met - a hole in each screen passed, this shot's outcome where it ended, a skid where it
  // glanced off and the plate it flew into next - each with its part and in that part's own coordinates, so
  // the marks turn with the turret and gun and land on the same spot when laid again), handed to the viewer
  // to draw and kept as it is so a scene the viewer rebuilds can have the very same marks back. The verdict
  // goes in as rolled; the shell's calibre gives the footprint (0.7 of it, no floor); the roll that turns a
  // square-on mark round its line is drawn HERE, once, and travels with the record: a mark laid again must
  // be the same mark, vertex for vertex, not a freshly turned one. A shot that met no armour at all has
  // nothing to cut a decal out of, and a shell with no calibre in the record has no size to cut one at: the
  // viewer refuses both, and then nothing is kept either - the shot's verdict and its damage above stand all
  // the same. All the plates of one shot are ONE entry of the cap, which is the viewer's own, asked for.
  function funMark(v, shell) {
    var caliber = shell && Number(shell.caliber) > 0 ? Number(shell.caliber) : 0, roll = rng() * Math.PI * 2;
    var shot = viewer && viewer.hitMarkShot ? viewer.hitMarkShot(v, caliber, roll) : null;
    if (!shot || !viewer.addHitMark || !viewer.addHitMark(shot)) return;
    funMarks.push(shot);
    var cap = viewer.hitMarkLimit ? viewer.hitMarkLimit() : funMarks.length;
    while (funMarks.length > cap) funMarks.shift();
  }
  // THE STRIP BESIDE ⌖ (23.09): the emulated gun - its load, magazine, heat and mode button (#fun-gun, while the aim
  // emulation runs: updateAim) - ◔ and ↺, ONLY under ⌖ (the user's word, 23.09: "only in the emulation mode, otherwise
  // they are not needed" - off ⌖ nothing blocks a shot, gunBlock, so a reload count there would explain nothing). The
  // target's health bar too: from 11.11 (BACKLOG 78) it stood off ⌖ as well, and since 12.11 (BACKLOG 92, user: the
  // target's characteristics panel carries the battle's HP now, ttxBattleHp) it is ⌖'s again. The top band is laid out
  // again only when it comes or goes (the full pass of updateAim covers #fun-gun). Called by paintFun alone - the switch,
  // a shot, ↺ and every scene (sceneShown) - never per frame.
  // A model drawn on screen - what ⌖, its strip and bar, the target's switches and the emulation stand with. The model
  // tile stays for a browsed vehicle without a model (it is the role control), but there is nothing to shoot at.
  function modelOnScreen() { var t = activeHit && activeHit.target; return !$('model-tile').hidden && !(t && t.noModel); }
  function paintStrip() {
    var strip = $('fun-strip');
    if (!strip) return;
    var show = modelOnScreen() && funOn();
    if (strip.hidden !== !show) { strip.hidden = !show; scheduleLayout(LAYOUT_MODS); }
  }
  // THE BAR (24.09, user: "is there no way to get the number?"): the fill and, inside it as the game's own health bars
  // carry it, the figure - "left / max", under ⌖ only (BACKLOG 92); plain numbers and no word, the details stay in its
  // tooltip. A figure that is not this battle's own wears a
  // dashed frame (data-nominal). Called on a shot, on a reset, on a model change and when the switch moves; never per
  // frame. Every write only when its value changes.
  function paintFun() {
    if (sceneBuild) return;   // a scene half built: its finisher (sceneShown -> funModel) paints the layer once
    var bar = $('target-hp'), fill = $('target-hp-fill'), reset = $('target-hp-reset'), toggle = $('fun-mode-toggle');
    if (!bar || !fill || !reset) return;
    var on = funOn(), model = modelOnScreen(), show = on && model && hpMax > 0;
    // The switch lives with the model: it is there whenever there is something to shoot at, and it is lit
    // while the mode is on. One attribute write, and only when the state has really changed.
    if (toggle) {
      if (toggle.hidden !== !model) toggle.hidden = !model;
      var pressed = String(on);
      if (pressed !== hpPressed) { hpPressed = pressed; toggle.setAttribute('aria-pressed', pressed); }
    }
    // Its sub-switch, real reload, stands in the strip beside it only while the mode is on, lit while it is on itself;
    // ↺ likewise, and the health bar when the vehicle's figure is known. Any of the three coming or going changes the
    // strip's width: the top band is laid out again then (stripLayout), and only then - the health bar may come late,
    // with the characteristics file.
    var sub = $('real-reload-toggle'), subBox = $('real-reload'), wide = false;
    if (sub) {
      if (sub.hidden !== !(on && model)) { sub.hidden = !(on && model); wide = true; }
      var subPressed = String(!!(subBox && subBox.checked));
      if (sub.getAttribute('aria-pressed') !== subPressed) sub.setAttribute('aria-pressed', subPressed);
    }
    if (bar.hidden !== !show) { bar.hidden = !show; wide = true; }
    if (reset.hidden !== !(on && model)) { reset.hidden = !(on && model); wide = true; }
    paintStrip();
    if (!show) { if (wide) stripLayout(); return; }
    var nominal = HP_NOMINAL[hpFrom] ? 'true' : null;
    if (bar.getAttribute('data-nominal') !== nominal) { if (nominal) bar.setAttribute('data-nominal', nominal); else bar.removeAttribute('data-nominal'); }
    var share = Math.max(0, Math.min(1, hpLeft / hpMax)), width = (share * 100).toFixed(1) + '%';
    if (fill.style.width !== width) fill.style.width = width;
    var rgb = chanceRgb({chance: Math.round(share * 100), expectedShare: share});
    if (fill.style.backgroundColor !== rgb) fill.style.backgroundColor = rgb;
    var figures = hpNumber(hpLeft) + ' / ' + hpNumber(hpMax), text = $('target-hp-text');
    if (text && figures !== hpText) { hpText = figures; text.textContent = figures; }
    if (wide) stripLayout();
    // The sentence is long and paintFun runs on every shell or distance step too: it is composed only when
    // one of the things in it has really changed.
    var mark = xiMarkNow(), log = hpLogged();
    var key = hpKey + '|' + hpLeft + '/' + hpMax + '|' + hpFrom + '|' + hpRoll + '|' + funRandomization(viewer && viewer.shell) + '|' +
      (mark ? Math.ceil(mark.left) + mark.from : '') + '|' + (log ? log.hits + '+' + log.other : '');
    if (key === hpTitleKey) return;
    hpTitleKey = key;
    var source = [HP_FROM[hpFrom] || null, nominal ? '• Nominal: not the figure this vehicle had in this battle' : null].concat(hpLoggedLines(log));
    // Tooltip markup (tooltips.js): the heading, the one line of what it shows, then the figures and the roll.
    bar.title = tipJoin(['Target HP', 'Health of the vehicle on screen; every ⌖ shot takes its rolled damage off.',
      hpLeft <= 0 ? '• Destroyed: ' + figures + ' HP - further shots still leave Hitmarks' : '• Left: ' + figures + ' HP']
      .concat(source, [hpRoll || '• Last shot: nothing fired yet', '',
      '• Damage roll: alpha × (1 ± ' + Math.round(funRandomization(viewer && viewer.shell) * 100) +
        ' %), the shell’s spread; a non-penetration rolls its reconstructed damage alike',
      mark ? '• leKpz Borkenkäfer mark' + (mark.from === 'record' ? ' (the record’s, at this hit)' : '') + ': ' + Math.ceil(mark.left) +
        ' s left — every hit on it rolls ×' + mark.factor + ' (×1.15 with the marker’s full skill tree, which the record cannot tell)' : null,
      'The uniform shape of the roll is this page’s assumption.']));
  }
  // Full health again and no Hitmarks: the ↺ button, and every change of the vehicle on screen. The
  // health is looked up for the vehicle ON SCREEN, so ↺ brings the bar back whenever the record knows it.
  function funReset() {
    hpFill();
    xiMarkState = null;   // an emulated Borkenkäfer mark goes with the health; the record's own comes back (BACKLOG 38)
    funMarks.length = 0; funLaid = true;
    if (viewer && viewer.clearHitMarks) viewer.clearHitMarks();
    // The shooter's gun starts over with the target (user, 28.09: ↺ left an overheated Ares locked): cold, loaded, a
    // full clip, as when the rule switches; the mode button's mode stays.
    gunHeatReset(true);
    xiWake();
    aimReload = null; aimClipDry = false; aimLoadFull();
    paintFun();
    startAimLoop();
  }
  // A scene is on screen (sceneShown, every path). A DIFFERENT vehicle starts at full health with no marks; the
  // SAME vehicle under another shooter keeps both - the target did not change (user, 22.09) - and its Hitmarks are
  // laid on the new model again when the viewer was reloaded under it (viewer.load() clears everything the viewer
  // held; a scene shown again without a reload - the side panel switched - keeps the ones it has). A vehicle whose
  // figure was not known yet gets it now if the page has come to know it since.
  function funModel() {
    if (targetKey(activeHit) !== hpKey) { funReset(); return; }
    hpFollow(true);   // the same vehicle under another shooter: its build figure goes, or comes (BACKLOG 100)
    if (!funLaid) { funLaid = true; funMarks.forEach(function (m) { if (viewer && viewer.addHitMark) viewer.addHitMark(m); }); }
    if (!(hpMax > 0)) hpFill();
    paintFun();
  }
  // The switch moved: the viewer is told whether an emulated shot leaves a dot or the big cross, the marks
  // of a mode switched off go with it, and a mode switched on starts the target at full health.
  function funSettings() {
    var on = funOn();
    if (viewer) {
      if (viewer.setHitMarks) viewer.setHitMarks(on);
      if (!on && viewer.clearHitMarks) viewer.clearHitMarks();
    }
    if (!on) funMarks.length = 0;
    if (on && !(hpMax > 0)) hpFill();
    // The gun under the other rule starts over: cold, loaded, a full clip - and the loop is woken, so the
    // circle drops the heat band it may have been drawn in. The mode button's mode stays (xiRetime).
    gunHeatReset(true);
    if (xiMech && xiMech.stash) xiMech.stash = [null, null];   // a second gun put away loads under the new rule too
    xiWake();
    aimReload = null; aimClipDry = false; aimLoadFull();
    updateAim();   // the gun's load state in the strip stands with ⌖
    paintFun();
    startAimLoop();
    // The characteristics panel's mode switch follows ✸ (the emulator's mode under it, the panel's own off it).
    if (ttxData) ttxPaint();
  }
  // Everything the emulation holds, back to a standing, loaded, fully aimed shooter.
  function resetAimRun() {
    cancelHoldTimer();
    aimKeys = {}; aimMove = null; aimNow = null; aimReload = null;
    aimDown = false; aimBurst = false; aimClipDry = false;
    aimShot = null; aimShotJob = null; aimLastState = null; aimHeading = 0; aimBarrel = 0;
    // The hull faces the gun again: its yaw in the shooter's sector starts from the middle (BACKLOG 40).
    if (viewer) { viewer.aimHold = false; viewer.aimYaw = 0; if (viewer.clearAimShot) viewer.clearAimShot(); }
    aimLoadFull();
    gunHeatReset();   // a new shooter's gun, or the emulation starting over, is cold
  }
  // --- ✸: the tier XI mechanics, one mode button (23.09, BACKLOG 37-38) ----------------------------------------------
  // Eleven vehicles carry a mechanic of their own that changes the circle, the reload or the gun that fires
  // (outputs/mechanics-impact-2026-09-23.md and -xi.md, docs/KNOWLEDGE.md section 4). Under ✸ ONE button in the gun
  // panel runs the one this shooter has (#ttx-mode since 27.09: the page's lit switch .swap-roles, a glyph per mechanic, every
  // word in its tooltip - the owner's decision of 23.09, docs/CONTEXT.md). It is there only under ✸ and only for these
  // vehicles, and it starts from the state the record gives for the shot - shotContext.gunState, the tracer's before
  // the impact's - or, with none recorded, from the mechanic's default. The numbers are the stock ones of the vehicle
  // files of client 2.4.0.1 (the recorded state carries the battle's own where it has them). Every factor goes on the
  // very `mods` the circle, the movement and the reload are computed with (aimHeated, xiApply), so there is no second
  // circle formula here: a mechanic only scales what ArmorBallistics already takes. The timers are functions of the
  // time (xiAdvance), like the heat, and one timeout (xiWake) wakes the loop at the next change.
  // TWO VIEWS, ONE STATE (user, 27.09; outputs/mode-button-audit-2026-09-27.md). The button stands beside the shells in
  // plain view too, for every mechanic whose switch changes what the page shows - a second mode, the stance, the gyro,
  // the rocket, the Burst mode, the second gun, the shell switchers' state (xiPlainOk) - and switches it AT ONCE there:
  // no timers, no cooldowns, no gun held. Under ⌖ with real reload ◔ a switch takes the game's seconds and holds the gun
  // (xiTimed); with ◔ off every press fires, so a switch is instant there as well. The rest (the Borkenkäfer's mark, the
  // stacks, the fury, the surge, the automatic siege, the three not emulated) belong to the battle - hits, HP, the
  // reload - and stay under ⌖. Switching ⌖ or ◔ keeps the mode the user put the vehicle in (xiRetime); a new hit or
  // shooter starts from its record, so a recorded hit shows the recorded mode until the button is pressed.
  //
  // The XM69's gyro and the Black Rock's Burst mode share one set of modifiers - the XM69 adds two of its own:
  // A179_Black_Rock.xml chargeableBurst movement, rotation and turretRotation ×0.0, aiming time ×0.3 (and
  // burstDispersionFactor 1); A183_XM69_Hacker.xml the same four plus multShotDispersionFactor ×0.94 and the hull's
  // rotation speed ×1.1 (and engine power ×1.1, which the circle does not read).
  var XI_GYRO = {movement: 0, rotation: 0, turret: 0, aimingTime: 0.3};
  var XI_RAD = Math.PI / 180;
  // The secondary gun of a vehicle whose record carries no aim.secondary (every record before the build after 0.7.29):
  // the gun's own XML (turrets0/<turret>/secondaryGuns). The exported block, when there is one, is used instead.
  var XI_HORI_GUN = {installation: 1, name: '_12_cm_Shisei_Funshinhou', dispersion: Math.atan(0.0015), aimingTime: 1.0,
    turretRotationFactor: 0.10 / XI_RAD, afterShotFactor: 1.0, reloadTime: 60, clip: [1, 0], gunTags: []};
  var XI_TASCHEN_GUN = {installation: 1, name: '_8_cm_8H62_2', dispersion: Math.atan(0.0035), aimingTime: 1.9,
    turretRotationFactor: 0.05 / XI_RAD, afterShotFactor: 1.2, reloadTime: 50, clip: [2, 0.5], burst: [2, 0.5, false], gunTags: ['clip']};
  var XI_MECHANICS = {
    'poland:Pl37_CS_67_Szakal': {mech: 'stanceDance', name: 'CS-67 Szakal', glyph: '⇋', kind: 'stance', switchTime: 3,
      energyMax: 100, energyPerSec: 0.6, energyPerHit: 15, fightTime: 13,
      turbo: {aimingTime: 1.9, movement: 1.9, rotation: 1.9, turret: 1.9, afterShot: 1.66, speedForwardKmh: 15, speedBackwardKmh: 5},
      fight: {mult: 0.8, aimingTime: 0.75, reload: 0.8}},
    'usa:A183_XM69_Hacker': {mech: 'concentrationMode', name: 'XM69 Hacker', glyph: '◎', kind: 'ability', duration: 10, cooldown: 40, deploy: 40,
      mods: {movement: 0, rotation: 0, turret: 0, aimingTime: 0.3, mult: 0.94, hullSpeed: 1.1}},
    'sweden:S36_Strv_107_12': {mech: 'pillboxSiegeMode', name: 'Strv 107-12', glyph: '▣', kind: 'siege',
      pill: {fromDrive: 5, fromSiege: 3, toSiege: 3, toDrive: 4, mods: {mult: 0.85, reload: 0.925, speed: 0, hullSpeed: 0.4}},
      siege: {kind: 'hydraulic', switchOnTime: 2, switchOffTime: 1, switchCancelEnabled: false, stopEngineOnSwitch: true, device: 'engine'}},
    'germany:G188_LeKpz_Borkenkafer': {mech: 'targetDesignator', name: 'leKpz Borkenkäfer', glyph: '⊕', kind: 'designator', deploy: 60, cooldown: 25, markTime: 10},
    'japan:J53_Ho_Ri_Shugo': {mech: 'auxiliaryRocketLauncher', name: 'Ho-Ri Shugo', glyph: '✦', kind: 'weapon', gun: XI_HORI_GUN, what: 'the auxiliary rocket launcher'},
    'germany:G187_Taschenratte': {mech: 'supportWeapon', name: 'Taschenratte', glyph: '✦', kind: 'weapon', gun: XI_TASCHEN_GUN, what: 'the support mortar'},
    'usa:A179_Black_Rock': {mech: 'chargeableBurst', name: 'Black Rock', glyph: '»', kind: 'burst', mods: XI_GYRO},
    'germany:G185_Leopard_120_Verbessert': {mech: 'accuracyStacks', name: 'Leopard 120 Verbessert', glyph: '≡', kind: 'stacks', levelMax: 4, bonus: 0.04, gainTime: 5, gainMaxKmh: 20},
    'usa:A182_T803': {mech: 'battleFury', name: 'T803', glyph: '⇈', kind: 'fury', levelMax: 5, duration: 9.5, bonus: 0.02, perHit: 1, perKill: 2},
    'italy:It43_CAV_mod_71': {mech: 'autoreloaderSurge', name: 'CAV mod. 71', glyph: '↯', kind: 'surge', maxCharges: 3, startCharges: 1, chargeRegular: 50, chargeFull: 18, reloadTime: 8.5},
    'france:F135_AS_XX_40_t': {mech: 'stationaryReload', name: 'AS-XX 40 t', glyph: '⧖', kind: 'skip',
      why: 'stationary reload\n• Delays: preparing 4.5 s, finishing 3 s (2.5 and 1.5 s in the garage with the full skill tree)\n• Not emulated: the game files lack the rule the server runs them by - when the vehicle counts as standing, what the gun lock holds'},
    'france:F136_AMX_67_Imbattable': {mech: 'extraShotClip', name: 'AMX 67 Imbattable', glyph: '⊞', kind: 'skip',
      why: 'extra shot\n• Extra-shot reload: 4.5 s (2.5 with the full skill tree)\n• Not emulated: the game files do not say what the extra round does to the reload'},
    'uk:GB152_AT_FV230_Breaker': {mech: 'powerMode', name: 'AT-FV230 Breaker', glyph: '⇶', kind: 'skip',
      why: 'Direct Drive\n• Builds up: after 18 s of driving forward faster than 7 km/h, in 3 s, to speed ×1.35, hull traverse ×0.7, engine power ×1.36 and dispersion ×2.0\n• Not emulated: the game does not say which term of the circle the ×2.0 doubles - blocked until a battle on the Breaker shows it in the server’s own factors of the shot'}
  };
  var XI_SECONDARY_CLEAR = {afterShotInBurstFactor: undefined, burst: undefined, autoreload: undefined, autoShoot: undefined,
    dualAccuracy: undefined, dualGun: undefined, twinGun: undefined, temperatureGun: undefined, overheatGun: undefined,
    heatingZonesGun: undefined, gunMechanics: undefined, clip: [1, 0],
    // The main gun's elevation speed and barrels are not the second gun's (26.09): a block that has its own brings
    // them (exporter.secondary_aim), an older one moves its pitch at once and leaves from the joint.
    gunPitchSpeed: undefined, shotOffsets: undefined};
  var xiMech = null, xiTimer = 0, xiAimView = null, xiShellBack = '', xiPaintKey = '', xiTitleKey = '', xiSpecHit = null, xiSpecVal = null, xiSpecTtx = null, xiSpecList = null;
  // The words of the button's aria-label, by kind (the three the emulation does not run carry their own).
  var XI_LABEL = {stance: 'Stance', ability: 'Gyro-stabiliser', designator: 'Target designator', weapon: 'Second gun',
    burst: 'Burst mode', stacks: 'Accuracy stacks', fury: 'Battle fury', surge: 'Autoloader surge', rocket: 'Rocket booster', shells: 'Shell mode'};
  // THE SECOND MODES (23.09, outputs/second-modes-2026-09-23.md 5.2): the same button, kind 'siege', for every vehicle
  // whose aim block names its mode switch (aim.siegeMode: the record since the build after 0.7.31, an older record at
  // publish, else the shooter's pair in his characteristics file). A glyph per kind of mode, lit in the second mode, the
  // words in the tooltip: the client's own names of the modes (menu.mo "Siege / Travel", "Rapid / Cruise", the turbine's
  // "engine modes"). The automatic siege is an indicator: the server switches it by the speed. The charged salvo of the
  // dual guns and the shell switchers get no button (section 5.5).
  var SIEGE_KINDS = {
    hydraulic: {glyph: '⤓', label: 'Siege mode', on: 'siege', off: 'travel', switchOn: 'into siege', switchOff: 'into travel'},
    turboshaft: {glyph: '≫', label: 'Engine mode', on: 'the turbine', off: 'the normal engine mode', switchOn: 'to the turbine', switchOff: 'to the normal mode'},
    wheeled: {glyph: '↠', label: 'Speed mode', on: 'Rapid', off: 'Cruise', switchOn: 'to Rapid', switchOff: 'to Cruise'},
    twinGun: {glyph: '∥', label: 'Salvo mode', on: 'the salvo', off: 'single rounds', switchOn: 'to the salvo', switchOff: 'to single rounds'},
    auto: {glyph: '∠', label: 'Hull tilt', on: 'the hull tilting (siege)', off: 'level (travel)'}};
  // The client's defaults of _readSiegeModeParams (vehicles.pyc 11215) for a field the block does not carry.
  function siegeNum(v, fallback) { var n = Number(v); return v !== null && v !== undefined && isFinite(n) && n >= 0 ? n : fallback; }
  // The mode switch of the shooter: the record's block, else his pair's in the characteristics file, else `base`.
  function siegeModeOf(hit, base) {
    var at = emuAttacker(hit), sm = at.aim && at.aim.siegeMode;
    if (sm && SIEGE_KINDS[sm.kind]) return {sm: sm, a: at.aim, from: 'record'};
    if (ttxData && TTX && hit === activeHit) {
      var i = ttxEmuIndex(), pa = i >= 0 ? ttxData.configs[i].aim : null;
      if (pa && pa.siegeMode && SIEGE_KINDS[pa.siegeMode.kind]) return {sm: pa.siegeMode, a: pa, from: 'ttx'};
    }
    return base && base.siege ? {sm: base.siege, a: at.aim || {}, from: 'default'} : null;
  }
  function siegeSpecOf(hit, base) {
    var got = siegeModeOf(hit, base);
    if (!got) return null;
    var sm = got.sm, k = SIEGE_KINDS[sm.kind], at = hit.attacker, name = base ? base.name : String(at.name || at.type || 'This vehicle');
    var second = sm.kind === 'auto' ? null : modeAimOf(hit, true), hull = got.a.hullAiming && got.a.hullAiming.pitch;
    // No second block anywhere (a record before the build after 0.7.28 published by an older build, no characteristics
    // file): the button is dimmed with the reason - the switch alone would move nothing. The Strv 107-12 keeps its
    // pillbox on the recorded block, as it did before.
    if (!second && sm.kind !== 'auto' && !base) {
      return {mech: 'siegeMode', name: name, glyph: k.glyph, kind: 'skip', label: k.label,
        why: k.label + '\n• Not emulated: the second mode’s numbers come with the vehicle’s characteristics file, which the game writes in the garage - this vehicle has none yet'};
    }
    return {mech: base ? base.mech : 'siegeMode', kind: 'siege', mode: sm.kind, name: name, glyph: base ? base.glyph : k.glyph, label: k.label,
      on: siegeNum(sm.switchOnTime, 2), off: siegeNum(sm.switchOffTime, 2), cancel: sm.switchCancelEnabled === true,
      stop: sm.stopEngineOnSwitch !== false, device: sm.device || 'engine',
      autoOn: siegeNum(sm.autoOn, 0.1 * KMH_TO_MS), autoOff: siegeNum(sm.autoOff, 1.0 * KMH_TO_MS),
      tilt: hull ? {min: Number(hull.min) || 0, max: Number(hull.max) || 0, speed: Number(hull.speed) || 0} : null,
      pill: base ? base.pill : null, rapid: sm.kind === 'wheeled' ? rapidTurnOf(hit) : null, second: second, from: got.from};
  }
  // RAPID TURNS SLOWER (23.09, the user's word): the client narrows the wheels' steering lock in Rapid (EBR 33° -> 15°)
  // and has no hull traverse of its own for the mode. At a given speed a wheeled hull turns as the tangent of its lock
  // (the bicycle model), so in Rapid the hull traverse is x tan(Rapid) / tan(Cruise), 0.413 on the EBR - our estimate,
  // closer to the game than the full traverse. The two locks are the characteristics file's (Cruise on the chassis,
  // Rapid in modeValues); without the file the traverse stays the block's.
  function rapidTurnOf(hit) {
    var ch = ttxData && hit === activeHit && ttxData.modules ? ttxData.modules.chassis : null, mv = ttxData && ttxData.vehicle ? ttxData.vehicle.modeValues : null;
    var cruise = ch ? Number(ch.maxSteeringLockAngle) : NaN, rapid = mv ? Number(mv.maxSteeringLockAngle) : NaN;
    if (!(cruise > 0 && cruise < 90 && rapid > 0 && rapid < cruise)) return null;
    return {hullSpeed: Math.tan(rapid * Math.PI / 180) / Math.tan(cruise * Math.PI / 180), cruise: cruise, rapid: rapid};
  }
  // THE ROCKET BOOSTER (23.09, part 2; rocketAcceleration, sixteen vehicles - docs/KNOWLEDGE.md section 4): an ability
  // like the XM69's gyro. Its numbers are the shooter's characteristics file's (vehicle.rocketAcceleration): the mod
  // writes them from type.rocketAccelerationParams. No record carries them, so without the file there is no button.
  function rocketSpecOf(hit) {
    var at = hit.attacker, r = ttxData && hit === activeHit && ttxData.vehicle ? ttxData.vehicle.rocketAcceleration : null;
    if (!r || !(Number(r.duration) > 0)) return null;
    var mods = {};
    (Array.isArray(r.modifiers) ? r.modifiers : []).forEach(function (m) {
      var v = Number(m && m.value), n = modName(m);
      if (!(m && m.op === 'mul' && v >= 0 && isFinite(v))) return;
      if (n === 'dynAttrs/vehicle/maxSpeed/forward') mods.forwardSpeed = v;
      else if (n === 'dynAttrs/vehicle/maxSpeed/backward') mods.backwardSpeed = v;
      else if (n === 'dynAttrs/vehicle/rotationSpeed') mods.hullSpeed = v;
      else if (n === 'dynAttrs/engine/power') mods.power = v;
    });
    return {mech: 'rocketAcceleration', kind: 'rocket', name: String(at.name || at.type || 'This vehicle'), glyph: '⇮',
      duration: Number(r.duration), cooldown: siegeNum(r.reloadTime, 0), deploy: siegeNum(r.deployTime, 0),
      uses: Number(r.reuseCount) > 0 ? Math.floor(Number(r.reuseCount)) : Infinity, mods: mods};
  }
  // THE SHELL SWITCHERS (27.09): the five German shellParamsSwitcher guns and the Gorilla's lowChargeShot change only the
  // shells in their second mode (KNOWLEDGE section 4: normalisation, ricochet, the HEAT jet, alpha; the Gorilla's low
  // charge its penetration and speed too). The record carries the second set (attacker.modeShells), and the shell list
  // holds both, each tagged with its mode (shot-context.js P2): the state IS the shell on screen, its vehicleMode, so a
  // press picks the same shell of the other mode - through the list, the one owner of the shell. A record without the
  // second set gets no button: there is nothing to switch to. The switch times are the gun device's (1 s; 0 s for the
  // Gorilla), under ⌖ with ◔ only.
  var XI_SHELL_MECH = {shellParamsSwitcher: {glyph: '⦣', name: 'shell states'}, lowChargeShot: {glyph: '◒', name: 'low charge'}};
  function shellSpecOf(hit) {
    var at = emuAttacker(hit), a = at && at.aim, list = a && Array.isArray(a.gunMechanics) ? a.gunMechanics : [];
    var mech = list.indexOf('lowChargeShot') >= 0 ? 'lowChargeShot' : list.indexOf('shellParamsSwitcher') >= 0 ? 'shellParamsSwitcher' : '';
    var sm = a && a.siegeMode;
    if (!mech && sm && sm.kind === 'gun') mech = 'shellParamsSwitcher';
    if (!mech || !candidates.some(function (c) { return c.vehicleMode === 1; }) || !candidates.some(function (c) { return c.vehicleMode === 0; })) return null;
    var fast = mech === 'lowChargeShot' ? 0 : 1;
    return {mech: mech, kind: 'shells', name: String((hit.attacker || {}).name || at.type || 'This vehicle'), glyph: XI_SHELL_MECH[mech].glyph,
      label: 'Shell mode', what: XI_SHELL_MECH[mech].name, on: siegeNum(sm && sm.switchOnTime, fast), off: siegeNum(sm && sm.switchOffTime, fast)};
  }
  // The mechanic of the shooter on screen, or null. A gun whose record names chargeableBurst is the Black Rock's.
  function xiSpecOf(hit) {
    var at = hit && hit.attacker;
    if (!at) return null;
    var s = XI_MECHANICS[String(at.type || '')];
    if (s && s.kind !== 'siege') return s;
    var sg = siegeSpecOf(hit, s);
    if (sg) return sg;
    var ea = emuAttacker(hit).aim, list = ea && Array.isArray(ea.gunMechanics) ? ea.gunMechanics : [];
    if (list.indexOf('chargeableBurst') >= 0) return XI_MECHANICS['usa:A179_Black_Rock'];
    return shellSpecOf(hit) || rocketSpecOf(hit);
  }
  // The mechanics the button runs in plain view too: every one whose switch changes the circle, the aiming, the speed,
  // the gun or the shells on screen. The others need the battle - hits, HP, the reload - and live under ⌖ alone.
  var XI_PLAIN = {siege: true, stance: true, ability: true, rocket: true, weapon: true, burst: true, shells: true};
  function xiPlainOk(spec) { return !!(spec && XI_PLAIN[spec.kind] && !(spec.kind === 'siege' && spec.mode === 'auto')); }
  // A switch takes the game's seconds and holds the gun only under ⌖ with real reload ◔ (user, 27.09): plain view and
  // "every press fires" switch at once.
  function xiTimed() { return funOn() && realReload(); }
  // Plain view is timeless: an ability is on or off, nothing counts down, nothing is spent; the stance is the stance alone
  // (its energy and fight ability are the battle's). Run on a state made or kept in plain view.
  function xiPlain(m, now) {
    var s = m.spec;
    if (s.kind === 'ability' || s.kind === 'rocket') {
      if (m.state === 'active') m.until = Infinity;
      else { m.state = 'ready'; m.until = 0; }
    } else if (s.kind === 'stance') { m.fightUntil = 0; m.energyAt = now; }
  }
  // The recorded state the emulation starts from and the server time it belongs to (the tracer's, else the hit's), so
  // a timer the record gives - endTime - runs on for exactly what it had left.
  function xiRecorded(hit) {
    var ctx = shotContext && activeHit === hit ? shotContext : null, st = ctx && ctx.gunState;
    var tr = ctx && ctx.gunStateFrom === 'shot' ? ctx.tracer : null;
    var ref = tr && Number.isFinite(Number(tr.gameTime)) ? Number(tr.gameTime) : Number(hit && hit.gameTime);
    var siege = ctx && ctx.tracer && Number.isFinite(ctx.tracer.siegeState) ? ctx.tracer.siegeState : hit && hit.attacker ? hit.attacker.siegeStateAtImpact : null;
    return {state: st && typeof st === 'object' ? st : {}, ref: Number.isFinite(ref) ? ref : NaN, siege: Number.isFinite(siege) ? siege : null,
            slot: hit ? Number(hit.gunInstallationIndex) : NaN};
  }
  function xiLeft(rec, end) { var e = Number(end); return Number.isFinite(e) && Number.isFinite(rec.ref) && e > rec.ref ? e - rec.ref : 0; }
  function xiNum(v, fallback) { var n = Number(v); return Number.isFinite(n) && n > 0 ? n : fallback; }
  // A fresh state for this hit: the recorded one where the record has it, the mechanic's default otherwise.
  function xiInit(spec, hit, now) {
    var rec = xiRecorded(hit), st = rec.state, m = {spec: spec, hit: hit, record: false}, g, code, left;
    switch (spec.kind) {
      case 'stance':
        // STANCE_DANCE_STATE bits (constants of client 2.4.0.1): 1 turbo, 2 switching, 4 the fight ability, 8 the turbo one.
        g = st.stanceDance && st.stanceDance.abilityState;
        code = g ? Number(g.state) || 0 : 0;
        m.stance = code & 1 ? 1 : 0; m.to = null; m.until = 0;
        m.energy = g && Number(g.energyFight) >= 0 ? Math.min(spec.energyMax, Number(g.energyFight)) : 0; m.energyAt = now;
        // The ability's own TIME_INTERVAL is not recorded: an ability on at the shot runs its full time from here.
        m.fightUntil = code & 4 ? now + spec.fightTime : 0;
        m.record = !!g;
        break;
      case 'ability':
        // CONCENTRATION_MODE_STATE: 0 idle, 1 deploying, 2 ready, 3 active, 4 cooldown, 5 disabled.
        g = st.concentrationMode && st.concentrationMode.status;
        code = g ? Number(g.state) : NaN; left = g ? xiLeft(rec, g.endTime) : 0;
        m.state = code === 3 && left > 0 ? 'active' : code === 4 && left > 0 ? 'cooldown' : code === 1 && left > 0 ? 'deploy' : 'ready';
        m.until = m.state === 'ready' ? 0 : now + left;
        m.record = !!g;
        break;
      case 'siege':
        // VEHICLE_SIEGE_STATE: 0 DISABLED, 1 SWITCHING_ON, 2 ENABLED, 3 SWITCHING_OFF, 4 PILLBOX_ENABLED (the Strv
        // 107-12's publicStatus carries the same numbers); st 0 travel, 1 the second mode, 2 the pillbox.
        g = spec.pill ? st.pillboxSiegeMode && st.pillboxSiegeMode.publicStatus : null;
        // No siege state recorded: the mode of the recorded block itself (vehicleMode), which the ring shows then.
        m.st = (g && Number(g.state) === 4) || (spec.pill && rec.siege === 4) ? 2 : rec.siege !== null ? (rec.siege >= 2 ? 1 : 0)
          : emuAttacker(hit).vehicleMode === 1 ? 1 : 0;
        m.to = null; m.until = 0; m.refused = 0;
        // The automatic siege: on at a standstill, the recorded state where there is one.
        m.on = spec.mode === 'auto' ? (rec.siege !== null ? rec.siege >= 2 : true) : false;
        m.record = !!g || rec.siege !== null;
        break;
      case 'rocket':
        // ROCKET_ACCELERATION_STATE: 0 NOT_RUNNING, 1 DEPLOYING, 2 PREPARING, 3 READY, 4 ACTIVE, 5 DISABLED, 6 EMPTY.
        g = st.rocketAcceleration && st.rocketAcceleration.stateStatus;
        code = g ? Number(g.status) : NaN; left = g ? xiLeft(rec, g.endTime) : 0;
        m.uses = g && Number(g.reuseCount) >= 0 && Number.isFinite(Number(g.reuseCount)) ? Math.floor(Number(g.reuseCount)) : spec.uses;
        m.state = code === 4 && left > 0 ? 'active' : code === 2 && left > 0 ? 'cooldown' : code === 1 && left > 0 ? 'deploy'
          : code === 6 || !(m.uses > 0) ? 'empty' : 'ready';
        m.until = m.state === 'active' || m.state === 'cooldown' || m.state === 'deploy' ? now + left : 0;
        m.record = !!g;
        break;
      case 'designator':
        // TARGET_DESIGNATOR_STATE: 0 ready, 1 active (the next shot marks), 2 cooldown, 3 pre-battle.
        g = st.targetDesignator && st.targetDesignator.abilityState;
        code = g ? Number(g.state) : NaN; left = g ? xiLeft(rec, g.endTime) : 0;
        m.state = code === 1 ? 'armed' : code === 2 && left > 0 ? 'cooldown' : code === 3 && left > 0 ? 'deploy' : 'ready';
        m.until = m.state === 'cooldown' || m.state === 'deploy' ? now + left : 0;
        m.record = !!g;
        break;
      case 'weapon':
        // The hit's own gun slot names the gun that fired it; the recorded secondaryGun index is the same reading.
        g = st.secondaryGun;
        m.weapon = rec.slot === 1 || (g && Number(g.gunInstallationIndex) === 1) ? 1 : 0;
        m.stash = [null, null];
        m.record = Number.isFinite(rec.slot) || !!g;
        break;
      case 'burst':
        g = st.chargeableBurst;
        m.burst = !!(g && g.isBurstActive === true);
        m.record = !!(g && typeof g.isBurstActive === 'boolean');
        break;
      case 'stacks':
        // The recorded ability state carries the battle's own numbers (the tree's included): taken where it has them.
        g = st.accuracyStacks && st.accuracyStacks.abilityState;
        m.max = Math.round(xiNum(g && g.maxLevel, spec.levelMax));
        m.bonus = xiNum(g && g.aimLevelBonus, spec.bonus);
        m.gainTime = xiNum(g && g.gainTime, spec.gainTime);
        m.gainKmh = xiNum(g && g.gainMaxSpdKmh, spec.gainMaxKmh);
        m.level = g && Number(g.curLevel) >= 0 ? Math.min(m.max, Math.floor(Number(g.curLevel))) : 0;
        m.since = now; m.slow = true;
        m.record = !!g;
        break;
      case 'fury':
        g = st.battleFury && st.battleFury.abilityState;
        m.max = Math.round(xiNum(g && g.maxLevel, spec.levelMax));
        m.level = g && Number(g.currentLevel) >= 0 ? Math.min(m.max, Math.floor(Number(g.currentLevel))) : 0;
        m.at = now;
        m.record = !!g;
        break;
      case 'surge':
        g = st.autoreloaderSurge && st.autoreloaderSurge.abilityState;
        m.charges = g && Number(g.charges) >= 0 ? Math.min(spec.maxCharges, Math.floor(Number(g.charges))) : spec.startCharges;
        m.chargeAt = now; m.boostUntil = 0;
        m.record = !!g;
        break;
      case 'shells':   // the state is the shell on screen (xiShellMode); only a switch running is kept here
        m.to = null; m.until = 0;
        m.record = true;
        break;
    }
    if (!funOn()) xiPlain(m, now);
    return m;
  }
  // The state brought up to `now`: every switch, ability, cooldown and level whose time has come. A function of the
  // time and of the frame's own speed (the Leopard's stacks), so nothing has to run between two events.
  function xiAdvance(m, now) {
    var s = m.spec, n, guard;
    if (!funOn()) {   // plain view: a switch is done the instant it is asked for, and nothing else runs (xiPlain)
      if ((s.kind === 'siege' || s.kind === 'stance') && m.to !== null) { if (s.kind === 'siege') m.st = m.to; else m.stance = m.to; m.to = null; m.until = 0; }
      if (s.kind === 'stance') m.energyAt = now;
      return;
    }
    switch (s.kind) {
      case 'stance':
        // The fight energy builds in the fight stance, not while switching and not while the ability runs (reading).
        for (guard = 0; guard < 16; guard++) {
          var t = m.energyAt, accrue = m.stance === 0 && m.to === null && !(m.fightUntil > t);
          var tSwitch = m.to !== null ? m.until : Infinity, tEnd = m.fightUntil > t ? m.fightUntil : Infinity;
          var tFull = accrue ? t + Math.max(0, s.energyMax - m.energy) / s.energyPerSec : Infinity;
          var next = Math.min(tSwitch, tEnd, tFull);
          if (!(next <= now)) break;
          if (accrue) m.energy = Math.min(s.energyMax, m.energy + (next - t) * s.energyPerSec);
          m.energyAt = next;
          if (next === tSwitch) { m.stance = m.to; m.to = null; }
          else if (next === tEnd) m.fightUntil = 0;
          else { m.fightUntil = next + s.fightTime; m.energy = 0; }
        }
        if (m.stance === 0 && m.to === null && !(m.fightUntil > m.energyAt)) m.energy = Math.min(s.energyMax, m.energy + Math.max(0, now - m.energyAt) * s.energyPerSec);
        m.energyAt = Math.max(m.energyAt, now);
        break;
      case 'ability':
        for (guard = 0; guard < 4 && m.until > 0 && now >= m.until; guard++) {
          if (m.state === 'active') { m.state = 'cooldown'; m.until += s.cooldown; }
          else { m.state = 'ready'; m.until = 0; }
        }
        break;
      case 'siege':
        // The mode changes on the EDGE of the switch (VEHICLE_SIEGE_STATE.getMode): the old one holds until it ends.
        if (m.to !== null && now >= m.until) { m.st = m.to; m.to = null; }
        break;
      case 'rocket':
        for (guard = 0; guard < 4 && m.until > 0 && now >= m.until; guard++) {
          if (m.state === 'active') { if (m.uses > 0) { m.state = 'cooldown'; m.until += s.cooldown; } else { m.state = 'empty'; m.until = 0; } }
          else { m.state = m.uses > 0 ? 'ready' : 'empty'; m.until = 0; }
        }
        break;
      case 'designator':
        if ((m.state === 'cooldown' || m.state === 'deploy') && now >= m.until) { m.state = 'ready'; m.until = 0; }
        break;
      case 'stacks':
        if (m.slow && m.level < m.max) {
          n = Math.floor((now - m.since) / m.gainTime);
          if (n > 0) { m.level = Math.min(m.max, m.level + n); m.since += n * m.gainTime; }
        }
        if (!m.slow || m.level >= m.max) m.since = now;
        break;
      case 'fury':
        if (m.level > 0) {
          n = Math.floor((now - m.at) / s.duration);
          if (n > 0) { m.level = Math.max(0, m.level - n); m.at += n * s.duration; }
        } else m.at = now;
        break;
      case 'surge':
        // One charge every chargeTimeSRegular, or chargeTimeSFullClip with the magazine full - the fullness of now.
        for (guard = 0; guard < 8 && m.charges < s.maxCharges; guard++) {
          var step = aimClipSize > 1 && aimClip >= aimClipSize && !aimRefill ? s.chargeFull : s.chargeRegular;
          if (now - m.chargeAt < step) break;
          m.charges++; m.chargeAt += step;
        }
        if (m.charges >= s.maxCharges) m.chargeAt = now;
        break;
    }
  }
  // The mechanic's state now, or null: for every other vehicle, and in plain view for a mechanic of the battle alone
  // (xiPlainOk). A new hit starts from its own record.
  function xiNow() {
    // The spec depends on the shooter's characteristics file too (the second block, the rocket), which may arrive later,
    // and on the shell list (a switcher's two sets).
    if (xiSpecHit !== activeHit || xiSpecTtx !== ttxData || xiSpecList !== candidates) { xiSpecHit = activeHit; xiSpecTtx = ttxData; xiSpecList = candidates; xiSpecVal = xiSpecOf(activeHit); }
    var spec = xiSpecVal;
    if (!spec) { xiMech = null; return null; }
    if (!funOn() && !xiPlainOk(spec)) return null;
    var now = aimSeconds();
    if (!xiMech || xiMech.hit !== activeHit || xiMech.spec !== spec) {
      xiMech = spec.kind === 'skip' ? {spec: spec, hit: activeHit, record: false} : xiInit(spec, activeHit, now);
      // The circle, the reload and the panel take the new state at the next frame; the timer the next change.
      startAimLoop(); xiWake();
      return xiMech;
    }
    if (spec.kind !== 'skip') xiAdvance(xiMech, now);
    return xiMech;
  }
  // The factor sets in force, or null: they go on the circle's and the reload's own mods (xiApply).
  function xiFactors(m, now) {
    var s = m.spec, out = [];
    switch (s.kind) {
      case 'stance':
        if (m.stance === 1) out.push(s.turbo);
        if (m.fightUntil > now) out.push(s.fight);
        break;
      case 'ability': case 'rocket': if (m.state === 'active') out.push(s.mods); break;
      case 'siege':
        if (m.st === 2 && s.pill) out.push(s.pill.mods);
        if (m.st === 1 && s.rapid) out.push({hullSpeed: s.rapid.hullSpeed});
        break;
      case 'burst': if (m.burst) out.push(s.mods); break;
      case 'stacks': if (m.level > 0) out.push({mult: Math.max(0, 1 - m.bonus * m.level)}); break;
      case 'fury': if (m.level > 0) out.push({reload: Math.max(0, 1 - s.bonus * m.level)}); break;
    }
    return out.length ? out : null;
  }
  // The mechanic's factors multiplied into a copy of the shooter's mods (aimModifiers hands out a copy): the circle's
  // own keys, the after-shot term and the speed cap (ballistics.js aimMods), and the turbo's km/h on the speed terms.
  function xiApply(mods) {
    var m = mods ? xiNow() : null, sets = m && m.spec.kind !== 'skip' ? xiFactors(m, aimSeconds()) : null;
    if (!sets) return mods;
    sets.forEach(function (set) {
      Object.keys(set).forEach(function (k) {
        var v = set[k];
        if (k === 'speedForwardKmh') mods.speedForwardAdd = (Number(mods.speedForwardAdd) || 0) + v * KMH_TO_MS;
        else if (k === 'speedBackwardKmh') mods.speedBackwardAdd = (Number(mods.speedBackwardAdd) || 0) + v * KMH_TO_MS;
        else mods[k] = (mods[k] === undefined || mods[k] === null ? 1 : Number(mods[k])) * v;
      });
    });
    return mods;
  }
  // The factor sets in force for the characteristics panel (BACKLOG 163): the same sets the circle and the reload take,
  // multiplied by xiApply into one set of the emulator's keys - handed to BullbaTtx.values() as `state` - with a signature
  // the panel's memo and repaint read; null with the button off, for the collision model (no button) and in plain view
  // for a mechanic of the battle alone (xiNow).
  function xiPanelState() {
    if (ttxSide === TTX_TARGET) return null;
    var mods = xiApply({}), keys = Object.keys(mods).sort();
    if (!keys.length) return null;
    return {mods: mods, kind: xiMech ? xiMech.spec.kind : '', sig: keys.map(function (k) { return k + '=' + mods[k]; }).join(',')};
  }
  // The mode the emulated vehicle is in: 1 in the second mode and in the Strv 107-12's pillbox, 0 in travel - the
  // switch starts from the recorded state, so until the first press this is the recorded mode. aimOfHit then takes the
  // other descriptor's block (modeAimOf). undefined - the recorded mode decides, as without ✸ - for every other vehicle
  // and for the automatic siege, whose second block differs only in the hull's tilt.
  function xiSiegeMode(m) { return m && m.spec.kind === 'siege' && m.spec.mode !== 'auto' ? (m.st >= 1 ? 1 : 0) : undefined; }
  // The block of the mode the button holds: under ⌖, or once the button was pressed, the second block may come from the
  // shooter's characteristics file (modeAimOf); an untouched recorded hit in plain view keeps the record's own.
  function xiAimOfHit(hit, m) { return aimOfHit(hit, xiSiegeMode(m), !!(m && m.pressed)); }
  // A switch of the mode is running (and takes time): the gun does not fire (PlayerAvatar.shoot), and with
  // stopEngineOnSwitch the vehicle stops.
  function xiSwitching() { var m = xiMech && funOn() ? xiNow() : null; return !!(m && (m.spec.kind === 'siege' || m.spec.kind === 'shells') && m.to !== null); }
  // The secondary gun in force (Ho-Ri Shugo, Taschenratte): its own block laid over the vehicle's - the exported
  // aim.secondary, else the gun's own XML figures - with the main gun's own mechanics taken away. The vehicle's
  // factors, the chassis and the crew stay the vehicle's. One view per block, so the aim cache keeps working.
  function xiAim(a, m) {
    if (!a || !m || m.spec.kind !== 'weapon' || m.weapon !== 1) return a;
    var sec = a.secondary && a.secondary.dispersion > 0 ? a.secondary : m.spec.gun;
    if (!xiAimView || xiAimView.base !== a || xiAimView.sec !== sec) {
      xiAimView = {base: a, sec: sec, view: Object.assign({}, a, XI_SECONDARY_CLEAR, sec,
        {gunTags: Array.isArray(sec.gunTags) ? sec.gunTags : [], secondaryFrom: sec === m.spec.gun ? 'xml' : 'record'})};
    }
    return xiAimView.view;
  }
  function xiBurstOn() { var m = xiNow(); return !!(m && m.spec.kind === 'burst' && m.burst); }
  // THE MARK ON THE TARGET (BACKLOG 38): a Borkenkäfer's mark makes every shell deal the vehicle ×1.1 (stock
  // damageIncomeFactor; ×1.15 with the marker's full tree, which only the window of the shell choice allows for). The
  // target on screen carries it when the record says so at this hit (ArmorShotContext.markOf: what it had left then),
  // or when an emulated Borkenkäfer shot marked it. It belongs to the TARGET, like its health: another shooter on the
  // same vehicle keeps it, a new vehicle or a new recorded hit starts from its own record, and ↺ clears it.
  var XI_MARK = 1.1, xiMarkState = null;
  function xiMarkNow() {
    if (!funOn()) return null;
    var now = aimSeconds(), key = targetKey(activeHit), own = activeHit && !activeHit.synthetic ? activeHit.id : null;
    if (!xiMarkState || xiMarkState.target !== key || (own !== null && xiMarkState.hitId !== own)) {
      var rec = own !== null && ArmorShotContext.markOf ? ArmorShotContext.markOf(activeHit) : null;
      xiMarkState = {target: key, hitId: own, until: rec ? now + rec.left : 0, from: rec ? 'record' : ''};
    }
    return xiMarkState.until > now ? {factor: XI_MARK, left: xiMarkState.until - now, from: xiMarkState.from} : null;
  }
  function xiMarkSet(until) { xiMarkNow(); xiMarkState.until = until; xiMarkState.from = 'shot'; }
  // One emulated round has left the barrel (fireShot, after its damage was rolled). `landed`: what funShot made of it.
  function xiShot(now, landed) {
    var m = funOn() ? xiNow() : null;   // the battle's side of a round (energy, fury, stacks, a mark) is ⌖'s alone
    if (!m || m.spec.kind === 'skip') return;
    var s = m.spec, v = landed && landed.v, touched = !!(v && v.outcome && v.outcome !== FUN_UNKNOWN), dealt = !!(landed && landed.damage > 0);
    switch (s.kind) {
      case 'stacks':   // levelAfterShot 0: every round takes the stacks away
        m.level = 0; m.since = now;
        break;
      case 'designator':   // the armed round marks what it hit; the cooldown runs from the round
        if (m.state === 'armed') {
          m.state = 'cooldown'; m.until = now + s.cooldown;
          if (touched) { xiMarkSet(now + s.markTime); paintFun(); }   // the health bar's tooltip names the mark
        }
        break;
      case 'stance':   // +15 for a hit that deals damage (passiveFightEnergyBonusPerHit), in the fight stance
        if (dealt && m.stance === 0 && m.to === null && !(m.fightUntil > now)) {
          m.energy = Math.min(s.energyMax, m.energy + s.energyPerHit); m.energyAt = now;
          if (m.energy >= s.energyMax && !(m.fightUntil > now)) { m.fightUntil = now + s.fightTime; m.energy = 0; }
        }
        break;
      case 'fury':   // +1 a damaging hit, +2 more for the one that destroys the target
        if (dealt) { m.level = Math.min(m.max, m.level + s.perHit + (landed.kill ? s.perKill : 0)); m.at = now; }
        break;
    }
    xiWake();
  }
  // The frame's own speed, for the Leopard's stacks: they build only below gainMaxSpd.
  function xiMotion(speed) {
    var m = xiMech && funOn() ? xiNow() : null;
    // The automatic siege: on at or below autoOn, off above autoOff - a hysteresis, as the thresholds' names say (the
    // switching itself is the server's). The circle does not change; only the button and its tooltip follow.
    if (m && m.spec.kind === 'siege' && m.spec.mode === 'auto') {
      var v = Math.abs(Number(speed) || 0), on = m.on ? !(v > m.spec.autoOff) : v <= m.spec.autoOn;
      if (on !== m.on) { m.on = on; paintXi(); }
      return;
    }
    if (!m || m.spec.kind !== 'stacks') return;
    var slow = Math.abs(Number(speed) || 0) < m.gainKmh * KMH_TO_MS;
    if (slow === m.slow) return;
    m.slow = slow; m.since = aimSeconds();
    xiWake();
  }
  // The next moment the state changes by itself, or Infinity.
  function xiNext(m) {
    var s = m.spec;
    switch (s.kind) {
      case 'stance':
        var t = m.to !== null ? m.until : Infinity;
        if (m.fightUntil > m.energyAt) t = Math.min(t, m.fightUntil);
        else if (m.stance === 0 && m.to === null) t = Math.min(t, m.energyAt + Math.max(0, s.energyMax - m.energy) / s.energyPerSec);
        return t;
      case 'ability': case 'designator': case 'rocket': return m.until > 0 ? m.until : Infinity;
      case 'siege': case 'shells': return m.to !== null ? m.until : Infinity;
      case 'stacks': return m.slow && m.level < m.max ? m.since + m.gainTime : Infinity;
      case 'fury': return m.level > 0 ? m.at + s.duration : Infinity;
      case 'surge': return m.charges < s.maxCharges ? m.chargeAt + s.chargeFull : Infinity;
    }
    return Infinity;
  }
  // One timeout at the next change: it wakes the frame loop (the circle and the reload take the new factors) and
  // repaints the panel, then sets itself for the change after. Nothing runs while nothing is due.
  function xiWake() {
    if (xiTimer) window.clearTimeout(xiTimer);
    xiTimer = 0;
    var m = funOn() ? xiMech : null;   // plain view runs no timer: nothing there counts down
    if (!m || m.spec.kind === 'skip') return;
    var due = xiNext(m) - aimSeconds();
    if (!(due < Infinity)) return;
    xiTimer = window.setTimeout(function () { xiTimer = 0; xiNow(); xiShellEdge(); startAimLoop(); paintXi(); xiModePanel(); xiWake(); }, Math.max(0, due) * 1000 + 20);
  }
  // THE SHELL SWITCHERS' STATE is the shell on screen (shellSpecOf): 1 when it is the second mode's.
  function xiShellMode() {
    var v = $('shell-choice').value, c = v.indexOf('saved:') === 0 ? candidates[Number(v.slice(6))] : null;
    return c && c.vehicleMode === 1 ? 1 : 0;
  }
  // The same shell in mode `to` - the same name and type, else the type, else the mode's first - picked through the list.
  function xiShellSwap(to) {
    var v = $('shell-choice').value, cur = v.indexOf('saved:') === 0 ? candidates[Number(v.slice(6))] : null;
    if (cur && (cur.vehicleMode === 1 ? 1 : 0) === to) return;
    var mine = function (c) { return (c.vehicleMode === 1 ? 1 : 0) === to && c.vehicleMode !== undefined && !c.emuGun; };
    var k = cur ? candidates.findIndex(function (c) { return mine(c) && c.kind === cur.kind && c.name === cur.name; }) : -1;
    if (k < 0 && cur) k = candidates.findIndex(function (c) { return mine(c) && c.kind === cur.kind; });
    if (k < 0) k = candidates.findIndex(mine);
    if (k < 0) return;
    $('shell-choice').value = 'saved:' + k;
    selectShell();
  }
  // A switch of the shells' state that ran its seconds (⌖ with ◔): the shell of the new state goes on screen at its end.
  function xiShellEdge() {
    var m = xiMech;
    if (!m || m.spec.kind !== 'shells' || m.to === null || aimSeconds() < m.until) return;
    var to = m.to; m.to = null; m.until = 0;
    xiShellSwap(to);
  }
  // ⌖ or ◔ switched (user, 27.09: the mode the user put the vehicle in stays - inherit, never a reset he did not ask for):
  // a switch running ends now where the new rule is instant; plain view drops the timers (xiPlain), ⌖ starts an ability
  // left on in plain view for its full time. `fun`: ⌖ itself moved - the battle's own mechanics (marks, stacks, fury,
  // surge, the automatic siege) start over from the record, as they always did.
  function xiRetime(fun) {
    xiHoldCancel();
    if (xiTimer) window.clearTimeout(xiTimer);
    xiTimer = 0;
    xiPaintKey = ''; xiTitleKey = '';
    if (fun) xiMarkState = null;
    var m = xiMech;
    if (!m) return;
    if (fun && !xiPlainOk(m.spec)) { xiMech = null; return; }
    var s = m.spec, now = aimSeconds();
    if (!xiTimed() && m.to !== null && m.to !== undefined) {
      if (s.kind === 'siege') { m.st = m.to; m.to = null; m.until = 0; }
      else if (s.kind === 'stance') { m.stance = m.to; m.to = null; m.until = 0; }
      else if (s.kind === 'shells') { m.until = now; xiShellEdge(); }
    }
    if (!funOn()) xiPlain(m, now);
    else if (fun) {
      if ((s.kind === 'ability' || s.kind === 'rocket') && m.state === 'active' && !(m.until < Infinity)) m.until = now + s.duration;
      if (s.kind === 'rocket' && m.state === 'ready' && !(m.uses > 0)) m.state = 'empty';
      if (s.kind === 'stance') m.energyAt = now;
    }
  }
  // Nothing of it survives a new shooter or the emulation starting over (circleReset).
  function xiReset() {
    xiMech = null; xiAimView = null; xiMarkState = null; xiSpecHit = null; xiSpecVal = null; xiSpecTtx = null; xiShellBack = '';
    // The button's words go with the state (24.09): the next shooter or gun of the same kind and state has other numbers.
    xiPaintKey = ''; xiTitleKey = '';
    xiHoldCancel();
    if (xiTimer) window.clearTimeout(xiTimer);
    xiTimer = 0;
  }
  // THE PRESS. What it does is the mechanic's: a stance or a mode switched, an ability started, a gun chosen.
  function xiPress(e) {
    var m = xiNow();
    if (!m || m.spec.kind === 'skip') return;
    var s = m.spec, now = aimSeconds(), plain = !funOn();
    switch (s.kind) {
      case 'stance':
        // An instant switch (plain view, ◔ off) ends now: xiAdvance takes it at once.
        if (m.to === null) { m.to = 1 - m.stance; m.until = now + (xiTimed() ? s.switchTime : 0); m.energyAt = now; }
        break;
      case 'ability':
        if (plain) { m.state = m.state === 'active' ? 'ready' : 'active'; xiPlain(m, now); }   // on / off, no timer
        else if (m.state === 'ready') { m.state = 'active'; m.until = now + s.duration; }
        break;
      case 'rocket':
        if (plain) { m.state = m.state === 'active' ? 'ready' : 'active'; xiPlain(m, now); }
        else if (m.state === 'ready' && m.uses > 0) { m.state = 'active'; m.until = now + s.duration; m.uses--; }
        break;
      case 'shells':
        if (m.to !== null) break;
        var to = 1 - xiShellMode(), sec = to === 1 ? s.on : s.off;
        if (xiTimed() && sec > 0) { m.to = to; m.until = now + sec; }
        else xiShellSwap(to);
        break;
      case 'siege':
        // The Strv 107-12 tells a touch from a hold on the pointer itself (xiDown/xiUp); its click does nothing, but a
        // click without a pointer (the keyboard: detail 0) is a touch.
        if (s.pill && !(e && e.detail === 0)) return;
        xiSiegeTap(m, now);
        break;
      case 'designator':
        if (m.state === 'ready') m.state = 'armed';
        else if (m.state === 'armed') m.state = 'ready';
        break;
      case 'weapon': xiWeapon(m); break;
      case 'burst': m.burst = !m.burst; break;
      case 'surge': xiSurge(m, now); break;
    }
    xiPressed();
  }
  function xiPressed() {
    // The user's own mode from here on: in plain view the second block may now come from his characteristics file too.
    if (xiMech) xiMech.pressed = true;
    paintAimMechanics();
    paintGunLoad();
    startAimLoop();
    xiModePanel();
    xiWake();
  }
  // A second mode switched: the characteristics panel shows the button's mode (one state, both views), so it is painted
  // again - at the press and at the end of the switch, never per frame.
  function xiModePanel() { if (xiMech && xiMech.spec.kind === 'siege' && ttxData) ttxPaint(); }
  // A TOUCH of the mode key (the key X of the client; SiegeModeControl): the second mode on or off, in the switch
  // time of that direction; during a switch a touch cancels it only where the client allows it (switchCancelEnabled).
  // The turbine switches only standing (the client's help, detailsHelp/engineMode: "requires a full stop"): refused on
  // the move. The automatic siege takes no key at all. From the Strv 107-12's pillbox a touch goes to the siege mode.
  function xiSiegeTap(m, now) {
    var s = m.spec;
    if (s.mode === 'auto') return;
    if (m.to !== null) { if (s.cancel) { m.to = null; m.until = 0; } return; }
    if (s.mode === 'turboshaft' && funOn() && aimMove && Math.abs(Number(aimMove.speed) || 0) > 0.1 * KMH_TO_MS) { m.refused = now; return; }
    if (m.st === 2) xiSiegeGo(m, 1, s.pill.toSiege, now);
    else if (m.st === 1) xiSiegeGo(m, 0, s.off, now);
    else xiSiegeGo(m, 1, s.on, now);
  }
  // A HOLD of 1 s, the Strv 107-12 only (PillboxSiegeComponent HOLD_TIME): into the pillbox - 5 s from travel, 3 s from
  // siege - or out of it to travel, 4 s.
  function xiSiegeHold(m, now) {
    var p = m.spec.pill;
    if (!p || m.to !== null) return;
    if (m.st === 2) xiSiegeGo(m, 0, p.toDrive, now);
    else xiSiegeGo(m, 2, m.st === 1 ? p.fromSiege : p.fromDrive, now);
  }
  // An instant switch (the French wheeled vehicles, 0 s; plain view; ◔ off - xiTimed) is done at once; any other runs its
  // time. The press stays the game's gesture everywhere (the pillbox's touch and hold); the turbine waits for a stop under ⌖.
  function xiSiegeGo(m, to, seconds, now) {
    m.refused = 0;
    if (!(seconds > 0) || !xiTimed()) { m.st = to; m.to = null; m.until = 0; return; }
    m.to = to; m.until = now + seconds;
  }
  // THE TOUCH AND THE HOLD on the button, the client's own times (PillboxSiegeComponent TAP_TIME 0.25 s, HOLD_TIME 1.0 s):
  // released before 0.25 s - a touch; held 1 s - the hold goes off while still held; released in between - nothing, as
  // the client's __onHoldCanceled. Left button only (the game's browser passes no other).
  var XI_TAP = 0.25, XI_HOLD = 1.0, xiHold = null;
  function xiHoldCancel() { if (xiHold && xiHold.timer) window.clearTimeout(xiHold.timer); xiHold = null; }
  function xiDown(e) {
    var m = xiNow();
    if (!m || m.spec.kind !== 'siege' || !m.spec.pill || (e && e.button !== undefined && e.button !== 0)) return;
    xiHoldCancel();
    var hold = {at: aimSeconds(), fired: false, timer: 0};
    hold.timer = window.setTimeout(function () {
      hold.timer = 0;
      if (xiHold !== hold) return;
      hold.fired = true;
      var n = xiNow();
      if (n && n.spec.kind === 'siege' && n.spec.pill) { xiSiegeHold(n, aimSeconds()); xiPressed(); }
    }, XI_HOLD * 1000);
    xiHold = hold;
  }
  function xiUp() {
    var hold = xiHold;
    xiHoldCancel();
    if (!hold || hold.fired) return;
    var m = xiNow(), now = aimSeconds();
    if (!m || m.spec.kind !== 'siege' || !m.spec.pill || now - hold.at >= XI_TAP) return;
    xiSiegeTap(m, now);
    xiPressed();
  }
  // THE OTHER GUN (Ho-Ri Shugo, Taschenratte). Each gun keeps its own load: the one put away goes on loading in the
  // background (its timers are in absolute time), the one taken up comes back as it was left, or loaded when it was
  // never fired. The circle is the new gun's own, rebuilt as a new build is (aimConfigChanged), and the shell on
  // screen follows: the first of that gun's shells, and back to the one the main gun had.
  function xiWeapon(m) {
    m.stash[m.weapon] = {reload: aimReload, clip: aimClip, size: aimClipSize, refill: aimRefill};
    m.weapon = 1 - m.weapon;
    var back = m.stash[m.weapon];
    burstLeft = 0; aimClipDry = false; aimAutoRounds = 0;
    if (back) { aimReload = back.reload; aimClip = back.clip; aimClipSize = back.size; aimRefill = back.refill; }
    else { aimReload = null; aimLoadFull(); }
    aimSoundTell();   // the gun in hand is the one that sounds; the one put away loads on in silence
    var a = aimBlockData();
    if (a) { aimNow = ArmorBallistics.aimStep(null, aimLastState || aimState(), a, aimHeated(aimModifiers()), 0); aimNowBlock = a; }
    aimEstReset();
    xiWeaponShell(m.weapon);
  }
  function xiWeaponShell(weapon) {
    var choice = $('shell-choice'), cur = choice.value, i = cur.indexOf('saved:') === 0 ? Number(cur.slice(6)) : -1;
    var slotOf = function (c) { return c && Number(c.gunInstallation) === 1 ? 1 : 0; };
    if (i >= 0 && candidates[i] && slotOf(candidates[i]) === weapon) return;
    var want = -1, k;
    if (weapon === 0 && xiShellBack.indexOf('saved:') === 0) {
      k = Number(xiShellBack.slice(6));
      if (candidates[k] && slotOf(candidates[k]) === 0) want = k;
    }
    for (k = 0; want < 0 && k < candidates.length; k++) if (slotOf(candidates[k]) === weapon) want = k;
    if (want < 0) return;
    if (weapon === 1) xiShellBack = cur;
    choice.value = 'saved:' + want;
    selectShell();
  }
  // THE CAV mod. 71's SURGE. A press spends a charge on the round loading back: it loads in reloadTime 8.5 s (the tuple's
  // own 10-16 s otherwise), scaled like the rest of the tuple and keeping the share already done. OUR READING: one
  // charge is one round, spent by the press (the client gives the numbers, not how a charge is spent). Only with the
  // autoloader's own timers running (◔); with nothing loading the press is refused.
  function xiSurge(m, now) {
    if (!(m.charges >= 1) || !realReload()) return;
    refillSettle(now);
    if (!aimRefill) return;
    var a = aimBlockData(), rl = a ? ArmorBallistics.reloadSeconds(a, xiApply(aimModifiers())) : null;
    var k = rl && a.reloadTime > 0 ? rl.reload / a.reloadTime : 1, d = m.spec.reloadTime * k;
    var span = aimRefill.until - aimRefill.at, done = span > 0 ? Math.max(0, Math.min(1, (now - aimRefill.at) / span)) : 0;
    if (!(d < span)) return;
    aimRefill = {at: now - done * d, until: now + (1 - done) * d, times: aimRefill.times};
    if (aimReload && !aimReload.clip && aimClip <= 0) aimReload = {at: aimRefill.at, until: aimRefill.until, clip: false};
    if (m.charges >= m.spec.maxCharges) m.chargeAt = now;
    m.charges--; m.boostUntil = aimRefill.until;
    panelWake();
    aimSoundTell();   // the round loading back ends sooner
  }
  // THE BUTTON: graphics only, the page's lit switch - lit while the mode or ability is on (or, for a passive
  // mechanic, while it gives anything), dashed while something runs down (a switch, a cooldown, a deployment, the
  // charges building), dimmed for the three the emulation does not run. Written only when something it shows changed.
  function xiLook(m, now) {
    var s = m.spec, on = false, busy = false, glow = false;
    switch (s.kind) {
      case 'stance': on = m.stance === 1; busy = m.to !== null; glow = m.fightUntil > now; break;
      case 'ability': case 'rocket': on = m.state === 'active'; busy = m.state === 'cooldown' || m.state === 'deploy'; break;
      // Lit in the second mode, dashed while it switches; the Strv 107-12's pillbox wears the gold ring on top.
      case 'siege': on = s.mode === 'auto' ? m.on : m.st >= 1; busy = m.to !== null; glow = m.st === 2; break;
      case 'designator': on = m.state === 'armed'; busy = m.state === 'cooldown' || m.state === 'deploy'; glow = !!xiMarkNow(); break;
      case 'weapon': on = m.weapon === 1; break;
      case 'burst': on = m.burst; break;
      case 'stacks': on = m.level > 0; break;
      case 'fury': on = m.level > 0; break;
      case 'surge': on = m.boostUntil > now; busy = m.charges < s.maxCharges; break;
      case 'shells': on = xiShellMode() === 1; busy = m.to !== null; break;
    }
    return {on: on, busy: busy, glow: glow, skip: s.kind === 'skip' || (s.kind === 'rocket' && m.state === 'empty'),
            passive: s.kind === 'stacks' || s.kind === 'fury' || (s.kind === 'siege' && s.mode === 'auto')};
  }
  // THE ONE PAINTER OF THE ONE MODE BUTTON (#ttx-mode, 27.09): the mechanic's state where the shooter has one (xiNow, both
  // views), else - a pair whose second mode the panel alone can show - the panel's own ◐ (ttxModeOn).
  function paintXi() {
    var b = $('ttx-mode');
    if (!b) return;
    var m = xiNow(), i = !m && ttxData && TTX ? ttxEmuIndex() : -1, pair = i >= 0 ? ttxData.configs[i] : null, own = !!(pair && ttxHasMode(pair));
    var show = !!m || own;
    if (b.hidden !== !show) { b.hidden = !show; ttxPanelShow(); scheduleLayout(LAYOUT_TTX); }
    if (!m) {
      // Written only when what it shows changed: this runs with the gun panel, every frame of the loop.
      var ownKey = own ? 'own|' + ttxType + '|' + i + '|' + ttxModeOn() : '';
      if (ownKey !== xiPaintKey) { xiPaintKey = ownKey; xiTitleKey = ''; if (own) ttxPaintOwnMode(b, pair); }
      return;
    }
    // The panel follows the sets in force (BACKLOG 163): painted again when they change - a press, the end of an ability,
    // a stack, a level of fury - never per frame. The signature is taken before the paint, so the paint's own call here
    // finds nothing to do.
    if (ttxData && TTX && ttxSide !== TTX_TARGET) {
      var xs = xiPanelState(), sig = xs ? xs.sig : '';
      if (sig !== ttxXiSig) { ttxXiSig = sig; ttxPaint(); }
    }
    var now = aimSeconds(), look = xiLook(m, now);
    var key = [m.spec.glyph, look.on, look.busy, look.glow, look.skip, look.passive, funOn()].join('|');
    if (key !== xiPaintKey) {
      xiPaintKey = key;
      b.textContent = m.spec.glyph;
      b.setAttribute('aria-pressed', String(look.on));
      b.setAttribute('data-busy', look.busy ? '1' : '0');
      b.setAttribute('data-glow', look.glow ? '1' : '0');
      b.setAttribute('data-passive', look.passive ? '1' : '0');
      b.setAttribute('aria-disabled', String(look.skip || look.passive));
    }
    // The sentence is long and this runs with the panel, every frame of the loop: it is composed only when a figure in
    // it has changed (the countdowns to the whole second).
    var tk = xiKey(m, now);
    if (tk !== xiTitleKey) {
      xiTitleKey = tk; b.title = xiTitle(m, now);
      b.setAttribute('aria-label', m.spec.name + ': ' + (m.spec.pill ? 'Siege mode and pillbox' : m.spec.label || XI_LABEL[m.spec.kind] || m.spec.mech));
    }
  }
  function xiKey(m, now) {
    var s = m.spec, left = function (t) { return t > now ? Math.ceil(t - now) : 0; }, mk;
    switch (s.kind) {
      case 'stance': return [s.mech, m.stance, m.to, left(m.until), left(m.fightUntil), Math.floor(m.energy), m.record].join();
      case 'ability': return [s.mech, m.state, left(m.until), m.record].join();
      case 'rocket': return [s.mech, m.state, left(m.until), m.uses, m.record].join();
      case 'designator': mk = xiMarkNow(); return [s.mech, m.state, left(m.until), mk ? Math.ceil(mk.left) : 0, m.record].join();
      case 'siege': return [s.mech, s.mode, m.st, m.to, left(m.until), m.on, m.refused ? 1 : 0, m.record, s.from].join();
      case 'weapon': return [s.mech, m.weapon, m.record].join();
      case 'burst': return [s.mech, m.burst, m.record].join();
      case 'stacks': return [s.mech, m.level, m.max, m.record].join();
      case 'fury': return [s.mech, m.level, m.level > 0 ? left(m.at + s.duration) : 0, m.record].join();
      case 'surge': return [s.mech, m.charges, left(m.boostUntil), m.record].join();
      case 'shells': return [s.mech, xiShellMode(), m.to, left(m.until), xiTimed()].join();
    }
    return s.mech;
  }
  // The words, all of them here: the state now, what a press does, the client's numbers and this page's readings.
  function xiSec(v) { return String(Math.ceil(Math.max(0, v))); }
  // The one sentence under the heading (the tooltip rule: what it does), which the help dot's bubble shows alone.
  var XI_ESSENCE = {stance: 'Turbo or fight: the stance widens or narrows the circle.', ability: 'On, the gyro holds the circle still while the vehicle moves.',
    siege: 'The second mode: its own circle, aiming time and top speed.', rocket: 'A burst of speed for a few seconds.',
    designator: 'The armed round marks its target: every hit on it then deals more.', weapon: 'Which gun fires: the main one or the second.',
    burst: 'On, one press fires the burst.', stacks: 'Standing slow narrows the circle, level by level.', fury: 'Damaging hits shorten the reload, level by level.',
    surge: 'A charge speeds up the round loading back.', shells: 'Which state of the shells fires: the first mode’s or the second’s.',
    skip: 'Not emulated: the button says why.'};
  function xiTitle(m, now) {
    var t = xiTitleBody(m, now), i = t.indexOf('\n'), e = m.spec.kind === 'siege' && m.spec.mode === 'auto' ? 'The hull tilts by itself at low speed; the circle stays.' : XI_ESSENCE[m.spec.kind];
    return i < 0 || !e ? t : t.slice(0, i + 1) + e + t.slice(i);
  }
  // How a switch goes now: the game's seconds (⌖ with ◔), or at once - with ◔ off, or in plain view.
  function xiAtOnce() { return funOn() ? ', at once (◔ off)' : ', at once'; }
  function xiTitleBody(m, now) {
    // Tooltip markup (tooltips.js): the vehicle and its mechanic are the heading, then the state, the press and the
    // numbers as points; the provenance and this page's readings close it.
    var s = m.spec, head = s.name + ' — ', from = '\n' + (m.record ? 'Started from the recorded state of this shot.' : 'No state of it is recorded for this shot: started from the default.');
    var stock = '\nThe game’s stock numbers' + (funOn() ? ', run under ⌖.' : '; their timers run under ⌖.'), plain = !funOn();
    switch (s.kind) {
      case 'stance':
        return head + 'stance\n• Now: ' + (m.stance === 1 ? 'turbo' : 'fight') + (m.to !== null ? ', switching to ' + (m.to === 1 ? 'turbo' : 'fight') + ' - ' + xiSec(m.until - now) + ' s' : '') +
          (m.fightUntil > now ? '; the fight ability on - ' + xiSec(m.fightUntil - now) + ' s left' : '') + (plain ? '' : '\n• Fight energy: ' + Math.floor(m.energy) + ' / ' + s.energyMax) +
          (xiTimed() ? '\n• Press: switch the stance - ' + s.switchTime + ' s, the new stance takes over at its end' : '\n• Press: switch the stance' + xiAtOnce()) +
          '\n\n• Turbo: aiming time ×1.9; the movement, hull and turret terms of the circle ×1.9; the after-shot term ×1.66; +15 / +5 km/h' +
          '\n• Fight: energy +' + s.energyPerSec + ' a second, +' + s.energyPerHit + ' per damaging hit; at ' + s.energyMax + ' the fight ability for ' + s.fightTime + ' s - the circle ×0.8, aiming time ×0.75, reload ×0.8' +
          (plain ? '\n• Energy and the fight ability: under ⌖ only' : '') +
          stock + '\nThis page’s readings:' +
          '\n• Fight ability: goes off the moment the energy is full (the game spends the ' + s.energyMax + ' when the player calls it) and runs its time in either stance; the energy does not build meanwhile' +
          '\n• Stance switch: the gun is not locked' + from;
      case 'ability':
        return head + 'pneumatic gyro-stabiliser\n• Now: ' + (m.state === 'active' ? 'on' + (m.until < Infinity ? ' - ' + xiSec(m.until - now) + ' s left' : '') : m.state === 'cooldown' ? 'cooling down - ' + xiSec(m.until - now) + ' s'
          : m.state === 'deploy' ? 'deploying - ' + xiSec(m.until - now) + ' s' : plain ? 'off' : 'ready') +
          (plain ? '\n• Press: on / off; its ' + s.duration + ' s and the ' + s.cooldown + ' s cooldown run under ⌖' : '\n• Press: on for ' + s.duration + ' s, then it cools down ' + s.cooldown + ' s') +
          '\n• While on: the movement, hull and turret terms of the circle ×0, aiming time ×0.3, the circle ×0.94, hull traverse ×1.1' +
          '\n• Deploy: ' + s.deploy + ' s at the start of a battle, run only if the record says so' + stock + from;
      case 'siege': return xiSiegeTitle(m, now, head, from);
      case 'rocket': return xiRocketTitle(m, now, head, from);
      case 'designator':
        var mark = xiMarkNow();
        return head + 'target designator\n• Now: ' + (m.state === 'armed' ? 'armed - the next round marks what it hits' : m.state === 'cooldown' ? 'cooling down - ' + xiSec(m.until - now) + ' s'
          : m.state === 'deploy' ? 'deploying - ' + xiSec(m.until - now) + ' s' : 'ready') + (mark ? '\n• Target: marked - ' + xiSec(mark.left) + ' s left' : '') +
          '\n• Press: arm it; again: disarm' +
          '\n• Mark: the vehicle the armed round hits, for ' + s.markTime + ' s; it takes ×' + XI_MARK + ' of the damage of every shell (under ⌖: the damage rolled on it)' +
          '\n• Cooldown: ' + s.cooldown + ' s, from the round' +
          stock + '\nThis page’s readings: the marking round itself does not get the ×' + XI_MARK + '; any hit marks, a ricochet too.' + from;
      case 'weapon':
        var ea = emuAttacker(activeHit), sec = ea && ea.aim && ea.aim.secondary;
        return head + 'second gun\n• In hand: ' + (m.weapon === 1 ? s.what : 'the main gun') +
          '\n• Press: take up ' + (m.weapon === 1 ? 'the main gun' : s.what) +
          '\nEach gun has its own circle and reload: the one put away goes on loading, and the shell on screen follows the gun.' +
          '\n• Second gun’s numbers: ' + (sec ? 'the record’s' : 'stock, from the vehicle file (not in this record) - reload ' + s.gun.reloadTime + ' s, aiming ' + s.gun.aimingTime + ' s, ' +
          aimNum(Math.round(Math.tan(s.gun.dispersion) * 1e4) / 100) + ' m at 100 m' + (s.gun.clip[0] > 1 ? ', ' + s.gun.clip[0] + ' rounds ' + s.gun.clip[1] + ' s apart' : '')) + from;
      case 'burst':
        return head + 'Burst mode\n• Now: ' + (m.burst ? 'on - one press fires the burst' : 'off - one press, one round') +
          '\n• Press: switch it (in the game it charges after two penetrations)' +
          '\n• While on: the gun’s burst (2 rounds 1.5 s apart, every round but the last widening the circle by its own factor); the movement, hull and turret terms of the circle ×0; aiming time ×0.3' +
          stock + from;
      case 'stacks':
        return head + 'accuracy stacks\n• Now: level ' + m.level + ' of ' + m.max + (m.level > 0 ? ' - the circle ×' + aimNum(Math.round((1 - m.bonus * m.level) * 1e4) / 1e4) : '') +
          '\n• Works by itself: a level every ' + aimNum(m.gainTime) + ' s below ' + aimNum(m.gainKmh) + ' km/h, up to ' + m.max + '; every round takes them all away' +
          '\n• Per level: the circle ' + aimNum(m.bonus * 100) + ' % narrower' +
          '\n• Not applied: the moving bonus (0.7) and the 0.95 cap - the game does not say when they work' +
          stock + '\nThis page’s reading: the level scales the full-aim circle, ×(1 − ' + aimNum(m.bonus) + ' × level).' + from;
      case 'fury':
        return head + 'battle fury\n• Now: level ' + m.level + ' of ' + m.max + (m.level > 0 ? ' - the reload ×' + aimNum(Math.round((1 - s.bonus * m.level) * 1e4) / 1e4) + ', a level lost in ' + xiSec(m.at + s.duration - now) + ' s' : '') +
          '\n• Works by itself: +' + s.perHit + ' for a hit that deals damage, +' + s.perKill + ' more for the one that destroys the target, up to ' + m.max +
          '\n• Per level: the reload ' + aimNum(s.bonus * 100) + ' % shorter' +
          stock + '\nThis page’s readings: a level lasts ' + s.duration + ' s and they go one at a time; the level counts when the reload starts.' + from;
      case 'shells':
        var cur = xiShellMode(), v = $('shell-choice').value, c = v.indexOf('saved:') === 0 ? candidates[Number(v.slice(6))] : null;
        var label = c && ArmorShotContext.modeLabel ? ArmorShotContext.modeLabel(activeHit, c) : '';
        return head + (s.mech === 'lowChargeShot' ? 'low charge shot' : 'shell parameters switch') + '\n• Now: the ' + (cur === 1 ? 'second' : 'first') + ' mode’s shell' + (label ? ' - ' + label : '') +
          (m.to !== null ? ', switching - ' + xiSec(m.until - now) + ' s' : '') +
          '\n• Press: the same shell in the ' + (cur === 1 ? 'first' : 'second') + ' mode' + (xiTimed() && (s.on > 0 || s.off > 0) ? ' - ' + aimNum(cur === 1 ? s.off : s.on) + ' s, the gun waiting' : s.on > 0 || s.off > 0 ? xiAtOnce() : '') +
          '\n• Shell list: both modes’ shells, each marked with its state' +
          '\n\nThe second set is the record’s own (the other mode’s shells, read in the battle).';
      case 'surge':
        return head + 'autoloader surge\n• Now: ' + m.charges + ' of ' + s.maxCharges + ' charges' + (m.boostUntil > now ? ' - a surged round loading, ' + xiSec(m.boostUntil - now) + ' s' : '') +
          '\n• Press: spend a charge on the round loading back - it loads in ' + s.reloadTime + ' s instead of its own 10-16 s' +
          '\n• Charges: one every ' + s.chargeRegular + ' s (' + s.chargeFull + ' s with the magazine full), up to ' + s.maxCharges +
          stock + '\nThis page’s reading: one charge is one round, spent by the press; it needs real reload ◔.' + from;
      case 'skip':
        return head + s.why + '\nThe button does nothing.';
    }
    return head;
  }
  function xiKmh(v) { return aimNum(Math.round(Number(v) * 3.6 * 10) / 10); }
  function xiM100(d) { return aimNum(Math.round(Math.tan(Number(d)) * 1e4) / 100); }
  function xiCap(t) { return t.charAt(0).toUpperCase() + t.slice(1); }
  // The words of a second mode: the state and the switch, what a touch (and the 107-12's hold) does, the client's
  // rules while it switches, the two modes' numbers, and what the page does and does not run.
  function xiSiegeTitle(m, now, head, from) {
    var s = m.spec, k = SIEGE_KINDS[s.mode] || SIEGE_KINDS.hydraulic, at = emuAttacker(activeHit) || {}, a = at.aim || {};
    var sec = s.second, first = sec && sec.mode === 0 ? sec.block : a, second = sec && sec.mode === 1 ? sec.block : sec ? a : null;
    var words = function (st) { return st === 2 ? 'the pillbox' : st === 1 ? k.on : k.off; }, out;
    if (s.mode === 'auto') {
      var t = s.tilt, deg = function (r) { return aimNum(Math.round(Math.abs(r) * 1800 / Math.PI) / 10); };
      return head + k.label + '\n• Now: ' + (m.on ? k.on : k.off) +
        '\n• Works by itself: the server tilts the hull' + (t ? ' ' + deg(t.max) + '° down and ' + deg(t.min) + '° up at ' + deg(t.speed) + '°/s' : '') +
        ' at or below ' + xiKmh(s.autoOn) + ' km/h and levels it above ' + xiKmh(s.autoOff) + ' km/h' +
        '\n• Circle: does not change - the two modes differ only in the hull’s tilt\n• Button: takes no press' + from;
    }
    out = head + k.label + '\n• Now: ' + words(m.st) + (m.to !== null ? ', switching to ' + words(m.to) + ' - ' + xiSec(m.until - now) + ' s' : '');
    if (m.refused) out += '\n• Last press refused: the engine mode switches only standing - stop first';
    if (s.pill) {
      out += '\n• Touch (shorter than ' + XI_TAP + ' s): ' + (m.st === 2 ? 'to siege, ' + s.pill.toSiege + ' s' : m.st === 1 ? 'to travel, ' + s.off + ' s' : 'to siege, ' + s.on + ' s') +
        '\n• Hold ' + XI_HOLD + ' s: ' + (m.st === 2 ? 'out to travel, ' + s.pill.toDrive + ' s' : 'into the pillbox, ' + (m.st === 1 ? s.pill.fromSiege : s.pill.fromDrive) + ' s') +
        '\nA press between the two does nothing.';
    } else {
      out += '\n• Press: ' + (m.st === 1 ? k.switchOff + (s.off > 0 ? ' - ' + aimNum(s.off) + ' s' : '') : k.switchOn + (s.on > 0 ? ' - ' + aimNum(s.on) + ' s' : '')) +
        (s.cancel ? '; a press while it switches cancels it' : '');
    }
    out += !xiTimed() && (s.on > 0 || s.off > 0) ? '\n• Switch' + xiAtOnce() + (funOn() ? '' : ' in plain view') + '; the game’s seconds above under ⌖ with ◔'
      : s.on > 0 || s.off > 0 ? '\n• While it switches: the gun does not fire' + (s.stop ? ', the vehicle stops and W A S D do nothing' : ', the engine keeps running') +
      '; the old mode holds until the switch ends' : '\n• Switch: instant';
    if (second && first) {
      out += '\n\n• ' + xiCap(k.on) + ': the circle ' + xiM100(second.dispersion) + ' m at 100 m (' + xiM100(first.dispersion) + ' in ' + k.off + '), aiming ' +
        aimNum(second.aimingTime) + ' s (' + aimNum(first.aimingTime) + ')' + (second.speedForward > 0 ? ', top speed ' + xiKmh(second.speedForward) + ' km/h (' + xiKmh(first.speedForward) + ')' : '');
      out += sec.from === 'ttx' ? '\nThe second mode’s numbers are from the vehicle’s characteristics file, with the recorded block’s own factors.' : '\nThe second mode’s numbers are the record’s.';
    } else if (s.pill) out += '\n\nThis record carries no siege block and the vehicle no characteristics file: the pillbox works on the recorded block.';
    if (s.pill) out += '\n• Pillbox, on the siege mode’s own circle: the circle ×0.85, reload ×0.925, no driving, hull traverse ×0.4';
    if (ttxData) out += '\n• This panel: the figures of the mode in force - mint where better than in ' + k.off + ', red where worse';
    if (a.staticTurretYaw !== undefined && a.staticTurretYaw !== null) out += '\n• Gun: held on the hull’s axis while you drive and while the mode switches; standing, it moves in its sector';
    if (aimYawLimits(first) || aimYawLimits(a)) out += '\n• Past its sector: the hull turns by itself towards the cursor at its own traverse speed, as the game’s autorotation does; A and D take over';
    if (s.mode === 'turboshaft') out += '\n• Engine mode: switches only standing, under ⌖';
    if (s.mode === 'wheeled') out += '\n• Standing: a French wheeled vehicle does not turn on the spot - A and D steer only on the move' + (s.rapid ?
      '\n• Rapid: the wheels’ steering lock ' + aimNum(s.rapid.cruise) + '° → ' + aimNum(s.rapid.rapid) + '°, the hull turns ×' + aimNum(s.rapid.hullSpeed) +
      ' (our estimate: at a given speed a wheeled hull turns as the tangent of its lock; the game gives no figure)' :
      '\n• Rapid: narrows the wheels’ steering lock (the characteristics panel); without the characteristics file the hull traverse stays the block’s');
    if (s.mode === 'twinGun') out += '\n• Salvo: double damage and double reload are not emulated yet; with one shell left the game refuses the switch - the page’s ammunition is endless';
    return out + '\n• Not modelled: damage to the engine (longer switches)' + from;
  }
  function xiRocketTitle(m, now, head, from) {
    var s = m.spec, a = aimBlockData() || {}, f = s.mods, cap = a.speedForward > 0 ? a.speedForward : 0;
    var plain = !funOn(), state = m.state === 'active' ? 'burning' + (m.until < Infinity ? ' - ' + xiSec(m.until - now) + ' s left' : '') : m.state === 'cooldown' ? 'recharging - ' + xiSec(m.until - now) + ' s'
      : m.state === 'deploy' ? 'deploying - ' + xiSec(m.until - now) + ' s' : m.state === 'empty' ? 'spent' : plain ? 'off' : 'ready';
    return head + 'rocket booster\n• Now: ' + state + (isFinite(s.uses) && !plain ? '\n• Uses left: ' + m.uses + ' of ' + s.uses : '') +
      (plain ? '\n• Press: on / off; its ' + aimNum(s.duration) + ' s, the ' + aimNum(s.cooldown) + ' s recharge and the uses run under ⌖'
             : '\n• Press: fire it for ' + aimNum(s.duration) + ' s; it recharges ' + aimNum(s.cooldown) + ' s between two uses') +
      '\n• While it burns: top speed ' + (cap ? xiKmh(cap) + ' → ' + xiKmh(cap * (f.forwardSpeed > 0 ? f.forwardSpeed : 1)) + ' km/h' : '×' + aimNum(f.forwardSpeed || 1)) +
      ', reverse ×' + aimNum(f.backwardSpeed !== undefined ? f.backwardSpeed : 1) + ', hull traverse ×' + aimNum(f.hullSpeed !== undefined ? f.hullSpeed : 1) +
      (f.power ? ', engine power ×' + aimNum(f.power) + ' (not read: the page accelerates linearly in time)' : '') +
      '\n• Circle: no factor of its own - it grows only with the speed and the hull traverse, so faster means wider and slower to settle' +
      '\n• Deploy: ' + aimNum(s.deploy) + ' s at the start of a battle, run only if the record says so' +
      '\nThe game’s own numbers, from the vehicle’s characteristics file; the emulation runs them under ⌖.' + from;
  }
  // The switch itself. Off means off: no frame loop, no key handlers, no live circle, no crosshair, and
  // everything recorded is back on the model.
  // The keys are listened for on the DOCUMENT while the mode is on (user, 20.09): W A S D have to drive
  // from the moment the switch goes on, and the viewport only gets them once it has been clicked. They
  // are dropped again the moment the mode goes off, so nothing of this mode listens while it is off.
  function setAimEmulation(on) {
    on = !!on;
    if (on === aimOn) { updateAim(); return; }
    aimOn = on;
    if (on) { document.addEventListener('keydown', aimKeyDown); document.addEventListener('keyup', aimKeyUp); window.addEventListener('blur', aimRelease); }
    else { document.removeEventListener('keydown', aimKeyDown); document.removeEventListener('keyup', aimKeyUp); window.removeEventListener('blur', aimRelease); stopAimLoop(); aimEstStop(); }
    resetAimRun();
    updateAim();
  }
  // Typed text is text, never driving: a key going into a field, a list box or anything editable is
  // left to that control. Everything else on the page is fair game while the mode is on.
  function aimTyping(e) {
    var t = e && e.target;
    if (!t) return false;
    if (t.isContentEditable) return true;
    var tag = String(t.tagName || '').toUpperCase();
    // A checkbox or a slider with the focus takes no letters (27.09: the manual-motion switch just clicked must not keep W
    // from driving); every other input is a field.
    if (tag === 'INPUT' && /^(checkbox|radio|range|button)$/i.test(String(t.type || ''))) return false;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
  }
  // W A S D only. Every other key - the arrows that orbit, +/- that zoom - is left to the viewer's own
  // handler, so the emulation adds keys instead of taking any away.
  function aimKeyDown(e) {
    if (e.ctrlKey || e.altKey || e.metaKey || aimTyping(e)) return;
    var name = aimKeyName(e);
    if (!name || !aimLive || !aimBlockData()) return;
    e.preventDefault();
    if (aimManual.on) aimManualSwitch(false);   // any of W A S D ends manual motion; the keys drive from this press (user, 27.09)
    if (aimKeys[name]) return;
    aimKeys[name] = true; startAimLoop();
  }
  // No typing guard here - it belongs to the keydown. A key let go while the focus has moved into a field
  // must still be released, or the hull turns for ever and the loop never stops (inspection, 20.09). A key
  // that was never recorded (because its keydown WAS typing) falls out on the next line, so typing is safe.
  function aimKeyUp(e) {
    var name = aimKeyName(e);
    if (!name || !aimKeys[name]) return;
    e.preventDefault();
    delete aimKeys[name]; startAimLoop();
  }
  // A window that lost the focus never sends the keyup, and the vehicle would drive on for ever.
  function aimRelease() { if (!aimHeld()) return; aimKeys = {}; startAimLoop(); }
  // The pointer over the scene while the mode is on (Settings -> Pointer): Current - the Crosshair's shape, as
  // before 28.09 - or Chevron, the game's arcade sight. All are data-URI SVGs in the stylesheet with the hotspot on
  // the aimed point, and `crosshair` is the fallback for a browser that refuses the image. The game's own window
  // shows its arrow for any of them (its browser view maps only hand, arrow, text, grab and move - KNOWLEDGE §12).
  // The centre of the live ring has its own mark, drawn by the viewer (viewer.setAimMarker).
  function aimCursorClass() {
    var box = $('viewport'), want = !aimLive ? '' : $('pointer-style').value === 'chevron' ? 'aim-chevron'
      : $('crosshair-style').value === 'dot' ? 'aim-dot' : 'aim-cross';
    if (want === aimCursor) return;
    if (aimCursor) box.classList.remove(aimCursor);
    if (want) box.classList.add(want);
    aimCursor = want;
  }
  // THE CIRCLE GOES TO THE TANK WHILE THE MENU IS OPEN (user, 21.09). With the Config popover open the
  // mouse is on the menu, so the live circle and the crosshair would sit behind it and nobody could see
  // what a tile does to the circle. While it is open the viewer holds the aim on the middle of the model
  // and draws a crosshair there in the Settings shape (viewer.setAimCentre); every configuration change
  // repaints the circle at once (aimConfigChanged), so its size moves while the tiles are clicked. The
  // figures on the info panels follow the circle as always, the keys go on driving, and closing the
  // popover hands the aim back to the cursor. Run on the popover's own toggle, on every pass of
  // updateAim and when the crosshair shape changes.
  function aimCrosshairShape() { return $('crosshair-style').value === 'dot' ? 'dot' : 'cross'; }
  function aimSyncCentre() {
    var want = !!(aimLive && viewer && viewer.setAimCentre && $('aim-config').open);
    if (!want && !aimCentred) return;
    var moved = want !== aimCentred;
    aimCentred = want;
    viewer.setAimCentre(want, aimCrosshairShape());
    if (!moved || !aimLive) return;
    aimRingMoved();
  }
  // The circle stands somewhere else now: its figure is taken again at once, and finely once at rest. Run
  // when the hold starts or ends.
  function aimRingMoved() {
    aimEstReset();
    paintAim(aimLastState || aimState());
    startAimLoop();
  }
  // One pass over everything the mode owns: what is on screen, the circle in the scene and the figures
  // on the two info panels. Cheap - no ray is cast here.
  function updateAim() {
    if (sceneBuild) return;   // a scene half built: its finisher (sceneShown) runs this pass once
    var tile = $('aim-drive'); if (!tile) return;
    var a = aimBlockData(), mode = $('armor-mode').value, modelled = mode !== 'parts' && modelOnScreen();
    var live = !!(a && modelled && viewer && aimOn);
    // A browsed vehicle without a model (24.09): no emulation, but Config stays - its build is the characteristics panel's.
    var bare = !!(a && aimOn && !live && activeHit && activeHit.target && activeHit.target.noModel);
    // What the layout pass measures here is which of the four is on screen; it runs again only when that
    // changes (updateAim runs on every shell, distance or pose step, and each pass forces a page layout).
    var shownBefore = [$('aim-config').hidden, tile.hidden, $('aim-gun').hidden, $('aim-block').hidden, $('fun-gun').hidden].join(), configWas = $('aim-config').hidden;
    // Each `hidden` is written only when it changes (24.09): this pass runs on every shell, distance or pose step,
    // and a write of the same value is still a mutation for the help dots' observer (web/tooltips.js).
    showEl($('aim-config'), live || bare);
    if (!live && !bare) $('aim-config').open = false;   // aimConfigListen below takes the sub-panel and the Escape key with it
    showEl(tile, live);
    if (!live && tile.open) tile.open = false;   // the manual-motion popover goes with its tile
    // The gun panel rides with the mode, exactly as the speed tile and Config do, and the heading shell list carries
    // the shells when the mode is off. Since 23.09 it holds the shells alone (an empty one is no panel at all); the
    // load state - the emulation's own - is the part of the strip beside ⌖ that needs a live emulation (#fun-gun).
    // The strip itself stands with ⌖ and a model (paintStrip, from paintFun: the scene's finisher and the switch), and the
    // load state waits for ⌖ here as well (the user's word, 23.09).
    showEl($('fun-gun'), live && funOn());
    paintGunLoad();
    // The shell block (BACKLOG 175) is not the emulation's: it stands in the row always, as the heading's fields did.
    // The manual estimate of 0.7.13 is the fallback and nothing more: it appears exactly when the user
    // asked for the emulation and this record cannot give it.
    var fallback = !!(modelled && aimOn && !a), wasHidden = $('aim-block').hidden;
    showEl($('aim-block'), fallback);
    if ([$('aim-config').hidden, tile.hidden, $('aim-gun').hidden, $('aim-block').hidden, $('fun-gun').hidden].join() !== shownBefore) scheduleLayout();
    // The gun chip of the characteristics panel lists the turrets itself while Config is away (ttxPaintPair).
    if ($('aim-config').hidden !== configWas) { ttxPanelShow(); ttxPaintChip(); aimPaintSwitches(); }   // the panel stands for Config too (ttxPanelShow)
    // Said once, when the block appears: writing it on every pass would wipe the result of the
    // Estimate button the moment the camera moved.
    if (fallback && wasHidden) $('spread-result').textContent = 'This shooter’s record carries no aiming parameters, so the circle cannot be computed. Old battles get them on the next game start; until then the manual radius above stands.';
    if (live !== aimLive) {
      aimLive = live;
      if (viewer) viewer.setAimEmulation(live);
      aimSoundTell();   // the emulation left the scene, or came back to it
    }
    aimCursorClass();
    aimSyncCentre();   // a mode going off closed the popover above, and the hold goes with it
    aimConfigListen();
    if (!live) {
      if (viewer) viewer.clearLiveAim();
      stopAimLoop();
      paintCircleLines();   // the live line goes with the mode; the hit-line panel returns to the recorded ring
      paintDrive(aimState());   // a tile put away with a key still lit or the turn arc drawn would come back wrong
      return;
    }
    if (!aimNow) {
      aimLoadFull();
      aimNow = ArmorBallistics.aimStep(null, aimState(), a, aimModifiers(), 0); aimNowBlock = a;
    }
    if (!aimNow) { viewer.clearLiveAim(); return; }
    paintAim(aimState());
  }
  // What a shell chosen BY HAND borrows from the shooter, and the shell at a distance: web/shot-shell.js (BullbaShotShell,
  // moved out of this file 19.11.2026 for the replay viewer's shot view). These two keep their names and calls; the target's
  // liner factor is this page's (targetFactor: the Target switches).
  // The shooter's own shells, best first: the one the record named for this hit (or the one the page
  // assumed), then the rest of the list on screen. Only a manual shell ever reads it.
  function manualPool(){
    var out=[];
    if(shotContext&&shotContext.index>=0&&shotContext.choices[shotContext.index])out.push(shotContext.choices[shotContext.index]);
    else if(shellAssumed>=0&&candidates[shellAssumed])out.push(candidates[shellAssumed]);
    return out.concat(candidates||[]);
  }
  function manualDamageFrom(hit,kind,pool){return BullbaShotShell.manualDamageFrom(hit,kind,pool);}
  function shellAt(c,choice,penetration,caliber,distance,hit,pool,alpha){return BullbaShotShell.shellAt(c,choice,penetration,caliber,distance,hit,pool,alpha,targetFactor(hit));}
  var totalTimer=null,totalKey=null,totalEngine=null,totalAim=null,totalEstimate=null,verdictKey=null,partNames=['chassis','hull','turret','gun','trackPair1'];
  // Verdict log (user, 14.09): one console line per recorded contact point - the server's result as a fact next to our
  // estimate along the drawn line. The game writes the page's console into game.log; tools/verdicts_from_log.py
  // tabulates the lines. Once per hit and shell, never on camera moves.
  // The automatic pass keeps its books here (04.10): verdictBook - per battle, the revision of its file and the points
  // written for it (the header's number); verdictOpen - per battle and revision still in the queue, how many hits are left
  // and which could not be finished; verdictSaved - the page's hook, told when the last hit of such a pair is through
  // (the mark in localStorage, below the pass; null where there is no page: tools/verdicts_offline.cjs cuts this one line
  // and the functions of the pass out of the file, and a store of its own would have to be cut out with them).
  var verdictLines=0,verdictQueue=[],verdictDone={},verdictTimer=null,verdictBusy=false,verdictBook={},verdictOpen={},verdictSaved=null,VERDICT_STEP=16;
  // A part's name on a log line: partNames, a wheel of a wheeled vehicle as the crit list names it (wheel<k-1>).
  function logPart(id,parts){var p=(parts||[]).find(function(q){return q&&q.id===id;});if(p&&p.prefab)return p.prefabKind||'prefab';return id<0?'wheel'+(-id-1):partNames[id]||id;}
  // An armoured prefab of the target on a log line (review of d1b372b): where it stood - prefabPose=<kind>/<hit|default|
  // rejected>/<layer or ->, and prefabFit=<mm> (how far the recorded pose lies from the rule; '-' for a default) - so the
  // first battle hits on it test the rule. No prefab, no columns.
  function prefabColumns(parts){
    var out='';(parts||[]).forEach(function(p){if(!p||!p.prefab||typeof ArmorInspectorData==='undefined'||!ArmorInspectorData.prefabPose)return;var pose=ArmorInspectorData.prefabPose(p,parts);if(!pose)return;
      out+=' prefabPose='+(p.prefabKind||'prefab')+'/'+pose.from+'/'+String(pose.layer||'-').replace(/\s+/g,'_')+' prefabFit='+(pose.fit!=null&&isFinite(pose.fit)?pose.fit.toFixed(1):'-');});
    return out;
  }
  // `scene`: the scene the verdicts were cast in (sceneFor's result). A part it had to leave out - a wheel without its
  // body (review of 5f2bee5) - is named in partial=, so a verdict computed without it is never read as a whole one; and
  // partialRay= says whether THIS verdict's shell met such a part (a recorded contact on it up to this point: 1) or not
  // (0 - the part is missing, but not on this shell's way; review of d1b372b: the verdict then counts as any).
  function verdictLine(battleId,hit,v,shell,mode,scene){var r=v.result||{},chance=r.chance;
    var ours=r.reason==='ricochet'?'ricochet':chance===null||chance===undefined?(r.reason||'none'):(chance>=50?'pen':'no-pen')+'_'+chance+'%';
    var parts=(hit.target||{}).parts,missing=scene&&Array.isArray(scene.partial)?scene.partial:[],partial='';
    if(missing.length){var met=v.part!=null&&missing.indexOf(v.part)!==-1||((hit.points||[]).some(function(p,pi){return (v.pi==null||pi<=v.pi)&&missing.indexOf(p.part)!==-1;}));
      partial=' partial='+missing.map(function(id){return logPart(id,parts);}).join(',')+' partialRay='+(met?1:0);}
    partial+=prefabColumns(parts);
    console.info('Bullba Hits verdict: battle='+battleId+' hit='+hit.id+' point='+v.index+' part='+logPart(v.part,parts)+partial+' server='+String(effects[v.effect]||v.effect).replace(/ /g,'_')+' ours='+ours+' angle='+(r.angle!=null?Math.round(r.angle):'-')+' eff='+(r.effective!=null?Math.round(r.effective):'-')+' pen='+Math.round(shell.penetration)+' shell='+shell.kind+' dir='+v.source+' chordDev='+(v.chordDev==null?'-':(v.chordDev*180/Math.PI).toFixed(1))+(v.contact?' contact='+v.contact:'')+' mode='+mode+shellModeColumns(hit,shell)+damageColumns(hit,r,shell)+ArmorCrits.columns(hit,v)+sceneColumns(hit)+' v='+pageVersion().replace(/\s+/g,'_')+' rec='+(recordsVersion||'-'));
    verdictLines++;verdictStatus();}
  // The scene a line was cast in (11.11): none written - the snapshot, as every line before; scene=replay - the scene
  // rebuilt from the replay (the automatic pass: only a hit with no snapshot, the death camera; a view: whenever it is the
  // scene on screen, since 12.11), and shellsFrom= the
  // hit of the same shooter whose loadable shells it borrowed (the replay names no shell list).
  function sceneColumns(hit){return (hit&&hit.sceneSource==='replay'?' scene=replay':'')+(hit&&hit.shellsFrom!=null?' shellsFrom='+hit.shellsFrom:'');}
  // The shooter's vehicle mode on a log line that already carries the shell (22.09): which of the two
  // modes the shell used belongs to, whether the record held a second set at all and the siege state the
  // recorder read. Only for a shooter whose vehicle really has two modes - a line without these fields
  // says the vehicle has one, which is every vehicle but six in this client. tools/verdicts_from_log.py
  // splits the line into key=value pairs, so new keys cost it nothing.
  function shellModeColumns(hit,shell){
    var a=(hit||{}).attacker||{};
    if(!(a.vehicleMode===0||a.vehicleMode===1))return '';
    var used=shell&&(shell.vehicleMode===0||shell.vehicleMode===1)?shell.vehicleMode:'-';
    return ' vehMode='+a.vehicleMode+' shellMode='+used+' modeShells='+(a.modeShells&&a.modeShells.length?a.modeShells.length:0)+
      ' siegeAtImpact='+(Number.isFinite(a.siegeStateAtImpact)?a.siegeStateAtImpact:'-');
  }
  // HE damage columns of the log line: the server's damage for this hit next to both candidate laws for the
  // non-penetration part - the ratio law the page draws and the linear legacy shape (k = 1.1), which is written
  // here only so recorded hits can decide between them later. Nothing else in the page reads nonPenLin.
  function damageColumns(hit,r,shell){
    // A shell whose alpha falls off with the distance (damageMutable, BACKLOG № 32): the server's damage beside the
    // alpha at this hit's range and the one up to 50 m, so recorded hits can confirm the client's law.
    if(shell.kind!=='HIGH_EXPLOSIVE'&&shell.alphaNear>0)return ' dmg='+(hit.damage>0?hit.damage:'-')+' alpha='+Math.round(shell.alpha)+' alphaNear='+Math.round(shell.alphaNear);
    if(shell.kind!=='HIGH_EXPLOSIVE'||!(shell.alpha>0))return '';
    var plate=r.reason==='penetration'&&r.nominal>0?r.nominal:null,liner=shell.liner>0?shell.liner:1;
    // liner= is the factor the numbers were computed with (the switches of the Target group); linerRec= is what
    // the record carried, so a line is still readable when the user has moved the switches by hand.
    var rec=hit&&hit.target&&hit.target.linerFactor>0?hit.target.linerFactor:0;
    var p=r.chance===null||r.chance===undefined?null:r.chance/100;
    var ratio=plate?ArmorBallistics.nonPenetration(shell,plate).damage:0;
    var lin=plate?Math.max(0,(shell.spallDamage>0?shell.spallDamage:0)-1.1*plate*liner):0;
    var expected=function(np){return p===null?'-':Math.round(p*shell.alpha+(1-p)*np);};
    return ' dmg='+(hit.damage>0?hit.damage:'-')+' alpha='+Math.round(shell.alpha)+' plate='+(plate?Math.round(plate):'-')+
      ' liner='+liner.toFixed(2)+' linerRec='+(rec>0?rec.toFixed(2):'-')+' nonPenRatio='+Math.round(ratio)+' nonPenLin='+Math.round(lin)+
      ' expRatio='+expected(ratio)+' expLin='+expected(lin)+' law='+(r.damageLaw||'ratio');
  }
  // The displayed hit, with whatever shell is on screen: logged once per hit and shell, never on camera moves.
  function logVerdicts(shell){
    if(!viewer||!shell||!activeHit||activeHit.synthetic||!current||!window.console)return;
    // The log says what is on screen (row 80, 12.11): the scene rebuilt from the replay writes its own lines too, marked
    // scene=replay (sceneColumns), and tools/verdicts_from_log.py keeps them apart from the snapshot's - until then this view
    // wrote nothing, so the line of what the user looked at was missing. The scene is part of the key: a flip of the
    // scene chips with the same shell is another view.
    var key=current.id+'/'+activeHit.id+'|'+(activeHit.sceneSource||'snapshot')+'|'+JSON.stringify(shell);if(key===verdictKey)return;
    // Before load() the previous hit's points would be logged under the new id: wait for the points of this hit.
    var verdicts=viewer.pointVerdicts(shell)||[];if(!verdicts.length||viewer.loadedData.hit!==activeHit)return;verdictKey=key;
    verdicts.forEach(function(v){verdictLine(current.id,activeHit,v,shell,'view',viewer.loadedData);});
  }
  // Every hit of a loaded battle, automatically (user, 14.09: the more data the better the analysis): the hit's own
  // shell, its models from the cache, a throwaway flat ballistics engine, one hit per frame-sized step (VERDICT_STEP).
  // Nothing is displayed and nothing is sent anywhere - the lines go to the console, in the game to game.log.
  // `rev`: the revision of the battle's file in the index (the mod's 'rev': new whenever the file was written with other
  // bytes). With it a hit is queued once per revision, the hits of an older revision still waiting go, and verdictSaved
  // hears when the battle is through. Without it (an index of an earlier build, the offline tool): once per hit and crit
  // key, as before. `only` (optional): the ids of the hits to queue - the ones a pass before could not finish.
  function queueVerdicts(battle,rev,only){
    var tag=rev?battle.id+'|'+rev:null,book=verdictBook[battle.id],added=0;
    if(!book||book.rev!==(rev||null))book=verdictBook[battle.id]={rev:rev||null,n:0};
    if(tag){verdictQueue=verdictQueue.filter(function(j){return j.battle.id!==battle.id||j.tag===tag;});
      Object.keys(verdictOpen).forEach(function(k){if(k!==tag&&verdictOpen[k].id===battle.id)delete verdictOpen[k];});}
    // The scene a hit is cast in (11.11): its snapshot where it has one, so the statistics stay comparable with every line
    // before; a hit of the death camera has none and is cast in the scene rebuilt from the replay (its line says scene=replay).
    (battle.hits||[]).forEach(function(h){if(ArmorInspectorData.sceneHit)h=ArmorInspectorData.sceneHit(h,'snapshot',battle).hit;var key=battle.id+'/'+h.id+'/'+(rev||ArmorCrits.key(h));if(verdictDone[key]||(only&&only.indexOf(h.id)===-1)||!(h.points||[]).some(function(p){return p.status==='resolved';}))return;verdictDone[key]=true;added++;verdictQueue.push({battle:battle,hit:h,tag:tag,key:key,rev:rev||null});});
    if(tag&&added){var open=verdictOpen[tag]||(verdictOpen[tag]={id:battle.id,rev:rev,n:0,left:[]});open.n+=added;}
    // The hits on one set of target models go one after another (stable: the groups in the order they first
    // appear, the hits of a group in queue order). local-data.js keeps the last sixteen models, and a queue in
    // hit order read the same model files again and again as the targets alternated. Written out here and not
    // as a helper: tools/verdicts_offline.cjs cuts this function out of the page as it stands.
    var groups=Object.create(null),count=0;
    verdictQueue=verdictQueue.map(function(job,i){var models=((job.hit.target||{}).parts||[]).map(function(p){return p.modelKey||'';}).join(',');
      if(groups[models]===undefined)groups[models]=count++;return [groups[models],i,job];})
      .sort(function(a,b){return a[0]-b[0]||a[1]-b[1];}).map(function(t){return t[2];});
    verdictStatus();if(!verdictTimer)verdictTimer=setTimeout(drainVerdicts,0);
  }
  // ONE HIT A STEP, AND NO WAITING FOR THE USER (04.10). The pass used to wait 150 ms between two hits and for as long as the
  // scene was "busy" - a drag, the cursor over it, the aim loop of ⌖ alive (it said so every frame): his battle of 104 hits
  // took 74.9 s in the game, 60 s of it waiting. Measured in the client's own browser (outputs/stats-log-pass-2026-10-04.md):
  // a hit costs the main thread under a millisecond (2.1 ms with no worker), and the frames of an orbit are the same with
  // the pass running flat out as without it. So nothing the user does holds it - not the pointer, not the aim loop; only a
  // hidden page waits. The step is paced all the same: a hit starts VERDICT_STEP ms after the one before it (about 60 a
  // second, a battle of 100 hits in two seconds) - what the game pays for a burst of several hundred console lines a second
  // into game.log is not known. A plain timer, so the pass runs when no frame is drawn. Its own time on the main thread is
  // told to the frame loop (BullbaFrame.note 'verdicts'): the line `Bullba Hits frames` names it if it ever holds a frame.
  function drainVerdicts(){
    verdictTimer=null;if(verdictBusy||!verdictQueue.length||!window.ArmorViewer||!window.ArmorBallistics)return;
    if(document.hidden){verdictTimer=setTimeout(drainVerdicts,150);return;}
    verdictBusy=true;
    var job=verdictQueue.shift(),battle=job.battle,hit=job.hit,started=Date.now(),complete=true;
    var F=window.BullbaFrame&&window.BullbaFrame.note?window.BullbaFrame:null;
    ArmorInspectorData.sceneFor(battle,hit).then(function(data){
      // A scene without all its models (one still on its way, one that could not be read) is not this hit's last word.
      if(data.geometryIncomplete){complete=false;return;}
      var at=F?F.now():0;
      // A hit whose shell the record does not name is logged with the shell THE PAGE WOULD SHOW - the one
      // ArmorShotContext.assume picks (the shells of the hit's own type, the damage band, then the deepest
      // penetration) - not with the first of the list, which was a different shell from the one on screen
      // and made the guessed lines of the Statistics log disagree with the view. Still marked as a guess.
      // The damage window of the assumed shell is taken at the hit's own range, the one prepareShell hands it
      // too: a Polish APCR's alpha falls off with it, and the window at the muzzle threw the right shell out.
      // The chooser is web/shot-shell.js's (recorded, 19.11.2026: shared with the replay viewer's shot view): ArmorShotContext.pick,
      // the same shell prepareShell shows - of the hit's type, else of its calibre, else the first.
      var rec=BullbaShotShell.recorded(hit,battle,targetFactor(hit)),context=rec.context,shell=rec.shell;
      // A flat engine (one leaf, no kd-tree): the tree would cost far more to build than the one to three rays
      // cast through it here save, and the verdicts are the same. Built and cast in the page's worker when there is one
      // (ArmorViewer.verdictsFor, 28.09: the build was the pass's cost on the frame), else here.
      if(!shell)return;
      var cast=ArmorViewer.verdictsFor(data,ArmorViewer.points(hit,context),shell);
      if(F)F.note('verdicts',at);
      return cast.then(function(list){
        var at=F?F.now():0,book=verdictBook[battle.id];
        list.forEach(function(v){verdictLine(battle.id,hit,v,shell,context.index>=0?'auto':'auto-shell-guess',data);});
        if(book&&book.rev===job.rev)book.n+=list.length;   // a revision the queue has dropped is not counted
        if(F)F.note('verdicts',at);});
    }).catch(function(e){complete=false;if(window.console)console.warn('Bullba Hits verdict: hit '+hit.id+' skipped: '+e.message);})
      .then(function(){
        verdictBusy=false;
        // The books of the battle's revision: a hit that could not be finished is named, and may be queued again; the
        // last hit through tells the page (verdictSaved). A revision the queue has dropped meanwhile has no books.
        var open=job.tag?verdictOpen[job.tag]:null;
        if(open){if(!complete){open.left.push(hit.id);delete verdictDone[job.key];}
          if(--open.n<=0){delete verdictOpen[job.tag];if(verdictSaved)verdictSaved(open);}}
        verdictStatus();
        // The pass has nothing left: the worker drops the models it was sent for it (sent again with the next battle's).
        if(verdictQueue.length)verdictTimer=setTimeout(drainVerdicts,Math.max(0,VERDICT_STEP-(Date.now()-started)));else ArmorBallistics.release('models');});
  }
  // Header line: the points written for the battle that is open - by this pass, or by an earlier one whose mark says so -
  // and, while the pass runs, how many hits are still queued; the (i) explains what it is for.
  function verdictStatus(){var e=$('connection');if(!e)return;var book=current?verdictBook[current.id]:null;
    e.textContent='Statistics log'+(book?' \u00b7 '+book.n+' points':'')+(verdictQueue.length?' \u00b7 checking '+verdictQueue.length+' more':'');}
  // THE MARK "ALREADY WRITTEN" (04.10, the user: never compute again what is computed). One object in localStorage,
  // bullba-verdicts: {v, stamp, battles: {<battle id>: {r, n, left}}} - r the revision of the battle's file the pass went
  // through, n the points it wrote, left the hits it could not finish (a scene without all its models). What a line is made
  // of decides what the mark must not outlive: the battle's file (its revision: new when the mod wrote other bytes - a
  // battle prepared again, fill-ins, a model's key), the page's build and the records' build (the stamp; another one drops
  // every mark). A battle whose index row has no revision is never marked. Kept here, outside the functions of the pass:
  // tools/verdicts_offline.cjs cuts those out, and has no store. No localStorage, or one that throws: no mark is read or
  // written and every opening checks its battle, as before 04.10. Losing the store (the game's update of 01.10 wiped the
  // browser's profile) costs one pass over a battle that is opened again.
  var VERDICT_STORE='bullba-verdicts';
  function verdictStamp(){return pageVersion()+'|'+(recordsVersion||'-');}
  function verdictMarks(){
    try{var s=JSON.parse(window.localStorage.getItem(VERDICT_STORE));if(s&&s.v===1&&s.stamp===verdictStamp()&&s.battles&&typeof s.battles==='object'&&!Array.isArray(s.battles))return s;}catch(e){}
    return {v:1,stamp:verdictStamp(),battles:{}};
  }
  verdictSaved=function(open){
    var book=verdictBook[open.id];if(!open.rev||!book||book.rev!==open.rev)return;
    try{var s=verdictMarks(),row={r:open.rev,n:book.n};if(open.left.length)row.left=open.left.slice();
      s.battles[open.id]=row;
      // The marks of battles that are no longer in the list go with them.
      if(battleSummaries.length)Object.keys(s.battles).forEach(function(id){if(!battleSummary(id))delete s.battles[id];});
      window.localStorage.setItem(VERDICT_STORE,JSON.stringify(s));}catch(e){}
  };
  // The battle just read, for the pass: all of it, or - its revision already marked - nothing but the hits left for later;
  // the header then takes the battle's points from the mark.
  function logBattle(battle,rev){
    var mark=rev?verdictMarks().battles[battle.id]:null;
    if(!mark||mark.r!==rev||!(mark.n>=0))return queueVerdicts(battle,rev);
    var book=verdictBook[battle.id];
    if(!book||book.rev!==rev)verdictBook[battle.id]={rev:rev,n:Number(mark.n)||0};
    if(Array.isArray(mark.left)&&mark.left.length)queueVerdicts(battle,rev,mark.left);else verdictStatus();
  }
  // THE SHOT RANGE (user, 24.09; audit VIEW-03): how far the shell flies - from the camera to the HIT POINT, not to the
  // orbit centre - which the shell, the panels, the map and the verdict line are all taken at. The viewer owns the figure
  // (viewer.shotRange); switching the orbit centre keeps the camera and so keeps it.
  function shotRange(){return viewer?viewer.shotRange():100;}
  function shotStats(){
    if(sceneBuild)return;   // a scene half built: its finisher (sceneShown) takes the figures once
    var choice=$('shell-choice').value,c=choice.indexOf('saved:')===0?candidates[Number(choice.slice(6))]:null;
    var range=shotRange();
    var pen=Number($('penetration').value),cal=Number($('caliber').value),alphaValue=$('alpha').value,pool=manualPool();
    // 28.11 (BACKLOG 132): on the recorded line the shell first flew through the map objects the replay says it broke
    // (shot-context.js passedObjects, the replay viewer's shotObjects; shot-shell.js onPath) - not on a pinned line, which
    // is not the shot's path; the circles below keep the plain shell
    var pinned=!!(viewer&&viewer.pinned),shell=shellAt(c,choice,pen,cal,range,activeHit,pool,alphaValue),
      lineShell=shell&&!pinned?BullbaShotShell.onPath(shell,ArmorShotContext.passedObjects(current,shotContext&&shotContext.tracer)):shell,
      r=viewer&&viewer.shotProbability(lineShell),output=$('shot-chance');
    // the same objects drawn as signs on the hit line (viewer.js setPathObjects): the list the chip below counts
    if(viewer)viewer.setPathObjects(lineShell&&lineShell.outer);
    var line=armorLine(r,shell?shell.penetration:null,range,{shell:lineShell,hit:pinned?null:activeHit});fillPanel('shot',line,shell&&shell.alpha);
    // A shell of a gun picked on the characteristics panel (24.09) is not the record's: the Statistics log keeps one
    // line per point and shell TYPE (tools/verdicts_from_log.py), and another gun's AP would take the recorded AP's place.
    if(!(c&&c.emuGun)){logVerdicts(shell);compareScenes(shell);}
    // The tile's own tooltip says what its number is before it says where the line comes from.
    $('shot-panel').title=(damageView?'Expected damage on the hit line\nPer shot, as a share of the shell’s alpha:\n• Penetration: the chance × alpha\n• No penetration: the reconstructed non-penetration damage\nThe expectation the shot had, not the rolled RNG: the record holds what it did.':shotPanelTitle)+markNote(shell&&shell.alpha);
    aimTitle();
    output.title=!r?'No parameters or the pose changed':pinned?'Along the pinned line from the current view':'Along the saved line\n• Flight: ≈ '+Math.round(range)+' m\n• Nominal penetration: '+Math.round(shell.penetration)+' mm';
    // The ring on screen is part of the key: a pinned point and the user's first emulated shot both take
    // the recorded rings away, and the line that describes them has to go with them.
    var ringShown=!!(viewer&&viewer.savedAimShown&&viewer.savedAimShown());
    paintDiscNote(ringShown);paintHitMarks();
    // The STANDING ring is the reticle of a shot that was fired at its OWN range: its figure is taken with
    // the shell at that range, never at the one the Distance slider happens to stand on (user, 22.09 - the
    // tile blinked and was recomputed on every move of a slider that changes nothing for it). Only a saved
    // candidate has a penetration that falls off with range at all, and the same object is reused whenever
    // the two ranges agree, so no shell is built twice.
    var ringRange=viewer&&viewer.recordedDistance>0?viewer.recordedDistance:range;
    var ringShell=c&&ringRange!==range?shellAt(c,choice,pen,cal,ringRange,activeHit,null,alphaValue):shell;
    // The key is built from the RING's shell, so the probe distance is not in it. The pose is (the integral
    // is refused off the rest pose), the ring's visibility is, and damageView is: the figure is formatted
    // as a share of alpha or as a chance, so a Display switch alone must rebuild it (inspection, 20.09).
    var key=JSON.stringify(ringShell)+'|'+(viewer?viewer.turretAngle+','+viewer.gunAngle:'')+'|'+ringShown+'|'+damageView;
    if(viewer&&(totalKey!==key||totalEngine!==viewer.engine||totalAim!==viewer.savedAim||totalEstimate!==viewer.estimateAim)){
      totalKey=key;totalEngine=viewer.engine;totalAim=viewer.savedAim;totalEstimate=viewer.estimateAim;window.clearTimeout(totalTimer);
      // No ring on screen, or no shell to fire into it: there is genuinely no figure and the tile goes away.
      // While one is being RECOMPUTED the old figure stands (user, 22.09: a tile that blanks for 100 ms and
      // comes back reads as a fault) - the integral below replaces it the moment it has an answer.
      // In damage mode that figure is a share of alpha: the mean expected damage over the circle, misses
      // counted as 0, divided by what one shot of this shell can do.
      if(!(ringShell&&ringShown&&(viewer.savedAim||viewer.estimateAim))){if(aimRecorded){aimRecorded=null;paintCircleLines();}}
      else if(viewer.savedAim)totalTimer=window.setTimeout(function(){var v=viewer.savedAimProbability(ringShell);
        aimRecorded=v?Object.assign(circleFigure(v,ringShell),{kind:viewer.savedAim&&viewer.savedAim.kind==='fired'?'fired':'saved'}):null;paintCircleLines();},100);
      // A hit with no reticle of its own: the dashed nominal ring is the one on the model, so the figure is
      // printed for THAT ring and its tooltip says it is an estimate with it.
      else totalTimer=window.setTimeout(function(){var v=viewer.estimateAimProbability(ringShell);
        aimRecorded=v?Object.assign(circleFigure(v,ringShell),{kind:viewer.estimateAim&&viewer.estimateAim.rebuilt?'rebuilt':'estimate'}):null;paintCircleLines();},100);
    }
  }
  // The legend of an own shot's recorded circles (user, 24.09): up to three, each named by how it differs. `ring` and
  // `disc` are the viewer's (setShotContext); aimTitle() composes the words, so they follow the Shot ring switch
  // (review 24.09): with the ring off, `disc` is null here and neither the thick ring nor the ⚠ is named.
  // Since 12.11 (BACKLOG 82) each circle also says where it came from: the recorder's snapshot in the battle, or the replay
  // (ring.source / disc.from, set by the viewer from ArmorShotContext.resolve); a replay-made battle's shot that has both
  // gets the mod's comparison of the two (replayAim.comparison) as its own group.
  function ringLegend(ring,disc){
    var out=[],rebuilt=!!(ring&&ring.source==='replay');
    if(ring){
      out.push('• ● Solid: your reticle as you pressed fire'+(rebuilt?' - rebuilt from the replay, approximate (no snapshot of this shot)':''));
      if(ring.server!==false)out.push('• ◌ Dashed: the server’s marker at that press'+(rebuilt?' - from the replay':''));
      else if(rebuilt)out.push('• No dashed ring: the replay does not hold the server’s marker at this press');
    }
    if(disc){
      out.push('• ◯ Thick dashes: where the server’s gun pointed as the shell left; the shell falls inside it');
      out.push('• This shell: '+disc.q.toFixed(2)+' of the thick circle’s radius from its centre');
      // BACKLOG 173 (13.12): the update is ArmorShotContext.serverShot's pick - the one before the shot or the one after it
      var picked=shotContext&&shotContext.serverShot;
      if(picked&&picked.source==='replay')out.push('• Thick: the server’s update the shell left by, read from the replay');
      if(disc.from==='after')out.push('• Thick: the server’s update just after the shot - the one this shell left by');
      if(ring)out.push('• Outside the thin, inside the thick: the aim was right, the delay moved the shot');
    }else if(ring&&!(viewer&&viewer.discAim)){
      var withheld=viewer&&viewer.discWithheld;
      out.push(withheld&&withheld.why?'• No thick ring: the record does not tell which aim update this shell left by (⚠ beside this tile)'
        :'• No thick ring: the record does not hold the server’s aim at the shot');
    }
    out.push('• All at the impact point; only the Cyan circle moves');
    var check=ringCheck(ring,disc);
    return out.join('\n')+(check?'\n\n'+check:'');
  }
  // The replay against the battle's snapshot for this shot (the mod's replayAim.comparison: centre gap in the snapshot's
  // radii and metres, the replay's size over the snapshot's), only when both exist - the drawn rings are the snapshot's.
  function ringCheck(ring,disc){
    var cmp=shotContext&&shotContext.replayAim&&shotContext.replayAim.comparison;
    if(!cmp||!(ring&&ring.source==='snapshot'||disc))return '';
    function figure(c){if(!c)return null;if(c.same)return 'the same';
      var parts=[];if(Number.isFinite(c.centreRadii))parts.push('centre '+c.centreRadii.toFixed(2)+' radius'+(Number.isFinite(c.centreMetres)?' ('+c.centreMetres.toFixed(2)+' m)':'')+' off');
      if(Number.isFinite(c.sizeRatio))parts.push('size ×'+c.sizeRatio.toFixed(2));return parts.length?parts.join(', '):null;}
    var lines=[],solid=ring&&ring.source==='snapshot'?figure(cmp.clientMarker):null,dashed=ring&&ring.source==='snapshot'&&ring.server!==false?figure(cmp.serverMarker):null;
    if(solid)lines.push('• Solid: '+solid+(cmp.clientMarker.same?'':' (the replay’s is approximate)'));
    if(dashed)lines.push('• Dashed: '+dashed);
    if(disc&&cmp.disc)lines.push('• Thick: '+(cmp.disc.same?'the same update in both':'a different update in the snapshot'));
    return lines.length?'The replay against the battle’s snapshot\n'+lines.join('\n'):'';
  }
  // The ⚠ beside the circle tile (user, 24.09; since 13.12.2026, BACKLOG 173): this own shot has NO thick ring because the
  // record does not tell which server aim update the shell left by (ArmorShotContext.serverShot: update null, `why`; the viewer keeps it as discWithheld). Until
  // 13.12 such a shot got the older update's ring marked "one tick uncertain" (4 to 5 such shells in 10 fell outside it);
  // now none is drawn and the ⚠ says why. Shown with the ring only: not with the recorded rings away (a pinned point, the
  // first emulated shot), not with the shot ring switched off. One attribute write per real change; the words are
  // composed once per hit, not per call. The figures are the 13.12 measurement (outputs/thick-circle-outside-2026-12-12.md §9).
  var discNoteShown=null,discNoteFor=null;   // null: the first call writes the state, whatever the markup said
  function paintDiscNote(ringShown){
    var e=$('shot-disc-stale');if(!e)return;
    var s=viewer&&viewer.discWithheld,show=!!(ringShown&&s&&!viewer.discAim&&viewer.discOn);
    if(show&&discNoteFor!==s){discNoteFor=s;
      var why=s.why==='turned'?'• The server’s gun turned '+(Number.isFinite(s.turn)?s.turn.toFixed(2):'?')+' of the circle’s radius between its update before this shot and the one after it'+
          '\n• Recorded single shots like this left by the earlier update in most cases, by the later one about 1 in 25'
        :s.why==='moved'?'• Neither the update before this shot nor the one after it stands at the shell’s origin (the gun moved '+s.gap.toFixed(2)+' m in that tick)'
        :s.why==='salvo'?'• '+s.salvo+' shells left at this one instant: on recorded salvos 1 shell in 5 fell outside the circle'
        :s.why==='tiny'?'• The server’s dispersion angle here is under 0.0001 rad (siege mode): on recorded shots like this 4 of 27 fell outside a circle that small'
        :'• This battle was made from the replay by an older version, which kept one update per shot; battles made from now on keep the update before the shot and the one after it';
      e.title='Shot ring: no thick circle\nThe record does not tell which aim update this shell left by.\n\n'+why;}
    if(show!==discNoteShown){discNoteShown=show;e.hidden=!show;}
  }
  // The game's oddities of this hit (shot-line-true, user 24.09; outputs/wg-mechanics-check-2026-09-24.md §4, §6, §10), two
  // marks on the hit-line panel's title row, from what the viewer built for the hit (shotPath, shooterHeight) - read here,
  // never kept. Shown with the recorded line only (not over a pinned point, a turned turret or the first emulated shot).
  // POSE_GAP_MARK: the pose mark shows when the recorded point stands more than this from the server's contact S (metres;
  // the user's to change after seeing it). 0.5 m (review 24.09): 21 % of the hits with a tracer; 0.3 m marked 32 %,
  // 0.75 m 13 %, 1 m 9 %. A standing target gives 1-2 cm. The height mark's own threshold is the viewer's (shooterHeight
  // .below, HEIGHT_MARK), because the world-level square follows it too.
  // Words composed once per hit, whether or not the line is on screen then; one attribute write per real change.
  var POSE_GAP_MARK=.5,hitMarksFor=null,hitMarksShown=[null,null];
  function heightWords(h){
    var depth=-h.grid,w=h.world,lean=-h.tilt,deg=(h.angle*180/Math.PI).toFixed(1),m=function(x){return Math.abs(x).toFixed(1)+' m';};
    var out=['Shooter below the tracks: '+m(depth),'The shot came from '+m(depth)+' below the plane this vehicle’s tracks stand on.'];
    // The depth splits into the shooter's real height against the vehicle's base (world) and what the vehicle's lean adds
    // (lean = depth + world). Worded so no part ever reads larger than the whole: when the shooter really stood higher,
    // the lean is all of the depth and the world line says he was higher.
    if(w>-.05)out.push('• All of it is this vehicle’s lean ('+deg+'°): in the world the shooter stood '+(w<.05?'level with':m(w)+' higher than')+' its base');
    else{out.push('• In the world: the shooter stood '+m(w)+' lower than this vehicle’s base');
      if(lean>=.05)out.push('• The vehicle’s lean ('+deg+'°) adds '+m(lean));
      else if(lean<=-.05)out.push('• The vehicle’s lean ('+deg+'°) hides '+m(lean)+' of that');}
    if(h.angle>=Math.PI/180)out.push('• Dashed square: the world’s level through the tracks');
    out.push('','The grid is the vehicle’s own tracks, not the ground: the map’s terrain is not recorded.');
    return out.join('\n');
  }
  function paintHitMarks(){
    var gapEl=$('pose-gap'),hEl=$('shooter-height');if(!gapEl||!hEl)return;
    var path=viewer&&viewer.shotPath,shown=!!(path&&viewer.recordedShown()),height=path?viewer.shooterHeight():null;
    // The scene rebuilt at the server's moment (path.exact, 20.11) is not the game's drawing: no pose gap to name.
    var showGap=shown&&!path.exact&&path.gap>POSE_GAP_MARK,showH=!!(shown&&height&&height.below);
    if(path&&hitMarksFor!==path){hitMarksFor=path;
      var deg=path.angle*180/Math.PI;
      gapEl.title='Pose diverged: '+path.gap.toFixed(2)+' m\nThe server hit this vehicle '+path.gap.toFixed(2)+' m from where the game drew it at that moment.'+
        '\n• Why: the game draws vehicles about 0.2 s late, and the server checked the hit on a pose up to 0.2 s apart'+
        '\n• Along the hull: '+path.along.toFixed(2)+' m'+(path.along>.7*path.gap?' (it was moving)':'')+
        (deg>=1.5?'\n• Turned: the tracer meets the recorded line at '+deg.toFixed(1)+'°':'')+
        '\n\n• Here: the cross stays on the armour where the server hit; the flight is shifted onto it, its start off the gun by as much'+
        '\n• In the game: the hit looked off by as much, and the tracer came from the shooter as drawn, late too';
      if(height){$('shooter-height-value').textContent=(-height.grid).toFixed(1)+' m';hEl.title=heightWords(height);}}
    if(showGap!==hitMarksShown[0]){hitMarksShown[0]=showGap;gapEl.hidden=!showGap;}
    if(showH!==hitMarksShown[1]){hitMarksShown[1]=showH;hEl.hidden=!showH;}
  }
  // BACKLOG 38: the target carried a leKpz Borkenkäfer mark at this hit (ArmorShotContext.markOf, on the resolved
  // context): every shell deals it ×1.1, ×1.15 with the marker's full skill tree - which the record cannot tell. The
  // figures on the panel are shares of the plain alpha, so they stand; what changes is the HP and the window of the
  // shell choice, and the tooltip says both. '' for every hit without an active mark.
  function markNote(alpha){
    var mk=shotContext&&shotContext.mark;
    if(!mk)return '';
    return '\n\n• leKpz Borkenkäfer mark: on the target at this hit, '+Math.ceil(mk.left)+' s left\n• Mark damage: every shell ×'+mk.low+
      ' (×'+mk.high+' with the marker’s full skill tree, which the record cannot tell)'+(alpha>0?' - '+Math.round(alpha*mk.low)+'…'+Math.round(alpha*mk.high)+' HP for this shell’s '+Math.round(alpha):'')+
      '\n• Shares here: of the plain alpha, so they stand';
  }
  // The tail of the recorded ring's tooltip: which circles this hit has and how the figure over them is
  // sampled. The toolbar box that used to carry this text together with the figure is gone (user, 22.09:
  // the number lives on the tile at the right edge and the (i) beside it did nothing), so the sentence
  // moved onto that tile. The status half is written once per hit by display(), the mode half changes with
  // the Display setting - composed HERE, once, because the tile's tooltip is rewritten on every repaint.
  // aimLegend: the hit on screen has recorded circles, whose legend (ringLegend) aimTitle composes; aimStatus the
  // words of a hit without them (the nominal estimate, or why there is no circle).
  var aimStatus='',aimLegend=false,aimExtra='',aimModel='',shotPanelTitle=$('shot-panel').title;
  // The points of another vehicle's circle estimated from the replay (BACKLOG 82, 12.11; viewer.setRebuiltEstimate, the
  // mod's replay_aim_other.py): what is meaningful in it and what it rests on, from the block on the shooter's tracer.
  // The figures are the measurement's (outputs/aim-circles-other-vehicles-2026-11-12.md, 201 own shots treated as another
  // vehicle's): the shell's left/right place in the circle follows the truth (correlation 0.69), its up/down place hardly
  // (0.26; 0.39 with several shots from one stop); the size 0.77-1.30 of the true one; the centre 0.31 R off at the median.
  function rebuiltStatus(e){
    var b=e.block||{},s=b.shell||{},basis=b.basis||{},band=(b.uncertainty||{}).sizeBand||[.77,1.3],right=Number(s.right)||0;
    var side=Math.abs(right)<.05?'on the line of the shooter’s aim':Math.abs(right).toFixed(2)+' of the radius '+(right>0?'right':'left')+' of the shooter’s aim';
    var stop=basis.moving?'on the move':basis.shotsInStop>1?'standing, '+basis.shotsInStop+' shots from this place':'standing, one shot from this place';
    return ['• ◌ Dashed magenta, a dashed cross at the estimated aim: ⌀ '+(e.radius*2).toFixed(2)+' m at '+Math.round(e.range)+' m',
      '• Left / right of the aim is meaningful: this shell went '+side,
      '• Up / down is not: the height of the aim comes from the shells themselves'+(basis.shotsInStop>1?' (weakly helped by the other shots from this place)':''),
      '• Size within about ±25 %: a typical crew and equipment assumed (the true circle was '+band[0]+'–'+band[1]+' of it in tests)',
      '• Centre about a third of the radius off the true aim at the median',
      '• Rests on: the gun’s track from the replay ('+(basis.case||'?')+', gun '+(basis.gun||'?')+', '+stop+'), this shell, the vehicle’s '+(basis.shotsOfVehicle||1)+' estimated shot(s) of the battle'].join('\n');
  }
  function aimTitle(){
    var status=aimLegend&&viewer?ringLegend(viewer.ringAim,viewer.discOn?viewer.discAim:null):aimStatus;
    aimExtra=status?'\n\n'+status:'';
    aimModel='\n• '+BullbaArmorLine.circleModel(damageView,ArmorBallistics.aimProfile().label);
  }
  // The heading row has no space for the full wording: the label reads “Pen.” and the sentence lives in its title.
  // A saved shell's field holds the client's first value, which holds up to 50 m and falls off beyond (BACKLOG № 32).
  function penLabel(near){var e=$('penetration-label');e.textContent='Pen.';e.title=near?'Penetration up to 50 m, mm\nFalls off with the distance.':'Penetration at target, mm';}
  function selectShell(){
    var index=$('shell-choice').value,c=index.indexOf('saved:')===0?candidates[Number(index.slice(6))]:null;
    var point=(activeHit&&activeHit.points||[]).find(function(p){return p.caliber>0;});
    if(!c){manualPen=$('penetration').value||manualPen;manualAlpha=$('alpha').value||manualAlpha;} // a manual shell keeps what was on screen
    $('penetration').value=c?c.penetration100:manualPen;$('caliber').value=c?c.caliber:point?point.caliber:100;
    // The alpha field (user, 22.09). A saved shell shows the record's own alpha; a manual type keeps the
    // number the user last typed, and starts from the alpha of the shooter's own shell of that type when
    // he has typed none - the same borrowing shellAt does, so the field shows what is really being used.
    if(c)$('alpha').value=c.alpha>0?Math.round(c.alpha):'';
    else{
      if(!(Number(manualAlpha)>0)){var lend=manualDamageFrom(activeHit,index,manualPool());manualAlpha=lend?String(Math.round(lend.alpha)):'';}
      $('alpha').value=manualAlpha;
    }
    penLabel(!!c);updateShell();
  }
  function updateShell(){
    var choice=$('shell-choice').value,c=choice.indexOf('saved:')===0?candidates[Number(choice.slice(6))]:null;
    var penetration=Number($('penetration').value),caliber=Number($('caliber').value),valid=!!choice&&penetration>0&&penetration<=3000&&caliber>0&&caliber<=1000;
    var alphaField=$('alpha').value,alpha=Number(alphaField);
    var distance=shotRange(),shell=shellAt(c,choice,penetration,caliber,distance,activeHit,manualPool(),alphaField);
    // An edited alpha is an edit like an edited penetration or calibre: the shell stops being the record's.
    var edited=c&&(penetration!==c.penetration100||caliber!==c.caliber||(alpha>0?Math.round(c.alpha)!==Math.round(alpha):c.alpha>0));
    var actual=shotContext&&choice==='saved:'+shotContext.index&&!edited;
    // The shell the page assumed for a hit whose own is not known: its own marker, never the hit's ●.
    var assumed=!actual&&!edited&&shotContext&&shotContext.index<0
      &&(shellAssumed>=0?choice==='saved:'+shellAssumed:!c&&!!shotContext.kind&&choice===shotContext.kind);
    var browsing=ownGunScene(activeHit);
    // The caption band under the fields is gone (user, 18.09: the line read as noise). Its sentence is now the
    // title of the shell group, and the two states that are a warning keep their words in #parameters-notice.
    // A manual shell says whose alpha it is using: the type, the penetration and the calibre are the user's,
    // the damage side is the shooter's own shell of that type (user, 22.09).
    // Tooltip markup (tooltips.js): the shell's source is the heading, its figures are points.
    var lent=!c&&shell&&shell.alpha>0?'\n• Alpha: of the shooter’s '+(shell.alphaFrom||'shell'):'';
    var source=!choice?'Pick a shell':!valid?'No penetration in the record':(actual?'● From the hit':assumed?'◌ Assumed shell\nThe record does not name this shot’s shell.'+shellAssumedNotes.map(function(n){return '\n• '+n;}).join(''):c?(browsing?'● Shooter’s shell':'◇ Comparison'):'◇ Manual')+'\n• Penetration: '+Math.round(shell.penetration)+' mm at target, ±'+Math.round(shell.randomization*100)+'%'+lent+(shell.alphaNear>0?'\n• Alpha at target: '+Math.round(shell.alpha)+' HP':'');
    // The alpha field says the same about a shell whose damage falls off with the distance (damageMutable).
    var alphaTitle='Shell alpha, HP\nThe damage figures are shares of it.'+(shell&&shell.alphaNear>0?'\n• Falls off with the distance: the field holds it up to 50 m; '+Math.round(shell.alpha)+' HP at '+Math.round(distance)+' m':'');
    $('alpha-label').title=alphaTitle;$('alpha').title=alphaTitle;
    // Damage mode says out loud that the non-penetration part is a reconstruction; without an alpha in the
    // record the old sentence stands, because then nothing but the penetration is drawn anyway. Only an HE shell says it.
    var he=(c?c.kind:choice)==='HIGH_EXPLOSIVE',damageNote=!he?'':shell&&shell.alpha>0?'\nHE non-penetration damage: a reconstruction (ratio law), not a confirmed server formula.':'\nHE: penetration only, no blast damage.';
    var sourceTitle=source+(shotContext&&shotContext.source?'\n• Record: '+shotContext.source:'')+'\nNominal penetration at the current distance, not the rolled RNG.'+damageNote;
    $('shell-choice').title=sourceTitle;if(shellGroup)shellGroup.title=sourceTitle;
    document.querySelectorAll('[data-shell]').forEach(function(b){b.setAttribute('aria-pressed',String(b.dataset.shell===choice));});
    var kind=c?c.kind:choice;document.querySelectorAll('#shell-types [data-kind]').forEach(function(b){b.setAttribute('aria-pressed',String(b.dataset.kind===kind));});
    paintShellLine(c,kind,sourceTitle);
    // 'chance' and 'damage' both colour the armour on the same palette and share every check below; only the
    // labels differ. A record without an alpha cannot be coloured by damage: the page falls back to the chance
    // and says so where the missing-parameter notice already is.
    var mode=$('armor-mode').value,mapMode=mode!=='parts';
    damageView=mode==='damage'&&!!(shell&&shell.alpha>0);
    var noAlpha=mode==='damage'&&valid&&!damageView;
    $('parameters-notice').textContent=noAlpha?'No damage data in this record — showing penetration chance':!choice?'Pick a shell — the record holds more than one match.':!valid?'No penetration in the record — enter the penetration and calibre to colour the model.':'Pick a shell or enter penetration and calibre to colour the model.';
    // The colour legend is gone from the scene (user, 20.09): the corner it stood in is free, and the
    // colours are read off the panels, which print the figure itself.
    $('track-overlay-note').classList.toggle('classic',$('palette').value==='classic');$('parameters-notice').hidden=!mapMode||(valid&&!noAlpha);
    $('penetration').setAttribute('aria-invalid',String(mapMode&&!(penetration>0&&penetration<=3000)));$('caliber').setAttribute('aria-invalid',String(mapMode&&!(caliber>0&&caliber<=1000)));
    // The alpha may be left empty - that is "no alpha", not a mistake - but a number outside 1..5000 is one.
    $('alpha').setAttribute('aria-invalid',String(!!alphaField&&!(alpha>0&&alpha<=5000)));
    $('probe-chance').textContent='—';$('probe-chance').style.color='';$('probe-extra').replaceChildren();$('probe-details').replaceChildren(node('span','Hover over the armour','placeholder'));
    staleEstimate();if(viewer)viewer.configure(shell,mapMode,$('palette').value,mode);
    // The Target switches ask the viewer which shell is drawn: after configure, so they answer the shell set here, not the
    // one before it (BACKLOG 177, D-143: shown for an AP shell, gone at the first pick, never back).
    modsVisible();
    shotStats();updateAim();
    paintFun();   // the health bar is painted on the chance scale, so a palette or Display change repaints it
    ttxShellChanged();   // the characteristics panel's DPM and shell row follow the shell - only when it changed
  }
  var shellGroup=$('shell-line');
  // THE SHELL LINE (BACKLOG 175): after the icons the chosen shell's marking - its name, or "Manual <kind>" for figures by hand -
  // and at the line's end ONE kind sign ("AP ▾", the kind switch's own look) that opens the four kinds (#shell-kind-menu).
  function shellLineWords(c,kind){return {name:c?c.name:kind&&shellNames[kind]?'Manual '+shellNames[kind]:'Pick a shell',kind:shellNames[c?c.kind:kind]||''};}
  function paintShellLine(c,kind,why){
    var w=shellLineWords(c,kind),name=$('shell-name'),sign=$('shell-kind');
    if(name.textContent!==w.name)name.textContent=w.name;
    name.title=(c?c.name+'\nThe shell in use.':'Manual shell\nThe figures as entered, with the laws of its kind.')+(why?'\n\n'+why:'');
    if(sign.getAttribute('data-kind')===w.kind)return;
    sign.setAttribute('data-kind',w.kind);sign.replaceChildren(document.createTextNode(w.kind||'Type'),node('span','▾','shell-caret'));
  }
  var ricochetTint=.5; // the Ricochet tint row of Settings, 0 (off)..1.5; the panels' ricochet colours follow the map
  // Display = Expected damage, with a shell that carries an alpha: the panels read as a share of alpha and take their colours
  // from the same quantity the map is drawn with. Set by updateShell, read everywhere the numbers are written.
  var damageView=false;
  // Mean expected damage over a circle, in HP, read as a share of the current shell's alpha. The samplers
  // in viewer.js still work in HP - that is what a ray returns and what the Statistics log compares with the
  // server - and only the display divides by alpha.
  // Expected damage as a share of alpha. The shell is the one on screen unless a caller hands in the very
  // shell the figure was sampled with (the hit-line panel builds its own at the recorded range).
  function damagePct(hp,shell){var s=shell||(viewer&&viewer.shell);return Math.round(s&&s.alpha>0?Math.max(0,Math.min(100,100*hp/s.alpha)):0);}
  function chanceRgb(r){return 'rgb('+ArmorBallistics.color(r,$('palette').value,ricochetTint,damageView?'damage':'chance').map(function(v){return Math.round(v*255);}).join(',')+')';}
  // The share of alpha and the damage chips: web/armor-line.js (BullbaArmorLine, 20.11.2026: shared with the replay viewer's
  // shot view), with the shell on screen.
  function damageShare(r){return BullbaArmorLine.damageShare(r,viewer&&viewer.shell);}
  function damageGroups(r){return BullbaArmorLine.damageGroups(r,viewer&&viewer.shell);}
  // Compact reading of one ballistic result: the chance first, then the numbers that explain it.
  // One ballistic result as readable groups: chance, then "pen" and "effective ← nominal ∠ angle" side by side (12.11, BACKLOG
  // 91: the angle sign, not a dash, binds the plate to its angle; the penetration next to the armour it is read against),
  // then screens.
  // `of` (12.10): {shell, hit} - the shell the line was judged with and, on the recorded line, its hit - for the track chip.
  function armorLine(r,pen,range,of){
    var line=armorLineOf(r,pen,range),track=r?trackGroup(r,of||{}):null;
    if(track)line.groups.push(track);
    return line;
  }
  // The line's words: web/armor-line.js (BullbaArmorLine.line, 20.11.2026: the same reading for the replay viewer's pinned point).
  function armorLineOf(r,pen,range){
    return BullbaArmorLine.line(r,pen,range,{damage:damageView,shell:viewer&&viewer.shell,rgb:chanceRgb,prefabTitle:prefabTitle,
      parts:viewer&&viewer.loadedData&&viewer.loadedData.hit&&viewer.loadedData.hit.target?viewer.loadedData.hit.target.parts:null});
  }
  // THE TRACK UNDER THE POINT (12.10, user: what it takes to break a track). When the first plate a line meets is a track,
  // the panel gets one chip of FACTS: what the track takes at that spot and what the shell deals. What is known and from where
  // (outputs/modules-research-2026-10-12.md, WoT-Base KNOWLEDGE-mechanics 12.10):
  //   - a track with armour takes the shell's ALPHA, rolled like any damage (vehicles._readArmor: damageKind 'armor');
  //   - its durability is the suspension's maxHealth (the target type's characteristics file, the TOP suspension) at the two
  //     driving wheels and TRACK_BULK times that along the rest - the XML's bulkHealthFactor, 3.0 on 1775 of the 1776 chassis
  //     of client 2.4.0.2 and 5.0 on one (TRACK_BULK_OF). The game client does not load that figure (_readChassis reads it only
  //     off the client), so no file of the mod can carry it per vehicle: a constant here, checked against the XML on 12.10.2026;
  //   - the zone of a driving wheel: the client gives its SIZE (chassis.drivingWheelsSizes: front and rear, the wheel's radius
  //     x 2.2), not its place. MEASURED on the user's records (4828 hits with a track as the first contact): the size counted
  //     from the track's own end along the hull - the front size at the front end, the rear at the rear. Among the hits whose
  //     alpha breaks a track at a wheel on any roll and never elsewhere, 76 % broke it inside that distance (1384 hits) and
  //     13 % outside (1442); the step is at 0.95-1.05 of the size. The track's ends are the collision model's (trackSpan).
  // NO VERDICT (the same records): where "any roll breaks it" by these figures, 78 % of 1517 hits did - the share reaches
  // 100 % only from alpha = 2.2 x durability. The target's Improved Hardening multiplies a track's durability by 1.5, by 1.65
  // in a slot of its own category (TRACK_HARDENING: the client's optional_devices.xml, miscAttrs/chassisHealthFactor), and
  // 1.65 / 0.75 = 2.2; a record does not say what the target mounts, nor what damage its track already carries. So the chip
  // says what is known and the tooltip names what is not.
  var TRACK_BULK=3,TRACK_BULK_OF={'germany:G107_PzKpfwIII_AusfK':5},TRACK_HARDENING=[1.5,1.65],TRACK_ASK_MS=5000;
  function trackBulk(type){return TRACK_BULK_OF[String(type||'')]||TRACK_BULK;}
  // [lowest, highest] z of one track in the engine's frame (the vehicle's own with z mirrored: the FRONT end is the
  // lowest), kept on the engine that holds the triangles; null when the engine has no such track.
  function trackSpan(engine,part,material){
    var memo=engine.trackSpans||(engine.trackSpans={}),key=part+':'+material,span=memo[key];
    if(span===undefined){
      var lo=Infinity,hi=-Infinity;
      (engine.triangles||[]).forEach(function(t){if(t.part===part&&t.name===material){if(t.min[2]<lo)lo=t.min[2];if(t.max[2]>hi)hi=t.max[2];}});
      span=memo[key]=hi>lo?[lo,hi]:null;
    }
    return span;
  }
  // The characteristics file of the vehicle on screen, for its suspension: from the cache, else asked for once (readTtx -
  // the health bar's and the panel's own read when they have asked) and the hit line painted again when it comes.
  var trackAsked='',trackAskedAt=0;
  function trackFile(type){
    var id=type?typeId(type):'',file=id&&ttxCache?ttxCache[id]:null;
    if(file||!id||!TTX)return file||null;
    // A file that is not there is not asked for again on every move of the cursor over a track: once per vehicle, and
    // again after TRACK_ASK_MS (the cache keeps eight files; one dropped from it is read again).
    var now=Date.now();
    if(trackAsked!==id||now-trackAskedAt>TRACK_ASK_MS){trackAsked=id;trackAskedAt=now;readTtx(type).then(function(t){if(t&&viewer&&!sceneBuild)shotStats();});}
    return null;
  }
  // What is under the first contact of a judged line, when that is a track: {side, whole, bulk, zone, size} - the durability
  // at a driving wheel, the factor of the rest, and the zone the point is in ('front', 'rear' - within `size` metres of that
  // end - 'bulk', or '' when it cannot be told: no sizes in the file, no track in the model). null: not a track, a vehicle
  // with two pairs of tracks (which pair a face belongs to is not told apart here), or no figures for this vehicle.
  function trackFacts(r){
    if(!r||!viewer||!viewer.engine)return null;
    var b=r.bounce,first=((b?b.layers:r.layers)||[])[0],o=b?b.from:r.origin,d=b?b.along:r.direction;
    var m=first&&/^(left|right)Track$/.exec(String(first.material||''));
    if(!m)return null;
    var target=viewer.loadedData&&viewer.loadedData.hit&&viewer.loadedData.hit.target,type=target&&target.type?String(target.type):'';
    var file=trackFile(type),chassis=file&&file.modules&&file.modules.chassis,health=chassis&&chassis.health,whole=health?Number(health.maxHealth):0;
    if(!(whole>0)||(Array.isArray(chassis.pairsHealth)&&chassis.pairsHealth.length>1))return null;
    var out={side:m[1],whole:whole,bulk:trackBulk(type),zone:'',size:0};
    var sizes=chassis.drivingWheelsSizes,span=trackSpan(viewer.engine,first.part,first.material);
    if(Array.isArray(sizes)&&sizes.length===2&&sizes[0]>0&&sizes[1]>0&&span&&o&&d&&isFinite(first.distance)){
      var z=o[2]+d[2]*first.distance;
      if(z-span[0]<=sizes[0]){out.zone='front';out.size=Number(sizes[0]);}
      else if(span[1]-z<=sizes[1]){out.zone='rear';out.size=Number(sizes[1]);}
      else out.zone='bulk';
    }
    return out;
  }
  // What the record says of this hit's track: 'broken' with the track's name, 'held' when the battle's log of the vehicles'
  // public state is there and names no track at this hit, '' when the record cannot tell (no such log, not a recorded line).
  function trackRecord(hit){
    if(!hit||hit.synthetic||hit.vehicle||!Array.isArray(hit.points)||!hit.points.length)return {state:'',name:''};
    var item=ArmorCrits.items(hit).filter(function(it){return it.type==='track'&&it.state==='destroyed';})[0];
    if(item){var m=/^(left|right)Track/.exec(String(item.extra||''));return {state:'broken',name:m?m[1]+' track':'track'};}
    var events=current&&current.critStats&&current.critStats.events;
    return {state:events&&events.publicState>0?'held':'',name:''};
  }
  function trackGroup(r,of){
    var f=trackFacts(r);if(!f)return null;
    var hp=function(x){return Math.round(x)+' HP';},rest=f.whole*f.bulk,here=f.zone==='bulk'?rest:f.zone?f.whole:0;
    var shell=of.shell,alpha=shell&&shell.alpha>0?Number(shell.alpha):0,spread=funRandomization(shell);
    var dealt=alpha?Math.ceil(alpha*(1-spread))+'–'+Math.floor(alpha*(1+spread)):'',record=trackRecord(of.hit);
    var text=(f.zone==='bulk'?'track '+hp(rest)+' ('+Math.round(f.whole)+' × '+f.bulk+')':f.zone?'track '+hp(f.whole)+' at the driving wheel':'track '+hp(f.whole)+' at a driving wheel, '+Math.round(rest)+' elsewhere')+
      (dealt?' · shell '+dealt:'')+(record.state==='broken'?' · broken':'');
    var where=f.zone==='bulk'?'between the driving wheels':f.zone?'at the '+f.zone+' driving wheel, within '+f.size.toFixed(2)+' m of the track’s end':'';
    return {kind:'track',text:text,title:tipJoin(['Track under the point','What this spot of the '+f.side+' track takes and what the shell deals: facts, not a verdict.',
      where?'• Zone: '+where:null,
      here?'• Durability here: '+hp(here)+(f.zone==='bulk'?' = '+Math.round(f.whole)+' × '+f.bulk:''):null,
      f.zone!=='bulk'||!here?'• '+(here?'Between':'Durability between')+' the driving wheels: '+hp(rest)+' (× '+f.bulk+')':null,
      f.zone==='bulk'||!here?'• '+(here?'At':'Durability at')+' a driving wheel: '+hp(f.whole):null,
      dealt?'• Shell damage: '+dealt+' HP ('+Math.round(alpha)+' ± '+Math.round(spread*100)+' %)':null,
      record.state==='broken'?'• Record: the '+record.name+' was broken at this hit (matched by vehicle and time)':record.state==='held'?'• Record: no track was reported broken at this hit':null,
      '',
      '• Not known here: the target’s equipment, the damage its track already has',
      '• Improved Hardening on the target: durability × '+TRACK_HARDENING[0]+', × '+TRACK_HARDENING[1]+' in its own slot',
      '',
      '• Durability: the vehicle’s top suspension, from its characteristics',
      '• × '+f.bulk+': the figure of the client’s files; the game client does not load it',
      where?'• Zone: the client’s size of the driving wheel, placed from the track’s end as recorded hits show':null])};
  }
  function chips(container,line){container.replaceChildren();line.groups.forEach(function(g){var chip=node('span',g.text,'chip '+g.kind);if(g.title)chip.title=g.title;container.appendChild(chip);});}
  // Fill an info panel: the title, the chance, then one row of the penetration and the armour chips (12.11, BACKLOG 91: the
  // penetration had a row of its own above them), then the screens and the track.
  // The shell's alpha rides on the chance line as a muted "/ 390 alpha" (user, 20.09): the line has the room, and
  // the share figures around it are read against that number.
  function fillPanel(prefix,line,alpha){var low=function(g){return g.kind==='screen'||g.kind==='track';},by=function(k){return line.groups.filter(function(g){return low(g)===(k==='screen');});};
    var chance=$(prefix+'-chance');chance.replaceChildren(document.createTextNode(line.label));chance.style.color=line.color;
    if(alpha>0){var a=node('span','/ '+Math.round(alpha),'info-alpha');a.title='The shell’s alpha damage, HP';chance.appendChild(a);}chips($(prefix+'-details'),{groups:by('rest')});chips($(prefix+'-extra'),{groups:by('screen')});}
  function inspectArmor(r){
    var range=shotRange();
    fillPanel('probe',armorLine(r,viewer&&viewer.shell?viewer.shell.penetration:null,range,{shell:viewer&&viewer.shell}),viewer&&viewer.shell&&viewer.shell.alpha);
  }
  // Heading: which battle this is - date and start time, the map, and the vehicle the player was in.
  function battleStamp(seconds){if(!Number.isFinite(seconds))return '';var d=new Date(seconds*1000);return d.toLocaleDateString('en-GB')+' \u00b7 '+d.toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'});}
  // ====================== The battle picker in the heading ======================
  // The heading tile IS the battle list again (user, 19.09): the map as the title, the player's vehicle tile
  // next to it, a caret at the end. #battles stays the state holder and is hidden - refresh() fills its
  // options and sets its value, $('battles').onchange loads the battle - and the tile only mirrors it: a row
  // sets the value and dispatches 'change', so every path downstream is the one the native select took.
  // The rows carry index.battles[i].vehicle, written by the exporter since 19.09; an index written before it
  // has none and such a row shows the map alone. The heading tile itself keeps the vehicle renderHeading()
  // reads from the hits, which covers those older indexes too.
  var battleSummaries=[];
  function battleSummary(id){var i;for(i=0;i<battleSummaries.length;i++)if(battleSummaries[i].id===id)return battleSummaries[i];return null;}
  // Secondary in a row: day and month without the year, then the start time (hit-rows.js whenParts, the one format both
  // pages use; a row shows them in two lines, Rows.whenCell). No hit count (user, 19.09).
  function battleWhen(seconds){return Rows.whenText(Rows.whenParts(seconds));}
  function renderBattleList(){
    var list=topLine.battle.menu,id=$('battles').value;list.replaceChildren();
    if(!battleSummaries.length){list.appendChild(node('p','No battles yet.','empty'));return;}
    battleSummaries.forEach(function(b){
      var o=node('button',undefined,'battle-option');o.type='button';o.setAttribute('role','option');
      o.setAttribute('data-id',b.id);o.setAttribute('aria-selected',String(b.id===id));
      // A battle whose records refer to definitions found nowhere (BACKLOG 27, the index's `damaged`: how many) is listed
      // with a mark; it opens, and its warnings name each missing key.
      o.appendChild(node('span',(b.map||'Unknown map')+(b.damaged?' \u26a0':''),'battle-option-map'));
      var slot=node('span',undefined,'battle-option-vehicle');if(b.vehicle)slot.appendChild(vehicleTile(b.vehicle,true));
      // 28.11 (the user, D-128): no Replays link in a row any more - the open battle goes to Replays by the selected hit's
      // entry in the top line's tile (goReplays), any battle by Replays' own list
      o.appendChild(slot);o.appendChild(Rows.whenCell(Rows.whenParts(b.startedAt)));
      var line=[b.vehicle&&b.vehicle.name,battleWhen(b.startedAt)].filter(Boolean).join(' \u00b7 ');
      o.title=(b.map||'Unknown map')+(line?'\n'+line:'')+(b.damaged?'\nDamaged: '+b.damaged+' recorded definition'+(b.damaged===1?' is':'s are')+' missing':'');
      o.onclick=function(){pickBattle(b.id);};
      list.appendChild(o);
    });
    // 29.11: the vehicle column as wide as the list's longest name (hit-rows.js fitColumns, viewer.css .battle-option-vehicle)
    Rows.fitColumns(list);
  }
  // The 3D replay player of a battle (BACKLOG 104): its own page beside this one, with the host kept in its fragment.
  // In the game the 3D replay viewer has a window of its own (19.11, 'one mod, two entries'): the mod opens it on this
  // battle ('openReplays'); once the viewer stands the mod closes this window (21.11, BACKLOG 118: never two pages
  // together); outside the game (no mod) the viewer opens here. shot (replayShot, or null): the viewer opens on that shot.
  function openPlayback(id,shot){
    topLine.battle.open(false);
    if(host.game&&host.canSend()){
      sendCommand('openReplays',Object.assign({battleId:id},shot||{}));
      return;
    }
    window.location.href='web/playback.html#'+(host.game?'host=game&':'')+'battle='+encodeURIComponent(id)+
      (shot?'&shot='+encodeURIComponent(BullbaShotRoute.encode(shot)):'');
  }
  // The tile's title text and the selected row, from whatever #battles currently holds. In the Vehicles mode
  // the same slot carries the vehicle name (renderVehicleHeading), so it is left alone there.
  function syncBattlePick(){
    var id=$('battles').value,row=battleSummary(id);
    if(sidebarMode==='battles')topLine.battle.title.textContent=row?(row.map||'Unknown map'):(current&&current.map)||(battleSummaries.length?'Pick a battle':'No battles yet');
    [].forEach.call(topLine.battle.menu.querySelectorAll('[role=option]'),function(o){o.setAttribute('aria-selected',String(o.getAttribute('data-id')===id));});
    topLine.fit();
  }
  function pickBattle(id){
    topLine.battle.open(false);topLine.battle.button.focus();
    var picker=$('battles');
    // The battle already open: a native select fires no change for its own option either.
    if(!id||picker.value===id)return;
    picker.value=id;syncBattlePick();picker.dispatchEvent(new Event('change'));
  }
  // The tile's opening, its keys and its closing on a press elsewhere: the top line's own (web/topline.js), as in Replays.
  // ====================== The vehicle the battle is read from ======================
  // The recorder writes every hit the client showed, not only the player's own, and a roster of the battle's
  // vehicles. The picker chooses whose seat the list is read from: his hits and the hits on him - any vehicle
  // of either team, since an enemy's hits and the hits on him read exactly the same way (his aim is never
  // recorded, so his outgoing hits carry no reticle, as an incoming one does). 'direction' in the record stays
  // relative to the player, so the page reads the direction of the focused vehicle instead (viewDirection).
  // Battles recorded before this carry no roster and no vehicle ids: the focus is then the player's own
  // vehicle and the stored 'direction' is used, which is exactly the old behaviour.
  var focusVehicle=null,focusStamp=null,focusNote='',focusScene=null,focusSceneKey=null;
  function rosterRows(){
    if(!current||!Array.isArray(current.roster))return [];
    return current.roster.filter(function(r){return r&&r.id!=null;});
  }
  function rosterRow(id){return id==null?null:(rosterRows().find(function(r){return r.id===id;})||null);}
  // The player's own vehicle id. The header's figure is not trusted on its own: an arena list that reached the
  // recorder before the client knew its own vehicle used to stamp playerVehicleId 0 into the header (fixed in
  // the recorder; records written earlier keep the 0), and 0 is no vehicle - it matches no hit, so the whole
  // page reads an empty battle. A positive id the roster confirms is taken as it is; otherwise it comes from
  // the hits, whose stored 'direction' is relative to the player: the attacker of the first outgoing hit, or
  // the target of the first incoming one.
  function playerId(){
    if(!current)return null;
    var own=current.playerVehicleId,rows=rosterRows(),hits=current.hits||[],i,h;
    if(Number.isFinite(own)&&own>0&&(!rows.length||rows.some(function(r){return r.id===own;})))return own;
    for(i=0;i<hits.length;i++){h=hits[i];if(h.direction==='outgoing'&&h.attackerId!=null)return h.attackerId;}
    for(i=0;i<hits.length;i++){h=hits[i];if(h.direction==='incoming'&&h.targetId!=null)return h.targetId;}
    return null;
  }
  // The player's team, which splits the picker in two: his own roster row first, the header's figure after it
  // (it is written in the same record as the roster, so it is missing exactly when the roster is).
  function playerTeam(){var row=rosterRow(playerId());return row&&row.team!=null?row.team:(current&&current.playerTeam!=null?current.playerTeam:null);}
  // Unknown teams count as allies: a roster row without a team is no reason to paint a vehicle red.
  function isAlly(row){var team=playerTeam();return team==null||row.team==null||row.team===team;}
  function focusId(){var own=playerId();return focusVehicle!=null?focusVehicle:own;}
  function focusIsPlayer(){var f=focusId();return !current||f==null||f===playerId();}
  // The direction of a hit as the focused vehicle sees it; null - the hit does not involve him and is not shown.
  // A synthetic hit (a browsed vehicle, a swapped shooter) carries no ids and keeps its own direction.
  function viewDirection(h){
    if(!h)return null;
    if(h.damageEvent)return eventDirection(h.damageEvent);
    var focus=focusId();
    if(focus==null||h.attackerId==null||h.targetId==null)return h.direction||null;
    return h.attackerId===focus?'outgoing':h.targetId===focus?'incoming':null;
  }
  // The rows of the picker: the whole roster in two groups, the player first among the allies, the rest of
  // each group by vehicle name and then nickname.
  function pickerList(){
    var own=playerId(),allies=[],enemies=[];
    var byName=function(a,b){return String(a.name||'').localeCompare(String(b.name||''))||String(a.player||'').localeCompare(String(b.player||''));};
    rosterRows().forEach(function(r){if(r.id!==own)(isAlly(r)?allies:enemies).push(r);});
    allies.sort(byName);enemies.sort(byName);
    if(own!=null)allies.unshift(rosterRow(own)||{id:own,name:(ownVehicle()||{}).name||'My vehicle',player:''});
    return {allies:allies,enemies:enemies};
  }
  // A seat whose player came back in another vehicle (respawn modes, BACKLOG 99): the row is his last vehicle, the tooltip
  // names the ones before it.
  function earlierWords(row){
    var names=(Array.isArray(row&&row.earlier)?row.earlier:[]).map(function(e){return e&&e.name;}).filter(Boolean);
    return names.length?'\n• Earlier in this battle: '+names.join(', '):'';
  }
  function pickerRow(row,side,star,focus,shooter){
    var b=node('button',undefined,'picker-row');b.type='button';
    b.setAttribute('data-id',String(row.id));b.setAttribute('data-side',side);
    b.setAttribute('aria-pressed',String(row.id===focus));
    if(shooter)b.setAttribute('data-role','shooter');
    b.appendChild(node('span',row.name||'Unknown vehicle','picker-vehicle'));
    b.appendChild(node('span',row.player||'','picker-player'));
    b.title=(row.name||'Unknown vehicle')+'\n'+[row.player,side==='ally'?'Ally':'Enemy',shooter?'in the shooter role':''].filter(Boolean).join(' · ')+earlierWords(row);
    // The roster serves whichever scene tile is the active role: the model tile reads the battle from this
    // vehicle, the shooter tile puts his gun against the model already on screen.
    b.onclick=function(){if(activeRole==='shooter')pickShooter(row);else chooseFocus(row.id);};
    return b;
  }
  // The control itself: a <details>, because a native <option> can neither push the nickname to the right edge
  // nor carry the team colour. The summary is the row in focus, the popover the two groups. Without a roster
  // (every battle recorded before 0.7.9) there is nothing to pick: the summary shows the player's vehicle as
  // read from the hits and the control stays shut, exactly as the disabled select did.
  function renderFocus(){
    var box=$('vehicle-focus'),list=$('focus-list'),own=playerId(),focus=focusId(),groups=pickerList();
    var rows=groups.allies.concat(groups.enemies),free=rows.length>1;
    var chosen=rows.find(function(r){return r.id===focus;});
    // A focus the roster no longer carries (another battle, a rewritten roster) falls back to the player.
    if(!chosen&&focusVehicle!=null){focusVehicle=null;focus=own;chosen=rows.find(function(r){return r.id===own;});}
    if(!chosen)chosen={id:own,name:(ownVehicle()||{}).name||'My vehicle',player:''};
    var shooter=shooterId();
    var stamp=(current?current.id:'')+'|'+focus+'|'+shooter+'|'+activeRole+'|'+rows.map(function(r){return r.id+':'+(r.name||'')+':'+(r.player||'')+':'+(r.team==null?'':r.team);}).join(',');
    if(stamp!==focusStamp){
      focusStamp=stamp;list.replaceChildren();
      // The same rows serve both scene tiles, so the popover says out loud which role a click fills.
      list.appendChild(node('div',activeRole==='shooter'?'A click picks the SHOOTER: his gun against the model on screen':'A click picks whose seat the battle is read from','picker-note'));
      [['ALLIES','ally',groups.allies],['ENEMIES','enemy',groups.enemies]].forEach(function(group){
        if(!group[2].length)return;
        list.appendChild(node('div',group[0],'picker-group eyebrow'));
        group[2].forEach(function(r){list.appendChild(pickerRow(r,group[1],group[1]==='ally'&&r.id===own&&free,focus,r.id===shooter));});
      });
    }
    $('focus-vehicle').textContent=chosen.name||'Unknown vehicle';
    $('focus-player').textContent=chosen.player||'';
    box.setAttribute('data-side',(own!=null&&chosen.id===own)||isAlly(chosen)?'ally':'enemy');
    box.classList.toggle('is-locked',!free);
    box.querySelector('summary').setAttribute('aria-disabled',String(!free));
    if(!free)box.open=false;
  }
  // The focused vehicle: the target of any hit on it, or the attacker of any hit by it - his own hits and
  // nothing else, never another battle, the catalogue or the vehicle last browsed. A vehicle that is in the
  // roster but in no hit has no recorded descriptor: his roster row carries the name.
  function ownVehicle(){
    if(!current)return null;
    var inc=current.hits.find(function(h){return viewDirection(h)==='incoming'&&h.target&&h.target.name;});
    if(inc)return inc.target;
    var out=current.hits.find(function(h){return viewDirection(h)==='outgoing'&&h.attacker&&h.attacker.name;});
    if(out)return out.attacker;
    var row=rosterRow(focusId());
    return row&&row.name?{name:row.name,type:row.type}:null;
  }
  function focusName(){var own=ownVehicle();return (own&&own.name)||'this vehicle';}
  // A focused vehicle with no hits in this battle: his own collision model instead of an empty scene, with
  // himself as the shooter, so the chance map is his armour against his own gun. It is the very same synthetic
  // hit the Vehicles mode builds, read through the same loader - no hit point, no reticle, no shot line. The
  // heading stays the battle's; the hit list says in one muted line what is on screen. A vehicle the exporter
  // has not written yet (no catalogue row, no data file) leaves the scene cleared with the reason.
  function showFocusEmpty(){
    var id=focusId(),row=rosterRow(id),name=focusName(),base='No hits for '+name+' in this battle';
    var key=(current?current.id:'')+'/'+id;
    // Already on screen: an index bump that changed nothing must not reload the model and reset the camera.
    if(focusSceneKey===key&&focusScene&&activeHit&&activeHit.id===focusScene.hit.id){renderHits();return Promise.resolve();}
    var token=++generation;
    focusScene=null;focusSceneKey=null;focusNote='';
    sceneCleared();warnings([]);$('details').replaceChildren();
    var type=row&&row.type?String(row.type):'';
    function fallback(reason){
      if(token!==generation)return;
      focusScene=null;focusSceneKey=null;focusNote='';
      sceneCleared();message(reason);renderHits();
    }
    // No roster row, so no vehicle type to look up: the old battles' own wording, unchanged.
    if(!type){fallback(current&&current.hits.length?'No hits of this vehicle in the record. Shot details are available below.':'No hits recorded in this battle yet. Shot details are available below.');return Promise.resolve();}
    message('Preparing the model…');renderHits();
    // The catalogue may be half-read when a poll is running; one more read settles it before the row is missed.
    return (catalogue?Promise.resolve():loadCatalogue().then(function(){return catalogue?null:loadCatalogue();})).then(function(){
      var entry=((catalogue&&catalogue.vehicles)||[]).find(function(v){return String(v.type||'')===type;});
      if(!entry)throw new Error('not in the catalogue');
      return readVehicle(entry.id,0);
    }).then(function(record){
      if(token!==generation)return null;
      // His model is a seat of THIS battle: its roster row goes with it by id, so the health bar has the battle's figure.
      var hit=vehicleHit(record,record);if(row&&row.id!==undefined&&row.id!==null)hit.modelVehicleId=row.id;
      return ArmorInspectorData.sceneFor({warnings:[]},hit);
    }).then(function(data){
      if(!data||token!==generation)return;
      focusScene=data;focusSceneKey=key;focusNote=base+' · model shown with its own gun';
      // It stands in the view of the scene before (inherit sweep, 26.09: the camera round its centre, the pose).
      renderHits();displayOr(data,false,sceneFrom('carry'));   // the list says what is on screen; the scene's finisher marks the roster
    },function(){fallback(base+' · model not exported yet');});   // a read that failed - never a fault of the page (PD-11)
  }
  // Another seat in the same battle: the list is rebuilt around that vehicle and a hit of his is opened at
  // once - a pick never leaves the scene empty (user, 19.09). With no hits at all his model is shown instead.
  function chooseFocus(id){
    var box=$('vehicle-focus');box.open=false;
    var wanted=!current||id==null||id===playerId()?null:id;
    if(wanted===focusVehicle)return; // the row already in focus: the camera and the open hit stay
    focusVehicle=wanted;scenePick();
    selected=null;++generation;focusScene=null;focusSceneKey=null;focusNote='';
    sceneCleared();warnings([]);$('details').replaceChildren();
    renderHits();
    var first=current?current.hits.find(function(h){return !!viewDirection(h);}):null;
    if(first)return void selectHit(first.id).catch(function(){});
    showFocusEmpty();
  }
  // ===================== A roster vehicle in the shooter role =====================
  // The shooter tile is a role control in the Battles mode too (user, 19.09): a roster row then puts that
  // vehicle's gun against the model already on screen. It is the very synthetic hit the vehicle browser and
  // the swap build - no hit point, no shot line, no reticle - and his shells come from a hit he fired in this
  // battle, or from his own exported record when the battle holds none of his shots. Neither: nothing moves.
  var NO_GUN_DATA='No data for this vehicle’s gun yet';
  // Who is in the shooter role, as the roster knows him: the attacker of the recorded hit on screen, or the
  // vehicle a roster row was picked for. A swapped view and a browsed vehicle carry no id and mark nobody.
  function shooterId(){var h=activeHit;return h&&h.attackerId!=null?h.attackerId:null;}
  function recordedShooter(id,t){
    var hits=(current&&current.hits)||[],i,h,life=lifeOf(id,t);
    for(i=0;i<hits.length;i++){h=hits[i];
      if(h.attackerId===id&&h.attacker&&h.attacker.name&&inLife(life,h.gameTime))return {vehicle:h.attacker,shells:(h.availableShells||h.shellCandidates||[]).slice()};}
    return null;
  }
  function catalogueShooter(type){
    if(!type)return Promise.reject(new Error(NO_GUN_DATA));
    return (catalogue?Promise.resolve():loadCatalogue()).then(function(){
      var entry=((catalogue&&catalogue.vehicles)||[]).find(function(v){return String(v.type||'')===type;});
      if(!entry)throw new Error(NO_GUN_DATA);
      return readVehicle(entry.id,0);
    }).then(function(record){return {vehicle:record,shells:(record.shells||[]).slice()};});
  }
  function shooterHit(model,shooter,shells,id,base,aim){
    var target=shallow(model),attacker=shallow(shooter);
    ['shells','warnings','schema'].forEach(function(k){delete target[k];});
    ['parts','shells','warnings','schema','gunPitchLimits','turretYawLimits'].forEach(function(k){delete attacker[k];});
    var hit={id:'shooter:'+id+'/'+(target.type||''),synthetic:true,chosenShooter:true,direction:'incoming',attackerId:id,
      target:target,attacker:attacker,points:[],rawHitPoints:[],warnings:[],
      shellCandidates:[],availableShells:(shells||[]).slice(),shellStatus:'chosen shooter',receivedAt:model.exportedAt};
    if(base)hit.base=base; // a recorded hit to go back to, so the ⇅ button keeps its way home
    if(aim)hit.aim=aim.slice(); // the model keeps the pose it was recorded in: the same target, the same hit
    return hit;
  }
  // Only the shooter changes, so the camera and the orbit centre stay where they are, as a shooter picked in
  // the Vehicles mode does. A vehicle whose gun is nowhere in the record says so and leaves the scene alone.
  function pickShooter(row){
    $('vehicle-focus').open=false;
    var hit=activeHit,model=hit&&hit.target;
    if(!model||!(model.parts||[]).length)return void message('No collision model on screen to shoot at: pick a hit or a vehicle first.');
    // The model keeps its pose (inherit sweep, 26.09): the record's aim goes on with a shooter picked after another one too,
    // and the viewer keeps the turn on top of it, the pin and the ⌖ aim on the model (sceneFrom 'same').
    var known=recordedShooter(row.id,Infinity),base=hit.synthetic?hit.base||null:hit.id,aim=hit.aim||null;scenePick();
    var sceneInputs=sceneFrom('same'),token=++generation;
    (known?Promise.resolve(known):catalogueShooter(row.type?String(row.type):'')).then(function(found){
      if(token!==generation)return null;
      message('Preparing the model…');
      var synthetic=shooterHit(model,found.vehicle,found.shells,row.id,base,aim);
      // Only the shooter changes here, so the VEHICLE ON SCREEN is the one that was already there: its
      // roster row travels with the synthetic hit, and the health bar stays on the same target instead of
      // hunting for it in the hit (user, 22.09 - the bar used to go and the ↺ to do nothing).
      var onScreen=targetRow(hit);if(onScreen&&onScreen.id!==undefined&&onScreen.id!==null)synthetic.modelVehicleId=onScreen.id;
      return ArmorInspectorData.sceneFor(current||{warnings:[]},synthetic);
    }).then(function(data){
      if(!data||token!==generation)return null;
      displayOr(data,false,sceneInputs);   // the hit list is unchanged; the finisher marks the new shooter in the roster
      return data;
    },function(){if(token===generation){message(NO_GUN_DATA);warnings([NO_GUN_DATA]);}});   // a read that failed (PD-11)
  }
  function renderHeading(){
    var stamp=current?battleStamp(current.startedAt):'',own=ownVehicle();
    if(sidebarMode!=='battles')return own; // the Vehicles mode writes its own heading
    topLine.battle.sub.textContent='Battle'+(stamp?' \u00b7 '+stamp:'');
    // The battle name IS the picker now. refresh() and $('battles').onchange already leave it on the
    // open battle; this only catches the paths that reach loadBattle() another way (the mode switch,
    // the WebMCP tool), and never sets a value the list does not carry - that would blank the heading.
    var picker=$('battles');
    if(current&&picker.value!==current.id&&[].some.call(picker.options,function(o){return o.value===current.id;}))picker.value=current.id;
    syncBattlePick();
    var slot=topLine.battle.vehicle;slot.replaceChildren();if(own)slot.appendChild(vehicleTile(own));topLine.fit();
    return own;
  }
  // Two overlays inside the scene: the vehicle whose collision model is drawn stays centred over it, the
  // shooter sits underneath. Each tile picks its role (chooseRole); the ⇅ button next to the shooter swaps
  // the two - his collision model is drawn and the vehicle that was drawn becomes the shooter. The swapped
  // view carries no recorded shot (no hit line, no reticle): an inspector without a shot. The same button
  // then takes it back to the recorded hit.
  var swapped=null;
  function shallow(value){var copy={};if(value)Object.keys(value).forEach(function(k){copy[k]=value[k];});return copy;}
  // Can the shooter of this hit be put on screen? His own parts carry his collision models - but since the
  // export-by-need change of 0.7.21 a hit is published before they are extracted, so a part marked
  // modelPending is a model ON ITS WAY, not a missing one, and the button is offered: the click waits for the
  // extraction exactly as the target's pending model is waited for. A record that carries no shooter parts at
  // all (an old battle) is still offered when the catalogue knows his vehicle - his own export holds the same
  // collision parts and is read the way the Vehicles panel reads one. Only a shooter with none of the three is
  // genuinely without a model, and only then does the button go.
  function swapParts(hit){
    var parts=(hit&&hit.attacker&&hit.attacker.parts)||[];
    return {key:parts.some(function(p){return p.modelKey;}),pending:parts.some(function(p){return p.modelPending;})};
  }
  // The catalogue row of the shooter's vehicle, matched by the client's own type name (the same match
  // adoptHitVehicles and showFocusEmpty make). Null while the catalogue has not been read - the Battles
  // panel does not need it, and every published record since 0.7.11 carries the parts anyway.
  function swapVehicleRow(hit){
    return catalogueByType(String((hit&&hit.attacker&&hit.attacker.type)||''));
  }
  function swapReady(hit){
    if(!hit||!hit.attacker)return false;
    var p=swapParts(hit);
    return p.key||p.pending||!!swapVehicleRow(hit);
  }
  // The swapped view as a hit the scene loader and the viewer understand: the recorded shooter becomes the
  // target (his parts carry the models), the recorded target becomes the shooter. No points, so no hit line and
  // no reticle - the vehicle now on screen was not fired at in this record.
  // The vehicle now on screen is A VEHICLE LIKE ANY OTHER (04.10, the user: "the one that was the shooter gets
  // some nonsense"): its parts stand in the rest pose, so its aim is [0, 0] - the zero the viewer measures the turret
  // and the gun from, as a browsed vehicle's is (vehicleHit); and its limits are its own (swapLimits). Without the aim
  // the pose tile said "from the recorded pose", the gun's range was not known and the gun turned a free ±45°.
  function swapHit(hit){
    var attacker=shallow(hit.target);delete attacker.parts;
    return {id:hit.id+':swap',synthetic:true,base:hit.id,direction:viewDirection(hit)==='incoming'?'outgoing':'incoming',aim:[0,0],
      attacker:attacker,target:swapLimits(shallow(hit.attacker),hit.attackerId),points:[],rawHitPoints:[],warnings:[],
      shellCandidates:[],availableShells:[],receivedAt:hit.receivedAt,rangeAtImpact:hit.rangeAtImpact};
  }
  // The turret and gun limits of a vehicle the record holds only as a shooter (his block carries none): the ones recorded
  // where he was hit in this battle - the same vehicle - or his export's (`from`). None: the viewer's free range, as before.
  var POSE_LIMITS=['gunPitchLimits','turretYawLimits','staticTurretYaw','staticPitch'];
  function swapLimits(target,id,from){
    var hits=(current&&current.hits)||[],known=from||null,i;
    for(i=0;i<hits.length&&!known;i++)if(id!=null&&hits[i].targetId===id&&hits[i].target&&hits[i].target.gunPitchLimits)known=hits[i].target;
    if(known)POSE_LIMITS.forEach(function(k){if((target[k]===undefined||target[k]===null)&&known[k]!==undefined)target[k]=known[k];});
    return target;
  }
  // THE GUN of the vehicle ⇅ puts in the shooter's role (04.10: the shell icons beside the Shooter tile went with ⇅,
  // because the swapped hit carried no shells - "the vehicle never fired in this record" - and the ⇅ button moved by
  // half their width). They are HIS, and so is his aim block where his block as a target has none: of a hit he fired in
  // this battle, else of his own export, else of his characteristics file - the order a roster shooter is found in
  // (pickShooter). None of the three: no shells and no emulation for him, as before.
  var SHOOTER_GUN=['aim','gun','gunName','gunDispersion','turretName'];
  function shooterGun(id,type,t){
    var known=id!=null?recordedShooter(id,t):null;
    if(known&&known.shells.length)return Promise.resolve(known);
    return catalogueShooter(type).then(function(found){if(!found.shells.length)throw new Error(NO_GUN_DATA);return found;})
      .catch(function(){var row=catalogueByType(type);if(!row)return null;return ttxRecord(row).then(function(r){return {vehicle:r,shells:r.shells||[]};});})
      .catch(function(){return null;});
  }
  // The swapped hit with a model under it, whichever of the three ways this shooter's model can be had.
  // Parts with a key are ready at once; parts still being extracted are asked for at the front of the mod's
  // queue and the battle is read again until they land (the page's own 2 s / 30 s wait, the one a browsed
  // vehicle uses); no parts at all are replaced by the shooter's own vehicle export - the same file and the
  // same reader showVehicleScene() uses - so his recorded name and gun stay and only the parts come from it.
  // `alive` (the click's own token, audit APP2-02): a wait that another scene has overtaken stops there - it neither
  // writes its spinner over that scene nor reads the battle again.
  function swapScene(hit,deadline,alive){
    return swapModel(hit,deadline,alive).then(function(synthetic){
      return shooterGun(hit.targetId,String((hit.target||{}).type||'')).then(function(his){
        if(!his)return synthetic;
        synthetic.availableShells=his.shells.slice();
        SHOOTER_GUN.forEach(function(k){if((synthetic.attacker[k]===undefined||synthetic.attacker[k]===null)&&his.vehicle&&his.vehicle[k]!==undefined)synthetic.attacker[k]=his.vehicle[k];});
        return synthetic;
      });
    });
  }
  function swapModel(hit,deadline,alive){
    var parts=swapParts(hit);
    if(parts.key)return Promise.resolve(swapHit(hit));
    if(parts.pending&&current)return swapExtracting(hit,deadline,alive);
    var row=swapVehicleRow(hit);
    if(!row)return Promise.reject(new Error('The shooter’s collision model is not exported yet.'));
    if(row.notInClient)return Promise.reject(new Error(NOT_IN_CLIENT));   // nothing to ask the game for, nothing to wait for
    // Not exported yet (click-export-fast, 26.09): in the game the page asks for it as a click on its row does - the wait
    // below had nobody to wait for; a request the game did not take ends it at once.
    var refused=null;
    if(deadline&&needsExport(row))askExport(row).then(function(sent){if(!sent)refused=NO_EXPORT_CHANNEL;});
    return readVehicle(row.id,deadline,alive,function(){return refused;}).then(function(record){
      var synthetic=swapHit(hit);
      synthetic.target.parts=(record.parts||[]).slice();swapLimits(synthetic.target,null,record);
      if(record.exportedAt!==undefined)synthetic.target.exportedAt=record.exportedAt;
      if(record.source!==undefined)synthetic.target.source=record.source;
      return synthetic;
    });
  }
  function swapExtracting(hit,deadline,alive){
    if(alive&&!alive())return Promise.reject(superseded());
    var type=String((hit.attacker||{}).type||'');
    if(type)sendCommand('prioritise',{vehicleTypes:[type]});
    message(EXTRACTING,true);
    return ArmorInspectorData.battle(current.id).then(function(b){
      var fresh=((b&&b.hits)||[]).find(function(h){return h.id===hit.id;});
      if(fresh&&swapParts(fresh).key)return swapHit(fresh);
      if(!deadline||Date.now()>=deadline)throw new Error('The shooter’s collision model is still being extracted.');
      return new Promise(function(r){window.setTimeout(r,2000);}).then(function(){return swapExtracting(hit,deadline,alive);});
    });
  }
  function sceneTiles(hit,reference){
    // The pose tile belongs to the model on screen: it goes as soon as there is none, and poseChanged()
    // brings it back with the figures of the next one.
    if(!hit)$('pose-info').hidden=true;
    var target=hit&&hit.target||null,attacker=hit&&hit.attacker||null,button=$('shooter-tile'),model=$('model-tile');
    $('model-caption').textContent=reference?'Reference model':'Collision model';
    model.hidden=!target;$('model-tile-body').replaceChildren();if(target)$('model-tile-body').appendChild(vehicleTile(target,true));
    button.hidden=!attacker;$('shooter-tile-body').replaceChildren();if(attacker)$('shooter-tile-body').appendChild(vehicleTile(attacker,true));
    // Both tiles are role controls in both modes (user, 19.09): the one pressed last is the role the next
    // click in the side panel fills - a catalogue row in Vehicles, a roster row in Battles. The swap that
    // used to sit on the shooter tile has a button of its own next to it.
    model.disabled=false;button.disabled=false;
    model.title=roleHint('model',target);button.title=roleHint('shooter',attacker);
    swapTile(hit);roleTiles();
    // What reads the tiles (the characteristics panel: no Shooter tile, no panel; the ⌖ switch, the strip, the
    // emulation's controls) is painted by the scene's one finisher, sceneShown(), which every caller ends with.
  }
  // ===================== THE ONE SCENE FINISHER (24.09) =====================
  // The user, 24.09: "there must be ONE procedure that builds the screen by the same rules; instead, depending on
  // where the call came from, something is drawn or not". Every path that changes what is on screen ends HERE:
  // a hit clicked (selectHit -> display), a browsed vehicle (showVehicleScene), the ⇅ swap and its way back, another
  // shooter from the roster (pickShooter), a seat with no hits (showFocusEmpty) and every scene that is cleared
  // (sceneCleared). The side panel's switch is not one of them (03.10): it changes nothing on screen. The tiles are decided first (sceneTiles), because what follows
  // reads them; then everything that depends on the scene is painted, by the same rules and once:
  //   - the target's switches (modsVisible) and the hit line's figures (shotStats);
  //   - the emulation's controls: the speed tile, the gun panel, Config and the gun strip (updateAim);
  //   - the ⌖ layer: the health of the vehicle now on screen, its Hitmarks, the switch, the strip and the bar (funModel);
  //   - the characteristics panel (ttxPaint);
  //   - the roster's mark of the shooter on screen (renderFocus);
  //   - which help dots stand (web/tooltips.js, BullbaTips.refresh).
  // While display() builds a scene, those painters stay quiet (sceneBuild): updateShell, the characteristics file, a
  // camera put back and the viewer's own callbacks ask for them on the way, and a scene half built is not painted.
  // The live ring of ⌖ belongs to the shooter's aim BLOCK (audit PD-03, 24.09; BACKLOG 47): a scene whose block is
  // not the one the ring was last computed on (aimNowBlock) - another hit of the same vehicle type from another
  // battle, the other mode's block of the same shooter - gets a ring of its own block (syncShooterMods drops it for
  // another TYPE only). The same block keeps the running ring. Either way the ring's figure over the new model is
  // taken at once, not at the 120 ms pace of a moving ring (display used to run updateAim twice, the first before
  // viewer.load, and the pace cut the second).
  var sceneBuild=false;
  // Each painter on its own (audit APP2 §3.7): one that throws is told in the console and in the host's breadcrumb,
  // and the others still paint - a half-painted scene is exactly the unevenness this finisher is for.
  var SCENE_PAINTERS=[['recorded shot',function(){detachFromRecord();}],['target switches',function(){modsVisible();}],['hit line',function(){shotStats();}],
    ['emulation',function(){updateAim();}],['target HP',function(){funModel();}],['characteristics',function(){ttxPaint();ttxTargetSync();}],
    ['roster',function(){renderFocus();}],['pose tile',function(){paintPose();}],['scene chips',function(){paintSceneChips();}],
    ['vehicle list',function(){if(sidebarMode==='vehicles'){adoptHitVehicles();renderVehicleHeading();renderVehicles();}}],['hangar follow',function(){followSync();}],['help dots',function(){if(window.BullbaTips&&window.BullbaTips.refresh)window.BullbaTips.refresh();}]];
  function sceneShown(){
    sceneBuild=false;
    // The key the index poll compares (loadBattle): the RECORDED hit the view is built from - the hit itself, the
    // hit a swapped view or a roster shooter was made from (audit APP2-01: a poll with a new stamp used to put the
    // recorded hit back over a swap or a picked shooter, because only selectHit set the key). None for a browsed
    // vehicle, a seat's model or an empty scene.
    var baseId=activeHit?(activeHit.synthetic?activeHit.base:activeHit.id):null;
    var shot=activeHit&&activeHit.attacker&&activeHit.attacker.type?String(activeHit.attacker.type):'';
    if(shot&&shot!==lastShooterType&&SHOOTER_TYPE.test(shot)){lastShooterType=shot;storeSidebar();}   // the last shooter used
    currentHitKey=baseId!=null&&current?hitFingerprint(current.hits.find(function(h){return h.id===baseId;})):null;
    if(aimNow&&aimNowBlock!==aimBlockData())aimNow=null;
    aimEstReset();
    SCENE_PAINTERS.forEach(function(p){
      try{p[1]();}
      catch(e){if(window.console)console.error('Bullba Hits scene painter “'+p[0]+'”: '+(e&&e.stack||e));if(host.mark)host.mark('Scene: '+p[0],'error: '+(e&&e.message));}
    });
  }
  // Nothing on screen: the viewer is cleared and no hit is on it (a seat with no model, a battle with no hits, the
  // Vehicles panel with nothing picked). The same finisher paints it, so no tile, switch, bar or dot of the scene
  // that went stays behind - and none is brought back later by a path that shows the tiles of the hit that went
  // (setMode used to put them over the empty scene). Already empty: nothing to paint again.
  function sceneCleared(){
    if(viewer)viewer.clear();
    var shown=!!activeHit||!$('model-tile').hidden||!$('shooter-tile').hidden;
    activeHit=null;swapped=null;currentHitKey=null;
    if(poseDetached){poseDetached=false;markHits();}
    if(shown){sceneTiles(null,false);sceneShown();}
    return shown;
  }
  // What a click on this tile does: it opens the vehicle list on the vehicle that is in this role, in either
  // mode, and the next row clicked there fills it. The tile inside is bare: its vehicle's words come in here.
  function roleHint(role,info){
    var words=info?vehicleWords(info).split('\n'):[],vehicle=words.length?'\n\u2022 Vehicle: '+words[0]+(words[1]?' ('+words[1]+')':''):'';
    return role==='shooter'?'Shooter\nHis gun fires at the model on screen.'+vehicle+'\n\u2022 Click: pick him in the vehicle list'
      :'Collision model on screen'+vehicle+'\n\u2022 Click: pick it in the vehicle list';
  }
  function roleTiles(){
    $('model-tile').setAttribute('aria-pressed',String(activeRole!=='shooter'));
    $('shooter-tile').setAttribute('aria-pressed',String(activeRole==='shooter'));
  }
  // The tile click chooses the role and opens the Vehicles panel on it (user, 19.09). The scene stays where
  // it is - setMode keeps the hit that is on screen and hands its two vehicles to the list - and the row that
  // holds the chosen role is marked and scrolled into view, in either scope. The roster picker of the Battles
  // mode is never opened from a tile: the page's own closing handler shut it on the very same click.
  function chooseRole(role){
    activeRole=role==='shooter'?'shooter':'model';roleTiles();
    var ready=sidebarMode==='vehicles'?Promise.resolve():setMode('vehicles');
    ready.then(showActiveRole,showActiveRole);
  }
  function showActiveRole(){
    renderVehicles();
    var v=activeRole==='shooter'?shooterVehicle:modelVehicle;
    var row=v?$('vehicles').querySelector('[data-vehicle="'+v.id+'"]'):null;
    if(row&&row.scrollIntoView)row.scrollIntoView({block:'nearest'});
  }
  // The swap is a button of its own since 19.09 and is offered only where it can do something: a recorded hit
  // whose shooter has a collision model, or a view already swapped, which it takes back to the recorded hit.
  function swapTile(hit){
    var b=$('swap-roles'),back=!!(hit&&hit.synthetic&&!hit.vehicle&&hit.base);
    // Two different browsed vehicles simply change places (user, 19.09: the button must work there too) - in either
    // panel (03.10: the button is the scene's, it read the side panel's mode and went in Hits). The scene itself says
    // whether it is two vehicles: the roles the Vehicles list holds may be another scene's.
    var browsed=!!(hit&&hit.vehicle&&hit.target&&hit.attacker&&hit.target.type&&hit.attacker.type&&hit.target.type!==hit.attacker.type);
    // A RECORDED hit keeps its swap in EITHER panel, and so does the way back from a swapped view (22.09:
    // switching the side panel to Vehicles took the button off a hit that was still on screen, which reads
    // exactly like the button having gone for good). The swap of a recorded hit is about the hit, not about
    // which list is open beside it.
    var recorded=!!current&&!!hit&&!hit.synthetic&&swapReady(hit);
    // A scene with no recorded hit to turn round (D-114): by its content - see contentSwap.
    var event=eventBack(hit),content=!event&&contentSwap(hit);
    b.hidden=!(browsed||recorded||(!!current&&back)||event||content);
    b.title=back?'Back to the recorded hit and its shot line':event?'Back to the damage event':'Swap the model and the shooter';
    // The catalogue not read yet (the Battles panel does not need it): the model the swap would draw may be its export,
    // so the button is decided again once it is read - for the same scene only.
    if(!catalogue&&b.hidden&&!event&&contentSwap(hit,true))loadCatalogue().then(function(){
      if(catalogue&&activeHit===hit&&contentSwap(hit)){swapTile(hit);if(window.BullbaTips&&window.BullbaTips.refresh)window.BullbaTips.refresh();}
    });
  }
  // THE SWAP BY CONTENT (D-114; 02.11, the user: "in some modes the swap button is gone"). swapTile() listed three
  // cases - a recorded hit, two browsed vehicles, a view with a recorded hit to go back to - and hid ⇅ on every scene
  // built another way: a ram or a fire tile, a roster shooter picked on one or beside a browsed vehicle, with two
  // different vehicles in the two roles. Such a scene is read by what it holds: two different vehicles hold the two
  // roles (by their battle ids when both have one, else by type), and the one that would become the model has a model
  // to draw - a recorded block of his in this battle or his export in the catalogue (the sources vehicleModel reads).
  // anyModel: the model is not asked (the catalogue is still to be read).
  function roleId(v){return v===undefined||v===null||v===0?null:v;}
  function modelRoleId(hit){return roleId(hit.targetId!==undefined&&hit.targetId!==null?hit.targetId:hit.modelVehicleId);}
  function contentSwap(hit,anyModel){
    if(!current||!hit||!hit.synthetic||hit.vehicle||hit.base||hit.eventBase||!hit.target||!hit.attacker)return false;
    var model=modelRoleId(hit),shooter=roleId(hit.attackerId),mt=String(hit.target.type||''),st=String(hit.attacker.type||'');
    if(shooter===null)return false;
    if(model!==null?model===shooter:!(mt&&st&&mt!==st))return false;
    return !!anyModel||modelToDraw(shooter,st);
  }
  function modelToDraw(id,type){
    var hits=current.hits||[],i,h;
    for(i=0;i<hits.length;i++){h=hits[i];
      if(h.targetId===id&&h.target&&(h.target.parts||[]).some(function(p){return p.modelKey;}))return true;
      if(h.attackerId===id&&swapParts(h).key)return true;}
    var row=catalogueByType(type||String((vehicleInfo(id)||{}).type||''));
    return !!row&&!row.notInClient;
  }
  // The swapped view of a damage event goes back to the event itself - its contact, its look - as a recorded hit's does.
  function eventBack(hit){return !!current&&!!hit&&hit.eventBase!==undefined&&hit.eventBase!==null&&!!eventOf(hit.eventBase);}
  // The swap itself: the shooter's vehicle becomes the model (vehicleModel: his recorded block in his pose, else his
  // export), the vehicle that was the model becomes the shooter with his own gun (shooterGun, the order swapScene uses).
  // Nothing was fired between these two in this role (a ram, a fire, a pick): the scene is a roster shooter's - no hit
  // line, no reticle - and says so (display: chosenShooter). The camera stays; the two sides of an event keep their poses
  // as the two sides of a hit do (sideFrom).
  function swapContent(hit){
    var e=hit.damageEvent||null,side=e?'event:'+e.id:null,was=modelRoleId(hit),now=roleId(hit.attackerId);
    scenePick();
    var sceneInputs=sideFrom(side||hit.id,'shooter',null),token=++generation;
    message('Preparing the model…');if(viewer)viewer.clear();
    vehicleModel(now,hitTime(hit)).then(function(source){
      return shooterGun(was,String(hit.target.type||''),hitTime(hit)).then(function(his){
        var shooter=shallow(hit.target);
        if(his&&his.vehicle)SHOOTER_GUN.forEach(function(k){if((shooter[k]===undefined||shooter[k]===null)&&his.vehicle[k]!==undefined)shooter[k]=his.vehicle[k];});
        var synthetic=shooterHit(source.block,shooter,his?his.shells:[],was,null,source.aim);
        synthetic.modelVehicleId=now===null?undefined:now;
        if(e){synthetic.id=side+':swap';synthetic.eventBase=e.id;}
        return ArmorInspectorData.sceneFor(current||{warnings:[]},synthetic);
      });
    }).then(function(data){if(token===generation)display(data,false,sceneInputs);})
      .catch(function(err){if(token===generation){var text=err&&err.timedOut?EXPORT_TIMEOUT:(err&&err.message)||String(err);sceneCleared();message(text);warnings([text]);}});
  }
  // A scene that was read but could not be put on screen says so in its own words (audit PD-11, 24.09): the catch
  // of a read (showFocusEmpty, pickShooter) must not report a fault of the page as "model not exported yet" or
  // "no gun data". The real text goes to the scene and to the console (game.log in the game).
  function displayOr(data,reference,sceneInputs){
    try{display(data,reference,sceneInputs);}
    catch(e){var text='The scene could not be shown: '+(e&&e.message||e);message(text);warnings([text]);
      if(window.console)console.error('Bullba Hits display: '+(e&&e.stack||e));}
  }
  // ===================== THE ONE OWNER OF A NEW SCENE'S INPUTS (03.10) =====================
  // The user, 03.10: a scene needs its inputs anyway - the view angle, the turret's turn, the gun's elevation; the only
  // question is where they come from, a made-up default or the scene before. From the scene before: it costs nothing, and
  // vehicles can be switched back and forth and compared. So EVERY path that builds a scene asks here for them, and
  // display() takes nothing else: a call without sceneFrom() throws, the viewer is loaded and its camera put back in
  // display() alone, and the viewer's camera is read here alone (a static check in tests/page/aim3_dom.cjs holds the
  // three). The 26.09 sweep (ce6e9dc, 7a9f522) gave the rule to the paths it listed, each with its own call of
  // viewer.cameraState; the rest - a hit without a point, a ram or a fire tile, the same hit read again, the pose of a
  // swapped view - kept the default, because nothing made a path ask.
  //   how 'same'   THE SAME MODEL stays on screen - another shooter, its own record read again: the camera, the pose, the
  //                pinned point and the ⌖ aim as they stand (the viewer keeps them only in the same pose, keepSame).
  //   how 'carry'  ANOTHER MODEL: the camera round its own centre - angles, distance, zoom, pan, lens shift - and the
  //                turret's yaw and the gun's pitch, clamped to its limits (the wish kept, A -> B -> A). The pin and the
  //                shot belong to the model that went, and go with it.
  //   how 'record' A RECORD PICKED - a hit, a damage tile. What the record has is the pick's own data and is not
  //                inherited: the shot's view (a resolved point: the user's rule of 26.09, not a reset) and the pose its
  //                parts stand in. What it lacks is carried: the camera when there is no shot to look along
  //                (`ownShot`: display() decides once the scene is loaded), the pose when own.pose is false.
  //   how 'scene'  THE SAME HIT FROM ITS OTHER SCENE (11.11: the snapshot or the scene rebuilt from the replay, the switch
  //                of the toolbar, sceneSourceChanged). The pose is the scene's own, as a record's; the camera stays as it
  //                stands - an A/B flip of one shot, so the two lines and poses are seen from the same place. The pin and
  //                the shot go with the scene that went, as with 'carry'.
  //   own {pose}   (with 'carry') a pose that is this vehicle's own and is not taken from the screen: the two sides of
  //                a hit under ⇅ (sideFrom, below).
  // Nothing on screen: the view of the last scene (the viewer keeps it over a clear). No scene before at all: view is
  // null, and the viewer's own default stands (Viewer.reset) - the only default there is.
  var SCENE_OWNER={};
  function sceneFrom(how,own){
    var v=viewer&&viewer.cameraState?viewer:null,view=null;
    if(how==='same'&&v&&v.loadedData)view=v.cameraState('same');
    else if(v){
      view=v.cameraState(true);
      if(view&&(how==='record'||how==='scene')&&(!own||own.pose!==false))view=Object.assign({},view,{pose:null});
      else if(view&&own&&own.pose)view=Object.assign({},view,{pose:own.pose});
    }
    return {owner:SCENE_OWNER,how:how,view:view||null,ownShot:how==='record'};
  }
  // THE TWO SIDES OF A HIT UNDER ⇅ (04.10). The user: ⇅ put the camera wherever it liked, and the vehicle that had been
  // the shooter came in a pose of nobody's choosing. ⇅ is not a pick of a record: it turns the same hit round, so
  //   - THE CAMERA STAYS, in both directions (it used to jump to the hit point looking back at the shooter, and back
  //     to the shot's view);
  //   - each side has a pose of its own: the target's is the record's (the hit's aim), the shooter's the record's when
  //     the record has it (his motion at the shot, or the own shot's tracer: ArmorShotContext.swapStart), else the one
  //     on screen;
  //   - a pose the user set on a side is there when he comes back to it: what stands on a side when ⇅ leaves it is
  //     kept (sidePose), for as long as the scene is this hit or its swapped view. A hit row clicked is a pick again:
  //     the record's view and pose, and nothing kept.
  var sidePose=null;
  function sideFrom(base,to,record){
    var v=viewer&&viewer.loadedData?viewer:null,from=to==='shooter'?'target':'shooter';
    if(!sidePose||sidePose.base!==base)sidePose={base:base};
    if(v)sidePose[from]=v.poseHeld();
    return sceneFrom('carry',{pose:sidePose[to]||record||null});
  }
  // The memory lasts while the scene is the hit or its swapped view; any other scene ends it (display).
  function sideKeep(hit){if(sidePose&&!(hit&&(hit.id===sidePose.base||hit.id===sidePose.base+':swap')))sidePose=null;}
  // A scene put on screen, in the inputs the owner gave (sceneInputs: sceneFrom's answer). The camera is put back before the finisher, so
  // the figures are taken once, on the camera the scene keeps; the pose is put on the new vehicle by the load itself.
  function display(data,reference,sceneInputs){
    if(!sceneInputs||sceneInputs.owner!==SCENE_OWNER)throw new Error('A scene shown without sceneFrom(): it takes its camera and pose from the scene before');
    var hit=data.hit,camera=sceneInputs.view;
    sideKeep(hit);
    if(sceneInputs.how!=='same'&&poseDetached){poseDetached=false;markHits();}
    sceneBuild=true;
    try{
    swapped=hit.synthetic&&!hit.vehicle?hit:null;sceneTiles(hit,reference);
    var pend=pendingParts(hit);noteModelsPending(hit,pend);
    // The roster's shooter mark reads activeHit, which prepareShell() moves to this hit: the finisher paints it
    // (every renderHits() before it - selectHit calls one before the scene arrives - still marked the previous
    // hit's shooter; optimisation plan 21.09, §8.4).
    // viewer.load() drops everything the viewer held, the Hitmarks too: funModel lays them again (funLaid).
    // viewer.load() drops the ⌖ ring and the shot of the scene before - unless it is the same model under another shooter
    // (camera.same): then the pin, the shot's ring and the gun's aim point stay, and so does the shot's figure (aimShot),
    // the shooter's own (inherit sweep, 26.09). The ⌖ run itself (the circle's bloom, the reload, the clip) is the page's
    // and goes on unless the gun changed (emuSync). Otherwise aimShot goes with the ring: the figure of a shot fired at the
    // previous hit must not sit on the panel of the new one, where it also hides that hit's own reticle figure (20.09).
    prepareShell(hit);var drawn=viewer&&viewer.load(data,shotContext,camera);funLaid=false;
    if(drawn&&viewer.setRecordedOffset)viewer.setRecordedOffset(recordedOffset(hit));   // the record view's camera stands at this shot's barrel (aimMuzzle)
    if(!(viewer&&viewer.aimShotCircle)){aimShot=null;aimShotJob=null;}
    paintShotSource();
    // A damage event's own look, set before the first frame is drawn, so no penetration map shows under it.
    if(drawn&&hit.damageEvent)viewer.setLook(eventLook(hit));
    // A part on its way is not a missing model: the spinner outranks both the empty
    // message and the “geometry unavailable” one, which belongs to a broken record.
    if(pend.target)message(EXTRACTING,true);else message(drawn||!viewer?'':data.geometryError||'Geometry unavailable. The original event is kept.');
    // Nothing drawn (a vehicle without its model, a broken record): the viewer notified no pose - the finisher paints the
    // pose tile from the viewer as it stands (paintPose), as it does for every scene.
    pivotButtons();warnings(pendingWarnings(data.warnings||[],hit));$('details').replaceChildren();
    // The saved reticle exists only for the player's own shots: with an ally in focus his gun has no
    // telemetry at all, so his outgoing hit reads exactly like an incoming one does today - no recorded
    // circle, the nominal estimate if the record allows one. setShotContext(null) still builds the (empty)
    // aim group the estimate is drawn into.
    var view=viewDirection(hit),ownShot=focusIsPlayer()&&view==='outgoing';
    var aimReady=viewer&&viewer.setShotContext(ownShot?shotContext:null),estimate=!aimReady&&viewer?viewer.setAimEstimate(shotContext):null;
    // Why there is no circle, in full: no resolved impact point to centre on, no gun dispersion in the record,
    // no range, or no own reticle linked to this hit (every incoming hit by design - the enemy's is not recorded).
    var reason=aimReady?'saved reticle':estimate?(estimate.rebuilt?'estimate rebuilt from the replay':'nominal estimate'):!(viewer&&viewer.point&&viewer.travel)?'no resolved impact point':!(hit.attacker&&hit.attacker.gunDispersion>0)?'no gun dispersion in the record':!(shotContext.range>0||hit.rangeAtImpact>0)?'no range for this hit':!ownShot?'enemy reticle unavailable':(aimReasons[shotContext.aimReason]||'no linked snapshot').toLowerCase();
    // What the circles mean and where this one came from is the tooltip of the Circle tile at the right edge
    // of the scene (the toolbar's own reticle box went with its figure on 22.09).
    // Tooltip markup (tooltips.js): one point per ring on the model.
    var unmodelled=!aimReady&&shotContext&&shotContext.tracer&&!shotContext.tracer.own&&shotContext.tracer.replayAimEstimate&&shotContext.tracer.replayAimEstimate.reason;
    var status=aimReady?'':estimate&&estimate.rebuilt?rebuiltStatus(estimate):estimate?'• ◌ Dashed magenta: '+(estimate.gun||'mounted gun')+', '+(estimate.dispersion*100).toFixed(2)+' m at 100 m × '+Math.round(estimate.range)+' m ('+(estimate.source==='tracer'?'tracer range':'approximate range at impact')+') = ⌀ '+(estimate.radius*2).toFixed(2)+' m\nWithout crew or equipment, centred on the hit line.':'No reticle for this hit: '+reason+'.';
    if(unmodelled)status+='\n• No circle from the replay: '+unmodelled;
    // One line per hit in the page console; the game writes page console lines into game.log, so an in-game
    // report about missing rings can be read there instead of guessed at.
    if(window.console)console.info('Bullba Hits aim: hit '+hit.id+' '+(view||'other')+' saved='+!!aimReady+' estimate='+!!estimate+' reason='+reason);
    aimStatus=status;aimLegend=!!aimReady;   // shotStats() composes the tile's words with them (aimTitle), in the finisher
    // The inherited camera gives way to the record's own view: a shot to look along.
    if(camera&&viewer&&!(sceneInputs.ownShot&&viewer.point))viewer.restoreCamera(camera);
    }finally{sceneBuild=false;}
    // The scene has just been rebuilt: the one finisher paints what depends on it. Another VEHICLE on screen is
    // full again with no Hitmarks; the same vehicle under another shooter keeps its health and gets its Hitmarks
    // back (user, 22.09 - the target did not change). Every branch below has already passed through here.
    sceneShown();
    if(reference){$('details').appendChild(node('p','The model is extracted from the installed client. There are no invented hits here. Once the recorder is installed, new battles appear in the list on the left.'));return;}
    if(hit.vehicle&&hit.target&&hit.target.noModel===NOT_IN_CLIENT){
      $('details').appendChild(node('p','Characteristics of '+(hit.target.name||'this vehicle')+' from its file: the top modules, the gun and turret picked on the panel. The game client lists this vehicle without a collision model, so there is nothing to export.'));
      return;
    }
    if(hit.vehicle&&hit.target&&hit.target.noModel){
      $('details').appendChild(node('p','Characteristics of '+(hit.target.name||'this vehicle')+' from its file: the top modules, the gun and turret picked on the panel. Its collision model was not exported yet: models come from the game - one click on it in the Vehicles list there, or Export all models.'));
      return;
    }
    if(hit.vehicle){
      var mv=hit.target||{},sv=hit.attacker||{},when=Number.isFinite(hit.receivedAt)?new Date(hit.receivedAt*1000).toLocaleDateString('en-GB'):'an unknown date';
      $('details').appendChild(node('p','Client collision model of '+(mv.name||'this vehicle')+', exported from '+(SOURCE_TEXT[mv.source]||'the client')+' on '+when+', rest pose. Shooter: '+(sv.name||'\u2014')+', '+(sv.gun||'gun not recorded')+'. Nothing was fired here: pin a point on the armour to read a line, or Alt + click to estimate a reticle.'));
      return;
    }
    if(hit.chosenShooter){
      var shooter=hit.attacker||{},under=hit.target||{};
      $('details').appendChild(node('p',(shooter.name||'This vehicle')+'\u2019s gun against '+(under.name||'the model on screen')+': '+(shooter.gun||'gun not recorded')+'. Nothing was fired between these two in the record, so there is no hit line and no reticle - the shells are his, the armour is the model already loaded. Pin a point to read a line, or pick a hit in the list to go back to a recorded shot.'));
      return;}
    if(hit.damageEvent){eventDetails(hit.damageEvent);return;}
    if(hit.synthetic){$('details').appendChild(node('p','The shooter\u2019s collision model, swapped in from the hit at '+clock(hit.receivedAt)+'. Nothing was fired at this vehicle in the record, so there is no hit line, no reticle and no shell of its own. The \u21c5 button next to the shooter tile goes back to the recorded hit.'));return;}
    detail('Direction',view==='incoming'?'Incoming':view==='outgoing'?'Outgoing':'Not this vehicle',hitClock(hit));detail('Result',result(hit));var critRow=critDetail(hit);if(critRow)$('details').appendChild(critRow);
    var points=hit.points||[],point=points.find(function(p){return p.status==='resolved';});
    var onPart=point&&partOf(point.part,(hit.target||{}).parts);
    detail('Point on the model',point?partLabel(point.part,(hit.target||{}).parts):'Not restored',onPart&&onPart.prefab?prefabPlaceText(onPart,hit.target.parts):point?'Per the client collision handler':'Segment kept for diagnostics');
    detail('Calibre',point&&point.caliber?point.caliber+' mm':'No data',points.length+' points in the event');
    if(hit.rangeAtImpact!=null)detail('To the attacker at impact',hit.rangeAtImpact.toFixed(1)+' m','Position when the hit was received; not a measured flight length.');
  }
  // The details row of the critical damage, marked so that a later tie can replace it in place: the exporter ties
  // the client's crit records on its next publish, which can come after the hit is on screen.
  function critDetail(hit){
    var text=ArmorCrits.describe(hit);if(!text)return null;
    var e=node('div');e.setAttribute('data-detail','crits');e.appendChild(node('div','Critical damage','detail-label'));e.appendChild(node('div',text,'detail-value'));
    var from=ArmorCrits.sources(hit);if(from)e.appendChild(node('div',from,'detail-small'));return e;
  }
  function renderCritDetail(hit){
    var box=$('details'),rows=Array.prototype.slice.call(box.children||[]),row=critDetail(hit);
    var old=rows.find(function(r){return r.getAttribute&&r.getAttribute('data-detail')==='crits';});
    var anchor=rows.find(function(r){return r.children&&r.children[0]&&r.children[0].textContent==='Result';});
    if(old){if(row)box.insertBefore(row,old);box.removeChild(old);}
    else if(row&&anchor)box.insertBefore(row,anchor.nextSibling||null);
  }
  // ===================== Damage no shell dealt (25.09, BACKLOG 3) =====================
  // The user, 25.09: the damage log holds ALL damage - per vehicle the logged damage adds up to the HP it lost. The
  // exporter publishes every HP lost to something other than a shell as current.damageEvents
  // (mod/local_armor_inspector/damage_log.py): one per damaged vehicle of a ram, per fire (at its end, with the total) and per other episode
  // (an artillery strike, a fall, an event ability), with the attacker and target ids a hit has. They stand in the hit
  // list at their time, filtered like the hits, each with its own glyph, and open a scene of their own through display()
  // and the one finisher: the damaged vehicle without a penetration map - a ram's touched part red with a mark at the
  // contact, a burnt look after a fire, a plain model otherwise (viewer.setLook). current.damageCheck says per vehicle
  // where the log does not add up; the list marks it for the vehicle in focus.
  var EVENT_REASONS={ramming:{name:'Ram',glyph:'ram'},fire:{name:'Fire',glyph:'fire'},world_collision:{name:'Fall or crash',glyph:'fall'},
    artillery_eq:{name:'Artillery strike',glyph:'strike'},circuit_overload:{name:'Circuit overload',glyph:'bolt'},ultimate:{name:'Ultimate ability',glyph:'star'}};
  var EVENT_GLYPHS={ram:'M1.5 10H8M5.2 7.2 8 10l-2.8 2.8M18.5 10H12M14.8 7.2 12 10l2.8 2.8M10 5.5v9',
    fire:'M10 18.2c-3.3 0-5.6-2.3-5.6-5.4 0-2.7 1.9-4.3 3-6.1.4 1.6 1.2 2.5 2.1 3-.2-2.7.7-5.1 2.7-7.4.3 2.9 3.4 5 3.4 9.9 0 3.5-2.3 6-5.6 6Z',
    fall:'M10 2v10M6.5 8.5 10 12l3.5-3.5M3 16.5h14',strike:'M5 2v7M3 7l2 2 2-2M15 2v7M13 7l2 2 2-2M10 5v8M8 11l2 2 2-2M2.5 17h15',
    bolt:'M11.5 1.5 4.5 11h5l-1.2 7.5 7.2-10h-5.2Z',star:'M10 2.2l2.3 5 5.4.6-4 3.7 1.1 5.3L10 14.1l-4.8 2.7 1.1-5.3-4-3.7 5.4-.6Z',
    other:'M10 3.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 1 0 0-13ZM10 6.8v4.4M10 13.4v.3'};
  var PART_NAMES=['Chassis','Hull','Turret','Gun','Outer track'],PREFAB_NAMES={crest:'Crest',containers:'Containers'};
  // A wheel of a wheeled vehicle is part -k (BACKLOG 39): 'Wheel k', the crit list's own name for it (crits.js wheel<k-1>).
  // An armoured prefab (27.09) by what it is - found among `parts` (the scene's) when they are given: its index is the
  // client's linker's, not a fixed one (the CAV mod. 71's crest and a double track can both be part 4 of their vehicles).
  function partOf(id,parts){return (parts||[]).find(function(p){return p&&p.id===id;})||null;}
  function partLabel(id,parts){var p=partOf(id,parts);if(p&&p.prefab)return PREFAB_NAMES[p.prefabKind]||'Armoured module';return id<0?'Wheel '+(-id):PART_NAMES[id]||'Part '+id;}
  // Where an armoured prefab stands (ArmorInspectorData.prefabPose), in words: {key, where, note} - the key says whose the
  // place is (At the hit / Default), `where` the crest's position of its four or the containers closed / open with the
  // angle, `note` the fit of a recorded pose, or why the default stands (review of d1b372b). Null for no prefab.
  function prefabPlace(part,parts){
    var pose=window.ArmorInspectorData&&ArmorInspectorData.prefabPose?ArmorInspectorData.prefabPose(part,parts):null;if(!pose)return null;
    var layer=pose.layer,m=/^(\d+) position layer$/.exec(layer||''),count=(pose.layers||[]).length;
    var named=m?'position '+(Number(m[1])+1)+' of '+count:layer==='closing'?'closed':layer==='opening'?'open':layer||'between positions';
    var angle=pose.angle!=null&&isFinite(pose.angle)?' · '+Math.round(pose.angle*10)/10+'°':'';
    var fit=pose.fit!=null&&isFinite(pose.fit)?(pose.fit<10?pose.fit.toFixed(1):Math.round(pose.fit))+' mm':'';
    if(pose.from==='hit')return {key:'At the hit',where:named+angle,note:fit?'Fit: '+fit+' off the game’s rule':''};
    return {key:'Default',where:named+angle,note:pose.from==='rejected'?'Recorded pose rejected: '+(fit||'far')+' off the game’s rule':'The game gives its position only in a battle'};
  }
  // The same on one line (the details' "Point on the model"): the fit of a recorded pose or its rejection rides along.
  function prefabPlaceText(part,parts){var p=prefabPlace(part,parts);if(!p)return '';var pose=ArmorInspectorData.prefabPose(part,parts);
    return p.key+': '+p.where+(pose.from==='default'||!p.note?'':' · '+p.note.charAt(0).toLowerCase()+p.note.slice(1));}
  function prefabTitle(part,parts){
    var what=part.prefabKind==='crest'?'The gun’s armoured crest: its own part, its armour the vehicle’s.':
      part.prefabKind==='containers'?'The armoured ammunition containers: their own part, their armour the vehicle’s.':
      'An armoured module: its own part, its armour the vehicle’s.';
    var p=prefabPlace(part,parts);
    return partLabel(part.id,parts)+'\n'+what+(p?'\n\n• '+p.key+': '+p.where+(p.note?'\n• '+p.note:''):'');
  }
  // A RAM IS MUTUAL (the user, 09.11.2026): each vehicle's loss is its own row, dealt by the other vehicle of the pair,
  // as the server credits it. A battle file of DERIVED_FORMAT 1 holds one event per ram with a "rammer" and the
  // rammer's own loss beside it (selfDamage), which stood in no row - 486 of the user's 2090 HP in his 1v1 of 09.11.
  // Such an event becomes here the two rows a newer file carries; a side that lost nothing has no row.
  function mutualRams(list){
    var out=[];
    list.forEach(function(e){
      if(!e||e.kind!=='ram'||e.selfDamage===undefined){out.push(e);return;}
      var back=e.selfDamage>0&&e.attackerId!=null&&e.attackerId!==0&&e.attackerId!==e.targetId,a=shallow(e);
      a.returned=back?e.selfDamage:0;a.collision=e.id;
      ['selfDamage','rammerFrom','attackerKilled','attackerHealthAfter'].forEach(function(k){delete a[k];});
      if(e.damage>0||!back)out.push(a);
      if(back){
        var b=shallow(a);b.id=e.id+':back';b.attackerId=e.targetId;b.targetId=e.attackerId;b.damage=e.selfDamage;b.returned=e.damage||0;
        delete b.killed;delete b.healthAfter;if(e.attackerKilled)b.killed=true;if(e.attackerHealthAfter!=null)b.healthAfter=e.attackerHealthAfter;
        out.push(b);
      }
    });
    return out;
  }
  var mutualCache=new WeakMap();
  function eventsOf(battle){
    var list=battle&&Array.isArray(battle.damageEvents)?battle.damageEvents:[],rows=list.length?mutualCache.get(list):list;
    if(!rows){rows=mutualRams(list);mutualCache.set(list,rows);}
    return rows;
  }
  function damageEvents(){return eventsOf(current);}
  function eventIn(battle,id){var list=eventsOf(battle);for(var i=0;i<list.length;i++)if(list[i].id===id)return list[i];return null;}
  function eventOf(id){return eventIn(current,id);}
  // As the focused vehicle sees it: damage he took (incoming, his own fall or overload too), damage he did (outgoing).
  function eventDirection(e){var f=focusId();if(!e||f==null)return null;return e.targetId===f?'incoming':e.attackerId===f?'outgoing':null;}
  function eventReason(e){return EVENT_REASONS[e&&e.reason]||{name:String(e&&e.reason||'Other damage').replace(/_/g,' ').replace(/^./,function(c){return c.toUpperCase();}),glyph:'other'};}
  function eventGlyph(e){
    var name=eventReason(e).glyph,box=node('span',undefined,'event-glyph');box.setAttribute('data-glyph',name);box.setAttribute('aria-hidden','true');
    box.innerHTML='<svg viewBox="0 0 20 20" focusable="false"><path d="'+EVENT_GLYPHS[name]+'"/></svg>';return box;
  }
  // The icon column of a list row (25.09; web/hit-rows.js): one fixed width on every hit and event row.
  var iconColumn=Rows.iconColumn;
  // The other party of an event, as a tile knows a vehicle: his roster row with what the catalogue or this battle's
  // hits know of his type, else the block of a hit he took part in. Null for none (a fall, the vehicle's own overload).
  // t: the battle time (gameTime) of the moment - a respawn mode's player comes back in another vehicle under the same id
  // (BACKLOG 99): the vehicle he drove then, and only the hits of that life. Without t: the roster's row, any hit.
  function vehicleInfo(id,t){
    if(id===undefined||id===null||id===0)return null;
    var life=lifeOf(id,t),row=life?life.row:rosterRow(id);if(row&&row.type)return rosterVehicle(row);
    var hits=(current&&current.hits)||[],i;
    for(i=0;i<hits.length;i++){if(hits[i].targetId===id&&hits[i].target&&inLife(life,hits[i].gameTime))return hits[i].target;if(hits[i].attackerId===id&&hits[i].attacker&&inLife(life,hits[i].gameTime))return hits[i].attacker;}
    return row?{name:row.name||'Unknown vehicle'}:null;
  }
  function vehicleName(id,t){var v=vehicleInfo(id,t);return v&&v.name?v.name:'an unknown vehicle';}
  // The life of a vehicle id in force at battle time t (null without t or a roster row), and whether time u falls in it.
  function lifeOf(id,t){return current&&t!==undefined&&t!==null?ArmorInspectorData.rosterLife(current,id,t):null;}
  function inLife(life,u){return !life||(life.from===-Infinity&&life.until===Infinity)||(Number.isFinite(u)&&u>=life.from&&u<life.until);}
  // A damage event's moment for the vehicles in it: its first tick (an episode never spans two lives).
  function eventTime(e){return e&&Number.isFinite(e.start)?e.start:e&&e.gameTime;}
  // The battle time a hit on screen stands at: a recorded hit's own, a damage event's.
  function hitTime(h){return h&&h.damageEvent?eventTime(h.damageEvent):h&&h.gameTime;}
  function selfDamage(e){return e.attackerId==null||e.attackerId===0||e.attackerId===e.targetId;}
  // Server time to the page's clock: the offset of any hit that carries both (the recorder writes both on every record).
  function gameClock(t){
    var hits=(current&&current.hits)||[],i;
    for(i=0;i<hits.length;i++)if(Number.isFinite(hits[i].gameTime)&&Number.isFinite(hits[i].receivedAt))return clock(t+hits[i].receivedAt-hits[i].gameTime);
    return '—';
  }
  function eventSeconds(e){var s=Number(e.end)-Number(e.start);return Number.isFinite(s)&&s>0?(s<10?s.toFixed(1):String(Math.round(s)))+' s':'';}
  function causeHit(e){var id=e.cause&&e.cause.hitId;return id==null?null:((current&&current.hits)||[]).find(function(h){return h.id===id;})||null;}
  function eventLines(e){
    var r=eventReason(e),at=eventTime(e),target=vehicleName(e.targetId,at),by=selfDamage(e)?null:vehicleName(e.attackerId,at),lines=[r.name],dealt=e.damage+' HP'+(e.killed?', destroyed':'');
    if(e.kind==='ram'){
      // A ram whose record names no second vehicle (1 of 202 ticks names the vehicle itself): said so, no second line.
      if(by){lines.push(target+' and '+by+' collided.','• Damage: '+dealt+' to '+target);if(e.returned>0)lines.push('• '+by+' lost: '+e.returned+' HP');}
      else lines.push(target+' took ram damage; the record names no other vehicle.','• Damage: '+dealt);
      var c=e.contact;lines.push('• Contact: '+(c?'recorded'+(Number.isFinite(c.closingSpeed)?', closing at '+Math.round(c.closingSpeed*3.6)+' km/h':''):'not recorded'));
    }else if(e.kind==='fire'){
      var shot=causeHit(e),out={destroyed:'the vehicle destroyed',extinguished:'put out'}[e.out]||'not seen';
      lines.push(target+' burned'+(eventSeconds(e)?' for '+eventSeconds(e):'')+'.','• Damage: '+dealt+(e.ticks>1?' in '+e.ticks+' ticks':''),
        '• Set by: '+(shot?vehicleName(shot.attackerId,shot.gameTime)+'’s hit at '+clock(shot.receivedAt):by||'not recorded'),'• End: '+out);
    }else{
      lines.push(by?target+' took '+e.damage+' HP from '+by+'.':target+' lost '+e.damage+' HP on its own.','• Damage: '+dealt+(e.ticks>1?' in '+e.ticks+' ticks'+(eventSeconds(e)?', '+eventSeconds(e):''):''));
    }
    lines.push('• Time: '+clock(e.receivedAt),'','• Click: the damaged vehicle, no penetration map');
    return lines;
  }
  function eventRow(e,view){
    var b=node('button',undefined,'hit event'),other=view==='incoming'?(selfDamage(e)?null:e.attackerId):e.targetId,info=vehicleInfo(other,eventTime(e));
    b.setAttribute('aria-pressed',String(selected===e.id));b.setAttribute('data-event',e.id);b.setAttribute('data-kind',e.kind);
    b.setAttribute('data-direction',view);b.setAttribute('data-result',e.damage>0?'damage':'none');if(e.killed)b.setAttribute('data-killed','true');
    var lines=eventLines(e),src=ArmorCrits.eventIcon(e.reason,view),mark;
    b.title=tipJoin(lines);
    b.appendChild(info?vehicleTile(info,true):node('span',undefined,'vehicle-tile event-self'));
    // The game's damage-log icon of the reason in the row's direction, titled with the row's heading and sentence;
    // a reason the client has no icon for keeps the page's glyph - in the same column.
    if(src)mark=iconColumn([{src:src,title:tipJoin(lines.slice(0,2))}]);else{mark=iconColumn([]);mark.setAttribute('data-n','1');mark.appendChild(eventGlyph(e));}
    b.appendChild(mark);
    var outcome=node('span',undefined,'hit-outcome'),line=node('span',undefined,'outcome-line');
    line.appendChild(node('span',view==='incoming'?'↙':'↗','outcome-dir'));
    line.appendChild(node('span',String(e.damage),'hit-damage'));
    outcome.appendChild(line);outcome.appendChild(node('span',clock(e.receivedAt),'hit-time'));b.appendChild(outcome);
    b.onclick=function(){selectEvent(e.id).catch(function(){});};
    return b;
  }
  // The quiet mark beside the hit count: the focused vehicle's logged damage does not add up to the HP it lost.
  function damageCheckMark(){
    var check=current&&current.damageCheck,f=focusId();if(!check||f==null)return null;
    var rows=(check.rows||[]).filter(function(r){return r.vehicleId===f;});if(!rows.length)return null;
    var lines=['Damage log incomplete','The logged damage of this vehicle does not add up to the HP it lost.'];
    rows.slice(0,6).forEach(function(r){lines.push('• '+(r.to!=null?'To '+gameClock(r.to):'At the end')+': lost '+r.lost+' HP, logged '+r.logged);});
    lines.push('','• Likely: out of view, splash, healing the record misses, or a wrong maximum HP');
    var m=node('span','≠','damage-check');m.title=tipJoin(lines);return m;
  }
  // The damaged vehicle's collision model: the block of a hit it took (the pose of that hit), else of a hit it fired
  // (rest pose), else its own export from the catalogue. {block, aim} or a rejection with the reason.
  function vehicleModel(id,t){
    var hits=(current&&current.hits)||[],i,h,life=lifeOf(id,t);
    for(i=0;i<hits.length;i++){h=hits[i];if(h.targetId===id&&h.target&&inLife(life,h.gameTime)&&(h.target.parts||[]).some(function(p){return p.modelKey;}))return Promise.resolve({block:h.target,aim:Array.isArray(h.aim)?h.aim:[0,0]});}
    for(i=0;i<hits.length;i++){h=hits[i];if(h.attackerId===id&&inLife(life,h.gameTime)&&swapParts(h).key)return Promise.resolve({block:h.attacker,aim:[0,0]});}
    var row=life?life.row:rosterRow(id),type=String((row&&row.type)||((vehicleInfo(id,t)||{}).type)||'');
    if(!type)return Promise.reject(new Error('No model of this vehicle in the record.'));
    return (catalogue?Promise.resolve():loadCatalogue()).then(function(){
      var entry=catalogueByType(type);if(!entry)throw new Error('This vehicle’s collision model is not exported yet.');
      return readVehicle(entry.id,0);
    }).then(function(record){return {block:record,aim:[0,0]};});
  }
  // The other party in the shooter role, as a recorded hit or the roster knows him: his gun against the model on screen.
  function eventShooter(id,t){
    if(id===undefined||id===null||id===0)return null;
    var known=recordedShooter(id,t);if(known){var v=shallow(known.vehicle);delete v.parts;return {vehicle:v,shells:known.shells};}
    var info=vehicleInfo(id,t);return info?{vehicle:shallow(info),shells:[]}:null;
  }
  // The scene of an event: a synthetic hit the loader and the viewer already understand, no points and no shells of
  // its own. A ram with a recorded contact stands the damaged vehicle in its pose AT the contact (the parts' transforms
  // and turret of the contact record, the frame of a hit's target), so the point lands on the part that was touched.
  function eventHit(e,source){
    var target=shallow(source.block),side=e.contact&&e.contact.sides&&e.contact.sides[String(e.targetId)],poses={},aim=source.aim||[0,0];
    ['shells','warnings','schema','worldTransform','motion'].forEach(function(k){delete target[k];});
    ((side&&side.parts)||[]).forEach(function(p){if(p&&Array.isArray(p.transform)&&p.transform.length===16)poses[p.id]=p.transform;});
    target.parts=(target.parts||[]).map(function(p){var q=shallow(p);if(poses[p.id])q.transform=poses[p.id];return q;});
    var poseOwn=Object.keys(poses).length>0;   // the contact recorded the parts' places: the pose is the record's own
    if(poseOwn&&side&&Array.isArray(side.aim))aim=side.aim.slice(0,2);
    var other=selfDamage(e)?null:eventShooter(e.attackerId,eventTime(e));
    return {id:'event:'+e.id,synthetic:true,damageEvent:e,poseOwn:poseOwn,direction:eventDirection(e)||'incoming',aim:aim,target:target,
      attacker:other?other.vehicle:null,attackerId:e.attackerId,targetId:e.targetId,points:[],rawHitPoints:[],warnings:[],
      shellCandidates:[],availableShells:other?other.shells.slice():[],shellStatus:'damage event',receivedAt:e.receivedAt,rangeAtImpact:null};
  }
  // What the viewer paints: the contact in the target's frame, mirrored the way Viewer.points mirrors a hit point.
  function eventLook(hit){
    var e=hit.damageEvent,kind=e.kind==='ram'?'ram':e.kind==='fire'?'fire':'plain',look={kind:kind};
    var side=e.contact&&e.contact.sides&&e.contact.sides[String(e.targetId)],p=side&&side.local;
    if(kind==='ram'&&Array.isArray(p)&&p.length===3&&p.every(Number.isFinite))look.point=[p[0],p[1],-p[2]];
    return look;
  }
  // THE VIEW A PICKED RECORD STARTS IN (sceneFrom 'record'; inherit, 03.10). A hit with a resolved point has a view of
  // its own - the shot's. A record WITHOUT one - a ram, a fire, a fall, a hit whose point was not restored - used to start
  // in the default view, whatever stood on screen: it takes the camera of the scene before (the viewer keeps it over the
  // clear below). The pose: a hit's parts and a ram's contact stand as recorded; a damage tile whose record has no pose
  // (eventHit: poseOwn false - its model is borrowed from another record) takes the turret and the gun on screen.
  // given (optional): the scene's inputs when the caller has them - the SAME scene built again because its record
  // changed (loadBattle: sceneFrom('same'), and the viewer keeps the old model until the new one stands), the way back
  // from a swapped view (⇅: sideFrom). Without them the record is PICKED: its own view and pose, nothing kept from ⇅.
  function selectEvent(id,given,auto){
    var e=eventOf(id);if(!e)return Promise.reject(new Error('Damage event not found'));
    var kept=given&&given.how==='same'?given:null;
    if(!given&&!auto)scenePick();
    if(!given)sidePose=null;
    if(!kept)poseDetached=false;
    selected=id;markHits();var token=++generation;message('Preparing the model…');if(viewer&&!kept)viewer.clear();
    return vehicleModel(e.targetId,eventTime(e)).then(function(source){return ArmorInspectorData.sceneFor({warnings:[]},eventHit(e,source));})
      .then(function(data){if(token!==generation)return;display(data,false,given||sceneFrom('record',{pose:!!data.hit.poseOwn}));return {battleId:current.id,eventId:id};})
      .catch(function(err){if(token===generation){sceneCleared();message(err.message);warnings([err.message]);}throw err;});
  }
  // The details under the scene of an event: the same words as its tile, row by row.
  function eventDetails(e){
    var view=eventDirection(e),r=eventReason(e);
    detail('Direction',view==='incoming'?'Incoming':view==='outgoing'?'Outgoing':'Not this vehicle',clock(e.receivedAt));
    var at=eventTime(e);
    detail(r.name,'Damage '+e.damage+' HP'+(e.killed?', destroyed':''),vehicleName(e.targetId,at)+(selfDamage(e)?'':' · by '+vehicleName(e.attackerId,at)));
    if(e.kind==='ram'){
      var part=viewer&&viewer.look&&viewer.look.part!=null?partLabel(viewer.look.part,viewer.loadedData&&viewer.loadedData.hit.target.parts):null;
      detail('Contact',e.contact?(part||'Recorded'):'Not recorded',e.contact?'Client physics'+(Number.isFinite(e.contact.closingSpeed)?', closing at '+Math.round(e.contact.closingSpeed*3.6)+' km/h':''):'Battles before the contact log');
      if(!selfDamage(e)&&e.returned>0)detail('Other side lost',e.returned+' HP',vehicleName(e.attackerId,at));
    }else if(e.kind==='fire'){
      var shot=causeHit(e);
      detail('Burned',eventSeconds(e)||'—',e.ticks+' ticks · '+({destroyed:'the vehicle destroyed',extinguished:'put out'}[e.out]||'end not seen'));
      detail('Set by',shot?vehicleName(shot.attackerId,shot.gameTime):selfDamage(e)?'—':vehicleName(e.attackerId,at),shot?'Hit at '+clock(shot.receivedAt):'Causing shot not recorded');
    }else if(e.ticks>1)detail('Ticks',String(e.ticks),eventSeconds(e));
  }
  function renderHits(){
    renderFocus();
    var container=$('hits');container.replaceChildren();var hits=current?current.hits.filter(function(h){var d=viewDirection(h);return !!d&&(filter==='all'||d===filter);}):[];var own=renderHeading();
    // The damage no shell dealt (25.09): its own rows, filtered the same way, merged into the hits by server time.
    var events=current?damageEvents().filter(function(e){var d=eventDirection(e);return !!d&&(filter==='all'||d===filter);}).slice().sort(function(a,b){return a.gameTime-b.gameTime;}):[];
    $('hit-count').textContent=current?hits.length+' hits'+(events.length?' · '+events.length+' other damage':'')+(own?' · battle in '+own.name:''):'';
    var mark=current?damageCheckMark():null;if(mark)$('hit-count').appendChild(mark);
    // The empty list says which emptiness it is: no records at all, a filter that hides them, or a focused
    // vehicle this battle never recorded a hit for - and then whether his own model is the scene on screen.
    if(!hits.length&&!events.length){
      var any=!!current&&(current.hits.some(function(h){return !!viewDirection(h);})||damageEvents().some(function(e){return !!eventDirection(e);}));
      container.appendChild(node('p',!current?'No records yet. Start the game with the recorder and play a battle. The viewer can stay open.':any?'No hits for the chosen filter.':focusNote||'No hits for '+focusName()+' in this battle','empty'));
      return;}
    var next=0,flush=function(before){while(next<events.length&&!(events[next].gameTime>=before)){container.appendChild(eventRow(events[next],eventDirection(events[next])));next++;}};
    hits.forEach(function(h){if(Number.isFinite(h.gameTime))flush(h.gameTime);var view=viewDirection(h);
      // One tooltip for the whole row (the tile inside is bare): who, then the result and the critical damage.
      // result() speaks for a details row labelled Result: after the key its own leading "Result" goes.
      var critWords=ArmorCrits.describe(h,true),said=result(h).replace(/^Result (\d)/,'Effect $1').replace(/^Result not/,'Not');
      // A hit of the death camera (11.11) has no recorded blocks of its vehicles: the roster names them.
      var other=view==='incoming'?h.attacker||vehicleInfo(h.attackerId,h.gameTime):h.target||vehicleInfo(h.targetId,h.gameTime),only=replayOnlyWords(h);
      // The row itself (web/hit-rows.js, shared with the replay viewer's shots panel): the tile, the crit icons, the outcome.
      var mark=null;if(only){mark=sceneMark('replay');mark.classList.add('replay-only');mark.title=only.mark;mark.setAttribute('data-tip-own','');}
      var b=Rows.hitRow(h,view,other,{pressed:selected===h.id&&!poseDetached,crits:ArmorCrits.badges(h,view),time:hitClock(h),mark:mark});b.setAttribute('data-hit',String(h.id));
      b.title=(view==='incoming'?'Incoming from '+((other||{}).name||'?'):'Outgoing at '+((other||{}).name||'?'))+'\n• Result: '+said+(critWords?'\n• Critical damage: '+critWords:'')+(only?'\n• Scene: '+only.row:'');
      b.onclick=function(){selectHit(h.id).catch(function(){});};container.appendChild(b);});
    flush(Infinity);
  }
  // The pressed row of the list, without building the list again (audit APP1-08: opening a battle built it twice).
  function markHits(){var rows=$('hits').children||[];for(var i=0;i<rows.length;i++){var id=rows[i].getAttribute&&(rows[i].getAttribute('data-hit')||rows[i].getAttribute('data-event'));if(id!==null&&id!==undefined)rows[i].setAttribute('aria-pressed',String(id===String(selected)&&!poseDetached));}}
  // THE SELECTED HIT IN THE 3D REPLAY VIEWER (21.11, BACKLOG 118): opens the viewer on this hit's shot view. Its button stood
  // beside the Collision model tile (28.11, D-128); since BACKLOG 171 it is the top line's Replays entry (goReplays).
  // replayShot: the command's fields of a hit - its gameTime (the viewer finds its shot by it, the attacker and the target:
  // playback.js openShotParam), the vehicle in focus - or null; also the full-screen view's state (hitsViewState).
  function replayShot(h){
    if(!current||!h||h.synthetic||h.damageEvent||!Number.isFinite(h.gameTime)||h.attackerId==null||h.targetId==null)return null;
    var focus=focusVehicle!=null?focusVehicle:playerId();
    var route={at:Number(h.gameTime.toFixed(3)),attacker:h.attackerId,target:h.targetId,focus:focus!=null?focus:h.targetId};
    var context=ArmorShotContext.resolve(h,current.shotEvents||[],current),tr=context&&context.tracer;
    if(tr&&tr.shotId!=null)route.shotId=String(tr.shotId);
    return route;
  }
  // ===================== THE TWO SCENES OF A HIT (11.11) =====================
  // The user, 11.11 (docs/PRODUCT.md, the battle log from the replay): a hit of a battle made from its replay keeps the
  // in-game SNAPSHOT of its scene and gets a scene REBUILT from the replay; the page can switch - "which picture to take,
  // the reconstruction or the actual one" - so a disputed hit (100 % and no penetration, 0 % and a penetration) shows
  // which of the two agrees with what the server did. The data side is local-data.js sceneHit.
  //   - The DEFAULT is the rebuilt scene (user 11.11 evening, after his battles on 1.06: it shows the picture more
  //     accurately than the snapshot; until then the snapshot was the default): a hit that has one is shown from it, the
  //     snapshot is one click away; a hit without one is shown from its snapshot. A choice the player made stays his.
  //   - The choice is a remembered setting (#scene-source-value, a hidden control of the menu: stored, restored and reset
  //     with the rest), set by the two scene chips of the Hit line tile (paintSceneChips; until 11.11 evening two icon
  //     buttons in the scene's toolbar, which the user did not find). It is an INPUT OF THE SCENE: its one owner,
  //     sceneSourceChanged, shows the hit on screen again from the other scene (sceneFrom 'scene': the scene's own pose,
  //     the camera as it stands) and touches nothing else - the shell, the settings, the list stay.
  //   - The pressed chip is the scene SHOWN: a hit with one scene shows that one whatever the choice (the rebuilt scene of
  //     a death-camera hit, which has no snapshot; the snapshot of a hit the replay could not rebuild), and its one chip
  //     says why there is no other. A battle published from the recorder alone has no chips: the snapshot is all it has.
  //   - Both scenes: the chips give the page's verdict in each with the server's outcome, and their words how the two
  //     differ (the mod's comparison block; compareScenes, for the hit on screen only); the chip of the other scene is
  //     amber when its verdict differs.
  function hitClock(h){return Number.isFinite(h&&h.receivedAt)?clock(h.receivedAt):h&&Number.isFinite(h.gameTime)?gameClock(h.gameTime):'—';}
  function sceneWanted(){var e=$('scene-source-value');return e&&e.value==='snapshot'?'snapshot':'replay';}
  // A row of the list for a hit the recorder never saw: its words, or null.
  function replayOnlyWords(h){
    if(!h||h.source!=='replay'||h.target)return null;
    var rebuilt=ArmorInspectorData.scenesOf(h).replay;
    return {row:rebuilt?'from the replay only: no in-game snapshot':'from the replay only: no scene',
      mark:rebuilt?'Recorded from the replay\nNo in-game snapshot: the recorder did not see this hit (the death camera). Its scene is rebuilt from the replay.'
        :'Recorded from the replay\nNo in-game snapshot: the recorder did not see this hit (the death camera), and the replay could not rebuild its scene. Its damage and parties are the replay’s.'};
  }
  var SCENE_GLYPHS={snapshot:['M2 5.2h2.9l1.2-1.8h3.8l1.2 1.8H14v7.4H2z',[8,8.8,2.3]],replay:['M7.4 13h7.1',[7.4,7.6,5.4],[7.4,4.9,1.1],[4.8,8.9,1.1],[10,8.9,1.1]]};
  function sceneMark(kind){
    var NS='http://www.w3.org/2000/svg',span=node('span',undefined,'scene-mark'),svg=document.createElementNS(NS,'svg'),g=SCENE_GLYPHS[kind];
    svg.setAttribute('viewBox','0 0 16 16');svg.setAttribute('aria-hidden','true');
    var path=document.createElementNS(NS,'path');path.setAttribute('d',g[0]);svg.appendChild(path);
    g.slice(1).forEach(function(c){var circle=document.createElementNS(NS,'circle');circle.setAttribute('cx',c[0]);circle.setAttribute('cy',c[1]);circle.setAttribute('r',c[2]);svg.appendChild(circle);});
    span.appendChild(svg);span.setAttribute('role','img');span.setAttribute('aria-label',kind==='replay'?'From the replay':'In-game snapshot');return span;
  }
  // The recorded hit on screen and its scenes; null when the scene is not a recorded hit (a browsed vehicle, ⇅, an event).
  function sceneState(){
    if(!current||!activeHit||activeHit.synthetic||activeHit.vehicle||activeHit.damageEvent)return null;
    var base=current.hits.find(function(h){return h.id===activeHit.id;});if(!base)return null;
    var have=ArmorInspectorData.scenesOf(base);
    return {base:base,have:have,shown:activeHit.sceneSource==='replay'?'replay':have.snapshot?'snapshot':null};
  }
  // A click on a scene chip (paintSceneChips). A scene this hit lacks has no button to click.
  function pickScene(which){
    var st=sceneState(),box=$('scene-source-value');
    if(st&&!st.have[which])return;
    if(box.value!==which){box.value=which;persistSettings();}
    sceneSourceChanged();
  }
  // THE ONE OWNER OF THE SCENE CHOICE: a click, the settings' restore and their reset all come here. The hit on screen is
  // shown again when the scene it would be shown from is another one; nothing else is reset.
  function sceneSourceChanged(){
    var st=sceneState();
    if(st&&ArmorInspectorData.sceneHit(st.base,sceneWanted(),current).shown!==st.shown){selectHit(st.base.id,sceneFrom('scene')).catch(function(){});return;}
    paintSceneChips();
  }
  // The words of the scene chips (paintSceneChips): a chip's title, then one sentence of what a click does or why the other
  // scene is not there. A hit of a battle published from the recorder alone has no chip: its one scene is the snapshot,
  // as on every battle before 11.11; a hit with no scene at all says so on the scene itself (D.NO_SCENE).
  var SCENE_WORDS={
    snapshot:['In-game snapshot','A click shows this hit from the in-game snapshot; the page remembers the choice.','The target’s pose and armour as the recorder read them in the battle, the scene the game drew.','• Default: the rebuilt scene, where the hit has one'],
    replay:['Rebuilt from the replay','A click shows this hit rebuilt from the replay; the page remembers the choice.','The same hit in the pose the replay gives: the vehicle’s place and hull 0.2 s before the hit, the turret and gun from the replay’s angles.','• Default: the page shows a hit from its rebuilt scene where it has one'],
    noSnapshot:['In-game snapshot: none','The recorder did not see this hit (the death camera): it is in the replay only, so it is shown rebuilt from the replay.'],
    noReplayHit:['Rebuilt from the replay: none','The replay did not give what this hit’s scene needs (the target’s place, its vehicle or a part model), so it is shown from its in-game snapshot.']};
  // The icon of the one scene a hit has: its title, then that it is the scene on screen.
  var SCENE_ONLY='This hit has only this scene: it is the one on screen.';
  // THE HIT LINE TILE'S SCENE ROW (#shot-scenes) IS THE SWITCH (user 11.11: he looked for the switch there). Both scenes:
  // two buttons - the page's verdict on the first point in the snapshot and in the rebuilt scene - the one on screen
  // pressed (framed); a click shows the hit from that scene through the one owner of the choice (pickScene ->
  // sceneSourceChanged), the setting #scene-source-value with it. Beside them the server's outcome; the button of the other
  // scene amber when its verdict differs. Each button's words: its title, what a click does, then every point, how the
  // scenes differ (the mod's comparison block, rebuilt minus snapshot) and where the rebuilt one is weaker. A hit with one
  // scene of a battle made from its replay: BOTH icons still (user 11.11 night: no explanation text on the screen) - the
  // scene it has framed as the one on screen, the one it lacks dimmed and not pressable (aria-disabled, not a button), the
  // reason it is absent only in that icon's tooltip (a click shows it, web/tooltips.js); no words on the row. A hit of a
  // battle published from the recorder alone, or with no scene at all: no row.
  function paintSceneChips(st){
    var row=$('shot-scenes');if(!row)return;
    if(st===undefined)st=sceneState();
    var s=st&&st.have.replay?st.base.replayScene:null,one=!!(st&&st.have.snapshot&&!st.have.replay&&current&&current.source==='replay');
    if(!s&&!one){if(!row.hidden){row.hidden=true;row.replaceChildren();}return;}
    row.replaceChildren();row.hidden=false;
    var f=function(x,d){return (x>0?'+':x<0?'−':'')+Math.abs(x).toFixed(d);},limits=s?(s.limits||[]).concat(s.problems||[]):[];
    var weaker=limits.length?['','Weaker in the rebuilt scene'].concat(limits.map(function(l){return '• '+l;})):[];
    var chip=function(kind,text,cls,button){
      var c=node(button?'button':'span',undefined,'chip scene-chip'+(cls?' '+cls:''));
      if(button){c.type='button';c.id='scene-chip-'+kind;c.setAttribute('aria-pressed',String(st.shown===kind));c.onclick=function(){pickScene(kind);};}
      if(kind)c.appendChild(sceneMark(kind));if(text)c.appendChild(document.createTextNode(text));row.appendChild(c);return c;};
    if(!st.have.snapshot||!st.have.replay){
      var only=st.have.snapshot?'snapshot':'replay',absent=only==='snapshot'?'replay':'snapshot';
      ['snapshot','replay'].forEach(function(kind){
        var here=kind===only,c=chip(kind,'',here?'shown single':'off single');
        c.id='scene-chip-'+kind;
        if(here){c.setAttribute('role','img');c.setAttribute('aria-label',SCENE_WORDS[kind][0]);
          c.title=tipJoin([SCENE_WORDS[kind][0],SCENE_ONLY,SCENE_WORDS[kind][2]].concat(kind==='replay'?weaker:[]));}
        else{c.setAttribute('role','img');c.setAttribute('aria-disabled','true');c.setAttribute('aria-label',SCENE_WORDS[absent==='snapshot'?'noSnapshot':'noReplayHit'][0]);
          c.title=tipJoin(SCENE_WORDS[absent==='snapshot'?'noSnapshot':'noReplayHit']);}
      });
      row.appendChild(helpDotFor(['scene-chip-snapshot','scene-chip-replay']));
      return;
    }
    var last=sceneCmp.last&&sceneCmp.last.id===st.base.id&&sceneCmp.last.key===sceneCmp.key?sceneCmp.last:null,first=last&&last.lines[0];
    var a=chip('snapshot',first?first.a:last?'—':'…',st.shown==='snapshot'?'shown':'',true),b=chip('replay',first?first.b:last?'—':'…',st.shown==='replay'?'shown':'',true);
    var other=last&&last.differs?(st.shown==='snapshot'?b:a):null;
    if(other)other.classList.add('differs');
    chip(null,'server: '+serverWords(st.base),'server').title=tipJoin(['The server’s outcome','What the server reported for this hit; the two scenes’ verdicts are read against it.','• Hit: '+result(st.base)]);
    var c=s.comparison,lines=['','The page’s verdict in the snapshot / in the rebuilt scene, for the shell on screen; the framed one is on screen.'];
    if(last)last.lines.forEach(function(l){lines.push('• '+l.part+': '+l.a+' / '+l.b+' (server: '+l.server+')');});
    else lines.push('• Computing…');
    lines.push('• Hit: '+result(st.base));
    if(c&&!c.why){
      var pts=(c.points||[]).filter(function(p){return p&&p.distance!=null;}),max=function(k){return pts.reduce(function(m,p){return p[k]!=null&&Math.abs(p[k])>Math.abs(m)?p[k]:m;},0);};
      lines.push('','Rebuilt minus snapshot');
      if(pts.length)lines.push('• Point: '+max('distance').toFixed(2)+' m apart, angle '+f(max('incidenceDiff'),1)+'°, armour '+f(max('nominalDiff'),0)+' mm');
      if(c.turretYawDiff!=null)lines.push('• Turret '+f(c.turretYawDiff,1)+'°, gun '+f(c.gunPitchDiff,1)+'°');
      // The hull (row 80, 12.11): the mod's hullWorld - the two scenes' hulls compared in the world - where it gives it;
      // an older battle file has only hullFromRest (how the snapshot's hull sits on its chassis).
      if(c.worldShift!=null)lines.push('• Vehicle: '+c.worldShift.toFixed(2)+' m, '+c.worldRotation.toFixed(1)+'°'+(!c.hullWorld&&c.hullFromRest?'; the snapshot’s hull sways '+c.hullFromRest.rotation.toFixed(1)+'° off rest':''));
      if(c.hullWorld&&c.hullWorld.shift!=null)lines.push('• Hull in the world: '+c.hullWorld.shift.toFixed(2)+' m, '+c.hullWorld.rotation.toFixed(1)+'°');
      if(c.rangeDiff!=null)lines.push('• Range: '+f(c.rangeDiff,1)+' m');
      if(c.stopDistance&&c.stopDistance.replay!=null)lines.push('• From the server’s stop: '+c.stopDistance.snapshot.toFixed(2)+' m snapshot, '+c.stopDistance.replay.toFixed(2)+' m rebuilt');
    }
    lines=lines.concat(weaker);lines.push('','Nominal penetration against the armour, not the rolled RNG.');
    [a,b].forEach(function(el,i){var w=SCENE_WORDS[i?'replay':'snapshot'].slice();
      if(el===other)w.push('• Amber: the page’s verdict in this scene is another one');
      el.title=tipJoin(w.concat(lines));});
    row.appendChild(helpDotFor(['scene-chip-snapshot','scene-chip-replay']));
  }
  function serverWords(hit){
    if(hit.damage>0)return hit.damage+' HP';
    var p=(hit.points||[]).filter(function(q){return q.effect!==undefined;});
    return p.length?String(effects[p[p.length-1].effect]||p[p.length-1].effect).toLowerCase():'—';
  }
  // THE PAGE'S VERDICT IN BOTH SCENES, for the hit on screen and the shell on screen (shotStats asks; a camera move does
  // not): each scene is cast the way the Statistics log casts a hit (ArmorViewer.verdictsFor, the record's pose), so the
  // two figures differ by the scene alone. Never for the whole battle. The result stands for the same hit and shell, so
  // the switch flipped back and forth casts nothing again.
  var sceneCmp={key:null,timer:null,last:null};
  function compareScenes(shell){
    var st=sceneState();if(!st||!st.have.snapshot||!st.have.replay||!shell||!window.ArmorViewer||!ArmorViewer.verdictsFor)return;
    var key=current.id+'/'+st.base.id+'|'+JSON.stringify(shell);if(key===sceneCmp.key)return;
    sceneCmp.key=key;window.clearTimeout(sceneCmp.timer);paintSceneChips(st);
    var battle=current,base=st.base;
    sceneCmp.timer=window.setTimeout(function(){
      var cast=function(which){var h=ArmorInspectorData.sceneHit(base,which,battle).hit;
        return ArmorInspectorData.sceneFor(battle,h).then(function(data){if(data.geometryIncomplete)return [];
          var context=ArmorShotContext.resolve(h,battle.shotEvents||[],battle);return ArmorViewer.verdictsFor(data,ArmorViewer.points(h,context),shell);});};
      Promise.all([cast('snapshot'),cast('replay')]).then(function(both){
        if(sceneCmp.key!==key)return;
        sceneCmp.last=sceneVerdicts(base,both[0]||[],both[1]||[],key);
        paintSceneChips();
      }).catch(function(e){if(window.console)console.warn('Bullba Hits scenes: hit '+base.id+' not compared: '+(e&&e.message||e));});
    },120);
  }
  function verdictWords(v){var r=v&&v.result||{};return !v?'—':r.reason==='ricochet'?'ricochet':r.chance==null?'—':Math.round(r.chance)+' %';}
  function verdictClass(v){var r=v&&v.result||{};return !v?null:r.reason==='ricochet'?'ricochet':r.chance==null?null:r.chance>=50?'pen':'no-pen';}
  // Point by point: the part, the two verdicts, the server's effect there; differs - the class (pen, no pen, ricochet) of
  // some point is another in the other scene.
  function sceneVerdicts(base,snap,rebuilt,key){
    var by=function(list,i){return list.find(function(v){return v.index===i;})||null;},indices=[],differs=false,lines=[];
    snap.concat(rebuilt).forEach(function(v){if(indices.indexOf(v.index)===-1)indices.push(v.index);});indices.sort(function(x,y){return x-y;});
    indices.forEach(function(i){var a=by(snap,i),b=by(rebuilt,i),any=a||b;
      if(verdictClass(a)!==verdictClass(b))differs=true;
      lines.push({part:partLabel(any.part,(base.target||{}).parts),a:verdictWords(a),b:verdictWords(b),server:String(effects[any.effect]||any.effect)});});
    return {id:base.id,key:key,lines:lines,differs:differs};
  }
  // A pick (a row clicked, ⇅ back): any vehicle still on its way gives way to it (scenePick). auto (loadBattle): a read
  // nobody asked the scene for - it is put on a free scene only, so there is nothing to give way.
  function selectHit(id,given,auto){
    if(current&&!current.hits.some(function(h){return h.id===id;})&&eventOf(id))return selectEvent(id,given,auto);
    if(!current||!current.hits.some(function(h){return h.id===id;}))return Promise.reject(new Error('Hit not found'));
    var kept=given&&given.how==='same'?given:null;
    if(!given&&!auto)scenePick();
    if(!given)sidePose=null;
    if(!kept)poseDetached=false;
    selected=id;markHits();var token=++generation;message('Preparing the model…');if(viewer&&!kept)viewer.clear();
    // A scene that could not be read or shown leaves an empty scene painted as one (sceneCleared, audit APP2-03),
    // not the tiles and the strip of the hit before over a cleared viewer.
    return ArmorInspectorData.scene(current,id,sceneWanted()).then(function(data){if(token!==generation)return;display(data,false,given||sceneFrom('record'));return {battleId:current.id,hitId:id};}).catch(function(e){if(token===generation){sceneCleared();message(e.message);warnings([e.message]);}throw e;});
  }
  // The exporter bumps one shared index timestamp on every publish, so a shot in another battle used to reload
  // this battle, re-select the same hit and rebuild the scene from scratch - losing the camera, the pinned line
  // and the explored pose. A fingerprint of the selected hit's own record decides instead. It is a subset, not
  // JSON of the whole hit: one hit carries the full armour descriptor of every part, about 128 KB, and
  // stringifying that on each poll would be exactly the kind of work this removes. Hits are immutable once
  // written except for enrichment, and every enriched field (points, models, shells, attacker, warnings) is in
  // the key. The shooter's parts are in it too (0.7.11): his models arrive after the hit is published, and both
  // the swap tile and the spinner read them, so their arrival has to count as a change.
  function hitFingerprint(hit){
    if(!hit)return null;
    var stamp=function(p){return [p.id,p.name,p.modelKey,p.modelPending,p.modelError,p.armorSource,p.resource,(p.transform||[]).join(' ')].join('~');};
    // The scene rebuilt from the replay (11.11) is the hit's second scene: its arrival, and its models, change the hit.
    var second=hit.replayScene&&hit.replayScene.target?[hit.replayScene.poseTime,(hit.replayScene.target.parts||[]).map(stamp).join(';')].join('/'):'';
    var parts=((hit.target||{}).parts||[]).map(stamp).join(';')+'/'+((hit.attacker||{}).parts||[]).map(stamp).join(';');
    var attacker=hit.attacker||{},target=hit.target||{};
    return [hit.id,hit.receivedAt,hit.damage,viewDirection(hit),hit.rangeAtImpact,hit.shellStatus,hit.effectsIndex,hit.shellVelocity,
      JSON.stringify(hit.points||[]),JSON.stringify(hit.rawHitPoints||[]),JSON.stringify(hit.aim||[]),
      (hit.warnings||[]).join('|'),(hit.shellCandidates||[]).length,(hit.availableShells||[]).length,
      target.name,attacker.name,attacker.gun,attacker.gunDispersion,attacker.gunHeight,attacker.gunHeightFrom,parts,second].join('\u0001');
  }
  // A SAVED BATTLE WHOSE FILE IS OUT OF DATE (BACKLOG 55, the user's decision of 02.10): the mod no longer publishes every
  // battle again after an update; the index marks such a one 'stale'. Opening it shows the file there is at once and, in the
  // game, asks the mod to prepare it ('prepareBattle', once a page); the poll looks for its new revision every 2 s meanwhile
  // and reads it again when it comes (openBattleCurrent). Outside the game nobody prepares it: the file there is shown.
  var battleAsked={},battlePreparing=null;
  function askPrepare(id){
    var row=battleSummary(id);
    if(!row||!row.stale||!host.game||!host.canSend()||battleAsked[id])return;
    battleAsked[id]=true;battlePreparing=id;
    sendCommand('prepareBattle',{battleId:String(id)});schedulePoll();
  }
  // how: WHO ASKED FOR THE READ (03.10). 'pick' - the user opened this battle in the picker: its first hit, or the seat's
  // model, takes the scene. 'list' - the Hits list shown for a battle not read yet (setMode): the list is filled and the
  // scene is left alone, whatever is or is not on it. None - the page's start and the poll: the scene is filled only when
  // it is free (sceneFree), and a scene of this battle whose hit is gone from the record is replaced. In every case the hit
  // on screen is built again only when its own record changed, and then in the view on screen.
  function loadBattle(id,keep,how){
    askPrepare(id);
    if(how==='pick')scenePick();
    // Another battle: the scene on its way from the one being left is dropped. The first battle read leaves nothing
    // behind - a vehicle on its way stays (it used to be dropped with the first click on Hits).
    var request=++battleGeneration,rev=(battleSummary(id)||{}).rev||null;if(current&&current.id!==id)++generation;
    return ArmorInspectorData.battle(id).then(function(b){
      if(request!==battleGeneration)return;
      loadedRev=rev;
      var sameBattle=!!current&&current.id===b.id,kept=keep&&selected?b.hits.find(function(h){return h.id===selected;}):null;
      // A view the user built is kept whatever the record did (audit APP1-01/APP2-01): ⇅, a roster shooter, a browsed
      // vehicle - a poll with a new stamp put the recorded hit back over them, with its camera, pin and pose. The
      // recorded hit itself is rebuilt only when its own record changed (currentHitKey, set by the finisher).
      var built=!!activeHit&&(activeHit.synthetic||activeHit.id!==selected);
      var unchanged=!!kept&&sameBattle&&(built||(currentHitKey!==null&&hitFingerprint(kept)===currentHitKey));
      // Another battle is read from its own player's seat again, and the model of a vehicle without hits in
      // the battle that is being left goes with it.
      if(!sameBattle){focusVehicle=null;focusStamp=null;focusScene=null;focusSceneKey=null;focusNote='';}
      current=b;ArmorShotTelemetry.load(b.shotEvents||[]);logBattle(b,rev);
      var keptEvent=keep&&selected&&!kept?eventIn(b,selected):null;
      var existing=keep&&selected&&(b.hits.some(function(h){return h.id===selected;})||!!keptEvent);
      if(!existing)selected=null;
      renderHits();
      // An event on screen stays as it is: a republish rebuilds the list around it, never the scene (its record is final
      // once published - the exporter holds an episode back until it is over).
      // Any view built on it stays too (a shooter picked from the roster on the event's scene; review 25.09 #1) - only
      // the scene of ANOTHER event would be stale.
      if(keptEvent&&sameBattle&&activeHit&&activeHit.synthetic&&!(activeHit.damageEvent&&activeHit.damageEvent.id!==keptEvent.id))return;
      // The selected shot is untouched: the list, the shot events and the verdict queue are refreshed, the scene is not.
      // Only its critical-damage row follows, since crit ties may have arrived after the hit (they stay out of the
      // fingerprint, which would rebuild the scene).
      // The shot on screen is still the old object: the new ties go onto it, or the Statistics log would write
      // the old crit fields on the next shell change.
      if(unchanged){if(activeHit&&activeHit!==kept&&activeHit.id===kept.id&&!activeHit.synthetic)activeHit.crits=kept.crits;renderCritDetail(kept);return;}
      // The first hit of the list, which is the first hit the focused vehicle took part in: a record also
      // holds the hits between two other vehicles, and those are not on the list.
      var first=b.hits.find(function(h){return !!viewDirection(h);});
      // selectHit has said what went wrong with the scene itself (its message and warnings): it is not a battle
      // that could not be read, which is what refresh() reports for an error that reaches it (audit PD-11).
      // THE SAME SCENE BUILT AGAIN - the hit or the damage tile on screen changed in the record (its models arrived, the
      // game prepared a saved battle again): it keeps the camera, the pose, the pin and the ⌖ aim on screen, as another
      // shooter does (sceneFrom 'same'; 03.10: it came back in the record's view). With nothing of it on screen
      // it is simply read again - unless a vehicle is on its way there.
      if(existing){
        var shown=!!activeHit&&!!viewer&&!!viewer.loadedData&&(keptEvent?!!activeHit.damageEvent&&activeHit.damageEvent.id===keptEvent.id:!activeHit.synthetic&&activeHit.id===selected);
        if(!shown&&vehiclePick)return;
        return selectHit(selected,shown?sceneFrom('same'):null,true).catch(function(){});
      }
      // Nothing of this battle is selected. Whether this read may put something on the scene (how, above): a pick does;
      // a scene of this battle whose hit went from the record is replaced; a vehicle on screen or on its way stays; an
      // empty scene is filled, except by the read made for the Hits list alone.
      var listOnly=how==='list'||(how!=='pick'&&pollHow==='list');
      if(!(how==='pick'||(activeHit?!activeHit.vehicle:!listOnly&&!vehiclePick)))return;
      if(first)return selectHit(first.id,null,true).catch(function(){});
      // No hit of the focused vehicle in this record: his own collision model takes the place of the empty
      // scene, and only a vehicle the exporter never wrote falls back to a message.
      return showFocusEmpty();
    });
  }
  // The battle list keeps itself fresh: the index file is re-read every few seconds (a local file, cheap) and the
  // battle is reloaded only when the exporter has written a newer index; the chosen battle and hit are kept.
  var indexStamp=null,polling=false,pollTimer=null;
  // The index revision of the battle on screen when it was read (the mod's 'rev', optimisation plan C1): the index is
  // written whenever any battle is published - the background publishes one every few seconds after a start - and the open
  // battle (1-3 MB, its telemetry choice reset) is read again only when its own revision changed. An index without
  // revisions (an earlier build's) reads it again on every change, as before.
  var loadedRev=null;
  function openBattleCurrent(id){var row=battleSummary(id);return !!(current&&current.id===id&&row&&row.rev&&row.rev===loadedRev);}
  // how (optional): 'list' - asked by the Hits list being shown (setMode); a read already under way takes it over.
  var pollHow=null;
  function refresh(how){
    if(how)pollHow=how;
    if(polling)return Promise.resolve();polling=true;var seq=folderSeq;
    return ArmorInspectorData.index().then(function(index){var pv=pageVersion();recordsVersion=index.version||'';topLine.setVersion(BullbaTopLine.versionText(pv,index.version));if(index.application!=='local.armor_inspector'||!Array.isArray(index.battles))throw new Error('Invalid battle list');verdictStatus();
      // The first list read after the game folder was allowed (askFolder): the newest battle when the page had opened on one
      // by itself (the rule: shot-route.js); a read begun before the allowing does not count.
      var jump=false;if(newestAfter&&newestAfter===seq){newestAfter=0;jump=BullbaShotRoute.newestAfterFolder(fragment(),{mode:sidebarMode,picked:userPicks>0});}
      var revs=index.battles.some(function(b){return b&&b.rev;});
      var stamp=(revs?'':String(index.updatedAt||''))+':'+index.battles.map(function(b){return b.id+'/'+b.hits+'/'+(b.rev||'')+(b.stale?'/stale':'');}).join(',');if(stamp===indexStamp)return;indexStamp=stamp;
      var battles=index.battles,prior=$('battles').value;$('battles').replaceChildren();
      battleSummaries=battles.slice();
      // The battle the game is preparing is current now (BACKLOG 55): the poll goes back to its pace.
      if(battlePreparing){var asked=battleSummary(battlePreparing);if(!asked||!asked.stale){battlePreparing=null;schedulePoll();}}
      if(!battles.length){current=null;selected=null;++battleGeneration;$('battles').appendChild(node('option','No battles yet'));
        renderBattleList();syncBattlePick();
        // The scene of a battle that is gone goes with it, and an empty scene says where hits come from - in either panel
        // (03.10: only in Hits, and there a vehicle on screen was cleared too). A vehicle on screen or on its way is not the
        // battles' to clear; the read made for the Hits list alone writes nothing on the scene.
        if(activeHit?!activeHit.vehicle:!vehiclePick&&pollHow!=='list'){++generation;sceneCleared();renderHits();message('New hits appear here after a battle.');warnings([]);return;}
        renderHits();return;}
      battles.forEach(function(b){var option=node('option',new Date(b.startedAt*1000).toLocaleDateString('en-GB')+' \u00b7 '+b.map+(b.hits!=null?' \u00b7 '+b.hits:''));option.value=b.id;$('battles').appendChild(option);});var id=jump?battles[0].id:battles.some(function(b){return b.id===prior;})?prior:battles[0].id;if(jump&&id!==prior)folderJump=true;$('battles').value=id;
      renderBattleList();syncBattlePick();
      // The open battle is as it was (its revision): nothing to read. A vehicle of it shown without its model yet is looked
      // for again - that fallback used to come back only with a read of the battle another publish caused.
      if(openBattleCurrent(id)){
        // Only an EMPTY scene waits for that model (03.10: asked of the Hits panel, whatever stood on screen).
        if(sceneFree()&&pollHow!=='list'&&!selected&&!focusScene&&!current.hits.some(function(h){return !!viewDirection(h);}))return showFocusEmpty();
        return;
      }
      // A battle nobody has opened yet is not read for a list nobody looks at (the page opened on a vehicle: 1-3 MB, and
      // a saved battle the game would prepare for nothing): it waits for the Hits list (setMode). A battle already read
      // is read again in either panel - the hit on screen gets its models whatever list stands beside it (03.10: the
      // read waited for the switch back to Hits, and the scene changed on that click).
      if(!current&&sidebarMode!=='battles'){battlesDirty=true;return;}
      return loadBattle(id,current&&current.id===id,pollHow);
    }).catch(function(e){$('connection').textContent='No local records';if(!current&&sceneFree()){message(e.message);warnings([e.message]);}}).then(function(){polling=false;pollHow=null;});
  }
  // A battle the mod has not published is built from its replay when it is opened (local-data.js, 17.12.2026, BACKLOG 131):
  // its words stand on an empty scene while the builder works, and go when it is done.
  var buildWords=false;
  ArmorInspectorData.buildProgress(function(text){
    // 18.12: also over a hit on screen while the page goes to the newest battle after the game folder was allowed
    // (folderJump) - the build takes seconds and the old hit stood there with no sign of work
    if(text&&(!activeHit||folderJump)&&!vehiclePick){buildWords=true;message(text,true);}
    else if(!text&&buildWords){buildWords=false;if(!activeHit||folderJump)message('');folderJump=false;}
  });
  try{viewer=new ArmorViewer($('viewport'));}catch(e){console.warn('WebGL unavailable: '+e.message);message('');if(host.no3d)host.no3d($('viewport').parentNode,'hits');}
  if(viewer)viewer.setAutoFrame($('auto-frame').checked); // OFF by default (user, 22.09; it was on since 18.09)
  if(viewer)viewer.zoomLock=$('zoom-lock').checked;
  if(viewer)viewer.setLighting($('soft-lighting').checked); // on by default (user, 19.09); the checkbox is the switch
  if(viewer)viewer.setLightStrength(Number($('light-strength').value)/100);
  if(viewer)viewer.onInspect=inspectArmor;
  // The viewer's real frame rate next to the composition's own report: in the game the browser's frame pump
  // decides it, and it is neither 60 nor what a desktop browser shows. Refreshed at most once a second, and
  // left out entirely when there is no fresh sample - a stale figure would be worse than none.
  var backendText='',frameText='',frameAt=0,backendShown=null;
  function backendLine(){var line=backendText+frameText;if(line===backendShown)return;backendShown=line;$('heatmap-backend').textContent=line;}
  function frameBadge(){
    var now=Date.now();
    if(now-frameAt>=1000){frameAt=now;var rate=viewer&&viewer.frameRate?viewer.frameRate():null;frameText=rate?' · ~'+Math.round(rate.fps)+' fps':'';}
    backendLine();
  }
  // Keep a visible reason when the GPU chance map cannot be drawn.
  if(viewer)viewer.onBackend=function(text){backendText=text;frameBadge();var unavailable=/^Estimate unavailable:/.test(text);$('backend-badge').hidden=!unavailable;$('backend-badge').textContent=unavailable?text:'';};
  var shellTimer=0; // the end of a wheel glide (onCamera below)
  // The Distance slider and field show and set the SHOT RANGE (state.range, viewer.setShotRange): the camera to the hit point.
  if(viewer)viewer.onCamera=function(state){paintHull();var range=Number.isFinite(state.range)?state.range:state.distance,changed=lastDistance!==range;lastDistance=range;if(document.activeElement!==$('camera-distance-field'))$('camera-distance-field').value=Math.round(range);if(document.activeElement!==$('camera-zoom-field'))$('camera-zoom-field').value=state.zoom.toFixed(2);$('camera-distance').value=Math.round(distanceSlider(range));$('camera-zoom').value=Math.round(Math.max(0,Math.min(1000,Math.log(state.zoom/.1)/Math.log(1000)*1000)));var hr=viewer.heightRange(),hy=viewer.target.y;$('pivot-height').max=Math.max(1,Math.round((hr[1]-hr[0])*100));$('pivot-height').value=Math.round((hy-hr[0])*100);$('pivot-height-field').min=hr[0].toFixed(2);$('pivot-height-field').max=hr[1].toFixed(2);if(document.activeElement!==$('pivot-height-field'))$('pivot-height-field').value=hy.toFixed(2);var key=[state.distance,state.yaw,state.pitch,viewer.turretAngle,viewer.gunAngle].join(',');if(analysisKey!==null&&analysisKey!==key)staleEstimate();
    // A wheel glide changes the distance on every frame of its way (about sixteen a click). The shell - its
    // penetration at the new distance - and everything built on it are redone once, at the end: the last step
    // clears targetDistance before it renders, so the end runs at once, and a glide cut short (a hidden page)
    // is caught by the timer. The slider, the +/- keys, Fit and a restored camera set the distance directly
    // and are answered at once, as before.
    // A slider or a number box turned by the wheel (controlTurning) is a glide too: the picture follows every notch, the shell
    // is redone once the turn stops (user, 24.09: the Distance wheel stalled on the shell pipeline per notch).
    // The shot range (camera -> hit point) also moves while the camera orbits the vehicle or pans (24.09): any camera still on
    // its way (viewer.cameraGliding) is a glide here.
    if(changed&&(controlTurning()||viewer.cameraGliding())){window.clearTimeout(shellTimer);shellTimer=window.setTimeout(function(){shellTimer=0;updateShell();},150);}
    else if(changed){if(shellTimer){window.clearTimeout(shellTimer);shellTimer=0;}updateShell();}
    else if(totalEngine!==viewer.engine)shotStats();// The circle stands across the line from the camera to the aimed point, so a camera that moved needs it
    // redrawn; only the geometry is rebuilt here, the integral still waits for the cursor to rest.
    if(viewer.liveRadius100)viewer.drawLiveAim();};
  // Logarithmic slider between the viewer's distance limits: fine steps in a clinch, coarse steps far away.
  var limits=(window.ArmorViewer&&ArmorViewer.limits)||{distanceMin:3,distanceMax:1000},span=Math.log(limits.distanceMax/limits.distanceMin);
  function distanceSlider(d){return Math.log(Math.max(limits.distanceMin,d)/limits.distanceMin)/span*1000;}
  $('camera-distance-field').min=limits.distanceMin;$('camera-distance-field').max=limits.distanceMax;
  $('camera-distance').oninput=function(){if(viewer)viewer.setShotRange(limits.distanceMin*Math.exp(span*Number(this.value)/1000));};
  $('camera-distance-field').onchange=function(){if(viewer)viewer.setShotRange(Number(this.value)||limits.distanceMin);};
  $('camera-zoom').oninput=function(){if(viewer)viewer.setZoom(.1*Math.pow(1000,Number(this.value)/1000));}; // ×0.1 … ×100, ×1 at a third
  // No “back to the recorded shot” button any more (user, 18.09): clicking the hit in the list again
  // re-runs selectHit, which clears the viewer and rebuilds the scene, so the pin and the pose reset with it.
  // What the hit line's panel stands on: the pinned point, the recorded shot, or neither. One painter for the scene just
  // loaded (display) and for a pin put or taken (the viewer's onPin) - each had the words of its own (04.10).
  function paintShotSource(){
    var words=viewer&&viewer.pinned?'Pinned point':activeHit&&activeHit.synthetic?'No recorded shot':'Hit line';
    if($('shot-source').textContent!==words)$('shot-source').textContent=words;
  }
  if(viewer)viewer.onPin=function(){paintShotSource();shotStats();};
  $('auto-frame').onchange=function(){if(viewer)viewer.setAutoFrame(this.checked);};
  $('zoom-lock').onchange=function(){if(viewer)viewer.zoomLock=this.checked;};
  // Mouse smoothing (27.11): the drag's pointer mode, kept by the frame loop (web/frame.js) and read by the next drag.
  $('mouse-smoothing').onchange=function(){if(window.BullbaFrame)BullbaFrame.smoothing=this.value;};
  $('track-opacity').oninput=function(){if(viewer)viewer.setTrackOpacity(Number(this.value)/100);$('track-opacity-value').textContent=this.value+' %';};
  // Settings > Panel opacity (28.11 after 1.38, the replay viewer's twin): --panel-a, the name and rule both pages share
  // (web/rows.css --panel-s; style.css --panel, the Settings menu's background); 100 % = the solid menu as before
  function panelOpacity(el){var a=Math.max(0.2,Math.min(1,Number(el.value)/100||1));document.documentElement.style.setProperty('--panel-a',String(a));
    $('panel-opacity-value').textContent=Math.round(a*100)+' %';return a;}
  // end panelOpacity
  $('panel-opacity').oninput=function(){panelOpacity(this);};
  // The look of the map objects' signs on the hit line (28.11 after 1.38): the colour - kept by the hidden #path-sign-colour,
  // chosen by its swatches - and the opacity slider; both handed to the viewer together (viewer.js setPathLook).
  (function(){var pick=$('path-sign-colour'),slider=$('path-sign-opacity'),out=$('path-sign-opacity-value'),swatches=[].slice.call(document.querySelectorAll('#path-sign-swatches [data-colour]'));
    swatches.forEach(function(b){var c=ArmorViewer.pathSignColour(b.dataset.colour);b.style.background='rgb('+c.map(function(v){return Math.round(v*255);}).join(',')+')';
      b.onclick=function(){if(pick.value===b.dataset.colour)return;pick.value=b.dataset.colour;pick.dispatchEvent(new Event('change'));};});   // its handler, and the Settings' one save
    function apply(){out.textContent=slider.value+' %';swatches.forEach(function(b){b.setAttribute('aria-pressed',String(b.dataset.colour===pick.value));});
      if(viewer)viewer.setPathLook({colour:pick.value,opacity:Number(slider.value)/100});}
    pick.onchange=apply;slider.oninput=apply;})();
  BullbaSettings.impact.bind($('impact-color'),function(v){
    if(viewer){viewer.setImpactOpacity(v.opacity/100);viewer.setImpactColor(v.color);}});
  $('camera-zoom-field').onchange=function(){if(viewer)viewer.setZoom(Number(this.value));};
  $('pivot-height').oninput=function(){if(viewer){var r=viewer.heightRange();viewer.setPivotHeight(r[0]+Number(this.value)/100);}};
  $('pivot-height-field').onchange=function(){if(viewer)viewer.setPivotHeight(Number(this.value));};
  // Ricochet trace mode: a choice made for a weaker GPU survives the next battle (restoreSettings below).
  $('bounce-mode').onchange=function(){if(viewer)viewer.setBounceMode(this.value);};
  // Ricochet tint: a checkbox and a slider. Unticked means no blue at all; the slider keeps its value for the
  // next time the tint is switched on. The panels' ricochet labels follow (updateShell).
  (function(){var on=$('ricochet-tint-on'),input=$('ricochet-tint'),out=$('ricochet-tint-value'),row=input.parentNode;
    var apply=function(){ricochetTint=on.checked?Number(input.value)/100:0;out.textContent=input.value+' %';row.classList.toggle('off',!on.checked);if(viewer)viewer.setTint(ricochetTint);};
    input.oninput=function(){apply();updateShell();};
    on.onchange=function(){apply();updateShell();};})();
  // Ricochet dots: a checkbox and the spacing slider.
  (function(){var on=$('ricochet-dots-on'),input=$('ricochet-dots'),out=$('ricochet-dots-value'),row=input.parentNode;
    var apply=function(){out.textContent=input.value+' px';row.classList.toggle('off',!on.checked);if(viewer)viewer.setDots(on.checked,input.value);};
    input.oninput=apply;on.onchange=apply;})();
  // Part seams and the zone outline.
  $('part-edges').onchange=function(){if(viewer)viewer.setPartEdges(this.value==='on');};
  $('zone-outline').onchange=function(){if(viewer)viewer.setZoneOutline(this.value==='on');};
  $('heatmap-quality').onchange=host.guard('Detail',function(){if(host.game&&this.value==='high'){this.value=viewer?viewer.quality:'auto';return;}if(viewer)viewer.setQuality(this.value);});
  // The pose tile at the bottom right of the scene: where the turret and the gun POINT, not how far they have
  // been dragged (user, 18.09: a turret that was turned at the hit was read as 0°). The viewer keeps the pose as
  // a delta from the record - everything else depends on that - so the figures here are the recorded pose plus
  // the delta: hit.aim = [turret yaw, gun pitch] in radians at the hit, yaw 0 = hull forward, pitch positive =
  // down, which is why the gun is printed with the sign flipped (up positive). The limits come from
  // gunRangeAbsolute(), the same samples without the recorded pitch subtracted. A record with no hit.aim - an
  // old battle, a vehicle opened without a shot - has nothing absolute to add to and keeps the delta wording.
  // Gun readouts: up positive, down negative. #viewport keeps the drag hints in its aria-label.
  // One call per pose change (the viewer notifies once per drag step). While a drag lasts only the tile is
  // brought up to date - the figures along the shot line answer for the pose of the last full rebuild anyway, and
  // that rebuild reaches the page through onCamera when the pose is committed (viewer.js commitPose) - except
  // when the pose crosses the recorded one, which hides or brings back the hit marks and the line's figure.
  var poseOff=null,poseShown='';
  // THE POSE TILE, painted from the scene on the viewer and from nothing else (04.10): by the scene's finisher for
  // every scene (a scene shown without a pose event - nothing drawn, the same pose carried - kept the words of the one
  // before), and by the viewer's own pose events while the user turns the turret or the gun (poseChanged). Each word is
  // written only when it changes. Returns whether the pose is off the scene's own, or null with nothing loaded.
  function paintPose(){
    if(!viewer)return null;
    var loaded=!!viewer.loadedData;
    // The tile is measured again only when it appears, goes, or its text (and so its width) changes.
    if($('pose-info').hidden!==!loaded){$('pose-info').hidden=!loaded;scheduleLayout(LAYOUT_POSE);}
    if(!loaded)return null;
    var hit=viewer.loadedData.hit||{},aim=hit.aim||[],absolute=Number.isFinite(aim[0])&&Number.isFinite(aim[1]);
    var off=!(Math.abs(viewer.turretAngle)<.1&&Math.abs(viewer.gunAngle)<.1),DEG=180/Math.PI;
    var sign=function(v){return (v>0?'+':'')+Math.round(v)+'°';},wrap=function(v){return ((v+180)%360+360)%360-180;};
    var g=viewer.gunRangeAbsolute(),turret,gun;
    if(absolute){
      var yawLimits=(hit.target||{}).turretYawLimits,limited=Array.isArray(yawLimits)&&yawLimits.length===2;
      turret='Turret '+sign(wrap(aim[0]*DEG+viewer.turretAngle))+(limited?' · limits '+sign(yawLimits[0]*DEG)+' … '+sign(yawLimits[1]*DEG):'');
      gun='Gun '+sign(-(aim[1]*DEG+viewer.gunAngle))+(g.known?' · '+sign(-g.max)+' … '+sign(-g.min):' · limits not recorded');
    }else{
      turret='Turret '+sign(viewer.turretAngle)+' from the recorded pose';
      gun='Gun '+sign(-viewer.gunAngle)+' from the recorded pose';
    }
    if($('pose-turret').textContent!==turret)$('pose-turret').textContent=turret;
    if($('pose-gun').textContent!==gun)$('pose-gun').textContent=gun;
    // A turret and gun the client holds still (viewer.poseLocks, 23.09): the words only in the tile's tooltip.
    var locks=(viewer.poseLocks&&viewer.poseLocks())||{},held=locks.turret&&locks.gun?'Turret and gun':locks.turret?'Turret':locks.gun?'Gun':'';
    var them=locks.turret&&locks.gun?'them':'it';
    var lockWords=held?held+' fixed\nThe game holds '+them+' in this pose; neither the garage armour view nor this page lets '+them+' be dragged.':'';
    if($('pose-info').title!==lockWords)$('pose-info').title=lockWords;
    // No note under the lines (12.11, BACKLOG 90): the tile said "the recorded shot's own marks are hidden until the
    // recorded pose returns"; a scene turned off its record is no longer the recorded shot (detachFromRecord) - nothing to warn of.
    paintHull();
    var shown=turret+'|'+gun;if(shown!==poseShown){poseShown=shown;scheduleLayout(LAYOUT_POSE);}
    return off;
  }
  // THE HULL TO THE CAMERA (BACKLOG 88, user 12.11): how the hull of the model on screen is turned to the line of sight -
  // the figure he copies into Bullba Angles (until now he turned the gun at himself and read the turret line). 0 = the
  // hull's front faces the camera, -180..+180, the turret line's sign: + = the camera stands to the right of the nose, and
  // the turret turned to the same figure points the gun at the camera. Horizontal only: the direction to the eye is taken
  // about the hull's own vertical axis (the turret's), so how high the camera stands does not count. The record's frame
  // (part transforms; x right, y up, z forward) is the scene's with z mirrored (viewer.js markFrames), so the eye's z is
  // turned back. Painted by paintPose (every scene) and by every camera report (orbit, pan, zoom) - nothing else moves it.
  // Returns what the layout depends on (the line's length, its presence): the words change on every degree of an orbit,
  // and the tile is measured again only when they get longer or shorter.
  function hullToCamera(){
    var data=viewer&&viewer.loadedData,parts=data&&data.hit&&data.hit.target&&data.hit.target.parts||[],m=null;
    for(var i=0;i<parts.length;i++)if(parts[i]&&parts[i].id===1&&Array.isArray(parts[i].transform)&&parts[i].transform.length===16){m=parts[i].transform;break;}
    if(!m||!viewer.camera)return null;
    var c=viewer.camera.position,v=[c.x-m[12],c.y-m[13],-c.z-m[14]],u=[m[4],m[5],m[6]],f=[m[8],m[9],m[10]];
    var cross=[f[1]*v[2]-f[2]*v[1],f[2]*v[0]-f[0]*v[2],f[0]*v[1]-f[1]*v[0]];
    var side=u[0]*cross[0]+u[1]*cross[1]+u[2]*cross[2],ahead=f[0]*v[0]+f[1]*v[1]+f[2]*v[2];
    if(!(Math.abs(side)+Math.abs(ahead)>1e-9))return null;
    return Math.atan2(side,ahead)*180/Math.PI;
  }
  var HULL_TIP='Hull to the camera\nHow the hull is turned to your line of sight - the figure to copy into Bullba Angles.\n'+
    '• 0°: its front faces you; ±90°: you see a side; ±180°: its rear\n• Sign: as the turret line’s - + you stand to the right of its nose; the turret turned to the same figure points the gun at you\n'+
    '• Horizontal only: how high you look from does not count\n• Follows the camera as you orbit';
  var hullLength=-1;
  function paintHull(){
    var e=$('pose-hull');if(!e)return;
    var a=hullToCamera(),r=a===null?0:Math.round(a);if(Math.abs(r)===180)r=180;
    var text=a===null?'':'Hull '+(r>0&&r<180?'+':'')+r+'° to the camera';
    if(e.textContent!==text)e.textContent=text;
    if(text&&e.title!==HULL_TIP)e.title=HULL_TIP;
    if(text.length!==hullLength){hullLength=text.length;scheduleLayout(LAYOUT_POSE);}
  }
  // THE SCENE LEFT BY ITS RECORDED SHOT (BACKLOG 90, user 12.11). A recorded hit's scene with the turret or the gun turned off the
  // record's pose is no longer that shot: it stays drawn as it is, the hit's row in the list is no longer pressed, and the shot's
  // line is pinned where it stood (viewer.pinRecorded) - from then on the page's own reckoning, exactly as a line pinned with a
  // click: the Hit line panel says "Pinned point" and judges it on the vehicle as it now stands, and the recorded marks (circles,
  // tracer, crosses) go as they go with any pin. Turning back to the recorded pose does not tie it again; the row clicked does
  // (selectHit: the record's view and pose). It lasts while this scene does: a new scene ends it (display, sceneCleared), the same
  // hit built again in the view on screen (sceneFrom 'same', a poll) keeps it. Until 12.11 the marks were hidden and the pose
  // tile said so in a line of its own.
  var poseDetached=false;
  function detachFromRecord(){
    if(!viewer||!viewer.loadedData||viewer.recordedPose()||!viewer.point||!activeHit||activeHit.synthetic)return;
    if(!poseDetached){poseDetached=true;markHits();}
    if(!viewer.pinned)viewer.pinRecorded();
  }
  function poseChanged(){
    var off=paintPose();
    if(off===null)return;
    detachFromRecord();
    // The figures vanish at the viewer's own 0.001° (recordedShown, shotProbability), the note at 0.1°.
    var state=off+'|'+(Math.abs(viewer.turretAngle)<.001&&Math.abs(viewer.gunAngle)<.001);
    if(viewer.dragging&&state===poseOff)return;
    poseOff=state;
    // The live ring does not depend on the pose: with the ring up and no manual estimate on screen there is
    // nothing to put away and draw again. Otherwise the estimate goes stale and the ring (if any) is redrawn.
    if(analysisKey!==null||!viewer.liveRadius100){staleEstimate();shotStats();if(viewer.liveRadius100)viewer.drawLiveAim();}
    else shotStats();
  }
  function pivotButtons(){if(!viewer)return;$('pivot-hit').disabled=!viewer.point;$('pivot-vehicle').setAttribute('aria-pressed',String(viewer.pivot!=='hit'));$('pivot-hit').setAttribute('aria-pressed',String(viewer.pivot==='hit'));}
  $('pivot-vehicle').onclick=function(){if(viewer)viewer.setPivot('vehicle');pivotButtons();};$('pivot-hit').onclick=function(){if(viewer)viewer.setPivot('hit');pivotButtons();};
  if(viewer)viewer.onTurret=poseChanged;
  if(viewer)viewer.onGun=poseChanged;
  $('fit-camera').onclick=function(){if(viewer)viewer.fit();};
  // Dragging and wheeling the scene tell the mod that the page is being used, so no
  // collision model is extracted under the user's hand. Listeners of their own, in
  // the capture phase: the viewer's handlers keep doing exactly what they did.
  (function(){
    var vp=$('viewport');if(!vp)return;
    vp.addEventListener('wheel',sendBusy,{passive:true});
    vp.addEventListener('pointerdown',sendBusy,true);
    vp.addEventListener('pointermove',function(e){if(e.buttons||(viewer&&viewer.dragging))sendBusy();},true);
  }());
  // The two tiles only pick the role the side panel fills. The ⇅ button next to the shooter swaps the roles;
  // on a swapped view it goes back to the recorded hit. The list selection stays on the recorded hit either
  // way - the swap is a view of it, not another hit.
  $('shooter-tile').onclick=function(){chooseRole('shooter');};
  $('swap-roles').onclick=function(){
    // Two BROWSED vehicles simply change places; a recorded hit below takes its own path in either panel.
    // The roles are taken from the scene first (adoptHitVehicles): outside the Vehicles panel nobody keeps them.
    if(activeHit&&activeHit.vehicle){adoptHitVehicles();if(!modelVehicle||!shooterVehicle||modelVehicle===shooterVehicle)return;scenePick();var m=modelVehicle;modelVehicle=shooterVehicle;shooterVehicle=m;showVehicleScene('carry').catch(function(){});return;}
    // D-114: a damage event's swapped view goes back to the event (its camera and the pose left on it, sideFrom); a scene
    // with no recorded hit to turn round swaps by what it holds (contentSwap).
    if(eventBack(activeHit)){var side='event:'+activeHit.eventBase;scenePick();selectEvent(activeHit.eventBase,sideFrom(side,'target',null)).catch(function(){});return;}
    if(contentSwap(activeHit)){swapContent(activeHit);return;}
    // BACK TO THE RECORDED HIT (04.10): the camera on screen stays, and the hit's target stands as the user left it
    // (sideFrom) - it used to come back in the shot's view and the record's pose, as if its row had been clicked. From a
    // roster shooter's view of the same model (pickShooter) the model simply stays: its camera, pose and pin.
    if(swapped){
      if(!swapped.base)return;
      var back=(current&&current.hits||[]).find(function(h){return h.id===swapped.base;});
      var sameModel=!!back&&!!viewer&&!!viewer.loadedData&&ArmorViewer.targetKey&&ArmorViewer.targetKey({hit:back})===ArmorViewer.targetKey(viewer.loadedData);
      scenePick();
      selectHit(swapped.base,sameModel?sceneFrom('same'):sideFrom(swapped.base,'target',null)).catch(function(){});
      return;
    }
    var hit=activeHit;if(!hit||hit.synthetic||!swapReady(hit)||!current)return;
    scenePick();
    // TO THE SHOOTER'S VEHICLE (04.10): the camera on screen stays - it used to start from the shot, the eye at the hit point
    // looking back at him, so every ⇅ moved it (26.09; before that it was the default view). His turret and gun: as the
    // record has them at the shot (ArmorShotContext.swapStart - an own shot, an incoming one with the shooter's motion),
    // else the ones on screen; and the ones the user left on him, once he has been here (sideFrom).
    var start=ArmorShotContext.swapStart(hit,shotContext),sceneInputs=sideFrom(hit.id,'shooter',start?start.pose:null);
    var token=++generation;message('Preparing the model\u2026');if(viewer)viewer.clear();
    // In the game the model can still be on its way: the same 30 s the vehicle browser waits. Outside it
    // there is nobody to extract anything, so what is published is all there will be.
    swapScene(hit,host.game?Date.now()+EXPORT_WAIT:0,function(){return token===generation;}).then(function(synthetic){
      if(token!==generation)return null;
      return ArmorInspectorData.sceneFor(current,synthetic).then(function(data){if(token!==generation)return;display(data,false,sceneInputs);});
    }).catch(function(e){if(token===generation){var text=e&&e.timedOut?EXPORT_TIMEOUT:e.message;sceneCleared();message(text);warnings([text]);}});
  };
  if(viewer)viewer.onAim=function(text){analysisKey=null;$('spread-result').textContent=text;};
  // Releasing the pinned centre: the manual estimate goes stale as before, the emulated circle simply
  // goes back to following the cursor.
  $('reset-aim').onclick=function(){if(viewer){viewer.spreadAim=null;staleEstimate();if(viewer.liveRadius100)viewer.drawLiveAim();}};
  $('spread-radius').oninput=staleEstimate;
  // The press in the scene while the emulation is on: armed on pointerdown, fired on release (a tap) or on
  // the gun's cooldown (a hold), dropped when the press turns into a drag. With the emulation off none of
  // it claims the press and the viewer pins a point as before.
  if(viewer){viewer.onShotDown=function(){return beginShot();};viewer.onShotUp=function(){endShot();};viewer.onShotCancel=function(){return cancelShot();};}
  // The cursor moved, so the turret has somewhere to go: the loop decides for itself whether anything
  // is actually left to do and stops again straight away when there is not.
  if(viewer)viewer.onAimMove=function(){if(aimOn)startAimLoop();};
  // The camera came to rest after an orbit while Config holds the aim, and the viewer found the middle of the
  // target again: the ring stands on another point, so its figure is taken again - the coarse one within its
  // 120 ms pace, not at once as aimRingMoved does (a wheel glide or a +/- key can settle again soon after), and
  // the fine one when the woken loop finds everything at rest.
  if(viewer)viewer.onAimCentre=function(){if(!aimLive||!aimCentred)return;aimEstFine=false;paintAim(aimLastState||aimState());startAimLoop();};
  // The mode is ON by default and its switch is an ordinary Settings -> Scene checkbox (user, 20.09):
  // the settings machinery restores it, runs this handler and persists it like every other control, so
  // nothing here writes to storage by hand.
  $('aim-on').onchange=function(){setAimEmulation(this.checked);};
  // The crosshair shape is a Settings control, so the settings machinery stores it; this only re-applies
  // the class while the mode is on.
  $('crosshair-style').onchange=function(){aimCursorClass();if(viewer&&viewer.setAimMarker)viewer.setAimMarker(aimCrosshairShape());aimSyncCentre();};
  $('pointer-style').onchange=aimCursorClass;
  // The Config popover opening or closing, whoever did it: its summary, a click elsewhere, the mode going off.
  $('aim-drive').addEventListener('toggle',function(){paintManual();placeManual();});
  window.addEventListener('resize',function(){if($('aim-drive').open)placeManual();});
  // The wheel over the OPEN menu is the menu's: the viewer's own handler sits on #viewport, takes every wheel
  // and zooms the scene with it, so the popover and a sub-panel taller than the room could not be scrolled at
  // all. On the popover and not on the whole <details>, or the wheel over the collapsed "Config" button - a
  // button like any other in the row - would stop zooming the scene. While a sub-panel is open only the panel
  // scrolls: a wheel anywhere else over the menu is swallowed, or the page itself would scroll under it.
  // A popover left out of date while it was closed is painted by the click that opens it - synchronously, before
  // <details> opens (Enter and Space on the summary are clicks too), so it never shows the previous shooter for a
  // frame. The asynchronous toggle event would come too late for that.
  // BACKLOG 162: the same for each panel's Config (the target's is wired once its panel is made, ttxCloneTarget): its click
  // first moves the one content into it (aimHostTo); its switch turns that vehicle's Config on or off.
  function aimWireConfig(side){
    var t=side===AIM_TARGET?'-target':'',box=$('aim-config'+t),body=$('aim-config-body'+t),sw=$('aim-config-on'+t);
    if(!box||!body)return;
    // The Config popover opening or closing, whoever did it: its summary, a click elsewhere, the mode going off.
    box.addEventListener('toggle',function(){if(side===AIM_SHOOTER)aimSyncCentre();aimConfigListen();});
    body.addEventListener('wheel',function(e){e.stopPropagation();if(aimLayer&&!aimConfigControls.layer.contains(e.target))e.preventDefault();},{passive:false});
    box.querySelector('summary').addEventListener('click',function(){if(!box.open&&(aimHostTo(side)||aimConfigDirty))paintAimConfig(true);});
    if(sw)sw.onclick=function(e){e.stopPropagation();aimToggleOn(side);};
  }
  aimWireConfig(AIM_SHOOTER);
  // The manual estimate, for a shooter whose record carries no aiming parameters. Expected damage is a
  // share of the shell's alpha here too, so the two paths read the same way.
  $('estimate-spread').onclick=function(){if(!viewer)return;try{var result=viewer.estimateSpread(Number($('spread-radius').value));analysisKey=[viewer.distance,viewer.yaw,viewer.pitch,viewer.turretAngle,viewer.gunAngle].join(',');$('spread-result').textContent=(damageView?'Nominal expected damage: '+(result.unknown?damagePct(result.damage)+'–'+damagePct(result.damageHigh):damagePct(result.damage))+' % of alpha':'Nominal total chance: '+(result.unknown?result.low.toFixed(1)+'–'+result.high.toFixed(1):result.low.toFixed(1))+'%')+' · outside the main armour '+result.miss.toFixed(1)+'% · '+result.samples+' rays.'+(result.unknown?' A range because armour data is missing.':'')+(damageView?' For the chosen dispersion model; the non-penetration damage is a reconstruction, without map obstacles or splash onto other parts.':' For the chosen dispersion model, without map obstacles or blast damage.');}catch(e){$('spread-result').textContent=e.message;}};
  $('shell-choice').onchange=selectShell;
  ['caliber','palette','armor-mode'].forEach(function(id){$(id).onchange=updateShell;});
  // Shell type switch: the entered penetration and calibre stay, only the type's law changes.
  // a kind picked in the kind sign's column (BACKLOG 175): a manual shell of that kind; the column closes
  document.querySelectorAll('#shell-types [data-kind]').forEach(function(b){b.onclick=function(){$('shell-choice').value=b.dataset.kind;$('shell-kind-menu').open=false;selectShell();};});
  $('penetration').oninput=function(){if($('shell-choice').value.indexOf('saved:')!==0)manualPen=this.value;updateShell();};
  $('alpha').oninput=function(){if($('shell-choice').value.indexOf('saved:')!==0)manualAlpha=this.value;updateShell();};
  $('battles').onchange=function(){loadBattle(this.value,false,'pick').catch(function(e){warnings([e.message]);});};
  // The picker's own handlers. A row click is the change handler (chooseFocus); the rest is what a <details>
  // does not give: no disabled state, so a locked control refuses to open; Escape closes it and hands the
  // focus back to the summary; a click anywhere else closes it, the same pattern the toolbar's More uses.
  (function(){
    var box=$('vehicle-focus'),summary=box.querySelector('summary');
    summary.addEventListener('click',function(e){if(box.classList.contains('is-locked'))e.preventDefault();});
    box.addEventListener('keydown',function(e){if((e.key==='Escape'||e.key==='Esc')&&box.open){box.open=false;summary.focus();}});
    document.addEventListener('click',function(e){if(box.open&&!clickedIn(e,box))box.open=false;});
  }());
  document.querySelectorAll('[data-filter]').forEach(function(b){b.onclick=function(){filter=b.dataset.filter;document.querySelectorAll('[data-filter]').forEach(function(x){x.setAttribute('aria-pressed',String(x===b));});renderHits();};});
  $('wireframe').onchange=function(){if(viewer)viewer.wireframe(this.checked);outlineState();};
  $('soft-lighting').onchange=function(){if(viewer)viewer.setLighting(this.checked);lightStrengthState();};
  // Shot ring (user, 24.09): the switch and the opacity of the thick long-dashed ring of an own shot, one row like Soft
  // lighting. The circle figure is sampled over the circle on screen, so a switch recomputes it (shotStats) once a hit is shown.
  function shotDisc(){var o=$('shot-ring-opacity');if(viewer)viewer.setShotDisc($('shot-ring').checked,Number(o.value)/100);
    $('shot-ring-opacity-value').textContent=o.value+' %';rowState('shot-ring',['shot-ring-opacity']);}
  $('shot-ring').onchange=function(){shotDisc();if(activeHit)shotStats();};$('shot-ring-opacity').oninput=shotDisc;
  // The TEMPORARY Shot ring lab (user, 24.09): the ring's look, to be fixed once he has chosen. The colour is three
  // sliders - hue, saturation, lightness - whose tracks show the colours (no colour picker: the game's browser may open
  // none and passes left clicks only); two chips set them to the blue and the magenta of the page. One handler for
  // every control; the saturation and lightness tracks are repainted for the hue, a style write only when it changed.
  // All of it is ordinary Settings controls, so the settings owner stores, restores and resets them.
  var RING_PLACE={inside:0,centre:.5,outside:1},RING_PRESETS={blue:[218,100,62],magenta:[315,100,68]},ringTracks={};
  function hslRgb(h,s,l){s/=100;l/=100;var a=s*Math.min(l,1-l);
    return [0,8,4].map(function(n){var k=(n+h/30)%12;return l-a*Math.max(-1,Math.min(k-3,9-k,1));});}
  function ringTrack(id,css){if(ringTracks[id]!==css){ringTracks[id]=css;$(id).style.background=css;}}
  function ringLab(){
    var h=Number($('ring-hue').value),s=Number($('ring-sat').value),l=Number($('ring-light').value);
    $('ring-hue-value').textContent=h+'°';$('ring-sat-value').textContent=s+' %';$('ring-light-value').textContent=l+' %';
    $('ring-width-value').textContent=$('ring-width').value+' px';$('ring-dashes-value').textContent=$('ring-dashes').value;$('ring-share-value').textContent=$('ring-share').value+' %';
    ringTrack('ring-sat','linear-gradient(to right,hsl('+h+',0%,'+l+'%),hsl('+h+',100%,'+l+'%))');
    ringTrack('ring-light','linear-gradient(to right,#000,hsl('+h+','+s+'%,50%),#fff)');
    if(viewer)viewer.setShotRingLook({color:hslRgb(h,s,l),width:Number($('ring-width').value),dashes:Number($('ring-dashes').value),
      share:Number($('ring-share').value)/100,place:RING_PLACE[$('ring-place').value]});
  }
  ['ring-hue','ring-sat','ring-light','ring-width','ring-dashes','ring-share'].forEach(function(id){$(id).oninput=ringLab;});$('ring-place').onchange=ringLab;
  Object.keys(RING_PRESETS).forEach(function(name){$('ring-preset-'+name).onclick=function(){var p=RING_PRESETS[name];
    $('ring-hue').value=String(p[0]);$('ring-sat').value=String(p[1]);$('ring-light').value=String(p[2]);ringLab();persistSettings();};});
  // Ring axes (user, 24.09): the lab's one developer view - each recorded ring's axis from its apex to its centre.
  $('ring-axes').onchange=function(){if(viewer)viewer.setRingAxes(this.checked);};
  // View from (user, 24.09): where the record view of an own shot stands - the shot, your gun at the press, the server's gun
  // then. The viewer's camera owner (focus) places it; other hits ignore it.
  $('view-from').onchange=function(){if(viewer)viewer.setViewFrom(this.value);};
  $('ring-lab-help').appendChild(helpDotFor(['ring-hue','ring-sat','ring-light','ring-preset-blue','ring-preset-magenta','ring-width','ring-dashes','ring-share','ring-axes','view-from','ring-place']));
  // The hit-line panel's marks (paintHitMarks): their own "?", which stands only while one of them does.
  $('hit-marks').appendChild(helpDotFor(['pose-gap','shooter-height']));
  // ======================= the characteristics panel (23.09) =======================
  // What the garage would show for the vehicle on the Shooter tile - the one Config sets up and the gun panel
  // belongs to (outputs/ttx-panel-spec-2026-09-22.md section 3.4; the arithmetic is web/ttx.js, the formulas
  // outputs/ttx-formulas-2026-09-22.md, the facts docs/KNOWLEDGE.md section 17). Bottom-right corner of the scene,
  // icons and numbers only: every word is in a tooltip. The figures are THIS BUILD - the Config in force on top of the
  // STOCK (top modules, a crew at 100 % with no skills, nothing fitted, as the garage shows a bare vehicle), a figure
  // better than the stock in mint and a worse one in red; each row's tooltip names both. Until 14.11 a switch showed
  // the stock instead (BACKLOG 102: gone - the stock is Config's Stock preset). The pair tile picks the turret and gun
  // where the vehicle has more than one; ▴ opens everything else.
  // NOTHING HERE RUNS ON A FRAME: the panel is painted on an event - another shooter, a Config change, a pair,
  // another shell, its file arriving, the expanded view opened - and writes only the text that changed.
  // The field modification (user, 23.09) is Config's: its block sets it, aimEffects counts it with the equipment by
  // the client's law, and the build's figures carry it; the stock has none (the figures' box's tooltip says which, ttxBuildTitle).
  // Without the vehicle's characteristics file (data/ttx/<id>.js, written by the mod) the panel is not shown.
  var TTX = window.BullbaTtx || null;
  var ttxCache = {}, ttxOrder = [], ttxPending = {}, ttxAsked = {}, ttxTried = {}, ttxData = null, ttxType = '';
  var ttxShell = '', ttxMemo = {}, ttxMemoKey = '', ttxFolded = false, ttxRows = {};
  // The signature of the mode button's factor sets the shooter's panel was last painted with (xiPanelState, paintXi).
  var ttxXiSig = '';
  // TWO INSTANCES OF THE ONE PANEL (user 11.11: "the same panel for the target too"): the shooter's in the bottom-right
  // corner and the target's - the vehicle of the Collision model - in the top-right one (ttxCloneTarget makes its markup
  // from the shooter's, every id with -target). Every function of the panel paints the instance in `ttxSide`: its
  // elements through T(id), its state in the variables above (the file, the type, the rows, the reload line, fold, the
  // memo), which ttxWith swaps in for the time of one synchronous call and back. The shooter's is the resting state, so
  // every caller from before 11.11 paints the shooter's panel as it did. The target's differs where a target has no
  // shooter's input (ttxEmuIndex, ttxBuildOn, ttxValues, ttxShellOf, ttxPaintPair): its pair is the one it had in the
  // battle (ttxTargetPair), its figures the stock (no Config: his equipment and crew are not recorded), its shell the
  // gun's first, its ◐ the panel's own. Its one door is ttxTargetSync - a scene shown, its file read, a mode switched.
  var TTX_SHOOTER = {suffix: ''}, TTX_TARGET = {suffix: '-target', data: null, type: '', rows: {}, line: null, folded: false,
    modeOnly: false, memo: {}, memoKey: '', vehicle: null, index: -1, how: ''};
  var ttxSide = TTX_SHOOTER;
  function T(id) { return $(id + ttxSide.suffix); }
  function ttxSave(o) { o.data = ttxData; o.type = ttxType; o.rows = ttxRows; o.line = ttxLine; o.folded = ttxFolded; o.modeOnly = ttxModeOnly; o.memo = ttxMemo; o.memoKey = ttxMemoKey; }
  function ttxLoad(o) { ttxData = o.data; ttxType = o.type; ttxRows = o.rows; ttxLine = o.line; ttxFolded = o.folded; ttxModeOnly = o.modeOnly; ttxMemo = o.memo; ttxMemoKey = o.memoKey; }
  function ttxWith(side, fn) {
    if (side === ttxSide) return fn();
    var was = ttxSide;
    ttxSave(was); ttxLoad(side); ttxSide = side;
    try { return fn(); } finally { ttxSave(side); ttxLoad(was); ttxSide = was; }
  }
  var TTX_RETRY_MS = 2000, TTX_WAIT_MS = 30000, TTX_AGAIN_MS = 60000;
  // The panel's own glyphs: small line drawings in the text colour, one per parameter of the garage. The client's
  // own vehParams icons (gui/maps/icons/vehParams, KNOWLEDGE section 17) do not ship with the page; drawn ones
  // stand in, so a fresh install reads the same before any game start. ttxGlyph() is the one place to change it.
  var TTX_GLYPHS = {
    dpm: '<path d="M2.5 13.5V6.5L4 4l1.5 2.5v7zM7.25 13.5V6.5L8.75 4l1.5 2.5v7zM12 13.5V6.5L13.5 4 15 6.5v7z"/>',
    reload: '<path d="M13 8a5 5 0 1 1-1.5-3.55"/><path d="M13 2.3v3.2H9.8"/>',
    spm: '<path d="M13 8a5 5 0 1 1-1.5-3.55"/><path d="M13 2.3v3.2H9.8"/><circle cx="8" cy="8" r="1.1"/>',
    clip: '<rect x="4.5" y="2" width="7" height="12" rx="1.5"/><path d="M6.5 5h3M6.5 8h3M6.5 11h3"/>',
    autoreload: '<rect x="6.2" y="4.5" width="3.6" height="7" rx="1"/><path d="M13.5 8a5.5 5.5 0 1 1-1.6-3.9"/><path d="M13.5 1.8v2.8h-2.8"/>',
    overheat: '<path d="M8 1.8c1.6 2.6 3.8 4 3.8 7.2a3.8 3.8 0 0 1-7.6 0c0-1.9 1.1-3 1.8-4.3.7 1.2 1.1 1.9 1.8 2.3.4-1.7.4-3.4.2-5.2z"/>',
    dispersion: '<circle cx="8" cy="8" r="4.8"/><circle cx="8" cy="8" r=".9"/><path d="M8 1v2.2M8 12.8V15M1 8h2.2M12.8 8H15"/>',
    aiming: '<circle cx="8" cy="9.2" r="5"/><path d="M8 9.2V6.4M6.3 1.8h3.4M8 1.8v2.4"/>',
    stabMovement: '<rect x="1.8" y="9.5" width="12.4" height="4" rx="2"/><path d="M3.5 6h8.5M10 4l2 2-2 2"/>',
    stabRotation: '<rect x="5.2" y="6" width="5.6" height="8" rx="1"/><path d="M2.5 6.5A6 6 0 0 1 12.2 3"/><path d="M12.8 1v2.4h-2.4"/>',
    stabTurret: '<path d="M4 13a4 4 0 0 1 8 0z"/><path d="M8 10.5h6.5"/><path d="M2.5 7A6 6 0 0 1 12.2 3.5"/><path d="M12.8 1.4v2.4h-2.4"/>',
    stabAfterShot: '<path d="M1.5 8h8.5M1.5 10h8.5"/><path d="M11.5 5.5l3-2M12 9h3M11.5 12.5l3 2"/>',
    turretRotationSpeed: '<path d="M3.2 13a4.8 4.8 0 0 1 9.6 0z"/><path d="M8 10h6.8"/><path d="M2.2 7.4A6.2 6.2 0 0 1 12.4 3.6"/><path d="M13 1.4v2.6h-2.6"/>',
    chassisRotationSpeed: '<rect x="4.6" y="4.5" width="6.8" height="10" rx="1"/><path d="M1.8 6.6A6.6 6.6 0 0 1 12.6 2.4"/><path d="M13.2 .6v2.4h-2.4"/>',
    maxSteeringLockAngle: '<circle cx="8" cy="8" r="5.6"/><circle cx="8" cy="8" r="1.4"/><path d="M8 2.4v4.2M3.4 11l3.3-2.1M12.6 11 9.3 8.9"/>',
    speedLimits: '<path d="M2.3 12.2a5.7 5.7 0 1 1 11.4 0"/><path d="M8 12.2l3.2-4.2"/>',
    // The engine (user 24.09: a lightning bolt reads as electric power): a cylinder with its piston, rod and crank; the
    // specific power - the same engine and the slash of "per".
    enginePower: '<path d="M3.5 1.8v6.6M12.5 1.8v6.6M3.5 1.8h9"/><rect x="4.7" y="4.2" width="6.6" height="2.4" rx=".4"/><path d="M8 6.6v4.7"/><circle cx="8" cy="12.9" r="1.8"/>',
    enginePowerPerTon: '<path d="M1.8 1.8v6.6M9 1.8v6.6M1.8 1.8h7.2"/><rect x="3" y="4.2" width="4.8" height="2.4" rx=".4"/><path d="M5.4 6.6v4.7"/><circle cx="5.4" cy="12.9" r="1.8"/><path d="M14.6 2.2l-3 11.6"/>',
    vehicleWeight: '<path d="M4.8 6.2h6.4l2.3 7.8h-11z"/><circle cx="8" cy="4" r="1.8"/>',
    maxHealth: '<path d="M8 14s-5.6-3.4-5.6-7.3A3 3 0 0 1 8 5a3 3 0 0 1 5.6 1.7C13.6 10.6 8 14 8 14z"/>',
    // Survivability (23.09): a hull and a turret, each with its front plate drawn thick; a spanner over a track.
    hullArmor: '<path d="M1.4 11.4h13.2l-1.7-4.6H3.4z"/><path d="M12.9 6.8l1.7 4.6" stroke-width="2.6"/>',
    turretArmor: '<path d="M1.5 12.6h13"/><path d="M2.9 12.6a5.1 5.1 0 0 1 10.2 0"/><path d="M13.1 12.6a5.1 5.1 0 0 0-1.5-3.6" stroke-width="2.6"/>',
    chassisRepairTime: '<rect x="1.4" y="11" width="13.2" height="3.6" rx="1.8"/><path d="M3 9.6 9 5.2"/><path d="M12.67 2.85A2.2 2.2 0 1 1 11.35 1.53"/>',
    pitchLimits: '<path d="M1.5 12.5h13"/><path d="M1.5 12.5 13 6"/><path d="M10.6 3.6 13 6l-3.2.7"/>',
    gunYawLimits: '<path d="M2.4 11A6 6 0 0 1 13.6 11"/><path d="M1.6 8.4 2.4 11l2.6-.7M14.4 8.4 13.6 11 11 10.3"/><path d="M8 11V5"/>',
    maxAmmo: '<path d="M5.8 14.5V6.5L8 2.5l2.2 4v8z"/><path d="M5.8 11.5h4.4"/>',
    circularVisionRadius: '<path d="M1.2 8S3.9 3.4 8 3.4 14.8 8 14.8 8 12.1 12.6 8 12.6 1.2 8 1.2 8z"/><circle cx="8" cy="8" r="2.1"/>',
    invisibilityStillFactor: '<path d="M2.8 14c0-3.2 1.6-5.4 2.6-7C6.4 8.6 7 9.6 8 10.6c.8-2.6 2.2-5.4 4.2-7.4.5 3.7 1 6.4 1 10.8z"/>',
    invisibilityMovingFactor: '<path d="M6 14c0-3.2 1.3-5.3 2.1-6.9.8 1.6 1.3 2.6 2.1 3.7.6-2.1 1.7-4.2 3.3-5.8.4 3.2.8 5.3.8 9z"/><path d="M1.2 7.2h3.2M.8 10.4h3.6"/>',
    invisibilityAfterShot: '<path d="M6 14c0-3.2 1.3-5.3 2.1-6.9.8 1.6 1.3 2.6 2.1 3.7.6-2.1 1.7-4.2 3.3-5.8.4 3.2.8 5.3.8 9z"/><path d="M1.4 5.2l2.2 1.6M.9 9.2h3.2M1.4 13.2l2.2-1.6"/>',
    terrainResistance: '<path d="M1.2 10.3c2.1-2.1 4.3 2.1 6.8 0s4.7 2.1 6.8 0"/><path d="M1.2 13.8c2.1-2.1 4.3 2.1 6.8 0s4.7 2.1 6.8 0"/><path d="M4.3 7 7.2 3l2.9 4"/>',
    avgDamage: '<path d="M8 1.4l1.7 4.2 4.5.4-3.5 2.9 1.1 4.4L8 10.9 4.2 13.3l1.1-4.4L1.8 6l4.5-.4z"/>',
    avgPiercingPower: '<path d="M10.5 1.8v12.4"/><path d="M1.2 8h12M10.2 5.2 13.2 8l-3 2.8"/>',
    shellVelocity: '<path d="M6.8 5.4h5.4L14.8 8l-2.6 2.6H6.8z"/><path d="M1.2 5.8h3.8M1.2 8h3.2M1.2 10.2h3.8"/>',
    turret: '<path d="M2.8 12.5a5.2 5.2 0 0 1 10.4 0z"/><path d="M8 9h6.6"/>',
    // The second modes (23.09): the switch's two times - two arrows meeting; the automatic siege - a hull tilting.
    switchTime: '<path d="M1.2 8h5M4.4 5.4 7 8l-2.6 2.6"/><path d="M14.8 8h-5M11.6 5.4 9 8l2.6 2.6"/>',
    autoSiege: '<path d="M1.5 13.5h13"/><path d="M3 11.5 13 8.2"/><path d="M11 4.2l2 1.8-2 1.8"/>',
    // The reload line (panel v2, 23.09): the time between two rounds of a magazine - a gap between two bars; the gap
    // inside a burst - three rounds close together; the gun of the pair chip - a barrel with its muzzle brake.
    interval: '<path d="M2.5 3.5v9M13.5 3.5v9"/><path d="M4.8 8h6.4M6.6 6.2 4.8 8l1.8 1.8M9.4 6.2 11.2 8l-1.8 1.8"/>',
    burst: '<circle cx="3.6" cy="9.5" r="1.5"/><circle cx="8" cy="9.5" r="1.5"/><circle cx="12.4" cy="9.5" r="1.5"/><path d="M2.5 5.5h11"/>',
    gun: '<path d="M1.5 8h9.3"/><path d="M1.5 5.8v4.4"/><path d="M10.8 6h3.2v4h-3.2z"/>',
    // A dual gun's salvo preparation - two barrels meeting in one shot; the rate of continuous fire (an automatic gun,
    // the Ares) - a belt running on, so it never shares the rate of fire's glyph in one section (review 23.09).
    salvo: '<path d="M1.5 5.2h8.8M1.5 10.8h8.8"/><path d="M10.3 5.2 14.5 8l-4.2 2.8"/>',
    spmHold: '<path d="M1.5 5.5h11M1.5 10.5h11"/><path d="M3.5 5.5v5M6.5 5.5v5M9.5 5.5v5"/><path d="M12.5 5.5 15 8l-2.5 2.5"/>',
    // The garage's five groups (params_helper PARAMS_GROUPS): the glyph on the thin rule over each section.
    relativePower: '<path d="M1.8 6.2h7.4L13.8 8l-4.6 1.8H1.8z"/><path d="M4.6 6.2v3.6"/>',
    relativeArmor: '<path d="M8 1.6 13.4 3.6v4c0 3.3-2.4 5.6-5.4 6.8-3-1.2-5.4-3.5-5.4-6.8v-4z"/>',
    relativeMobility: '<rect x="1.4" y="5.6" width="13.2" height="6.2" rx="3.1"/><circle cx="4.6" cy="8.7" r="1.2"/><circle cx="8" cy="8.7" r="1.2"/><circle cx="11.4" cy="8.7" r="1.2"/>',
    relativeCamouflage: '<path d="M2.6 13.4C2.6 7.6 6.8 3.2 13.6 2.4 13 8.8 8.8 13.2 2.6 13.4z"/><path d="M2.6 13.4 9.6 6.4"/>',
    relativeVisibility: '<circle cx="4.4" cy="10" r="2.7"/><circle cx="11.6" cy="10" r="2.7"/><path d="M4.4 7.3 5.8 3.2h4.4l1.4 4.1M7.1 10h1.8"/>'};
  function ttxGlyph(name) {
    var icon = node('i', undefined, 'ttx-icon');
    icon.setAttribute('aria-hidden', 'true');
    icon.setAttribute('data-glyph', name);
    icon.innerHTML = '<svg viewBox="0 0 16 16">' + (TTX_GLYPHS[name] || '') + '</svg>';
    return icon;
  }
  // Every row of the panel: [glyph, name, unit, what it is]. The name and unit head the row's tooltip; the last, where
  // the name alone does not say it, is the line under them. The words live in the row's tooltip only.
  var TTX_ROWS = {
    avgDamagePerMinute: ['dpm', 'Damage per minute', 'HP'],
    shotsPerMinute: ['spm', 'Rate of fire', 'rounds a minute'],
    // The parts of the reload line (web/ttx.js reloadLine), by the garage's own names of those figures (menu.mo).
    reloadTimeSecs: ['reload', 'Gun loading', 's'],
    clipFireRate: ['reload', 'Reload of the magazine', 's', 'From the last round fired to a full magazine.'],
    shellsCount: ['clip', 'Shells in the magazine', 'rounds'],
    shellReloadingTime: ['interval', 'Loading between shots', 's'],
    burstFireRate: ['burst', 'Loading within a burst', 's', 'Between the shells of one container (one burst).'],
    autoReloadTime: ['autoreload', 'Autoreloading of each shell', 's', 'In loading order, from an empty magazine.'],
    autoShootClipFireRate: ['reload', 'Reload of the magazine', 's'],
    shellLoadingTime: ['reload', 'Ammunition belt loading', 's'],
    continuousShotsPerMinute: ['spmHold', 'Rate of continuous fire', 'rounds a minute'],
    twinGunSwitchFireModeTime: ['switchTime', 'Fire mode switch time', 's', 'Single fire / salvo.'],
    chargeTime: ['salvo', 'Salvo preparation', 's', 'Charging both barrels / the reload lock after a salvo.'],
    overheat: ['overheat', 'Heat', 'rounds / s / s', 'Rounds before the gun overheats / the burst / the cooling.'],
    shotDispersionAngle: ['dispersion', 'Dispersion at 100 m', 'm'],
    aimingTime: ['aiming', 'Aiming time', 's'],
    stabMovement: ['stabMovement', 'Dispersion on the move', 'per km/h', 'Not in the garage: the client’s own factor.'],
    stabRotation: ['stabRotation', 'Dispersion on hull traverse', 'per °/s', 'The client’s own factor.'],
    stabTurret: ['stabTurret', 'Dispersion on turret traverse', 'per °/s', 'The client’s own factor.'],
    stabAfterShot: ['stabAfterShot', 'Dispersion after a shot', '', 'The client’s own factor.'],
    pitchLimits: ['pitchLimits', 'Gun depression / elevation', '°'],
    gunYawLimits: ['gunYawLimits', 'Gun traverse left / right', '°'],
    maxAmmo: ['maxAmmo', 'Ammunition', 'rounds'],
    speedLimits: ['speedLimits', 'Top speed forward / reverse', 'km/h'],
    enginePower: ['enginePower', 'Engine power', 'hp'],
    vehicleWeight: ['vehicleWeight', 'Weight', 't'],
    enginePowerPerTon: ['enginePowerPerTon', 'Specific power', 'hp/t'],
    chassisRotationSpeed: ['chassisRotationSpeed', 'Hull traverse speed', '°/s'],
    maxSteeringLockAngle: ['maxSteeringLockAngle', 'Steering lock of the wheels', '°', 'A wheeled vehicle that cannot turn on the spot.'],
    turretRotationSpeed: ['turretRotationSpeed', 'Turret traverse speed', '°/s'],
    terrainResistance: ['terrainResistance', 'Terrain resistance', '', 'Firm / medium / soft ground; less is better; not in the garage.'],
    maxHealth: ['maxHealth', 'Hit points', 'HP'],
    // The garage's own names (menu.mo tank_params/hullArmor, turretArmor, chassisRepairTime) and units.
    hullArmor: ['hullArmor', 'Hull armour', 'mm', 'Front / sides / rear.'],
    turretArmor: ['turretArmor', 'Turret armour', 'mm', 'Front / sides / rear.'],
    chassisRepairTime: ['chassisRepairTime', 'Suspension repair time', 's'],
    circularVisionRadius: ['circularVisionRadius', 'View range, standing', 'm'],
    invisibilityStillFactor: ['invisibilityStillFactor', 'Concealment standing', '%'],
    invisibilityMovingFactor: ['invisibilityMovingFactor', 'Concealment moving', '%'],
    invisibilityAfterShot: ['invisibilityAfterShot', 'Concealment after a shot (standing)', '%'],
    switchTime: ['switchTime', 'Switching the mode', 's', 'Into the second mode / back.'],
    autoSiege: ['autoSiege', 'Automatic siege', 'km/h', 'The hull tilts at or below / levels above; not in the garage.']};
  // THE SECTIONS ARE THE GARAGE'S (panel v2, user 23.09): its five groups in its order (web/ttx.js GROUPS, from the
  // client's params_helper PARAMS_GROUPS) under a thin rule with the group's glyph - the group's name is the rule's
  // tooltip - and the figures inside a group in the garage's order too (RELATIVE_POWER_PARAMS: the loading, the
  // turret, the angles, aiming, dispersion, the DPM last; the stabilisation factors are its extra KPIs after them).
  // The compact view keeps two of them: Firepower - the reload line on top, above the DPM, as the user asked, and the
  // DPM leading the rows right under it (user 23.09: the reload line goes "even above the DPM" - the DPM is the first
  // figure he reads; the expanded view keeps the garage's order with the DPM last) - and
  // Mobility. Survivability keeps only the hit points there (user 23.09), in the head on its empty left side, not a
  // rule and a row; the expanded view has the garage's whole group - the HP, the hull's and the turret's armour and the
  // suspension's repair time.
  // Both views lay every row on ONE grid of three columns (user 23.09: the columns of the rows did not line up; the
  // stylesheet's .ttx-body): the reload line's three sides, then rows of three - here the DPM, dispersion and aiming,
  // the three stabilisation factors (a row of their own in both views), the turret; Mobility's three under them.
  var TTX_GROUP_NAMES = {};
  (TTX ? TTX.GROUPS : []).forEach(function (g) { TTX_GROUP_NAMES[g[0]] = g[1]; });
  // THE COMPACT VIEW, 24.09 (the user's own layout; it replaces the paragraph above for this view): one grid of TWO
  // columns, a line of rows (lines) starts a grid row; the panel's controls on a row above, the HP and the gun chip in the
  // head. Firepower: the DPM first and the reload line after it (`line` - web/ttx.js reloadLine, the garage's own parts
  // of the gun's loading), shaped into the two columns by ttxPaintLine: a magazine's (or an autoloader's) time between
  // rounds beside the DPM, its reload ("a/b/c" per shell for an autoloader) and rounds under them; then dispersion and
  // aiming, then the stabilisation three (two and one). Mobility: speed and specific power, the hull and the turret (a
  // turret slower than the hull lets the aim drift while the hull turns). Concealment: the view range, then standing and
  // moving. The second mode's switch stands on the panel's left.
  // Related figures stand as column blocks, one above the other (user 24.09): the stabilisation - on the move above on
  // hull traverse, on turret traverse beside them; Mobility - speed above specific power, turret traverse above hull
  // traverse; Concealment - view range, and standing above moving beside it. A null is an empty cell.
  var TTX_COMPACT = [{group: 'relativePower', lead: ['avgDamagePerMinute'], line: true,
                      lines: [['shotDispersionAngle', 'aimingTime'], ['stabMovement', 'stabTurret'], ['stabRotation']]},
                     {group: 'relativeMobility', lines: [['speedLimits', 'turretRotationSpeed'], ['enginePowerPerTon', 'hull']]},
                     {group: 'relativeCamouflage', lines: [['circularVisionRadius', 'invisibilityStillFactor'], [null, 'invisibilityMovingFactor']]}];
  // THE FIGURES' BOX'S TOOLTIP (the switch's until 14.11, BACKLOG 102) holds the words every row shares, once (23.09; they
  // used to close every row's tooltip): what the stock and the build are, what the build holds now, where its figures come from, and its field modification - the build
  // counts Config's by the client's law, in the same pass as the equipment (aimEffects), and then leaves the record's
  // own out of the emulator's block; the stock has none. Written by ttxPaint, once a paint.
  var TTX_BUILD_HEAD = ['Characteristics of this build',
    'This vehicle’s build from its Config, as the garage counts it; a figure better than the stock is mint, a worse one red.',
    '• Stock: the gun and turret on the panel, a crew at 100 % with no skills (+10 % commander’s bonus on every role he does not hold himself), no equipment, directive, consumables, paint or field modification - each row’s tooltip names it',
    '• The stock itself: Config’s switch Off'];
  var TTX_STOCK_HEAD = ['Characteristics: the stock',
    'Config is off, or holds nothing: the vehicle as the garage shows it bare - the gun and turret on the panel, a crew at 100 % with no skills (+10 % commander’s bonus on every role he does not hold himself), no equipment, directive, consumables, paint or field modification.',
    '• A build: Config’s switch On, with a preset or your own build in Config'];
  // A TIER-XI VEHICLE'S SKILL TREE IS IN ITS FILE, WHOLE (09.10; the user's decision of 26.09: the tree has no sides to
  // choose, so it is always taken as researched to the end). The mod installs every modification of the tree before it
  // reads anything (exporter.ttx_block, the client's own installModifications) and says so in vehicle.skillTree; the
  // page adds nothing of the tree on top - one line here, in both views, tells the user where the figures stand.
  function ttxTreeLine() {
    var st = ttxData && ttxData.vehicle ? ttxData.vehicle.skillTree : null, n = st ? Number(st.modifications) : 0;
    return n > 0 ? '• Tier XI: the vehicle’s skill tree is always counted as fully researched - all ' + n + ' modifications, in the stock and in the build' : null;
  }
  function ttxBuildTitle(ctx) {
    if (!ctx.build) return tipJoin(TTX_STOCK_HEAD.concat([ttxTreeLine()]));
    var fitted = aimSummaryLines(), live = ctx.cur.source === 'live', offered = aimFieldOffer().levels.length > 0;
    var sit = AIM_SKILLS.some(function (s) { return s.situational && shooterConfig.skills[s.id]; });
    return tipJoin(TTX_BUILD_HEAD.concat([ttxTreeLine(), '', 'This build: the gun and turret on the panel, a crew at 100 % with the commander’s bonus'
        + (fitted.length ? ', and from Config:' : '; nothing fitted in Config.')], fitted,
      [sit ? 'The situational perks switched on in Config are counted, which the garage’s main figure does not do.' : null, '',
       live ? '• From the gun on the scene: the fire figures - the very circle, reload and aiming the emulator uses, with what the record carries (field modifications, the battle’s own modifiers)' : null,
       live ? '• From the characteristics file: the rest' : '• From the characteristics file: every figure',
       aimFieldOn() ? 'The field modification set in Config is counted by the client’s law' + (live ? '; any the record carries is left out.' : '.')
         : offered ? 'No field modification is on in Config' + (live && aimKept() ? '; the fire figures keep the record’s own.' : '.')
         : ttxTreeLine() ? null : 'The record names no field modification tree for this vehicle.']));
  }
  // The rows a characteristics file of before 23.09 has no figures for (the mod's TTX_ARMOR_SCHEMA; readTtx reads it again).
  var TTX_OLD_FILE = 'This vehicle’s characteristics file was written before the armour and the suspension’s repair were added: the mod writes it anew when the page asks for it in the game.';

  // --- The file ---------------------------------------------------------------------------------------------
  // One read per type and session (eight kept, as the vehicle exports are). In the game a missing file is asked
  // of the mod once a session (exportTtx) and read again every 2 s for up to 30 s, the way a vehicle export is
  // waited for; outside it a missing file is simply not there. A file of another schema counts as missing.
  function ttxUsable(t, id) { return !!(t && Number(t.schema) === 1 && (!t.id || t.id === id) && Array.isArray(t.configs) && t.configs.length); }
  // A file the mod writes anew when asked (ttxRefresh): one from before the armour (23.09), and a tier-XI vehicle's from
  // before its skill tree was counted (09.10: the mod's ttx_tree_current - eliteByProgression and no vehicle.skillTree).
  function ttxOld(t) {
    var v = t && t.vehicle;
    return !!t && (!t.armorSchema || !!(v && v.fitment && v.fitment.eliteByProgression && !v.skillTree));
  }
  function readTtx(type) {
    var id = typeId(type);
    if (!id || !TTX || !ArmorInspectorData.ttx) return Promise.resolve(null);
    if (ttxCache[id]) return Promise.resolve(ttxCache[id]);
    if (ttxPending[id]) return ttxPending[id];
    var now = Date.now();
    if (ttxTried[id] && now - ttxTried[id] < TTX_AGAIN_MS) return Promise.resolve(null);
    ttxTried[id] = now;
    if (host.game && !ttxAsked[id]) { ttxAsked[id] = true; sendCommand('exportTtx', {vehicleType: String(type)}); }
    var deadline = host.game ? now + TTX_WAIT_MS : 0;
    // The reader is asked inside the chain: one gone between two tries (a page torn down) is a failed try, not a throw.
    function attempt() {
      return Promise.resolve().then(function () { return ArmorInspectorData.ttx(id); }).then(function (t) {
        if (!ttxUsable(t, id)) throw new Error('No characteristics of ' + id);
        return t;
      }).catch(function () {
        if (!deadline || Date.now() >= deadline) return null;
        return new Promise(function (r) { window.setTimeout(r, TTX_RETRY_MS); }).then(attempt);
      });
    }
    ttxPending[id] = attempt().then(function (t) {
      delete ttxPending[id];
      if (t) { ttxCache[id] = t; ttxOrder.push(id); delete ttxTried[id]; while (ttxOrder.length > 8) delete ttxCache[ttxOrder.shift()]; }
      if (t && host.game && ttxOld(t)) ttxRefresh(id, t);
      return t;
    });
    return ttxPending[id];
  }
  // A file written before the armour and the suspension's repair (23.09, the mod's TTX_ARMOR_SCHEMA) - or a tier-XI
  // vehicle's from before its skill tree (ttxOld) - is shown at once, and in the game read again in the background - the mod builds it anew on the exportTtx above - every 2 s for up to
  // 30 s: the new one takes its place in the cache, and the panel is painted again if it shows that vehicle.
  function ttxRefresh(id, old) {
    var deadline = Date.now() + TTX_WAIT_MS;
    function again() {
      window.setTimeout(function () {
        ArmorInspectorData.ttx(id).then(function (t) {
          if (!ttxUsable(t, id) || ttxOld(t)) throw new Error('Not rebuilt yet');
          if (ttxCache[id] === old) ttxCache[id] = t;
          if (ttxData === old) { ttxData = t; emuChanged(); }
          if (TTX_TARGET.data === old) ttxWith(TTX_TARGET, function () { ttxData = t; ttxTargetPick(); ttxPaint(); });
        }).catch(function () { if (Date.now() < deadline) again(); });
      }, TTX_RETRY_MS);
    }
    again();
  }
  // The hit points of a vehicle from its characteristics file, for the health bar (targetMaxHp): an export made
  // before the characteristics build has no maxHealth, and the file has it for every pair (spec section 8 point 13)
  // once the page has read it - as the shooter's, in the same session. 0 when it has not.
  function ttxHealth(vehicle) {
    var t = vehicle && vehicle.type ? ttxCache[typeId(vehicle.type)] : null, i = t && TTX ? TTX.match(t, vehicle) : -1;
    return i >= 0 && t.configs[i].maxHealth > 0 ? Number(t.configs[i].maxHealth) : 0;
  }
  // The hit points of THIS BUILD for the vehicle on screen when it is the shooter himself - a browsed vehicle under itself
  // (BACKLOG 100, user 14.11: Improved Hardening put in and taken out, the HP bar of his tier-XI vehicle stood still: the
  // bar read the stock export and never Config). The same values() the shooter's characteristics panel counts, on his pair (a pair picked
  // for the type, else the exported one) and his Config. 0 for any other vehicle, a battle's seat (the roster's figure
  // comes first in targetHp) and before the file is read.
  function ttxOwnHp(hit) {
    var t = hit && hit.target, a = hit && hit.attacker;
    if (!hit || !hit.vehicle || !t || !a || t.id === undefined || t.id !== a.id || !t.type || !TTX) return 0;
    var type = String(t.type), file = ttxCache[typeId(type)];
    if (!file) return 0;
    var key = aimStore.pairs[type] || '', rec = TTX.match(file, t), i = key && rec >= 0 ? TTX.pairIndex(file, key) : -1;
    if (i < 0) i = rec;
    if (i < 0) return 0;
    var fx = shooterEffects(false), v = TTX.values({ttx: file, pair: file.configs[i], fx: fx.e, crew: fx.crew});
    return v.maxHealth > 0 ? Number(v.maxHealth) : 0;
  }
  // A new shooter (syncShooterMods): his file is taken from the cache or read, and the panel painted.
  function ttxSync(hit) {
    var a = hit && hit.attacker, type = a && a.type ? String(a.type) : '';
    ttxType = type;
    ttxData = type ? ttxCache[typeId(type)] || null : null;
    ttxPaint();
    if (type && !ttxData) readTtx(type).then(function (t) {
      if (!t || ttxType !== type) return;
      // A gun picked for this type earlier becomes the emulator's with its file (emuChanged; the panel otherwise).
      ttxData = t; emuChanged();
      // The health bar waits for the file of the vehicle on screen on its own (hpAsk): the same read when it is his.
    });
  }
  // --- Which pair -------------------------------------------------------------------------------------------
  // The emulator's pair (24.09, one owner - emuIndexes): the one the user picked for this type, else the gun that fired
  // in the record, or the browsed vehicle's exported one (spec 3.1). The recorded one (ttxRecIndex) wears the ●.
  function ttxEmuIndex() { return ttxSide === TTX_TARGET ? TTX_TARGET.index : emuIndexes().i; }
  function ttxRecIndex() { return ttxSide === TTX_TARGET ? TTX_TARGET.index : emuIndexes().rec; }
  // THE TARGET'S PAIR (11.11): the gun and turret it had in the battle, from what the record says - {i, how}. A browsed
  // vehicle's export names them (TTX.match, 'record'); a file of one pair has no choice ('one'); a recorded target's block
  // has no gun names but its gun's own figures (the aim block: dispersion, aiming, reload, turret traverse), and the pair
  // whose block is nearest to them is the one ('aim'; the battle's modifiers may shift a figure a little, so nearest, not
  // equal). With none of these the top pair stands, and its chip says the record does not tell ('top').
  function ttxTargetPair(t, v) {
    var cfg = t.configs, keys = ['dispersion', 'aimingTime', 'reloadTime', 'turretRotationSpeed'];
    if (cfg.length === 1) return {i: 0, how: 'one'};
    if (v && v.gunName) return {i: TTX.match(t, v), how: 'record'};
    var a = v && v.aim, best = -1, score = Infinity;
    if (a && a.dispersion > 0) cfg.forEach(function (p, i) {
      var pa = p.aim || {}, sum = 0, n = 0;
      keys.forEach(function (k) { var x = Number(a[k]), y = Number(pa[k]); if (x > 0 && y > 0) { sum += Math.abs(Math.log(x / y)); n++; } });
      if (n && (sum < score - 1e-9 || (Math.abs(sum - score) <= 1e-9 && p.top))) { score = sum; best = i; }
    });
    return best >= 0 ? {i: best, how: 'aim'} : {i: TTX.match(t, {}), how: 'top'};
  }
  // THE SAME RULE AS THE SHOOTER'S (BACKLOG 162, the user 10.12: a vehicle shows the same figures on either side): the gun
  // and turret picked for this type first (aimStore.pairs, emuIndexes), else what the record tells (ttxTargetPair).
  function ttxTargetPick() {
    var S = TTX_TARGET, p = {i: -1, how: ''};
    if (TTX && ttxData && ttxData.configs && ttxData.configs.length) {
      var key = ttxType ? aimStore.pairs[ttxType] || '' : '', k = key ? TTX.pairIndex(ttxData, key) : -1;
      p = k >= 0 ? {i: k, how: 'picked'} : ttxTargetPair(ttxData, S.vehicle);
    }
    S.index = p.i; S.how = p.how;
    // Its crew, for its Config (aimCrew): the pair's block, when the vehicle's own record carried none.
    var a = p.i >= 0 ? ttxData.configs[p.i].aim : null;
    if (a && !AIM_TARGET.block && AIM_TARGET.type === ttxType) AIM_TARGET.block = a;
  }
  // THE TARGET'S ONE DOOR (a SCENE_PAINTERS entry, with the shooter's panel): the vehicle of the Collision model on screen,
  // its file from the cache or read (the HP bar reads the same file, hpAsk), its pair, the paint. No model: the panel goes.
  function ttxTargetSync() {
    var S = TTX_TARGET, v = activeHit && modelOnScreen() ? activeHit.target || null : null, type = v && v.type ? String(v.type) : '';
    S.vehicle = v;
    aimTargetSync(v ? activeHit : null, v);   // its Config (BACKLOG 162), before its figures are counted
    ttxWith(S, function () { ttxType = type; ttxData = type && TTX ? ttxCache[typeId(type)] || null : null; ttxTargetPick(); ttxPaint(); });
    if (type && TTX && !S.data) readTtx(type).then(function (t) {
      if (!t || S.vehicle !== v) return;
      ttxWith(S, function () { ttxData = t; ttxTargetPick(); ttxPaint(); });
    });
  }
  function ttxPaintTarget() { ttxWith(TTX_TARGET, function () { ttxTargetPick(); ttxPaint(); }); }
  // The pair on the panel IS the emulator's (24.09): the panel explains the gun that fires. `emu` when the caller has it.
  function ttxPairIndex(emu) { return emu !== undefined ? emu : ttxEmuIndex(); }
  // The shooter's figures are always his build - the Config in force (BACKLOG 102, user 14.11: the switch between the
  // stock and the build is gone; the stock is one entry of Config's presets, Stock). A Config with nothing in it IS the
  // stock, and the panel then says so instead of printing every figure twice. The target's are the stock.
  // Each side's own Config since 21.12 (BACKLOG 162): its build when its Config is on and holds something, else the stock.
  function ttxBuildOn() { return aimWith(ttxSide === TTX_TARGET ? AIM_TARGET : AIM_SHOOTER, function () { return !aimEmpty(aimInForce()); }); }
  function aimEmpty(c) {
    return !c || (!c.slots.some(Boolean) && !c.directive && !c.consumables.some(Boolean) && !Object.keys(c.skills).some(function (k) { return c.skills[k]; })
      && !Object.keys(c.bia || {}).some(function (k) { return c.bia[k]; }) && !Object.keys(c.camo || {}).some(function (k) { return c.camo[k]; })
      && !c.paint && !(c.field && c.field.length));
  }
  // The page's own shell when it is one of this gun's, else the gun's first - the garage's active shell.
  function ttxShellOf(shells) {
    if (ttxSide === TTX_TARGET) return shells[0] || null;   // the target's gun: the garage's active shell
    var choice = $('shell-choice').value, c = choice && choice.indexOf('saved:') === 0 ? candidates[Number(choice.slice(6))] : null;
    if (c) for (var i = 0; i < shells.length; i++) {
      if (shells[i].kind === c.kind && shells[i].name === c.name && Math.abs((Number(shells[i].caliber) || 0) - (Number(c.caliber) || 0)) < 0.5) return shells[i];
    }
    return shells[0] || null;
  }
  // The figures of pair `index` in the stock or in this build, memoised until anything they read changes. For
  // the build of the emulator's own pair the fire figures come from EXACTLY the emulator's inputs - the block of
  // aimBlockData() and the Config memo - so the panel explains the circle on screen (spec 1.3); every other pair
  // is counted from its own bare block in the file. The stock is always the file's (spec 1.4).
  // `mode` 1: the pair's second mode (23.09) - the same values() on the second block and the vehicle's second figures
  // (ttxModeInput); the emulator's own block stands in for the build only when the emulator is in that very mode.
  // `xs` (BACKLOG 163): the mode button's factor sets in force (xiPanelState), or null - the plain figures.
  function ttxValues(build, index, mode, xs) {
    var a = aimBlockData(), key = [ttxType, aimRev, shooterRev, ttxShell].join('|');
    if (key !== ttxMemoKey || ttxMemo.a !== a || ttxMemo.t !== ttxData) { ttxMemo = {a: a, t: ttxData}; ttxMemoKey = key; }
    var slot = (build ? 'b' : 's') + (mode ? 'm' : '') + index + (xs ? '|' + xs.sig : '');
    if (ttxMemo[slot]) return ttxMemo[slot];
    var t = ttxData, pair = t.configs[index];
    if (mode) { var mi = ttxModeInput(t, index); t = mi.t; pair = mi.pair; }
    var target = ttxSide === TTX_TARGET, live = !target && build && index === ttxEmuIndex() && (mode ? 1 : 0) === aimModeNow() ? a : null;
    var fx = target ? ttxTargetFx(pair, build) : shooterEffects(!build), shells = ttxShellsOf(t, pair);
    var v = TTX.values({ttx: t, pair: pair, aim: live || pair.aim || null, shells: shells, shell: ttxShellOf(shells),
                        fx: fx.e, crew: fx.crew, paint: build && !!(fx.e && fx.e.paint), state: xs ? xs.mods : null});
    v.source = live ? 'live' : 'file';
    ttxMemo[slot] = v;
    return v;
  }
  // The target's effects (11.11 the stock; BACKLOG 162 its Config too, `build`): the same aimEffects and crew law as the
  // shooter's, on the target's side (aimWith) - the configuration in force, its OWN crew at 100 % by its pair's crew roles,
  // the commander's tenth on the roles he does not hold himself (the shooter's reads the shooter's crew, shooterEffects).
  function ttxTargetFx(pair, build) {
    return aimWith(AIM_TARGET, function () {
      var cfg = build ? aimInForce() : aimValues(null), e = aimEffects(cfg);
      return {e: e, crew: aimCrewFactors(aimAdd(e, 'crewLevel'), cfg, aimCrewOf(pair && pair.aim))};
    });
  }
  // --- The second mode on the panel (23.09, outputs/second-modes-2026-09-23.md 5.3) --------------------------------
  // The mode of the block the emulator fires with now: the recorded block is the recorded mode's, the other one the
  // other's (modeAimOf).
  function aimModeNow() {
    var at = emuAttacker(activeHit);
    if (!at) return 0;
    var rec = at.vehicleMode === 1 ? 1 : 0;
    return xiAimOfHit(activeHit, xiNow()) === at.aim ? rec : 1 - rec;
  }
  function ttxModeKind(pair) { var sm = pair && pair.aim && pair.aim.siegeMode; return sm ? String(sm.kind || '') : ''; }
  // A pair with a second mode worth a switch: its second block, or the vehicle's own second figures - not the automatic
  // siege, whose second block changes only the hull's tilt (the pair tile's ◐ says so).
  function ttxHasMode(pair) {
    // Nor the charged salvo of a dual gun or a shell switcher's state: those are not a mode switch here (5.5).
    var kind = ttxModeKind(pair);
    if (!pair || kind === 'auto' || kind === 'dualGun' || kind === 'gun') return false;
    var mv = ttxData && ttxData.vehicle && ttxData.vehicle.modeValues;
    return !!((pair.modeAim && pair.modeAim.dispersion > 0) || (mv && Object.keys(mv).length));
  }
  // Which mode the panel shows: with a mode button (both views since 27.09) the button's own - ONE state, the panel
  // explains the circle on the scene - else, with no shooter's state to follow, the user's choice kept per type beside
  // the pair (aimStore.modes).
  function ttxModeFollows() { if (ttxSide === TTX_TARGET) return null; var m = xiNow(); return m && m.spec.kind === 'siege' && m.spec.mode !== 'auto' ? m : null; }
  function ttxModeOn() {
    var m = ttxModeFollows();
    if (m) return m.st >= 1 ? 1 : 0;
    return ttxType && aimStore.modes[ttxType] === 1 ? 1 : 0;
  }
  // The file and the pair as the second mode sees them: the second block and the siege gun's limits on the pair, the
  // vehicle's second figures (modeValues: engine power, concealment, view range per turret, the wheels' steering lock)
  // on the file - BullbaTtx.values(), the one formula, reads them as it reads the first mode. Built once per file.
  var ttxModeMemo = null;
  function ttxModeInput(t, index) {
    if (!ttxModeMemo || ttxModeMemo.t !== t) ttxModeMemo = {t: t, file: ttxModeFile(t), pairs: {}};
    if (!ttxModeMemo.pairs[index]) {
      var p = t.configs[index];
      ttxModeMemo.pairs[index] = Object.assign({}, p, {aim: p.modeAim && p.modeAim.dispersion > 0 ? p.modeAim : p.aim, pitch: p.modePitch || p.pitch});
    }
    return {t: ttxModeMemo.file, pair: ttxModeMemo.pairs[index]};
  }
  function ttxModeFile(t) {
    var mv = t.vehicle && t.vehicle.modeValues;
    if (!mv) return t;
    var modules = Object.assign({}, t.modules), vehicle = Object.assign({}, t.vehicle), turrets = t.turrets;
    if (mv.enginePower > 0 && modules.engine) modules.engine = Object.assign({}, modules.engine, {power: mv.enginePower});
    if (mv.maxSteeringLockAngle !== undefined && modules.chassis) modules.chassis = Object.assign({}, modules.chassis, {maxSteeringLockAngle: mv.maxSteeringLockAngle});
    if (Array.isArray(mv.invisibility)) vehicle.invisibility = mv.invisibility;
    if (Array.isArray(mv.circularVisionRadius) && Array.isArray(t.turrets)) turrets = t.turrets.map(function (x, i) {
      return mv.circularVisionRadius[i] > 0 ? Object.assign({}, x, {circularVisionRadius: mv.circularVisionRadius[i]}) : x;
    });
    return Object.assign({}, t, {vehicle: vehicle, modules: modules, turrets: turrets});
  }
  // The words of the two modes of this pair's kind (the client's own names, SIEGE_KINDS).
  function ttxModeWords(pair) { var k = SIEGE_KINDS[ttxModeKind(pair)]; return k ? [k.off, k.on] : ['the first mode', 'the second mode']; }
  // THE PRESS (27.09): the shooter's mechanic where he has one - the circle, the aiming, the shells and the panel's figures
  // at once (xiPress) - else the panel's own mode of this type.
  function ttxModeToggle(e) {
    if (xiNow()) { xiPress(e); if (ttxData) ttxPaint(); return; }
    if (!ttxData || !ttxType) return;
    if (ttxModeOn()) delete aimStore.modes[ttxType]; else aimStore.modes[ttxType] = 1;
    persistSettings();
    ttxPaint();
    if (TTX_TARGET.type === ttxType) ttxPaintTarget();   // the choice is kept per type: a target of the same type follows
  }
  // The target's ◐ (11.11): the panel's own mode of its type, the same store; the shooter's panel of that type follows.
  function ttxTargetModeToggle() {
    ttxWith(TTX_TARGET, function () {
      if (!ttxData || !ttxType) return;
      if (ttxModeOn()) delete aimStore.modes[ttxType]; else aimStore.modes[ttxType] = 1;
      persistSettings();
      ttxPaint();
    });
    if (ttxType && ttxType === TTX_TARGET.type) ttxPaint();
  }
  // --- Painting ---------------------------------------------------------------------------------------------
  // ONE widget for a row, in both views: a glyph and a figure (spec 3.4.9).
  function ttxRow(key) {
    var row = node('span', undefined, 'ttx-row'), glyph = TTX_ROWS[key] ? TTX_ROWS[key][0] : key;
    var icon = ttxGlyph(glyph), value = node('b', '—', 'ttx-val');
    row.setAttribute('data-key', key);
    row.appendChild(icon); row.appendChild(value);
    row.ttx = {glyph: glyph, icon: icon, value: value, text: '—', cmp: '', title: ''};
    return row;
  }
  // Only what has changed is written.
  function ttxSet(row, glyph, text, cmp, title) {
    var s = row.ttx;
    if (s.glyph !== glyph) { var icon = ttxGlyph(glyph); row.insertBefore(icon, s.icon); s.icon.remove(); s.icon = icon; s.glyph = glyph; }
    if (s.text !== text) { s.text = text; s.value.textContent = text; }
    if (s.cmp !== cmp) { s.cmp = cmp; if (cmp) row.setAttribute('data-cmp', cmp); else row.removeAttribute('data-cmp'); }
    if (s.title !== title) { s.title = title; row.title = title; }
  }
  // What one paint shows, gathered once: both sets of figures and both sets of strings.
  function ttxContext(index) {
    var pair = ttxData.configs[index], build = ttxBuildOn(), mode = ttxHasMode(pair) ? ttxModeOn() : 0, xs = xiPanelState();
    if (ttxSide !== TTX_TARGET) ttxXiSig = xs ? xs.sig : '';
    var stock = ttxValues(false, index, mode, xs), cur = build ? ttxValues(true, index, mode, xs) : stock;
    var shownS = TTX.display(stock);
    var ctx = {build: build, mode: mode, state: !!(mode || xs), stock: stock, cur: cur, shownS: shownS, shownB: build ? TTX.display(cur) : shownS, pair: pair};
    // In the second mode, or with the button's ability in force (BACKLOG 163: its factor sets, xiPanelState - one rule for
    // every kind), a figure is coloured against the FIRST state of the same view (stock or build): the rows it changes
    // are marked the way the build is marked against the stock. The tooltips' items name the states: 'Siege, stock',
    // 'Siege, this build' and the first mode's 'Travel, this build'; 'Rocket booster on, stock' and '... off, stock'.
    if (ctx.state) {
      ctx.first = ttxValues(build, index, 0, null); ctx.shownF = TTX.display(ctx.first);
      var w = mode ? ttxModeWords(pair) : [(XI_LABEL[xs.kind] || 'Ability') + ' off', (XI_LABEL[xs.kind] || 'Ability') + ' on'];
      ctx.modeKey = ttxCap(w[1]) + ', '; ctx.firstKey = ttxCap(w[0]) + (build ? ', this build' : ', stock');
    }
    // The reload line's parts (web/ttx.js reloadLine), once a paint for both views: this view's, the stock's and the
    // first mode's, which its colours and tooltips are read against.
    ctx.line = TTX.reloadLine(cur, ctx.shownB);
    ctx.lineS = build ? TTX.reloadLine(stock, shownS) : ctx.line;
    if (ctx.state) ctx.lineF = TTX.reloadLine(ctx.first, ctx.shownF);
    return ctx;
  }
  function ttxCap(s) { s = String(s || ''); return s.charAt(0).toUpperCase() + s.slice(1); }
  // One row's tooltip: the name and unit, what the figure is, the stock and the build - in the second mode also the
  // first mode's figure of the same view - then what this row alone needs said (ttxExtra). The words every row shares
  // are the figures' box's tooltip (ttxBuildTitle), not repeated here.
  function ttxTitle(key, sText, bText, fText, ctx) {
    var spec = TTX_ROWS[key] || [key, key, ''], m = ctx.modeKey || '';
    return tipJoin([spec[1] + (spec[2] ? ', ' + spec[2] : ''), spec[3], ttxAbout(key, ctx.cur) || null,
      '• ' + (m ? m + 'stock' : 'Stock') + ': ' + sText,
      ctx.build ? '• ' + (m ? m + 'this build' : 'This build') + ': ' + bText : null,
      ctx.state ? '• ' + ctx.firstKey + ': ' + fText : null, ''].concat(ttxExtra(key, ctx.cur, ctx.build, ctx.shownB, ctx.pair)));
  }
  // One row painted from the context: the figure, its colour against the stock (or the first mode), the tooltip.
  function ttxPaintRow(row, key, ctx) {
    var cmp = ctx.state ? TTX.compare(ctx.first, ctx.cur, key, ctx.shownF, ctx.shownB)
      : ctx.build ? TTX.compare(ctx.stock, ctx.cur, key, ctx.shownS, ctx.shownB) : '';
    ttxPaintAs(row, key, TTX_ROWS[key] ? TTX_ROWS[key][0] : key, ttxText(key, ctx.shownB, ctx.cur), ttxText(key, ctx.shownS, ctx.stock),
               ctx.state ? ttxText(key, ctx.shownF, ctx.first) : '', cmp, ctx);
  }
  // Every row of both views is written here - a row of the grid or a part of the reload line: the figure, its colour
  // and the tooltip with the stock, this build and the first mode's figure.
  function ttxPaintAs(row, key, glyph, text, sText, fText, cmp, ctx) {
    var battle = key === 'maxHealth' ? ttxBattleHp() : null, title = ttxTitle(key, sText, text, fText, ctx);
    // The target's hit points (row 80, user 12.11: the panel said the stock 2500 beside the bar's 2780 of the battle): where
    // the battle has the vehicle's own figure the panel shows that one, marked, and the stock goes into its tooltip.
    if (battle) {
      text = String(Math.round(battle.hp)); cmp = '';
      title = tipJoin(['Hit points, HP', 'This battle’s own figure for this vehicle - the same as the HP bar’s.', HP_FROM[battle.from] || null, '• Stock: ' + sText]);
    }
    ttxSet(row, glyph, text, cmp, title);
    if (row.hasAttribute('data-battle') !== !!battle) { if (battle) row.setAttribute('data-battle', ''); else row.removeAttribute('data-battle'); }
  }
  // The battle's own hit points of the vehicle on the target's panel - the HP bar's figure (targetHp) when it is the battle's
  // and not a nominal (HP_NOMINAL: the stock, an export, a descriptor without equipment); null on the shooter's panel.
  function ttxBattleHp() {
    if (ttxSide !== TTX_TARGET || !activeHit || !modelOnScreen()) return null;
    var h = targetHp(activeHit);
    return h.hp > 0 && h.from && !HP_NOMINAL[h.from] ? h : null;
  }
  // The reload line (panel v2, web/ttx.js reloadLine): three sides - what the magazine holds, the reload, the time
  // between rounds - each on its own column of the view's grid, the reload in the middle one. Each part is a row of
  // the one widget (ttxRow), kept by its key and moved only when the gun's kind of loading changes.
  function ttxReloadLine() {
    var line = node('div', undefined, 'ttx-reload');
    line.ttxSides = {};
    ['left', 'center', 'right'].forEach(function (side) {
      var s = node('span', undefined, 'ttx-reload-side');
      s.setAttribute('data-side', side);
      line.appendChild(s); line.ttxSides[side] = s;
    });
    line.ttxParts = {}; line.ttxSig = '';
    return line;
  }
  function ttxPartOf(parts, key) { for (var i = 0; parts && i < parts.length; i++) if (parts[i].key === key) return parts[i]; return null; }
  function ttxPaintLine(line, ctx) {
    var parts = ctx.line, base = ctx.state ? ctx.lineF : ctx.build ? ctx.lineS : null;
    var sig = parts.map(function (p) { return p.side + ':' + p.key; }).join(',');
    if (sig !== line.ttxSig) {
      line.ttxSig = sig;
      Object.keys(line.ttxSides).forEach(function (side) { line.ttxSides[side].replaceChildren(); });
      parts.forEach(function (p) { line.ttxSides[p.side].appendChild(line.ttxParts[p.key] || (line.ttxParts[p.key] = ttxRow(p.key))); });
      // The compact view's two columns (user 24.09): a gun with a magazine (it has the rounds, the left side) puts the time
      // between rounds beside the DPM and the reload and the rounds under them; any other gun its reload beside the DPM.
      // The sides are laid in that order and style.css (.ttx-body) gives each its column.
      if (line.ttxShaped) {
        var shape = parts.some(function (p) { return p.side === 'left'; }) ? 'mag' : 'one';
        line.replaceChildren.apply(line, (shape === 'mag' ? ['right', 'center', 'left'] : ['center', 'right', 'left']).map(function (side) { return line.ttxSides[side]; }));
        line.setAttribute('data-shape', shape);
      }
    }
    parts.forEach(function (p) {
      var s = ttxPartOf(ctx.lineS, p.key), f = ctx.state ? ttxPartOf(ctx.lineF, p.key) : null;
      ttxPaintAs(line.ttxParts[p.key], p.key, p.glyph, p.text, s ? s.text : '—', f ? f.text : '—', base ? TTX.lineCompare(ttxPartOf(base, p.key), p) : '', ctx);
    });
  }
  // The rows' figures by key, with the hull resolved to the row that stands for it.
  function ttxRowKey(key, v) {
    if (key === 'hull') return v.chassisRotationSpeed === null && v.maxSteeringLockAngle !== undefined ? 'maxSteeringLockAngle' : 'chassisRotationSpeed';
    return key;
  }
  function ttxText(key, shown, v) {
    if (key === 'overheat') return v.overheat ? [String(v.overheat.shots), BullbaTtx.nice(v.overheat.burst), BullbaTtx.nice(v.overheat.cooling)].join('/') : '—';
    return shown[key] !== undefined ? shown[key] : '—';
  }
  // The garage's own whole lines of the loading, as it prints them (web/ttx.js display), one item each: the reload
  // line splits them into its parts, and the part in the middle carries them whole in its tooltip.
  function ttxLoadingWords(v, d) {
    var out = [];
    if (v.kind === 'dualGun' || v.kind === 'twinGun') out.push('• Gun loading' + (v.kind === 'twinGun' ? ' (single fire / salvo)' : ' (each barrel)') + ': ' + d.reloadTimeSecs + ' s');
    if (v.kind === 'autoreload') out.push('• Autoreloading of each shell: ' + d.autoReloadTime + ' s');
    if (v.clipFireRate) out.push('• Reload (' + (v.kind === 'dualGun' ? 'both barrels / between the barrels / barrels' : 'the magazine / between the shells / shells') + '): ' + d.clipFireRate);
    if (v.burstFireRate) out.push('• Shell container (between the shells / containers / shells in one): ' + d.burstFireRate);
    if (v.autoShootClipFireRate) out.push('• Reload (the magazine / shells): ' + d.autoShootClipFireRate);
    if (v.shellLoadingTime !== undefined) out.push('• Ammunition belt loading: ' + d.shellLoadingTime + ' s');
    if (v.continuousShotsPerMinute !== undefined) out.push('• Rate of continuous fire: ' + d.continuousShotsPerMinute + ' rounds a minute');
    if (v.twinGunSwitchFireModeTime !== undefined) out.push('• Fire mode switch time: ' + d.twinGunSwitchFireModeTime + ' s');
    if (v.chargeTime) out.push('• Salvo preparation (charging / the reload lock after a salvo): ' + d.chargeTime + ' s');
    return out.length ? ['As the garage prints it:'].concat(out) : [];
  }
  // What the figure is, where the gun decides it: the line under a row's heading.
  function ttxAbout(key, v) {
    var burst = v.burstFireRate;
    if (key === 'shellsCount') return v.kind === 'dualGun' ? 'Two barrels, each with its own reload; the charged salvo fires both.'
      : burst && burst[1] > 1 ? burst[1] + ' bursts of ' + burst[2] + ' shells.' : burst ? 'The whole magazine is one burst.' : '';
    if (key === 'shellReloadingTime') return v.kind === 'dualGun' ? 'Between the shots of the two barrels.' : burst ? 'Between two bursts.' : 'Between two shells of the magazine.';
    if (key === 'burstFireRate') return 'One press fires the whole burst.';
    if (key === 'continuousShotsPerMinute') return 'While the trigger is held' + (v.kind === 'overheat' ? ', until the gun overheats' : '') + '.';
    if (key === 'chargeTime') return 'Hold the trigger to charge a salvo of both barrels; after the salvo the reload waits the second figure.';
    return '';
  }
  // The lines a few rows carry after their figures, [] for the rest. `pair` is the context's (the pair on the panel),
  // taken once a paint.
  function ttxExtra(key, v, build, shown, pair) {
    var nice = BullbaTtx.nice;
    if (key === 'avgDamagePerMinute') return [v.avgDamage ? '• Shell: ' + nice(v.avgDamage) + ' HP at ' + nice(v.shotsPerMinute) + ' rounds a minute'
      + (v.kind === 'autoreload' ? ', the fastest slot' : v.kind === 'overheat' ? ', over the whole heat cycle' : '') : 'The shell’s damage is not in the file.'];
    if (key === 'chargeTime') return ['The garage’s own figures: no crew or device changes them.'];
    if (key === 'reloadTimeSecs' || key === 'clipFireRate' || key === 'autoReloadTime' || key === 'autoShootClipFireRate' || key === 'shellLoadingTime' || key === 'overheat') {
      return (key === 'overheat' ? [] : ttxLoadingWords(v, shown)).concat(['• Rate of fire: ' + nice(v.shotsPerMinute) + ' rounds a minute'
          + (v.kind === 'overheat' ? ', over the whole heat cycle' : v.kind === 'autoreload' ? ', at the fastest slot' : ''), '',
        v.kind === 'clip' ? 'Mag Mastery shortens the whole reload, not the interval.' : null,
        pair && !pair.reloadExtra ? 'What the gun’s mechanics add to the reload was not exported, so it is not counted.' : null]);
    }
    if (key === 'circularVisionRadius') return ['• Moving: ' + nice(v.circularVisionRadiusMoving) + ' m (binoculars work only standing)'];
    // The garage prints "standing / after a shot" (params __getInvisibilityValues): the second figure goes here.
    if (key === 'invisibilityStillFactor' && v.invisibilityAfterShot !== null && v.invisibilityAfterShot !== undefined)
      return ['• After a shot: ' + nice(v.invisibilityAfterShot) + ' %'];
    if (key === 'pitchLimits') {
      // With the hull aiming the garage counts the hull's tilt in (23.09): the gun's own limits go to the tooltip.
      if (v.gunPitchOwn) return ['With the hull’s tilt, as the garage counts it.', '• Gun alone: ' + v.gunPitchOwn.map(nice).join('/') + '°', 'The hull tilts only in the second mode.'];
      var p = pair && pair.pitch;
      if (p && Array.isArray(p.minPitch) && p.minPitch.length > 2) return ['The limits change around the turret: these are the extremes over the whole circle.'];
    }
    if (key === 'gunYawLimits' && v.gunYawSector) return ['The hull aims the gun sideways, so the garage prints 0/0.', '• Gun’s own sector: ' + v.gunYawSector.map(nice).join('/') + '°; past it the hull turns'];
    if (key === 'switchTime') return [v.modeKind === 'turboshaft' ? 'The turbine switches only standing; the garage prints its times whole, cut short.' : 'While it switches the gun does not fire and the vehicle stops; a damaged engine makes it slower.'];
    if (key === 'autoSiege') return ['The server switches it by the speed; the hull tilts, the circle does not change.'];
    if ((key === 'shotDispersionAngle' || key === 'aimingTime') && ttxModeOn() && ttxModeKind(pair) === 'hydraulic')
      return ['The garage shows the travel figures only; this is the siege descriptor’s, by the garage’s own formula.'];
    if (key === 'maxHealth' && build && mulOf('healthFactor') !== 1) return ['With the hardening the client rounds the hit points UP to whole tens.'];
    // Survivability (23.09): the armour is the garage's nominal list; the repair is the stock's in both views.
    if ((key === 'hullArmor' || key === 'turretArmor' || key === 'chassisRepairTime') && !v[key])
      return [ttxData && ttxData.armorSchema ? 'The client did not give this figure when the file was written (the file’s warnings say so).' : TTX_OLD_FILE];
    if (key === 'hullArmor' || key === 'turretArmor') return ['Nominal, as the garage lists it: the thickness of the main plates' + (key === 'turretArmor' ? ' of this pair’s turret' : '') + ', not their slope or the rest of the armour.'];
    if (key === 'chassisRepairTime') {
      if (!v.chassisRepairTime.length) return ['The client has no repair time for this suspension, and the garage prints none.'];
      var modes = ttxData && ttxData.vehicle && ttxData.vehicle.modes;
      // The repair-speed nodes of a tier-XI skill tree (09.10): the file's modules.chassis.repairSpeed, which ttx.js divides by.
      var treeRepair = ttxData && ttxData.modules && ttxData.modules.chassis ? Number(ttxData.modules.chassis.repairSpeed) : 0;
      return ['A broken track (or wheel), nobody in the crew having Repairs.',
        '• Time: the vehicle’s own ÷ 0.57, the client’s factor of a group skill nobody has',
        treeRepair > 0 && treeRepair !== 1 ? '• Skill tree: ÷ ' + TTX.nice(treeRepair) + ', its repair-speed modifications, as the garage counts them' : null,
        '• Rations and Brothers in Arms: do not change it',
        v.chassisRepairTime.length > 1 ? '• Two figures: ' + (modes && modes.trackWithinTrack ? 'the main track / the reserve' : 'two pairs of tracks, each with its own time, in the garage’s order') : null,
        build ? 'Config has no Repairs skill and does not carry the repair figures of equipment, directives, consumables or a field modification, so this build shows the stock’s time.' : null];
    }
    return [];
  }
  // The panel's own side's effects (BACKLOG 162: the target has a Config too).
  function mulOf(input) { var e = ttxSide === TTX_TARGET ? aimWith(AIM_TARGET, function () { return aimEffects(aimInForce()); }) : shooterEffects(false).e; return aimMul({mul: e.dev}, input); }
  function ttxPaint() {
    if (sceneBuild) return;   // a scene half built: its finisher (sceneShown) paints the panel once
    var panel = T('ttx-panel'), target = ttxSide === TTX_TARGET;
    if (!panel) return;
    var show = ttxPanelShow();
    if (!show) {
      if (!target) ttxPaintTurrets(-1, -1);   // the Turret row of Config goes with the panel
      ['ttx-pairs', 'ttx-fold'].forEach(function (id) { var d = T(id); if (d) d.open = false; });   // the extended view is a state of the panel: kept
      if (!target) paintXi();   // the mode button may stand alone (ttxPanelShow)
      aimPaintSwitches();   // a Config switch goes with its panel
      return;
    }
    // The emulator's pair and the pair on the panel, counted once a paint and handed to all that follows.
    var index = ttxEmuIndex(), rec = ttxRecIndex(), ctx = ttxContext(index), body = T('ttx-compact');
    // The words every row shares (what the build holds, where its figures come from): the figures' own box, listed by the
    // panel's help dot - the shooter's only (BACKLOG 102: they were the switch's, which is gone).
    // Each side's own since BACKLOG 162 (the target has a Config too).
    if (body) ttxSetTitle(body, aimWith(target ? AIM_TARGET : AIM_SHOOTER, function () { return ttxBuildTitle(ctx); }));
    aimPaintSwitches();
    if (!target) {
      ttxPaintTurrets(index, rec);   // the Turret row of Config follows the same pair
      paintXi();   // the one mode button (27.09): its state and the panel's figures (ctx.state) are one
    } else ttxPaintTargetMode(ctx.pair);
    ttxPaintPair(index, rec);
    if (ttxLine) ttxPaintLine(ttxLine, ctx);
    Object.keys(ttxRows).forEach(function (slot) { ttxPaintRow(ttxRows[slot], ttxRowKey(slot, ctx.cur), ctx); });
    if (ttxExtended()) ttxPaintFull(ctx);
  }
  // The target's mode button: only the panel's own ◐, for a pair with a second mode (the target has no mechanic to follow).
  function ttxPaintTargetMode(pair) {
    var b = T('ttx-mode'), own = !!(pair && ttxHasMode(pair));
    if (!b) return;
    if (b.hidden !== !own) { b.hidden = !own; scheduleLayout(LAYOUT_TTX); }
    if (own) ttxPaintOwnMode(b, pair);
  }
  // A pair's shells: its own list where its turret overrides the gun's (the mod writes configs[k].shells then,
  // spec section 8 point 4), else the gun's.
  function ttxShellsOf(t, pair) { return (pair && Array.isArray(pair.shells) ? pair.shells : t && t.shells && t.shells[pair.gun]) || []; }
  function ttxCaliber(pair) {
    var shells = ttxShellsOf(ttxData, pair), c = shells.length ? Number(shells[0].caliber) : 0;
    return c > 0 ? String(Math.round(c)) : '—';
  }
  // THE MODE BUTTON, PANEL ONLY (23.09, spec 5.3 p. 1; one button since 27.09): a pair with a second mode and no state of
  // the shooter to follow (paintXi) - ◐, lit while the panel shows the second mode's figures, kept per type.
  function ttxPaintOwnMode(b, pair) {
    var on = String(!!ttxModeOn()), w = ttxModeWords(pair);
    if (b.textContent !== '◐') b.textContent = '◐';
    if (b.getAttribute('aria-pressed') !== on) b.setAttribute('aria-pressed', on);
    ['data-busy', 'data-glow', 'data-passive'].forEach(function (k) { if (b.getAttribute(k) !== '0') b.setAttribute(k, '0'); });
    if (b.getAttribute('aria-disabled') !== 'false') b.setAttribute('aria-disabled', 'false');
    if (b.getAttribute('aria-label') !== 'Second mode') b.setAttribute('aria-label', 'Second mode');
    ttxSetTitle(b, tipJoin(['Second mode: ' + w[1], 'Which mode’s figures the panel shows.',
      '• On: ' + w[1] + '’s figures - a figure better than in ' + w[0] + ' is mint, a worse one red',
      '• Off: ' + w[0] + '’s figures', '', 'Only the panel changes here, and the choice is kept for this vehicle.']));
  }
  // THE PANEL STANDS for the shooter's characteristics file - or, with none, for the mode button alone (27.09): a shooter
  // whose mechanic the record gives still gets his one button, with the panel's "?" beside it (data-mode-only: the
  // stylesheet hides the figures and ▴; the panel does not fold then). True when the whole panel is up.
  var ttxModeOnly = false;
  function ttxPanelShow() {
    var panel = T('ttx-panel');
    if (!panel) return false;
    // The target's: its file, its pair and a model on screen.
    if (ttxSide === TTX_TARGET) {
      var on = !!(TTX && ttxData && ttxData.configs && ttxData.configs.length && TTX_TARGET.index >= 0 && modelOnScreen());
      if (panel.hidden !== !on) { panel.hidden = !on; scheduleLayout(LAYOUT_TTX); }
      // Its Config stands with its figures (BACKLOG 162); a popover open on a panel that goes closes with it.
      var cfg = $('aim-config-target');
      if (cfg) { showEl(cfg, on); if (!on && cfg.open) cfg.open = false; }
      return on;
    }
    var seat = !$('shooter-tile').hidden, full = !!(TTX && ttxData && ttxData.configs && ttxData.configs.length && seat);
    // Config stands on the panel's line (BACKLOG 162): with no characteristics file the panel still stands for it.
    var only = !full && seat && (!!xiNow() || ttxConfigShown());
    if (panel.hidden !== !(full || only)) { panel.hidden = !(full || only); scheduleLayout(LAYOUT_TTX); }
    if (only !== ttxModeOnly) { ttxModeOnly = only; panel.setAttribute('data-mode-only', only ? '1' : '0'); scheduleLayout(LAYOUT_TTX); }
    return full;
  }
  // Where the button stands: at the left end of the panel's tools, or - the panel folded into ▤ - on the panel itself
  // beside ▤, never hidden in the popover (27.09). The node moves; its listeners go with it.
  // Config (the shooter's, BACKLOG 162) goes with it, right after it: on the line or beside ▤.
  function ttxModePlace() {
    var b = T('ttx-mode'), panel = T('ttx-panel'), tools = T('ttx-tools'), fold = T('ttx-fold');
    var cfg = T('aim-config'), sw = T('aim-config-on');   // each panel's own Config and its switch (BACKLOG 162)
    if (!b || !panel || !tools) return;
    if (ttxFolded) { if (b.parentNode !== panel) panel.insertBefore(b, fold && fold.parentNode === panel ? fold.nextSibling : panel.firstChild); }
    else if (b.parentNode !== tools) tools.insertBefore(b, tools.firstChild);
    if (cfg && cfg.previousSibling !== b) b.parentNode.insertBefore(cfg, b.nextSibling);
    if (cfg && sw && sw.previousSibling !== cfg) cfg.parentNode.insertBefore(sw, cfg.nextSibling);
  }
  // A title written only when its words change (el.title reads back what the page wrote, web/tooltips.js keeping it in
  // data-tip): no write, no mutation for the tooltip's observer, on every paint.
  function ttxSetTitle(el, title) { if (el.ttxTitle !== title) { el.ttxTitle = title; el.title = title; } }
  // THE GUN CHIP (panel v2, user 23.09): plainly a gun - a barrel's glyph, the calibre and the GUN's tier - and a ▾
  // where the turret on the panel carries more than one gun. A click opens the quick list of THAT turret's guns, the
  // garage's own pairs only; another turret is picked in Config (the Turret row, ttxPaintTurrets). While Config is not
  // on screen (the aim emulation off, a record without its aim block, the parts view) the list carries the turret
  // tiles too, or a turret could not be picked at all (review 23.09). The gun on the panel is the one the emulator fires
  // (24.09, emuIndexes); lit when it is not the one that fired in the record.
  // The turrets of the file and the pairs on each, counted once a file (as ttxModeMemo).
  var ttxTurretMemoOf = null;
  function ttxTurretMemo() {
    if (!ttxTurretMemoOf || ttxTurretMemoOf.t !== ttxData) {
      var pairs = {}, count = 0;
      (ttxData ? ttxData.configs : []).forEach(function (p, i) { if (!pairs[p.turret]) { pairs[p.turret] = []; count++; } pairs[p.turret].push(i); });
      ttxTurretMemoOf = {t: ttxData, pairs: pairs, count: count};
    }
    return ttxTurretMemoOf;
  }
  function ttxTurretPairs(turret) { return ttxTurretMemo().pairs[turret] || []; }
  // Config's own box on screen: its Turret row is where a turret is picked.
  function ttxConfigShown() { var c = $('aim-config'); return !!(c && !c.hidden); }
  // The chip again when Config comes or goes (updateAim): its ▾ and its words depend on it.
  function ttxPaintChip() {
    if (!TTX || !ttxData || $('ttx-panel').hidden) return;
    ttxPaintPair(ttxEmuIndex(), ttxRecIndex());
  }
  function ttxPaintPair(index, rec) {
    var tile = T('ttx-pair'), box = T('ttx-pairs'), pair = ttxData.configs[index], target = ttxSide === TTX_TARGET;
    if (!tile || !pair) return;
    var guns = ttxTurretPairs(pair.turret).length, turrets = ttxTurretMemo().count, config = ttxConfigShown();
    // The target's chip lists nothing: its gun is the one it had in the battle, not the page's to pick.
    var listTurrets = !target && turrets > 1 && !config, many = !target && (guns > 1 || listTurrets), other = !target && index !== rec, turret = (ttxData.turrets || [])[pair.turret] || {};
    var key = [index, many, other, turrets, config, ttxData.id, target ? TTX_TARGET.how + ttxBuildOn() : ''].join('|');
    if (tile.ttxKey === key) return;
    tile.ttxKey = key;
    // The ◐ the shell chips of a second mode wear, for what the panel does not show by its mode switch: the automatic
    // siege (only the hull tilts), the charged salvo of a dual gun, the rocket booster (the ✸ mode button fires it).
    var modes = (ttxData.vehicle && ttxData.vehicle.modes) || {}, notes = [], sm = pair.aim && pair.aim.siegeMode;
    if (sm && sm.kind === 'auto') {
      var hp = pair.aim.hullAiming && pair.aim.hullAiming.pitch;
      notes.push('• Automatic siege: the hull tilts' + (hp ? ' ' + BullbaTtx.nice(Math.abs(hp.max) * 180 / Math.PI) + '° down / ' + BullbaTtx.nice(Math.abs(hp.min) * 180 / Math.PI) + '° up' : '')
        + ' at or below ' + BullbaTtx.nice(Number(sm.autoOn) * 3.6) + ' km/h; the circle does not change');
    }
    if (modes.dualGun) notes.push('• Charged salvo of the two barrels: only its preparation is shown, on the reload line');
    if (modes.rocketAcceleration) {
      var r = ttxData.vehicle.rocketAcceleration;
      notes.push('• Rocket booster' + (r ? ': ' + BullbaTtx.nice(r.duration) + ' s, ' + r.reuseCount + ' uses;' : ':') + ' under ⌖ the mode button fires it');
    }
    var cal = ttxCaliber(pair);
    tile.replaceChildren(ttxGlyph('gun'), node('b', cal, 'ttx-cal'), node('span', tierRomans[pair.gunLevel] || '', 'vt-tier'));
    if (notes.length) tile.appendChild(node('span', '◐', 'ttx-mode'));
    box.setAttribute('data-many', String(many));
    if (other) box.setAttribute('data-other', 'true'); else box.removeAttribute('data-other');
    if (target) {
      tile.title = tipJoin(['Gun: ' + (pair.gunUserString || pair.gun), TTX_TARGET_PAIR[TTX_TARGET.how] || TTX_TARGET_PAIR.top,
        cal !== '—' ? '• Calibre: ' + cal + ' mm' : null, '• Tier: ' + (tierRomans[pair.gunLevel] || '?'), '• Turret: ' + (turret.userString || turret.name || ''), '',
        ttxBuildOn() ? '• Figures: its Config’s build - what it had in the battle is not recorded for another player, so Config says what is assumed'
                     : '• Figures: the stock, as the garage shows the bare vehicle (its Config is off)',
        '', notes.length ? 'This vehicle (◐):' : null].concat(notes));
      return;
    }
    tile.title = tipJoin(['Gun: ' + (pair.gunUserString || pair.gun),
      'The shooter’s gun: this panel, the ⌖ circle, the reload and the shells follow it.',
      cal !== '—' ? '• Calibre: ' + cal + ' mm' : null, '• Tier: ' + (tierRomans[pair.gunLevel] || '?'), '• Turret: ' + (turret.userString || turret.name || ''), '',
      guns > 1 ? '• Click: another gun of this turret - the emulation starts over with it' : listTurrets ? null : 'This turret carries no other gun.',
      turrets > 1 ? (config ? 'The turret itself is picked in Config, in its Turret row.'
                            : '• Click: the turrets too - Config, where the turret is picked, is not on screen now') : null,
      other ? '' : null,
      other ? 'Not the gun that fired (●):' : null,
      other ? '• Its own: the ⌖ circle, the reload, the magazine and the shells' : null,
      other ? '• The record’s: the recorded ring and the hit’s own shell and result' : null,
      '', notes.length ? 'This vehicle (◐):' : null].concat(notes));
  }
  // How the target's pair was told (ttxTargetPair): the chip's second line.
  var TTX_TARGET_PAIR = {picked: 'The gun and turret picked for this vehicle - the same on either panel.',
    record: 'The target’s gun and turret, as its export names them.',
    one: 'The target’s gun: the vehicle has no other gun or turret.',
    aim: 'The target’s gun in this battle, told by its recorded gun figures - dispersion, aiming, reload, turret traverse.',
    top: 'The record does not tell the target’s gun: the top gun and turret are shown.'};
  // The quick list: the guns of the turret on the panel, the one shown pressed, the emulator's marked with a dot and
  // the top pair with ▲; while Config is not on screen, the turret tiles of its Turret row above them. Built when it
  // opens, never before.
  function ttxPaintPairs() {
    var list = T('ttx-pair-list');
    if (!list || !ttxData) return;
    list.replaceChildren();
    var build = ttxBuildOn(), here = ttxEmuIndex(), rec = ttxRecIndex(), pair = ttxData.configs[here];
    if (ttxTurretMemo().count > 1 && !ttxConfigShown()) {
      var turrets = node('div', undefined, 'aim-pick-row');
      turrets.setAttribute('data-turrets', 'true');
      ttxTurretTiles(turrets, here, rec);
      list.appendChild(turrets);
    }
    var info = (ttxData.turrets || [])[pair.turret] || {}, row = node('div', undefined, 'aim-pick-row');
    ttxTurretPairs(pair.turret).forEach(function (i) {
      var p = ttxData.configs[i], v = ttxValues(build, i), shell = v.shells.filter(function (s) { return s.selected; })[0] || v.shells[0];
      var tile = node('button', undefined, 'aim-pick ttx-pick');
      tile.type = 'button';
      tile.setAttribute('aria-pressed', String(i === here));
      tile.setAttribute('aria-label', p.gunUserString || p.gun);
      tile.setAttribute('data-tier', 'plain');
      tile.appendChild(node('b', ttxCaliber(p), 'ttx-cal'));
      tile.appendChild(node('span', tierRomans[p.gunLevel] || '', 'vt-tier'));
      if (i === rec) tile.appendChild(node('span', '●', 'ttx-mark ttx-emu'));
      if (p.top) tile.appendChild(node('span', '▲', 'ttx-mark ttx-top'));
      tile.title = tipJoin([p.gunUserString || p.gun, i === here ? 'The shooter’s gun now.' : 'Makes it the shooter’s gun: the panel, the ⌖ circle, the reload and the shells.',
        '• Tier: ' + (tierRomans[p.gunLevel] || '?'), '• Turret: ' + (info.userString || info.name || ''),
        shell ? '• Shell: ' + BullbaTtx.nice(shell.avgDamage) + ' HP, ' + BullbaTtx.nice(shell.avgPiercingPower) + ' mm' : null,
        '• DPM: ' + BullbaTtx.nice(v.avgDamagePerMinute) + (build ? ' (this build)' : ' (stock)'),
        i === rec ? '• ●: the gun that fired in the record' : null, p.top ? '• ▲: the top pair' : null, '',
        i === here ? null : '• Click: the emulation starts over with this gun']);
      tile.onclick = function (e) { e.stopPropagation(); ttxChoose(i); };
      row.appendChild(tile);
    });
    list.appendChild(row);
  }
  // A gun or a turret picked (24.09): the pair is the EMULATOR's input - the run starts over for the new gun and its
  // shells come with it (emuChanged). The gun that fired picked back gives the choice back to the record: the next hit
  // of this type is emulated with its own recorded gun again.
  function ttxChoose(i) {
    if (!ttxData || !ttxType) return;
    if (i === ttxRecIndex()) delete aimStore.pairs[ttxType];
    else aimStore.pairs[ttxType] = TTX.pairKey(ttxData, i);
    persistSettings();
    $('ttx-pairs').open = false;
    emuChanged();
    if (TTX_TARGET.type === ttxType) ttxPaintTarget();   // the same vehicle as the target: the same pick (BACKLOG 162)
  }
  // THE TURRET ROW OF CONFIG (panel v2, user 23.09): the turret is picked where the shooter is set up, not in the quick
  // list of guns. It is the same stored pair (aimStore.pairs, per type), so the tiles of this row are the turrets of the
  // characteristics file: the one on the panel pressed (the emulator's, 24.09), ● the recorded one and ▲ the top one, as
  // the gun list marks its guns. There only for a vehicle with more than one turret and its file read. A turret keeps the gun on the panel
  // where it carries it, else takes the gun that fired where it is on that turret, else its top pair, else its best
  // gun (the highest tier, the last of equals, as the client's best_component picks).
  // `index` and `rec` are ttxPaint's; Config built just now (buildAimConfig) calls without them.
  function ttxPaintTurrets(index, rec) {
    var c = aimConfigControls, box = c && c.turrets;
    if (!box) return;
    if (index === undefined && TTX && ttxData && !$('ttx-panel').hidden) { index = ttxEmuIndex(); rec = ttxRecIndex(); }
    // The shooter's turrets: not in the popover while it shows the target's Config (BACKLOG 162; the target follows the
    // pick stored for its type, ttxTargetPick).
    var show = !!(TTX && ttxData && index >= 0 && ttxType && ttxType === shooterType && aimHost !== AIM_TARGET && !$('ttx-panel').hidden && ttxTurretMemo().count > 1);
    if (box.hidden !== !show) { box.hidden = !show; c.turretLabel.hidden = !show; }
    if (!show) { box.ttxKey = ''; return; }
    var key = [ttxData.id, index, rec].join('|');
    if (box.ttxKey === key) return;
    box.ttxKey = key;
    ttxTurretTiles(box, index, rec);
  }
  // The turret tiles - Config's Turret row, and the quick list's while Config is away: one widget either way.
  function ttxTurretTiles(box, here, rec) {
    var cur = ttxData.configs[here].turret, recTurret = rec >= 0 ? ttxData.configs[rec].turret : -1;
    box.replaceChildren();
    (ttxData.turrets || []).forEach(function (info, t) {
      var guns = ttxTurretPairs(t);
      if (!guns.length) return;
      var tile = node('button', undefined, 'aim-pick ttx-pick');
      tile.type = 'button';
      tile.setAttribute('aria-pressed', String(t === cur));
      tile.setAttribute('aria-label', info.userString || info.name || 'Turret');
      tile.setAttribute('data-tier', 'plain');
      tile.appendChild(ttxGlyph('turret'));
      tile.appendChild(node('span', tierRomans[info.level] || '', 'vt-tier'));
      if (t === recTurret) tile.appendChild(node('span', '●', 'ttx-mark ttx-emu'));
      if (guns.some(function (i) { return ttxData.configs[i].top; })) tile.appendChild(node('span', '▲', 'ttx-mark ttx-top'));
      tile.title = tipJoin(['Turret: ' + (info.userString || info.name || ''),
        t === cur ? 'The shooter’s turret now.' : 'Makes it the shooter’s turret: the panel, the ⌖ circle and the reload follow it.',
        '• Tier: ' + (tierRomans[info.level] || '?'),
        '• Guns: ' + guns.map(function (i) { return ttxData.configs[i].gunUserString || ttxData.configs[i].gun; }).join(', '),
        t === recTurret ? '• ●: the turret of the gun that fired in the record' : null, '',
        t === cur ? null : '• Click: the emulation starts over with this turret - the same gun where it carries it']);
      tile.onclick = function (e) { e.stopPropagation(); ttxChooseTurret(t); };
      box.appendChild(tile);
    });
  }
  function ttxChooseTurret(t) {
    if (!ttxData || !ttxType) return;
    var here = ttxEmuIndex(), rec = ttxRecIndex(), guns = ttxTurretPairs(t);
    if (!guns.length || ttxData.configs[here].turret === t) return;
    var gun = ttxData.configs[here].gun, pick = -1;
    guns.forEach(function (i) { if (ttxData.configs[i].gun === gun) pick = i; });
    if (pick < 0 && guns.indexOf(rec) >= 0) pick = rec;
    if (pick < 0) guns.forEach(function (i) { if (ttxData.configs[i].top) pick = i; });
    if (pick < 0) guns.forEach(function (i) { if (pick < 0 || (Number(ttxData.configs[i].gunLevel) || 0) >= (Number(ttxData.configs[pick].gunLevel) || 0)) pick = i; });
    ttxChoose(pick);
  }
  // The garage's groups (panel v2): a section is a thin rule with the group's glyph - its name in the tooltip - over
  // its figures, in both views: the reload line and one box of rows, both laid on the view's grid of three columns.
  function ttxRule(group) {
    var rule = node('div', undefined, 'ttx-rule'), name = TTX_GROUP_NAMES[group] || group;
    rule.setAttribute('data-group', group);
    rule.setAttribute('role', 'separator');
    rule.setAttribute('aria-label', name);
    rule.appendChild(ttxGlyph(group));
    rule.title = tipJoin([name, 'The garage’s own group of the figures below, in its order.']);
    return rule;
  }
  function ttxSection(box, group) {
    var s = node('div', undefined, 'ttx-sec');
    s.setAttribute('data-group', group);
    s.appendChild(ttxRule(group));
    box.appendChild(s);
    return s;
  }
  // The expanded view (spec 3.4.7, v2): the garage's five groups in its order, the same rows and the same reload line
  // as the compact view. Rebuilt while it is open, on the same events as the compact rows; a closed one is not touched.
  function ttxPaintFull(ctx) {
    var box = T('ttx-full'), cur = ctx.cur;
    if (!box) return;
    box.replaceChildren();
    function rows(sec, keys) {
      var grid = node('div', undefined, 'ttx-rows');
      keys.forEach(function (k) { if (!k) return; var row = ttxRow(k); ttxPaintRow(row, k, ctx); grid.appendChild(row); });
      sec.appendChild(grid);
    }
    var fire = ttxSection(box, 'relativePower'), reload = ttxReloadLine();
    fire.appendChild(reload);
    ttxPaintLine(reload, ctx);
    // The shells of the gun: a table under the three icons of the garage, the page's own shell lit - the garage's
    // first figures of the group (avgDamage, avgPiercingPower).
    var table = node('div', undefined, 'ttx-shells');
    var head = node('div', undefined, 'ttx-shell-row ttx-shell-head');
    head.appendChild(node('span', '', 'ttx-shell-kind'));
    [['avgDamage', 'Average damage, HP'], ['avgPiercingPower', 'Average penetration, mm\nAt up to 50 m.'], ['shellVelocity', 'Shell velocity, m/s\nThe garage’s figure.']].forEach(function (h) {
      var g = ttxGlyph(h[0]); g.title = h[1]; head.appendChild(g);
    });
    table.appendChild(head);
    cur.shells.forEach(function (s) {
      var line = node('div', undefined, 'ttx-shell-row');
      if (s.selected) line.setAttribute('data-selected', 'true');
      var kindBox = node('span', undefined, 'ttx-shell-kind'), img = node('img');
      img.alt = ''; img.setAttribute('aria-hidden', 'true'); img.draggable = false;
      img.onerror = function () { this.remove(); kindBox.appendChild(node('span', shellNames[s.kind] || s.kind, 'aim-icon-text')); };
      img.src = 'web/icons/' + shellIconName(s.shell) + '.png';
      kindBox.appendChild(img);
      line.appendChild(kindBox);
      line.appendChild(node('b', BullbaTtx.nice(s.avgDamage), 'ttx-val'));
      line.appendChild(node('b', BullbaTtx.nice(s.avgPiercingPower), 'ttx-val'));
      // The garage prints a shell's speed whole, truncated (formatters FORMAT_SETTINGS 'shotSpeed': _integralFormat).
      line.appendChild(node('b', BullbaTtx.integral(s.shellVelocity), 'ttx-val'));
      var pen = [s.piercingPower ? s.piercingPower.join('-') + ' mm' : '', s.pen500 !== null ? BullbaTtx.nice(s.pen500) + ' mm at 500 m' : ''].filter(Boolean);
      line.title = tipJoin([s.shell.name || s.kind, '• Type: ' + (shellNames[s.kind] || s.kind),
        s.damage ? '• Damage: ' + s.damage.join('-') + ' HP' : null, pen.length ? '• Penetration: ' + pen.join('; ') : null,
        s.dpm ? '• DPM with this shell: ' + s.dpm : null, s.selected ? '• The shell the page is using' : null]);
      table.appendChild(line);
    });
    fire.appendChild(table);
    // RELATIVE_POWER_PARAMS' order after the loading and the shells: the rate of fire, the turret, the gun's angles,
    // aiming, dispersion, the DPM; then its extra KPIs, the stabilisation factors. The heat of an Ares and the
    // ammunition are the page's own and close the group.
    // The gun's sector where the garage prints it (params 698-710, params_helper 47): on a real turret its
    // turretYawLimits, after the turret's traverse; with no turret, or aiming with the hull, its gunYawLimits after
    // the pitch limits. The file says which since 23.09 (vehicle.hasTurret); an older one: hull aiming has none, and
    // otherwise the majority - 232 of the client's 266 vehicles with a sector have no real turret.
    var yaw = cur.gunYawLimits ? 'gunYawLimits' : '', onTurret = !!yaw && !cur.gunYawSector && !!ttxData.vehicle && ttxData.vehicle.hasTurret === true;
    rows(fire, ['shotsPerMinute', 'turretRotationSpeed', onTurret ? yaw : '', 'pitchLimits', onTurret ? '' : yaw, 'aimingTime', 'shotDispersionAngle',
      'avgDamagePerMinute', 'stabMovement', 'stabRotation', 'stabTurret', 'stabAfterShot', cur.kind === 'overheat' ? 'overheat' : '', 'maxAmmo']);
    // RELATIVE_ARMOR_PARAMS: the hit points, the hull's and the turret's armour - no turret line where the turret is the
    // hull's fake one (the garage's __hasTurret, vehicle.hasTurret) - and the suspension's repair time.
    var armour = ttxSection(box, 'relativeArmor');
    rows(armour, ['maxHealth', 'hullArmor', ttxData.vehicle && ttxData.vehicle.hasTurret === false ? '' : 'turretArmor', 'chassisRepairTime']);
    ttxPaintDevices(armour, cur);
    // RELATIVE_MOBILITY_PARAMS: weight, power, specific power, speed, the hull (or the wheels' lock), the mode's switch;
    // the terrain is an extra KPI of the group (medium / soft ground factors).
    rows(ttxSection(box, 'relativeMobility'), ['vehicleWeight', 'enginePower', 'enginePowerPerTon', 'speedLimits', ttxRowKey('hull', cur),
      cur.switchTime ? 'switchTime' : '', cur.autoSiege ? 'autoSiege' : '', 'terrainResistance']);
    rows(ttxSection(box, 'relativeCamouflage'), ['invisibilityStillFactor', 'invisibilityMovingFactor', 'invisibilityAfterShot']);
    rows(ttxSection(box, 'relativeVisibility'), ['circularVisionRadius']);
    scheduleLayout(LAYOUT_TTX);   // its height is the layout pass's (layoutTtxShare)
  }
  // THE MODULES (12.10, user: the modules' durability goes into the file with the other characteristics). One line of
  // cells under Survivability in the expanded view, in the order of the game's damage panel: the client's own icon of
  // the module and its two figures - whole / after the crew's own repair in the field (web/ttx.js devices; the file's
  // format 5). The engine's fire chance is a cell of its own beside the engine. The figures are the client's XML: no
  // device, skill or field modification is counted in them, in either view. A file without them: no block at all.
  var TTX_DEVICE_NAMES = {ammoBay: 'Ammo rack', engine: 'Engine', fuelTank: 'Fuel tanks', radio: 'Radio', gun: 'Gun',
    turretRotator: 'Turret ring', surveyingDevice: 'Vision devices', track: 'Track', wheel: 'Wheels'};
  var TTX_DEVICE_OF = {ammoBay: 'of this pair’s hull', gun: 'of the gun on the panel', turretRotator: 'of this pair’s turret',
    surveyingDevice: 'of this pair’s turret', engine: 'of the top engine', fuelTank: 'of the top fuel tank', radio: 'of the top radio',
    track: 'of the top suspension', wheel: 'of the top suspension'};
  function ttxDeviceCell(key, src, text, title) {
    var cell = node('span', undefined, 'ttx-device'), img = node('img', undefined, 'crit-icon');
    cell.setAttribute('data-device', key);
    img.alt = ''; img.setAttribute('aria-hidden', 'true'); img.draggable = false; img.src = src;
    cell.appendChild(img); cell.appendChild(node('b', text, 'ttx-val'));
    cell.title = title;
    return cell;
  }
  function ttxPaintDevices(sec, v) {
    var list = v && v.devices;
    if (!list || !list.length) return;
    var box = node('div', undefined, 'ttx-devices');
    box.setAttribute('data-block', 'modules');
    box.setAttribute('role', 'group');
    box.setAttribute('aria-label', 'Modules');
    box.title = tipJoin(['Modules', 'The durability of each module, HP.',
      '• First figure: a whole module', '• Second: after the crew’s own repair in the field',
      '• Flame: the engine’s chance to catch fire', '',
      '• The client’s own figures; equipment, skills and field modifications are not counted']);
    list.forEach(function (d) {
      var name = TTX_DEVICE_NAMES[d.key] || d.key;
      if (d.key === 'track' && d.pairs > 1) name = d.pair === 0 ? 'Track, the main pair' : 'Track, pair ' + (d.pair + 1);
      box.appendChild(ttxDeviceCell(d.key, 'web/icons/crits/' + d.key + 'CriticalSmall.png', BullbaTtx.deviceText(d), tipJoin([name,
        'The module’s durability ' + (TTX_DEVICE_OF[d.key] || '') + ', HP.',
        '• Whole: ' + BullbaTtx.integral(d.health[0]), '• After the crew’s own repair: ' + BullbaTtx.integral(d.health[1]),
        d.key === 'track' ? '• At the driving wheels; between them a track takes ' + trackBulk(ttxType) + ' times as much' : null])));
      if (d.fire !== undefined && d.fire !== null) box.appendChild(ttxDeviceCell('fire', 'web/icons/crits/damageLog_fire_16x16.png',
        BullbaTtx.nice(d.fire * 100) + ' %', tipJoin(['Engine fire',
          'The engine’s chance to catch fire when a shell damages it.', '• The top engine: ' + BullbaTtx.nice(d.fire * 100) + ' %',
          '• Not counted: what lowers it - equipment, consumables, skills'])));
    });
    sec.appendChild(box);
  }
  // The panel's controls, wired once (index.html holds the markup). The compact
  // view (TTX_COMPACT): the hit points in the head, then Firepower, Mobility and Concealment - every figure a row of the
  // one widget, on the view's one grid.
  var ttxLine = null;
  // The target's panel is made from the shooter's markup (same function - same widget): every id gets -target and the
  // help dot names the copies. Left out of the dot: the figures' box, whose words are the shooter's build (Config is the
  // shooter's; a target's equipment and crew are not recorded). Its words say it is the target's.
  function ttxCloneTarget() {
    var src = $('ttx-panel');
    if (!src || $('ttx-panel-target')) return;
    var c = src.cloneNode(true);
    [c].concat([].slice.call(c.querySelectorAll('[id]'))).forEach(function (e) { e.id = e.id + '-target'; });
    // The target's Config (BACKLOG 162, the user 21.12): its own button and switch on the copy's line; the popover's content
    // is the shooter's one widget, moved in when this button opens it (aimHostTo) - the copy's popover starts empty.
    var body = c.querySelector('#aim-config-body-target');
    if (body) body.replaceChildren();
    [].slice.call(c.querySelectorAll('[data-help-for]')).forEach(function (d) {
      d.setAttribute('data-help-for', d.getAttribute('data-help-for').split(' ').map(function (id) { return id + '-target'; }).join(' '));
    });
    c.classList.add('ttx-target');
    c.setAttribute('role', 'group');
    c.setAttribute('aria-label', 'Target’s characteristics');
    var fold = c.querySelector('.ttx-fold>summary');
    if (fold) { fold.title = 'Target’s characteristics\nThe Collision model vehicle’s, as the garage counts them for the bare vehicle, folded into this button while the scene is small.'; fold.setAttribute('aria-label', 'Target’s characteristics'); }
    var mode = c.querySelector('#ttx-mode-target');
    if (mode) mode.title = 'Mode\nThe target’s second mode: which mode’s figures this panel shows.';
    var more = c.querySelector('#ttx-more-button-target');
    if (more) more.title = 'All characteristics\nThe target’s, in the garage’s own groups: firepower with its gun’s shells, survivability, mobility, concealment and spotting.';
    // The top-right corner beside the top line holds the panel of the row on top (BACKLOG 171 / 175, the user 13.12, as on the
    // preview): the shooter's row is on top since 175, so the shooter's panel stands there - a child of the workspace, not
    // pushed down by the line - and the target's panel at the scene's bottom-right, by the collision model's row.
    src.parentNode.insertBefore(c, src.nextSibling);
    var ws = document.querySelector('.workspace');
    if (ws) ws.appendChild(src);
  }
  function buildTtxPanel() {
    ttxCloneTarget();
    ttxWith(TTX_SHOOTER, ttxBuildSide);
    ttxWith(TTX_TARGET, ttxBuildSide);
  }
  function ttxBuildSide() {
    var side = ttxSide, compact = T('ttx-compact');
    if (!compact) return;
    compact.replaceChildren();
    ttxRows = {};
    function rows(sec, keys) {
      var box = node('div', undefined, 'ttx-rows');
      keys.forEach(function (slot) {
        if (!slot) { box.appendChild(node('span', undefined, 'ttx-gap')); return; }
        ttxRows[slot] = ttxRow(slot); box.appendChild(ttxRows[slot]);
      });
      sec.appendChild(box);
    }
    TTX_COMPACT.forEach(function (s) {
      var sec = ttxSection(compact, s.group);
      // The view range is the garage's Spotting, the concealments its Concealment: one row here, under one rule.
      if (s.group === 'relativeCamouflage') sec.children[0].title = tipJoin(['Concealment and spotting', 'The garage’s two groups in one row: the view range, then the concealment standing and moving.']);
      if (s.lead) rows(sec, s.lead);
      if (s.line) { ttxLine = ttxReloadLine(); ttxLine.ttxShaped = true; sec.appendChild(ttxLine); }
      s.lines.forEach(function (keys) { rows(sec, keys); });
    });
    var hp = T('ttx-hp');
    if (hp) { ttxRows.maxHealth = ttxRow('maxHealth'); hp.replaceChildren(ttxRows.maxHealth); }
    T('ttx-mode').onclick = side === TTX_TARGET ? ttxTargetModeToggle : ttxModeToggle;
    // The list and the expanded view are built by the click that opens them, which runs before <details> opens.
    T('ttx-pair').onclick = function (e) {
      ttxWith(side, function () {
        // ▾ (data-many, ttxPaintPair): more guns on this turret, or the turrets while Config is away.
        if (!ttxData || T('ttx-pairs').getAttribute('data-many') !== 'true') { if (e && e.preventDefault) e.preventDefault(); return; }
        if (!T('ttx-pairs').open) ttxPaintPairs();
      });
    };
    T('ttx-more-button').onclick = function () { ttxWith(side, function () { ttxSetExtended(!ttxExtended()); }); persistSettings(); };
    // The extended view scrolls under the wheel; the target's panel stands in the scene, whose wheel would zoom instead.
    T('ttx-full').addEventListener('wheel', function (e) { e.stopPropagation(); }, {passive: true});
  }
  // THE EXTENDED VIEW IS A STATE OF THE PANEL (D-139, BACKLOG 162; the user 10.12 / 17.12): the switch ▴ grows the same panel
  // into the garage's groups in place of the compact figures and back - no popover over the other vehicle's panel. The head
  // (the HP and the gun chip) stays, and so does the panel's background (the user 17.12: dense enough as it is). Each panel
  // keeps its own state, remembered between sessions (the user 17.12) in the page's settings box beside the values (field
  // `ttx`, written by the store's extra, read once after the settings' restore). How high each may grow is the layout
  // pass's (layoutTtxShare).
  function ttxExtended() { var b = T('ttx-more-button'); return !!b && b.getAttribute('aria-pressed') === 'true'; }
  function ttxExtendedStored() { return {shooter: ttxWith(TTX_SHOOTER, ttxExtended), target: ttxWith(TTX_TARGET, ttxExtended)}; }
  function ttxExtendedRestore() {
    var s = settingStore.field('ttx');
    if (!s || typeof s !== 'object') return;
    if (s.shooter === true) ttxWith(TTX_SHOOTER, function () { ttxSetExtended(true); });
    if (s.target === true) ttxWith(TTX_TARGET, function () { ttxSetExtended(true); });
  }
  function ttxSetExtended(on) {
    var b = T('ttx-more-button'), panel = T('ttx-panel'), full = T('ttx-full'), compact = T('ttx-compact');
    if (!b || !panel || !full || !compact) return;
    b.setAttribute('aria-pressed', String(on));
    if (on && ttxData) ttxPaintFull(ttxContext(ttxPairIndex()));
    if (!on) full.replaceChildren();
    full.hidden = !on; compact.hidden = on;
    scheduleLayout(LAYOUT_TTX);
  }
  // Another shell on the page may change the DPM and the lit row of the shell table: painted only when the shell
  // itself changed, not on every distance step that runs updateShell.
  function ttxShellChanged() {
    var choice = $('shell-choice').value, c = choice && choice.indexOf('saved:') === 0 ? candidates[Number(choice.slice(6))] : null;
    var key = c ? [c.kind, c.name, c.caliber].join('|') : '';
    if (key === ttxShell) return;
    ttxShell = key;
    if (ttxData) ttxPaint();
  }
  // Folded into one button when the scene is small (spec 3.4.2): the same <details> + .toolbar-popover as the
  // modifier groups, the controls moved into it and back, every listener kept.
  function ttxFold(on) {
    var fold = T('ttx-fold'), inner = T('ttx-inner'), panel = T('ttx-panel');
    if (!fold || !inner || on === ttxFolded) return;
    ttxFolded = on;
    fold.hidden = !on;
    if (on) T('ttx-fold-pop').appendChild(inner);
    else { fold.open = false; panel.appendChild(inner); }
    ttxModePlace();   // the mode button stays beside ▤, not in the popover
  }
  // The fun layer's ONE switch (user, 22.09: the two Settings rows of 0.7.25 are gone). #fun-mode is an
  // ordinary, hidden control of the Settings menu, so the settings machinery stores it, restores it and
  // runs this handler with every other setting - there is no second copy of that logic here. The button
  // the user sees is on the scene beside the model tile: it flips that control, runs the same handler and
  // saves, which is exactly what a change of the control does.
  $('fun-mode').onchange=funSettings;
  $('fun-mode-toggle').onclick=function(){var box=$('fun-mode');box.checked=!box.checked;funSettings();persistSettings();};
  $('target-hp-reset').onclick=funReset;
  // THE MODE BUTTON on the characteristics panel (27.09; its click is ttxModeToggle -> xiPress, set with the panel). The
  // Strv 107-12's touch and hold (23.09): the left button's own down and up, timed (xiDown/xiUp); leaving the button or
  // losing the pointer drops a hold that has not gone off.
  $('ttx-mode').onpointerdown=xiDown;
  $('ttx-mode').onpointerup=xiUp;
  $('ttx-mode').onpointerleave=xiHoldCancel;
  $('ttx-mode').onpointercancel=xiHoldCancel;
  // ✸'s sub-switch, real reload: the same pattern - a hidden control of the menu keeps it, the button on the scene flips it.
  $('real-reload').onchange=realReloadSettings;
  $('real-reload-toggle').onclick=function(){var box=$('real-reload');box.checked=!box.checked;realReloadSettings();persistSettings();};
  // The emulation's sound (08.10): the same pattern - four hidden controls of the menu keep the switch and its three choices,
  // the buttons in the strip set them, run the one handler and save. The cluster wears its own "?" (web/tooltips.js).
  // The developer's checkbox that lets any of it be there (10.10) is a visible control of the menu with the same handler.
  $('aim-sound-dev').onchange=aimSoundSettings;
  $('dev-lab-help').appendChild(helpDotFor(['aim-sound-dev']));
  $('aim-sound-on').onchange=aimSoundSettings;$('aim-sound-signals-value').onchange=aimSoundSettings;$('aim-sound-count-value').onchange=aimSoundSettings;$('aim-sound-ticks-value').onchange=aimSoundSettings;
  $('aim-sound-toggle').onclick=function(){var box=$('aim-sound-on');box.checked=!box.checked;aimSoundSettings();persistSettings();};
  [2,3,4].forEach(function(v){$('aim-sound-signals-'+v).onclick=function(){$('aim-sound-signals-value').value=String(v);aimSoundSettings();persistSettings();};});
  [3,4,5].forEach(function(v){$('aim-sound-count-'+v).onclick=function(){$('aim-sound-count-value').value=String(v);aimSoundSettings();persistSettings();};});
  ['one','shot'].forEach(function(v){$('aim-sound-ticks-'+v).onclick=function(){$('aim-sound-ticks-value').value=v;aimSoundSettings();persistSettings();};});
  $('aim-sound').appendChild(helpDotFor(['aim-sound-toggle','aim-sound-signals','aim-sound-count','aim-sound-ticks']));
  // The scene a hit is shown from (11.11): the same pattern - a hidden control of the menu keeps the choice, the scene chips
  // of the Hit line tile set it (paintSceneChips -> pickScene) and run its one handler (sceneSourceChanged).
  $('scene-source-value').onchange=sceneSourceChanged;
  // A hidden page plays nothing: what is scheduled is cancelled, and scheduled again from the gun's state when the page is back.
  document.addEventListener('visibilitychange',function(){aimSoundTell();});
  // How deep the soft light shades (user, 22.09): the slider only scales the composite's brightness range.
  // It sits in the checkbox's own row, like the ricochet tint and dots, so the Settings grid keeps its pairs.
  $('light-strength').oninput=function(){
    $('light-strength-value').textContent=this.value+' %';
    if(viewer)viewer.setLightStrength(Number(this.value)/100);
  };
  // A switch and its own sliders are ONE row of Settings (user, 22.09: the same function is the same widget
  // and the same code). A slider means nothing with its switch off, so it is disabled and its row greyed
  // out with it - one function for every such row, not a copy per checkbox. A checkbox with more sliders
  // than one row holds keeps them in a second .hatch-row under the first, and both rows are named here.
  function rowState(box,ids){
    var on=!!($(box)||{}).checked;
    ids.forEach(function(id){var input=$(id);if(!input)return;input.disabled=!on;
      var row=input.parentNode;if(row&&row.classList)row.classList.toggle('off',!on);});
  }
  function lightStrengthState(){rowState('soft-lighting',['light-strength']);}
  function outlineState(){rowState('wireframe',['outline-brightness','outline-opacity']);}
  var CONTEXT_LOST='The browser lost its WebGL context. Reload the page.';
  window.addEventListener('armor-context-lost',function(){if(host.mark)host.mark('WebGL','context-lost');message(CONTEXT_LOST);});
  // The context came back and the viewer has redrawn: take the reload notice away again, leave any other message.
  window.addEventListener('armor-context-restored',function(){if(host.mark)host.mark('WebGL','context-restored');if($('scene-message').textContent===CONTEXT_LOST)message('');});
  function outline(){if(viewer)viewer.setOutline(Number($('outline-brightness').value)/100,Number($('outline-opacity').value)/100);
    $('outline-brightness-value').textContent=$('outline-brightness').value+' %';$('outline-opacity-value').textContent=$('outline-opacity').value+' %';}
  $('outline-brightness').oninput=outline;$('outline-opacity').oninput=outline;
  // ------------------------------ Settings --------------------------------
  // Every control of the Settings menu is remembered in one localStorage object (web/settings-store.js, the one owner of
  // the pages' remembered settings: storage guarded, the control's own handler run, defaults from the HTML); the
  // per-control keys of 0.7.x are folded into it once and removed. What is this page's own is below: its key, its
  // migrations (settingsRead), the aim presets riding in the same box, the switches that are saved but not restored.
  var SETTINGS_KEY='bullba-settings';
  var SETTINGS_LEGACY=[['bullba-bounce-mode','bounce-mode',String],['bullba-tint','ricochet-tint',String],
    ['bullba-tint-on','ricochet-tint-on',legacyFlag],['bullba-dots-spacing','ricochet-dots',String],
    ['bullba-dots','ricochet-dots-on',legacyFlag],['bullba-edges','part-edges',String],['bullba-outline','zone-outline',String]];
  function legacyFlag(v){return v==='on'||v==='1'||v==='true';}
  var settingsBox=$('hits-settings');
  // A control the MOD owns (data-mod-setting: Replays kept, BACKLOG 107) is shown from its file, not remembered here.
  // Display stands in the top line's slot (or under its Quick settings): a control of this box all the same
  var settingControls=settingsBox?[].slice.call(settingsBox.querySelectorAll('input[id],select[id]')).concat($('armor-mode')&&!settingsBox.contains($('armor-mode'))?[$('armor-mode')]:[]):[];
  settingControls=settingControls.filter(function(el){return !el.hasAttribute('data-mod-setting')&&!el.hasAttribute('data-shared-setting');});
  // A parsed box -> its values, after this page's migrations (settings-store.js reads and parses it).
  function settingsRead(box){
    if(box){
      // The shooter presets ride in the same object under their own key, so one read and one write serve
      // the whole page. A stored object that fails the checks in adoptAimStore is simply not adopted.
      if(box&&box.aim)adoptAimStore(box.aim);
      if(box&&box.values&&typeof box.values==='object'){
        // Impact look now has its own versioned shared preference; settings-store.js
        // imports its legacy opacity once before these per-page controls restore.
        // v3 (user, 22.09): the lighting depth default moves from 100 to 250 %; a stored 100 from the old default follows.
        if(!(box.v>=3)&&String(box.values['light-strength'])==='100')delete box.values['light-strength'];
        // v4 (user, 22.09, same evening): 250 % was too deep after all - the default is 200, and a store
        // holding the 250 it was given by the previous default takes the new one. A depth the user set
        // himself to anything else is his own and is kept.
        if(!(box.v>=4)&&String(box.values['light-strength'])==='250')delete box.values['light-strength'];
        // v5 (user, 08.10): the emulation's sound counts the three last shots by default, not four. A store written by
        // the first previews of that evening holds the 4 it was given by the old default and takes the new one; a
        // number of signals chosen from then on is the user's own and is kept.
        if(!(box.v>=5)&&String(box.values['aim-sound-signals-value'])==='4')delete box.values['aim-sound-signals-value'];
        // v6 (user, 09.10): the time ticks sound in the tone of the shot by default, not in one tone. A store written
        // by the previews before that holds the choice of a selector that meant something else and takes the new
        // default once; a choice made from then on is the user's own and is kept.
        if(!(box.v>=6))delete box.values['aim-sound-ticks-value'];
        // v7 (user, 11.11 evening): a hit is shown from its scene rebuilt from the replay by default, not from the snapshot.
        // A store written before that holds the snapshot the old default gave it (every save writes every control) and
        // takes the new default once; a rebuilt scene chosen then is kept, and a choice made from now on is the player's own.
        if(!(box.v>=7)&&String(box.values['scene-source-value'])==='snapshot')delete box.values['scene-source-value'];
        // The fun layer's two rows of 0.7.25 (Target HP, Hit marks) became ONE switch on the scene
        // (user, 22.09). The controls are gone, so their stored values belong to nothing: they are
        // dropped here rather than left to ride along in the box for ever. No version gate - the keys
        // cannot come back, and a store written by any build may still hold them.
        delete box.values['target-hp-on'];delete box.values['hit-marks-on'];
        // The characteristics panel's switch "stock / this build" (BACKLOG 102, user 14.11) is gone: the figures are always
        // the Config build, the stock is Config's Stock preset. Its stored state belongs to nothing.
        delete box.values['ttx-build'];
        // Settings -> Mode switch time (26.09) is gone (user, 27.09): the switch time follows ⌖ and ◔ now (xiTimed).
        delete box.values['mode-switch-time'];
        // The sound's Magazine sweep and its strike length (previews of 09-10.10) are gone (user, 10.10): the same.
        delete box.values['aim-sound-sweep-on'];delete box.values['aim-sound-strike-value'];
        return box.values;}}
    return null;
  }
  // The keys of 0.7.x, read once and dropped.
  function settingsLegacy(){
    var values=null;
    SETTINGS_LEGACY.forEach(function(row){
      var raw=null;try{raw=window.localStorage.getItem(row[0]);}catch(e){}
      if(raw===null||raw===undefined)return;
      (values=values||{})[row[1]]=row[2](raw);
      try{window.localStorage.removeItem(row[0]);}catch(e){}
    });
    return values;
  }
  // One store for the whole Settings box (settings-store.js: the save is one write a moment after the last change).
  // ✸ is not remembered (user, 23.09): every opening of the page shows the recorded shot as it was, the emulation layer
  // (HP bar, RNG shots, Hitmarks) waits for its switch. Its own sub-switches (real reload) still are. Nor is the
  // emulation's sound (08.10): a browser gives a page sound only from a user's action, so a switch restored as ON would
  // stand lit and silent. Its choices (signals, countdown, time ticks) are remembered, and so is the developer's checkbox
  // that shows the switch at all (#aim-sound-dev, 10.10). The shooter presets a user saved and the build he made by hand
  // are his own data, not settings of this menu: a reset keeps them.
  var settingStore=BullbaSettings.bind({key:SETTINGS_KEY,version:7,controls:settingControls,read:settingsRead,legacy:settingsLegacy,
    extra:function(){return {aim:aimStored(),ttx:ttxExtendedStored()};},keep:function(el){return el.id!=='fun-mode'&&el.id!=='aim-sound-on';},
    keepOnReset:function(){var x=ttxExtendedStored();return !!(x.shooter||x.target||aimUserNames().length||Object.keys(aimStore.custom).length||Object.keys(aimStore.pairs).length);}});
  function persistNow(){settingStore.saveNow();}
  function persistSettings(){settingStore.save();}
  // THE GAME WINDOW (BACKLOG 94, user 12.11; BACKLOG 171, 13.12: ONE window control in both pages, the top line's): − and +
  // step the window's size from the whole screen (step 1 of 7) through the usual size (2), the hangar's vehicle carousel
  // left free - one row (3), two rows (4) - to three smaller ones; the step is one stored value for both pages
  // (web/topline.js windowStep), told to the mod, which sizes the open window and opens the next one at that size. The
  // stored step is told once at the start (as the Settings' restore did when the step was one of them). Full screen: in the
  // game the mod reopens this page in the client's frameless full-screen view and back (presentation.enter_fullscreen,
  // the replay viewer's since 20.11); what the page shows travels in its fragment - the battle and the selected hit
  // (hitsViewState) -, told to the mod every 2 s while full so the view's own Esc returns to it. Outside the game: the
  // browser's own full screen. Outside the game the steps stand disabled and say why.
  var FULL_VIEW=fragment().view==='full';
  function hitsViewState(){
    var id=current?current.id:($('battles').value||''),parts=['battle='+encodeURIComponent(id)];
    var h=current&&!poseDetached?(current.hits||[]).filter(function(x){return x.id===selected;})[0]:null,r=h?replayShot(h):null;
    if(r){parts.push('at='+r.at,'attacker='+r.attacker,'target='+r.target,'focus='+r.focus);if(r.shotId!=null)parts.push('shotId='+r.shotId);}
    return parts.join('&');
  }
  // 21.12: outside the game the top line's one way (topline.js toggleOutsideFull: the program's window, else the browser's)
  function fullOn(){return FULL_VIEW||BullbaTopLine.outsideFull();}
  function paintWindow(){topLine.setWindow({live:host.canSend(),full:fullOn()});}
  function toggleFull(){
    if(host.game){if(host.canSend())sendCommand('fullscreen',{page:'hits',on:!FULL_VIEW,state:hitsViewState()});return;}
    BullbaTopLine.toggleOutsideFull().then(paintWindow,function(e){if(window.console)console.warn('Full screen refused: '+e.message);});
  }
  function closeFull(){if(host.game&&host.canSend())sendCommand('fullscreen',{page:'hits',on:false,close:true});}
  BullbaTopLine.watchOutsideFull(paintWindow);
  // Esc in the game's full-screen view: back to the window - unless it closes something open first (the help mode, a list)
  window.addEventListener('keydown',function(e){
    if(!FULL_VIEW||e.key!=='Escape'||e.defaultPrevented)return;
    if(!topLine.battle.menu.hidden||document.documentElement.hasAttribute('data-help-mode')||document.querySelector('.toolbar-more[open]'))return;
    e.preventDefault();toggleFull();});
  var toldState='';
  if(FULL_VIEW)setInterval(function(){
    if(!host.canSend())return;var st=hitsViewState();if(st===toldState)return;toldState=st;
    sendCommand('viewState',{page:'hits',state:st});},2000);
  if(host.canSend())sendCommand('windowSize',{step:BullbaTopLine.windowStep()});
  paintWindow();
  // THE TILE'S REPLAYS BUTTON (BACKLOG 171: the selected hit's link to Replays, which stood beside the Collision model
  // tile since 28.11, D-128, moved into the top line's tile): the selected hit's shot in Bullba Replays, else the open
  // battle, else Replays' own list of battles
  function goReplays(){
    var h=current&&!poseDetached?(current.hits||[]).filter(function(x){return x.id===selected;})[0]:null,route=h?replayShot(h):null;
    if(current){openPlayback(current.id,route);return;}
    if(host.game&&host.canSend()){sendCommand('openReplays',{});return;}
    window.location.href='web/playback.html'+(host.game?'#host=game':'');
  }
  function restoreSettings(){settingStore.restore();}
  // True while the wheel is turning a slider or a number box (from its first notch until the turn's one 'change'); the camera
  // callback reads it to put the shell off until the turn stops. The sliders' and boxes' turn: the pages' shared handler
  // (web/slider-wheel.js, `turning`); the camera's boxes turned here: boxTurning.
  var sliderWheel=null,boxTurning=false;
  function controlTurning(){return boxTurning||!!(sliderWheel&&sliderWheel.turning());}
  // THE WHEEL OVER THE CAMERA'S CONTROLS (user, 26.09) - the tuning in one place. SLIDER_WHEEL: the share of the scene
  // wheel's step a notch over the slider is worth (the scene's: x1.22 of the distance a notch). Distance 0.5 - finer than
  // the scene, it complements it; Zoom 1 - the scene's Ctrl + wheel step, the only zoom wheel in the game's browser (it
  // passes no Ctrl/Shift/Alt). CAMERA_BOX: the boxes' notch in the unit they show. Every other slider and box: one notch,
  // one step of its own (web/slider-wheel.js, the handler both pages share; 28.11 the Height slider's 5 steps a notch went).
  var SLIDER_WHEEL={'camera-distance':.5,'camera-zoom':1};
  var CAMERA_BOX={'camera-distance-field':{unit:1,digits:0,value:function(){return viewer.shotRange();},set:function(v){viewer.setShotRange(v);}},
    'camera-zoom-field':{unit:.1,digits:1,value:function(){return viewer.camera.zoom;},set:function(v){viewer.setZoom(v);}}};
  // THE CAMERA'S NUMBER BOXES (26.09): a notch is one unit of the figure they show - Distance 1 m, Zoom 0.1 - to the next
  // value on that grid (a figure between two goes to the next one first), set at once through the viewer's own setter
  // (the one a typed figure goes through). The turn is a turn (controlTurning): the shell is redone once it stops.
  var turnTimer=null;
  function boxStep(box,el,dir){
    if(!viewer||!viewer.loadedData)return;
    var min=Number(el.min),max=Number(el.max),u=box.unit,g=box.value()/u,now=(dir>0?Math.floor(g+1e-6):Math.ceil(g-1e-6))*u+dir*u;
    now=Number(Math.min(max,Math.max(min,now)).toFixed(box.digits));
    boxTurning=true;window.clearTimeout(turnTimer);turnTimer=window.setTimeout(function(){turnTimer=null;boxTurning=false;},250);
    el.value=String(now);box.set(now);
  }
  // The Distance and Zoom sliders turn the camera the scene's way (viewer.wheel: the same eased glide, the shell redone at
  // its end), each with its own gain (SLIDER_WHEEL); the slider only shows where the camera is (onCamera).
  sliderWheel=window.BullbaSliderWheel.install(document,window,{frame:window.BullbaFrame,own:function(el,e,dir){
    var gain=SLIDER_WHEEL[el.id];
    if(gain){if(viewer&&viewer.wheel)viewer.wheel(e,el.id==='camera-zoom',gain);return true;}
    var box=CAMERA_BOX[el.id];
    if(box){boxStep(box,el,dir);return true;}
    return false;
  }});
  $('reset-settings').onclick=function(){settingStore.reset();BullbaSettings.impact.reset();};
  // The Target group is built before the settings are restored: restoring the Display setting already runs
  // updateShell(), which asks the group whether it belongs on screen.
  buildTargetMods();
  buildAimConfig();
  buildTtxPanel();
  aimWireConfig(AIM_TARGET);   // the target's Config, made with its panel (BACKLOG 162)
  restoreSettings();
  ttxExtendedRestore();   // each characteristics panel short or extended, as it was left
  lightStrengthState();outlineState();   // the stored switches decide whether their own sliders are live
  // The stored presets are in place now, so the shooter on screen can be given his own again. The mode
  // itself needs no line here any more: restoreSettings() has already run the checkbox's own handler.
  syncShooterMods(activeHit);
  aimConfigChanged();
  // Heading overflow (18.09 round 2): the battle tile and the shell block share one grid row while the two fit;
  // when they do not, .stacked drops the whole shell block to a full-width second row. natural() reads the width
  // a block WANTS — position:absolute plus width:max-content, so a block that is wrapping right now still
  // reports its one-row width — and nothing is painted in between.
  // 20.09: Settings has moved to the header row, so it is no longer measured here (nor in layoutToolbar, which
  // never carried it): the heading is two blocks and one gap.
  var heading=document.querySelector('.scene-heading'),headingBattle=null;   // the battle tile left for the top line (BACKLOG 171)
  function natural(el){
    if(!el)return 0;
    var s=el.style,pos=s.position,w=s.width,vis=s.visibility,wrap=s.flexWrap;
    s.position='absolute';s.visibility='hidden';s.width='max-content';s.flexWrap='nowrap';
    var out=el.offsetWidth;
    s.position=pos;s.width=w;s.visibility=vis;s.flexWrap=wrap;
    return out;
  }
  // The heading held the battle tile and the shell fields; since BACKLOG 171 / 175 they stand in the top line and the shooter's
  // row, and the heading is the top line's room above the scene (style.css): nothing of it is measured any more.
  function layoutHeading(){}
  // Toolbar overflow (18.09): the row never wraps. Each group carries data-tb — its keep priority, 1 kept
  // longest — and layoutToolbar() hands the highest numbers to the “More” popover until the rest fit on one
  // line, taking them back when the window widens. insertBefore moves the nodes themselves, so every id and
  // every listener inside a group survives the move.
  var toolbar=document.querySelector('.scene-toolbar'),moreBox=document.querySelector('.scene-toolbar > .toolbar-more');
  var popover=moreBox?moreBox.querySelector('.toolbar-popover'):null,tbWidth={};
  var tbGroups=toolbar?[].slice.call(toolbar.querySelectorAll('[data-tb]')):[];
  var tbRank=function(g){return Number(g.getAttribute('data-tb'));};tbGroups.sort(function(a,b){return tbRank(a)-tbRank(b);});
  function tbRow(g){var rank=tbRank(g),before=null;
    tbGroups.forEach(function(o){if(!before&&o.parentNode===toolbar&&tbRank(o)>rank)before=o;});
    toolbar.insertBefore(g,before||moreBox);}
  function layoutToolbar(){
    if(!toolbar||!moreBox||!popover||!toolbar.clientWidth)return;
    tbGroups.forEach(function(g){if(g.parentNode!==toolbar)tbRow(g);});
    moreBox.hidden=true;moreBox.open=false;
    var style=window.getComputedStyle(toolbar),gap=parseFloat(style.columnGap)||0;
    var room=toolbar.clientWidth-(parseFloat(style.paddingLeft)||0)-(parseFloat(style.paddingRight)||0);
    var live=tbGroups.filter(function(g){return !g.hidden;}),total=0;
    // A group's width is measured in the row and remembered: a group that is in the popover measures 0.
    live.forEach(function(g,i){var key=g.getAttribute('data-tb'),w=g.offsetWidth;if(w)tbWidth[key]=w;total+=(tbWidth[key]||0)+(i?gap:0);});
    if(total<=room)return;
    moreBox.hidden=false;var budget=room-moreBox.offsetWidth-gap;
    for(var i=live.length-1;i>=0&&total>budget;i--){total-=(tbWidth[live[i].getAttribute('data-tb')]||0)+gap;popover.insertBefore(live[i],popover.firstChild);}
  }
  // Target modifiers over the scene: the group shares the top band with the Collision model tile and is given
  // the room to the right of it, up to the edge of the viewport. Neither tile is ever narrowed for it - when
  // its inline block does not fit, the group folds into its own “Modifiers” button instead. Measured in the
  // same frame as the two rows above, never per frame.
  // The shooter's group does the same in the bottom band, beside the Shooter tile, so each group sits with
  // the vehicle it describes.
  // The target's characteristics panel stands at the right end of the SAME top band as a mod slot (11.11; until then
  // the hit line's circle tile did), so the room a group has up there ends where that panel begins. Measured in the
  // layout pass, not per frame.
  function ttxTargetRect(){var e=$('ttx-panel-target');if(!e||e.hidden)return null;var r=e.getBoundingClientRect();return r.width>0?r:null;}
  function circleBand(){
    var r=ttxTargetRect(),box=$('viewport');
    if(!r||!box)return 0;
    return Math.max(0,box.getBoundingClientRect().right-r.left)+12-14;
  }
  function placeMods(group,slot,tile){
    var box=$('viewport');
    if(!group||!slot||slot.hidden||!box||!box.clientWidth)return;
    // The tile is centred with a transform, which offsetLeft does not see: its painted right edge comes from
    // the rectangles, measured against the viewport's own.
    var edge=14,gap=12,left=edge,band=circleBand(),box0=box.getBoundingClientRect(),t0=null;
    slot.style.bottom='';
    if(tile&&tile.getBoundingClientRect().width>0){t0=tile.getBoundingClientRect();left=Math.max(edge,t0.right-box0.left+gap);}
    slot.style.left=left+'px';
    group.fit(box.clientWidth-edge-band-left);
    // Collapsed, a group is exactly as wide as its own summary button, which fit() cannot shrink. When even
    // that does not fit beside the row it goes UNDER the row (23.09: the strip beside ⌖ makes the row wide) at the
    // right end of the band, instead of being pulled back over the row as it was.
    var width=slot.getBoundingClientRect().width;
    if(left+width>box.clientWidth-edge-band){
      slot.style.left=Math.max(edge,box.clientWidth-edge-band-width)+'px';
      if(t0)slot.style.bottom=(box0.bottom-t0.top+8)+'px';   // the bottom band since BACKLOG 175: above the row
    }
  }
  // THE MODEL ROW (23.09): the tile's head (the tile, ⌖, the help dot) and the strip - the emulated gun's load whenever
  // the aim emulation runs, the target's health bar, and under ⌖ ◔ and ↺ (paintStrip). It stands in the TOP BAND of the
  // scene, between the info panels on the left and the target's characteristics panel on the right (11.11), in the first
  // of these forms that fits (user 11.11: at the page widths 754 and 1024 the old rule sent it down under the panels,
  // over the middle of the model; the bar belongs by the Collision model tile):
  //   1. one line - the strip beside the head - centred on the scene; then the strip under the head (data-stack);
  //   2. the same, centred in the band when the scene's middle leaves too little on one side;
  //   3. under the target's panel folded into ▤, at the scene's right edge, where the band is then the whole width
  //      right of the info panels;
  //   4. the tile without its caption (data-compact; its tooltip still names it), then ⌖ and "?" wrapped under the tile
  //      and the strip wrapping in the room left (data-narrow) - each in 1 to 3 again.
  // Nothing fits (a scene narrower than any page width the user has): the narrowest form under the info panels, in
  // their column, off the scene's middle. Returns where it went: 'top', 'under' (3), 'low' (the last). The one-line
  // widths are read with max-width lifted, nothing painted in between. Run by the layout pass alone.
  var TOP_TILES=['shot-panel','armor-probe'];
  var ROW_FORMS=[[0,0,0],[1,0,0],[1,1,0],[1,1,1]];
  function rowForm(row,f){
    [['data-stack',f[0]],['data-compact',f[1]],['data-narrow',f[2]]].forEach(function(a){var on=row.getAttribute(a[0])!==null;if(on!==!!a[1]){if(a[1])row.setAttribute(a[0],'');else row.removeAttribute(a[0]);}});
  }
  function rowWidth(row,narrow){
    if(narrow){var tile=$('model-tile');return Math.max(natural(tile),natural($('fun-mode-toggle'))+36);}
    var s=row.style,m=s.maxWidth,w=s.width;s.maxWidth='none';s.width='max-content';var out=row.offsetWidth;s.maxWidth=m;s.width=w;return out;
  }
  // BACKLOG 175 (the user 13.12, O1 of the preview): the collision model's row stands in the BOTTOM band now, the shooter's on
  // top; the forms are the same, measured against the target's panel at the bottom-right: 'top' (in the band - the word kept
  // for the callers), 'under' (over the target's panel when it is one line high), 'low' (left, above that panel).
  function layoutModelRow(){
    var row=$('model-row'),box=$('viewport');
    if(!row||!box||!box.clientWidth)return 'top';
    var s=row.style;s.left='';s.transform='';s.top='';s.bottom='';s.width='';s.maxWidth='';
    if($('model-tile').hidden){rowForm(row,ROW_FORMS[0]);return 'top';}
    var w=box.clientWidth,b0=box.getBoundingClientRect(),L=14,tp=ttxTargetRect();
    var R=tp?tp.left-b0.left-8:w-14,over=tp&&tp.height<60?b0.bottom-tp.top+8:null,low=tp?b0.bottom-tp.top+8:12;
    // The strip on its own line is all a stack changes: with no strip the stacked form is the same as the line.
    var strip=$('fun-strip'),forms=strip&&!strip.hidden?ROW_FORMS:ROW_FORMS.filter(function(f){return !f[0]||f[1];});
    var place=null;
    for(var i=0;i<forms.length&&!place;i++){
      var f=forms[i];rowForm(row,f);
      var rw=rowWidth(row,f[2]),cx=(w-rw)/2;
      if(!f[2]&&cx>=L&&cx+rw<=R)place={left:null,bottom:null,how:'top'};
      // A narrow form takes the whole band (width R-L), so it starts at the band's left edge (12.11, BACKLOG 92).
      else if(rw<=R-L)place={left:f[2]?L:L+(R-L-rw)/2,bottom:null,how:'top',width:f[2]?R-L:0};
      else if(over!==null&&rw<=w-14-L)place={left:f[2]?L:w-14-rw,bottom:over,how:'under',width:f[2]?w-14-L:0};
    }
    if(!place)place={left:14,bottom:low,how:'low',width:f[2]?Math.max(rw,w-28):0};
    if(place.left!==null){s.left=place.left+'px';s.transform='none';}
    if(place.bottom!==null)s.bottom=place.bottom+'px';
    if(place.width){s.width=place.width+'px';s.maxWidth=place.width+'px';}
    return place.how;
  }
  function layoutMods(){
    // First: where the row stands decides the band's edge. A row that found no place in the top band beside the target's
    // whole panel folds that panel into its ▤ and is placed again (the folding pattern of the modifier groups).
    if(layoutModelRow()==='low'&&ttxTargetRect()&&!TTX_TARGET.folded){ttxWith(TTX_TARGET,function(){ttxFold(true);});layoutModelRow();}
    // Measured against the model tile's whole ROW since 22.09: the health bar and its ↺ stand in it, so
    // the room left for the group starts to the right of them, not of the tile.
    placeMods(targetMods,$('target-mods-slot'),modelOnScreen()?$('model-row')||$('model-tile'):null);
  }
  // One rAF debounce for all three: the heading is measured first, because stacking it changes nothing the
  // toolbar measures but a toolbar fold must not race the heading's own reflow.
  // The pose tile sits in the bottom-left corner and the shooter row is centred on the same bottom line; on a
  // narrow page the row's left end (the speed tile) would ride over it, so the pose tile then steps up above
  // the row instead of overlapping (user, 20.09). Measured, not guessed: the row's width depends on what it shows.
  // ONE rule for both bottom corners (23.09): the pose tile on the left and the characteristics panel on the right
  // (its mirror) each step up above the shooter row when the row would ride over them. Returns whether it rose.
  // BACKLOG 175: the bottom band holds the collision model's row now, so the bottom-left pose tile steps up above that row.
  function layoutCorner(el){
    var row=$('model-row');if(!el||el.hidden)return false;
    el.style.bottom='';
    if(!row||!row.offsetWidth)return false;
    var p=el.getBoundingClientRect(),r=row.getBoundingClientRect();
    if(p.right+10>r.left&&p.left-10<r.right&&p.bottom>r.top&&p.top<r.bottom){el.style.bottom=(r.height+20)+'px';return true;}
    return false;
  }
  // THE SHOOTER ROW STANDS BY ITS TILE (04.10; the user: "when I swap the shooter and the model the ⇅ button jumps"). The
  // row was centred as a whole, so every widget that came or went in it - the shell icons, the speed tile, Config - and
  // every shell more or less moved all the others, the ⇅ button with them. Now the Shooter tile's LEFT edge stands
  // SHOOTER_TILE_AT px left of the scene's middle (a tile of the usual width is centred under the model's), ⇅ right
  // before it: both stay where they are whatever stands in the row, and ⇅ can be pressed again and again without
  // moving the pointer. A scene too narrow for the row keeps it inside the scene instead (12 px from an edge).
  var SHOOTER_TILE_AT=110;
  function layoutShooterRow(){
    var row=document.querySelector('.shooter-row'),tile=$('shooter-tile'),box=row&&row.offsetParent;
    if(!row||!tile||!row.style)return;
    if(!box||tile.hidden||!row.offsetWidth){if(row.style.left){row.style.left='';row.style.transform='';}return;}
    // The tile's place in the row to the fraction of a pixel (the widths before it are fractional; offsetLeft is whole).
    var room=box.clientWidth,width=row.offsetWidth,inRow=tile.getBoundingClientRect().left-row.getBoundingClientRect().left;
    var x=Math.round((room/2-SHOOTER_TILE_AT-inRow)*100)/100;
    x=width>room-24?12:Math.max(12,Math.min(room-12-width,x));
    if(row.style.left!==x+'px'){row.style.left=x+'px';row.style.transform='none';}
    if(row.style.top)row.style.top='';
  }
  // THE SHOOTER'S ROW IN THE TOP BAND (BACKLOG 175): where it would ride over what stands at the top - the hit line and cursor
  // tiles on the left, the shooter's characteristics panel in the corner - it steps down under them (as the model's row did).
  function shooterRowDrop(){
    var row=document.querySelector('.shooter-row'),box=$('viewport');
    if(!row||!box||!row.offsetWidth)return;
    var r=row.getBoundingClientRect(),b0=box.getBoundingClientRect(),top=null;
    TOP_TILES.concat(['ttx-panel']).forEach(function(id){var o=$(id),q=o&&!o.hidden?o.getBoundingClientRect():null;
      if(q&&q.width>0&&q.height>0&&q.right+8>r.left&&q.left-8<r.right&&q.bottom>r.top&&q.top<r.bottom)top=Math.max(top||0,q.bottom-b0.top+8);});
    var want=top!==null?Math.round(top)+'px':'';
    if(row.style.top!==want)row.style.top=want;
  }
  function layoutPose(){layoutCorner($('pose-info'));}
  // The characteristics panel: measured in its full form first; raised over the shooter row on a scene lower than
  // ~420 px or narrower than ~720 px it folds into one button instead (spec 3.4.2), the modifier groups' mechanism.
  // The characteristics panel (the shooter's, top-right since BACKLOG 175): measured in its full form first; where it would
  // cover the shooter's row on a scene lower than ~420 px or narrower than ~720 px it folds into one button (spec 3.4.2);
  // on a larger scene the row steps down under it instead (shooterRowDrop).
  function layoutTtx(){
    var panel=$('ttx-panel'),box=$('viewport'),row=document.querySelector('.shooter-row');if(!panel||panel.hidden)return;
    ttxFold(false);
    if(ttxModeOnly)return;   // the mode button and its "?" alone fold into nothing
    if(!box||!row||!row.offsetWidth||!(box.clientHeight<420||box.clientWidth<720))return;
    var p=panel.getBoundingClientRect(),r=row.getBoundingClientRect();
    if(p.right+10>r.left&&p.left-10<r.right&&p.bottom>r.top&&p.top<r.bottom)ttxFold(true);
  }
  // The target's panel (11.11; bottom-right since BACKLOG 175): whole where it stands clear of the shooter's panel, the
  // shooter row and the pose tile, on a scene of at least 720 x 420 (the shooter's own threshold); else folded into ▤ - the same mechanism.
  // layoutMods may fold it too, when the model row finds no room beside it.
  // TWO EXTENDED PANELS NEVER COVER EACH OTHER (D-139, BACKLOG 162; the user 10.12 / 17.12). The shooter's panel stands at the
  // top-right, the target's at the bottom-right, in one column; an extended view grows its panel toward the other. ttxShare
  // gives each extended view its most height: room - the span from the top panel's top to the bottom panel's bottom (a
  // hidden panel: the scene's edge), gap - the clearance kept between them, top/bottom - {fixed: the panel without its
  // extended view, full: that view's whole height, 0 when not extended}. Both fit: no limit (Infinity). One extended: it
  // takes what the other leaves. Both: a view shorter than half keeps its whole and the other takes the rest, else halves
  // (the preview's E1, stacked). Never below 0. Each view scrolls what it does not show.
  function ttxShare(room,top,bottom,gap){
    var a=top.full||0,b=bottom.full||0,free=Math.max(0,room-gap-top.fixed-bottom.fixed);
    if(a+b<=free)return {top:a?Infinity:0,bottom:b?Infinity:0};
    if(!a)return {top:0,bottom:free};
    if(!b)return {top:free,bottom:0};
    var half=free/2;
    if(a<=half)return {top:Infinity,bottom:free-a};
    if(b<=half)return {top:free-b,bottom:Infinity};
    return {top:Math.floor(half),bottom:free-Math.floor(half)};
  }
  var TTX_SHARE_GAP=10;
  function layoutTtxShare(){
    var box=$('viewport'),ws=document.querySelector('.workspace');if(!box||!box.clientHeight)return;
    function measure(side){return ttxWith(side,function(){
      var panel=T('ttx-panel'),full=T('ttx-full');if(!panel||panel.hidden||!full)return null;
      // Folded into ▤, the view lives in the button's popover, under that popover's own cap.
      if(ttxFolded||ttxModeOnly||!ttxExtended()){if(full.style.maxHeight)full.style.maxHeight='';return {panel:panel,full:null,rect:panel.getBoundingClientRect(),fixed:panel.getBoundingClientRect().height,whole:0};}
      var r=panel.getBoundingClientRect();
      return {panel:panel,full:full,rect:r,fixed:r.height-full.clientHeight,whole:full.scrollHeight};
    });}
    var s=measure(TTX_SHOOTER),t=measure(TTX_TARGET),b0=box.getBoundingClientRect(),w0=ws?ws.getBoundingClientRect():b0;
    if(!s&&!t)return;
    var topEdge=s?s.rect.top:w0.top+10,bottomEdge=t?t.rect.bottom:b0.bottom-12;
    var lim=ttxShare(bottomEdge-topEdge,{fixed:s?s.fixed:0,full:s?s.whole:0},{fixed:t?t.fixed:0,full:t?t.whole:0},s&&t?TTX_SHARE_GAP:0);
    [[s,lim.top],[t,lim.bottom]].forEach(function(o){if(!o[0]||!o[0].full)return;
      var want=o[1]===Infinity?'none':Math.max(0,Math.floor(o[1]))+'px';if(o[0].full.style.maxHeight!==want)o[0].full.style.maxHeight=want;});
  }
  function layoutTtxTarget(){
    ttxWith(TTX_TARGET,function(){
      var panel=T('ttx-panel'),box=$('viewport');if(!panel||panel.hidden||!box||!box.clientWidth)return;
      // A pass while its ▤ is open (the pose tile's words, a mode button coming) measures the whole panel and folds it
      // again; the popover the user opened stays open.
      var open=ttxFolded&&T('ttx-fold').open;
      ttxFold(false);
      layoutTtxShare();   // measured against the shooter's panel as it shares the room with this one unfolded (D-139)
      var fold=box.clientHeight<420||box.clientWidth<720,p=panel.getBoundingClientRect();
      [$('ttx-panel'),document.querySelector('.shooter-row'),$('pose-info')].forEach(function(o){
        if(fold||!o||o.hidden)return;var q=o.getBoundingClientRect();
        if(q.width>0&&q.height>0&&p.bottom+8>q.top&&p.top<q.bottom&&p.right+8>q.left&&p.left<q.right+8)fold=true;});
      if(fold){ttxFold(true);if(open)T('ttx-fold').open=true;}
    });
  }
  // `parts` is a mask of the LAYOUT_ constants; the masks asked for before the frame are added up, and the frame
  // lays out exactly those. Every pass writes styles and reads widths in turn, so each one forces the browser to
  // lay the page out: a pose tile that changed its text must not also take the toolbar out of its popover (and
  // close “More” under a slider being dragged there). No argument - a mode switch, a new shell list, a resize,
  // the start - is the whole pass, as it always was.
  var tbParts; // no initialiser: a pass asked for while the module was still starting keeps its mask
  function scheduleLayout(parts){
    tbParts|=parts>0?parts:LAYOUT_ALL;
    // A task of the page's one frame loop (28.09, frame-sync): after the aim of the frame, before its render. Made on the
    // first call, which may come before the module has run down to here.
    (layoutTask||(layoutTask=window.BullbaFrame.task('layout','layout',layoutFrame))).want();
  }
  var layoutTask; // no initialiser, as tbParts
  function layoutFrame(){var p=tbParts;tbParts=0;
      if(p&LAYOUT_HEADING)layoutHeading();if(p&LAYOUT_TOOLBAR)layoutToolbar();
      // BACKLOG 175: the top band - the shooter's row, the shooter's panel in the corner (folds first on a small scene), then
      // the row steps down under what still covers it; the bottom band - the target's panel, the model's row and the target's
      // group against it; the bottom-left pose tile last, above the model's row.
      if(p&(LAYOUT_POSE|LAYOUT_TTX)){layoutShooterRow();layoutTtx();shooterRowDrop();}
      // D-139: the two panels' extended views share the room once both have their final form; the shooter's row then
      // steps down only under what the shooter's panel really covers.
      if(p&(LAYOUT_MODS|LAYOUT_POSE|LAYOUT_TTX)){layoutTtxTarget();layoutMods();layoutTtxShare();shooterRowDrop();layoutPose();}}
  window.addEventListener('resize',function(){scheduleLayout();}); // not the handler itself: the Event would be read as a mask
  window.addEventListener('resize',placeAsks);
  // Closing on a click outside is written out here: the settings menu has no such handler to reuse. Every
  // popover of the page is a .toolbar-more <details>, the toolbar's own and the modifier groups' alike, and
  // the battle list of the heading tile rides on the same handler rather than bringing a third mechanism.
  // WHERE THE CLICK CAME FROM IS THE EVENT'S OWN PATH, not the tree as it stands now (22.09): a control whose
  // own handler repaints the menu around it - choosing a preset, picking a device - is gone from the document
  // by the time this runs, and `contains(e.target)` then read that click as one from outside and closed the
  // menu under the user. composedPath() is taken when the dispatch starts, so it still names the menu.
  function clickedIn(e,box){var path=e.composedPath?e.composedPath():null;return path&&path.length?path.indexOf(box)>=0:box.contains(e.target);}
  document.addEventListener('click',function(e){document.querySelectorAll('.toolbar-more[open]').forEach(function(d){if(!clickedIn(e,d))d.open=false;});});
  layoutHeading();layoutToolbar();layoutShooterRow();layoutTtx();shooterRowDrop();layoutTtxTarget();layoutMods();layoutPose();
  if(host.interrupted){$('host-note').hidden=false;$('host-note').textContent='The previous session was interrupted during “'+host.interrupted.action+'» ('+(host.interrupted.host==='game'?'in the game':'in the browser')+', '+new Date(host.interrupted.at).toLocaleString('en-GB')+'). Mention this when reporting.';}
  (function(){var pv=pageVersion();if(pv!=='dev')topLine.setVersion(pv);}());
  host.done();
  // The catalogue is read once at start when the fragment names a vehicle, whatever the remembered mode is.
  restoreSidebar();
  openPage();
  askFolder();
  // 18.12.2026 (the owner's case on 1.60: Hits from its desktop icon, his last battle played without the mod - only its
  // replay holds it - and the page asked nothing): outside the game the page asks for the game folder with the panel
  // Replays shows (build-page.js ask), the mod's battles listed meanwhile. Allowed: the list is read again - the battles
  // that exist only as replays join it - and refresh goes to the newest when the rule says so. Dismissed: nothing changes.
  function askFolder(){
    if(host.game||!window.BullbaBuiltBattle||!BullbaBuiltBattle.ask)return;
    folderAsking=true;
    BullbaBuiltBattle.ask().then(function(allowed){
      folderAsking=false;
      if(!allowed)return;
      newestAfter=++folderSeq;indexStamp=null;
      (function again(){if(polling)return void setTimeout(again,200);refresh();})();
    },function(){folderAsking=false;});
  }
  // The first open (BACKLOG 178): the mods list button's 'hangar=1' fragment waits for the battle index - the hangar's
  // vehicle being the newest battle's own opens that battle's hits (the Hits list, as a page opened on no vehicle),
  // any other opens the Vehicles list on it as before (BullbaShotRoute.opening owns the rule). Every other fragment
  // goes as it always went. The same index read refresh() makes is shared (local-data.js read: one per key at a time).
  // Outside the game: what the mod asked for when the game's browser would not open the page (outside.py; the rule is
  // shot-route.js asked) becomes the page's fragment. Read at the start, with the poll and when the window is entered.
  var askedTaken=0,sentVehicle=null;
  try{askedTaken=Number(window.localStorage.getItem('bullba-asked-taken'))||0;}catch(e){}
  function takeAsked(){
    return ArmorInspectorData.asked().then(function(value){
      var state=BullbaShotRoute.asked(value,Date.now(),askedTaken);if(!state)return false;
      askedTaken=value.at;try{window.localStorage.setItem('bullba-asked-taken',String(askedTaken));}catch(e){}
      window.history.replaceState(null,'','#'+state);sentVehicle=fragment().vehicle||null;return true;
    }).catch(function(){return false;});
  }
  function pollAsked(){if(!host.game)takeAsked().then(function(sent){if(sent){lastFragment=lastShot=null;applyFragment(false);}});}
  window.addEventListener('focus',pollAsked);
  function openPage(){if(host.game)openFragment();else takeAsked().then(openFragment);}
  function openFragment(){
    var params=fragment();
    if(!BullbaShotRoute.waitsIndex(params)){refresh();applyFragment(true);return;}
    ArmorInspectorData.index().then(function(index){return index&&index.battles;},function(){return null;}).then(function(battles){
      if(BullbaShotRoute.opening(params,battles,typeId)==='battles'){lastFragment=String(params.vehicle);refresh();return;}
      refresh();applyFragment(true);
    });
  }
  // One console line per fragment that reached this page without a reload (game.log in the game): whether the game's
  // window re-navigated to a new fragment keeps the page or loads it again (BACKLOG 94) is read from it.
  window.addEventListener('hashchange',function(){if(window.console)console.info('Bullba Hits page: new fragment without a reload ('+String(fragment().vehicle||'no vehicle')+')');applyFragment(false);});
  // The same poll watches the viewer's frame loop: a frame that the host never delivered is dropped here, and
  // the frame-rate figure is refreshed (or cleared) even when nothing is being drawn. It is a chain of
  // timeouts rather than one interval because the period changes: 2 s while a collision model is still being
  // extracted (noteModelsPending reschedules it), 5 s otherwise.
  function pollTick(){
    pollTimer=null;
    if(viewer){if(viewer.kick)viewer.kick();frameBadge();}
    refresh();if(sidebarMode==='vehicles')loadCatalogue();
    pollAsked();sweepTick();
    schedulePoll();
  }
  // THE SWEEPS OF EVERY VEHICLE: the characteristics (24.09) and the collision models (25.09), the user's decisions of
  // those days. The mod works through the catalogue only while this page is open in the game and after the user's Start,
  // and only on the vehicles whose client files changed. One widget per kind (sweepWidget), the same parts: the progress
  // file (data/ttx-sweep.js, data/models-sweep.js) read with the poll while a sweep is pending, a bar beside the
  // Statistics log ("done / total", ■ Stop while it runs), and in the game a question - Start or Continue with an estimate,
  // or Later. The characteristics ask on every open of the page while pending; the models only once the user has started
  // them before (after a game update, or to finish), else through Export all models in the Vehicles list. The page tells
  // the mod it is open ('open', at most every 4 s, only while a sweep may run and the page is on screen; the mod counts it
  // open for 12 s). Outside the game nothing runs: a file is read, and not read again after it is missing once.
  // Block of its own: tests/page/aim3_dom.cjs cuts it out.
  // The time is the mod's own estimate (26.09, the progress file's 'estimate': wall-clock seconds of what is left at this
  // machine's measured pace and the share of the time the sweep gets - exporter.py write_sweep); the page only prints it.
  // The model sweep's MB before this machine has exported any (offline stand of the client's python27.dll, 25.09,
  // docs/KNOWLEDGE.md 14): ~175 KB a vehicle on disk (the offline files and the pitch table they lack there).
  var MODELS_BYTES=175000;
  var openSentAt=0;
  function sweepPending(s){return s===undefined||!!(s&&(!s.done||s.retrying));}
  function sweepWidget(kind,spec){
    var w={state:undefined,asked:false,running:false,gone:false,key:'',saidAt:0,forced:false},id=spec.id;
    w.pending=function(){return sweepPending(w.state);};
    w.tick=function(){
      if(w.gone||!spec.read||(w.state&&!sweepPending(w.state)))return;
      spec.read().then(w.paint,function(){if(!host.game)w.gone=true;w.paint(null);});
    };
    w.paint=function(s){
      var box=$(id);if(!box)return;
      w.state=s||null;
      // The file's word on whether it runs, once the mod has had the time to take the user's own Start or Stop (a read
      // just after the click may still be the file before it).
      if(s&&s.done)w.running=false;
      else if(s&&Date.now()-w.saidAt>6000)w.running=!!s.confirmed;
      // A kind's quiet plan (spec.quiet: models never started, or only failures left) shows no bar unless it runs.
      var total=s?Math.max(0,Number(s.total)||0):0,count=s?Math.min(total,Math.max(0,Number(s.count)||0)):0,
        show=!!(s&&!s.done&&total>0&&(w.running||!spec.quiet||!spec.quiet(s)));
      if(box.hidden!==!show)box.hidden=!show;
      var stop=$(id+'-stop'),running=show&&host.game&&w.running;
      if(stop.hidden!==!running)stop.hidden=!running;
      var ask=host.game&&!w.running&&(w.forced||show&&!w.asked&&spec.mayAsk(s));
      w.ask(ask?s:null,count,total);
      if(spec.after)spec.after(w,s,count,total);
      w.share=show?count/Math.max(1,total):null;sweepsBusy();
      // What a started sweep waits for (the mod's 'waiting', BACKLOG 55): one more point of the bar's tooltip.
      var wait=running&&s?sweepWaitWords(s.waiting):'';
      var key=show?count+'/'+total+'/'+wait:'';
      if(!show||key===w.key)return;
      w.key=key;
      $(id+'-count').textContent=count+' / '+total;
      $(id+'-fill').style.width=(100*count/total).toFixed(1)+'%';
      box.title=tipJoin(spec.tip(count,total).concat(wait?['• '+wait]:[]));
    };
    // The question (short, per the rules of the page's words): its heading, one sentence, Start or Continue and Later.
    w.ask=function(s,count,total){
      var box=$(id+'-ask');
      if(!s){if(!box.hidden)box.hidden=true;return;}
      var words=spec.words(s,count,total);
      $(id+'-ask-head').textContent=words[0];
      $(id+'-ask-text').textContent=words[1];
      var go=$(id+'-go');go.textContent=words[2]||'';go.hidden=!words[2];
      $(id+'-later').textContent=words[2]?'Later':'OK';
      if(box.hidden)box.hidden=false;
      placeAsks();   // under the top line's Settings button
    };
    $(id+'-go').onclick=function(){w.running=true;w.forced=false;w.saidAt=Date.now();$(id+'-ask').hidden=true;openSentAt=0;sweepTick();
      sendCommand('sweepStart',spec.command);w.paint(w.state);};
    $(id+'-later').onclick=function(){w.asked=true;w.forced=false;$(id+'-ask').hidden=true;w.paint(w.state);};
    $(id+'-stop').onclick=function(){w.running=false;w.saidAt=Date.now();w.asked=true;sendCommand('sweepStop',spec.command);w.paint(w.state);};
    return w;
  }
  // The Settings button's thin bar (S1): the share done of the preparation shown, the characteristics' first
  function sweepsBusy(){var w=[typeof ttxSweep!=='undefined'?ttxSweep:null,typeof modelsSweep!=='undefined'?modelsSweep:null].filter(function(x){return x&&x.share!=null;})[0];settingsBusy(w?w.share:null);}
  // What a started sweep waits for, in words (the progress file's 'waiting', BACKLOG 55); '' when nothing holds it.
  function sweepWaitWords(w){
    if(!w)return '';
    if(w.for==='battle')return 'Waiting for the battle to end';
    if(w.for==='jobs'){var n=0;Object.keys(w.jobs||{}).forEach(function(k){n+=Number(w.jobs[k])||0;});return n?'Waiting for '+n+' other task'+(n===1?'':'s'):'';}
    return '';
  }
  // The mod's estimate of the time left, in words ("about 1 min 15 s"); '' from a mod that sends none.
  function sweepTime(s){
    var t=Math.round(Number(s&&s.estimate));if(!(t>0))return '';
    if(t<60)return 'about '+t+' s';
    if(t<600){var m=Math.floor(t/60),r=Math.round((t-60*m)/5)*5;if(r===60){m++;r=0;}return 'about '+m+' min'+(r?' '+r+' s':'');}
    if(t<3600)return 'about '+Math.round(t/60)+' min';
    var h=Math.floor(t/3600),mm=Math.round((t-3600*h)/60);if(mm===60){h++;mm=0;}return 'about '+h+' h'+(mm?' '+mm+' min':'');
  }
  var ttxSweep=sweepWidget('ttx',{id:'ttx-sweep',command:null,read:ArmorInspectorData.ttxSweep,
    mayAsk:function(){return $('models-sweep-ask').hidden;},   // never over the models question (review 25.09)
    tip:function(count,total){return ['Characteristics of every vehicle','The game prepares the characteristics files once after a game update, only of the vehicles that changed.',
      '• Now: '+count+' of '+total,'','• Runs: while this page is open in the game, after your Start','• ■: stops it; what is done stays',
      '• Never in a battle'];},
    words:function(s,count,total){
      var time=sweepTime(s),all=Number(s.catalogue)||total;
      return [count>0?'Preparation not finished':total>=all?'First start after a game update':'The game was updated',
        count>0?count+' of '+total+' vehicles done ('+Math.floor(100*count/total)+' %)'+(time?', '+time+' left (an estimate).':'.')
        :(total>=all?'Preparing the characteristics of all '+total+' vehicles':total+(total===1?' vehicle changed: preparing its characteristics':' vehicles changed: preparing their characteristics'))
          +(time?' takes '+time+' (an estimate)':'')+'; the hangar stutters meanwhile.',count>0?'Continue':'Start'];}});
  // The models: asked by themselves only once the user has started them before (opted), never over the characteristics'
  // question, never for the failures alone; Export all models asks for them at any time (forced). A vehicle the game client
  // has no collision model of is neither to export nor a failure (04.10; the progress file's 'absent'): never asked about,
  // counted apart in the words of a finished export.
  var modelsSweep=sweepWidget('models',{id:'models-sweep',command:{kind:'models'},read:ArmorInspectorData.modelsSweep,
    mayAsk:function(s){return !!(s&&s.opted&&!s.failedOnly)&&ttxSweep.state!==undefined&&!ttxSweep.running&&$('ttx-sweep-ask').hidden;},
    // No bar for a plan the user never started, nor for the failures alone (a "0 / 2" bar would stand in the header every
    // session); Export all models still asks.
    quiet:function(s){return !s.opted||!!s.failedOnly;},
    tip:function(count,total){return ['Collision models of every vehicle','The game exports the model of every regular vehicle, then after a game update only of the vehicles that changed.',
      '• Now: '+count+' of '+total,'','• Runs: while this page is open in the game, after your Start','• ■: stops it; what is done stays',
      '• Never in a battle'];},
    words:function(s,count,total){
      var all=Number(s.catalogue)||total,left=total-count,failed=Object.keys(s.failed||{}).length,absent=Object.keys(s.absent||{}).length;
      var lacks=absent?absent+(absent===1?' has':' have')+' no collision model in the game client':'';
      if(s.done||!total)return failed?[failed+' vehicles failed',failed+' vehicles could not be exported (python.log names the first); the rest are current'+(lacks?', '+lacks:'')+'.','']
        :lacks?['All models exported',Math.max(0,all-absent)+' regular vehicles have their models; '+lacks+'. After a game update only the changed ones are exported.','']
        :['All models exported','All '+all+' regular vehicles have their models; after a game update only the changed ones are exported.',''];
      var per=s.built>0&&s.bytes>0?s.bytes/s.built:MODELS_BYTES,mb=Math.max(1,Math.round(left*per/1e6)),time=sweepTime(s);
      if(count>0)return ['Model export not finished',count+' of '+total+' vehicles done ('+Math.floor(100*count/total)+' %), '+(time?time+' and ':'about ')+mb+' MB left (an estimate).','Continue'];
      if(s.failedOnly)return [total+' vehicles failed',total+' vehicles could not be exported last time'+(time?': '+time+' to try them again.':'.'),'Start'];
      if(!s.opted)return ['Export all models',(total>=all?'All '+all+' regular vehicles':total+' of '+all+' regular vehicles')+': about '+mb+' MB'+(time?', '+time:'')
        +' (an estimate). Runs while this page stays open; the hangar stutters meanwhile.','Start'];
      return ['The game was updated',total+(total===1?' vehicle changed: exporting its model':' vehicles changed: exporting their models')+(time?' takes '+time+' (an estimate)':'')+'; the hangar stutters meanwhile.','Start'];},
    after:function(w,s,count,total){
      // Export all models in the Vehicles list: in the game, once the mod's progress file is there.
      var b=$('models-all');if(!b)return;
      var show=host.game&&!!s;if(b.hidden!==!show)b.hidden=!show;if(!show)return;
      var running=w.running&&!!s&&!s.done;
      b.disabled=running;
      // Running: the count and the mod's estimate of the time left (the pace the user watches, 28.09).
      var left=running?sweepTime(s):'',wait=running?sweepWaitWords(s.waiting):'';
      // Started but held (BACKLOG 55: on 02.10 it stood at 0 for minutes and said nothing): what it waits for, and the count.
      b.textContent=wait?wait+' · '+count+' / '+total:running?'Exporting models… '+count+' / '+total+(left?' · '+left+' left':''):s.done&&!Object.keys(s.failed||{}).length?'All models exported ✓':'Export all models';
      b.setAttribute('aria-pressed',String(running));}});
  // The user's own question: the characteristics' one, if it stands, gives way to it (it asks again on the next open).
  $('models-all').onclick=function(){if(modelsSweep.running)return;
    if(!$('ttx-sweep-ask').hidden){ttxSweep.asked=true;$('ttx-sweep-ask').hidden=true;}
    modelsSweep.forced=true;modelsSweep.asked=false;modelsSweep.paint(modelsSweep.state);};
  function sweepTick(){
    var open=ttxSweep.pending()||modelsSweep.running;
    if(host.game&&open&&!document.hidden){var now=Date.now();if(now-openSentAt>=4000){openSentAt=now;sendCommand('open',null);}}
    ttxSweep.tick();modelsSweep.tick();
  }
  function sweepRunning(){return ttxSweep.running||modelsSweep.running;}
  sweepTick();
  function schedulePoll(){if(pollTimer)window.clearTimeout(pollTimer);pollTimer=window.setTimeout(pollTick,modelsPending||sweepRunning()||battlePreparing?2000:5000);}
  schedulePoll();
  if(document.modelContext&&document.modelContext.registerTool){try{document.modelContext.registerTool({name:'select_saved_hit',description:'Open an existing recorded hit in the local 3D viewer.',inputSchema:{type:'object',properties:{battleId:{type:'string'},hitId:{type:'string'}},required:['battleId','hitId'],additionalProperties:false},execute:function(input){if(!input||!/^[-a-zA-Z0-9_]{1,100}$/.test(input.battleId)||!/^\d+$/.test(input.hitId))throw new Error('Invalid record identifiers');return loadBattle(input.battleId,true,'list').then(function(){return selectHit(input.hitId);});}});}catch(e){console.warn('WebMCP unavailable',e);}}
}());
