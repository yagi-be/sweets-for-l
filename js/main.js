/* ブラウザUI、操作受付、保存と復帰、タイマー管理。ゲームの進行は engine.js に委譲する。 */
(function () {
  'use strict';

  // UI / persistence only. All game decisions belong to engine.js.
  const Engine = window.LGameEngine;
  const State = window.LGameState;
  const $ = id => document.getElementById(id);
  const SAVE_KEY = window.LGameC ? 'lproto_DETENTION_NINTH_20261127_p1' : 'lproto_v13_5_53_check'; // 保存キーは互換性のため固定する。
  const STARTED_KEY = window.LGameC ? 'lv_DETENTION_NINTH_20261127_started' : 'lv13_5_53_check_started';

  // Completion history is independent of the current play-through. Keep the old save keys.
  const COLLECTION_KEY = SAVE_KEY + '_ending_collection_v1';
  const ENDINGS = Object.freeze([
    {id:'best',type:'HAPPY END',title:'Lの専属おやつ係'},
    {id:'normal',type:'GOOD END',title:'差し入れ成功'},
    {id:'guarded',type:'NORMAL END',title:'適性審査中'},
    {id:'severe',type:'BAD END',title:'差し入れ禁止令'},
    {id:'detention',type:'DETENTION END',title:'永久監視対象'}
  ]);
  const SECRET_ENDING=Object.freeze({id:'secret',type:'SECRET END',title:'助手失格'});
  // Static SVG symbols for ending medals and the compact collection.
  const medalMarks = Object.freeze({
    best: "<path d=\"M16 21 9.8 15c-4-4 2.4-8.2 6.2-3.6 3.8-4.6 10.2-.4 6.2 3.6Z\" fill=\"currentColor\"/>",
    normal: "<g fill=\"currentColor\"><rect x=\"9\" y=\"14\" width=\"6\" height=\"7\" rx=\".5\"/><rect x=\"17\" y=\"14\" width=\"6\" height=\"7\" rx=\".5\"/><rect x=\"8\" y=\"11\" width=\"7\" height=\"2.4\" rx=\".4\"/><rect x=\"17\" y=\"11\" width=\"7\" height=\"2.4\" rx=\".4\"/></g><path d=\"M16 11c-9 0-6-7-2.8-4.1L16 11c9 0 6-7 2.8-4.1Z\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.5\" stroke-linejoin=\"round\"/>",
    guarded: "<g fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><rect x=\"10\" y=\"7.8\" width=\"12\" height=\"14\" rx=\"1\"/><path d=\"M13 11h6m-6 3h5m-5 3h2m1 2 1.5 1.5 3-3\"/></g>",
    severe: "<circle cx=\"16\" cy=\"14.5\" r=\"6.5\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.2\"/><path d=\"m11.5 19 9-9\" stroke=\"currentColor\" stroke-width=\"2.2\"/>",
    secret: '<path d="M11.5 10 L20.5 19 M20.5 10 L11.5 19" fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="2.5"/>',
    detention: "<path d=\"M7.5 14.5Q16 4 24.5 14.5Q16 25 7.5 14.5Z\" fill=\"currentColor\"/><circle cx=\"16\" cy=\"14.5\" r=\"4\" fill=\"var(--medal-center)\"/><circle cx=\"16\" cy=\"14.5\" r=\"2.2\" fill=\"currentColor\"/>",
  });
  const medalFrame = "<svg aria-hidden=\"true\" class=\"medal\" viewBox=\"0 0 32 36\"><path d=\"M8 22 3 34l7-2 4 4 3-12M24 22l5 12-7-2-4 4-3-12\" fill=\"currentColor\" opacity=\".65\"></path><path d=\"M16 1c2.5 0 3 2.1 5 2.6 2 .6 3.9-.8 5.4.8 1.5 1.5.4 3.4 1.1 5.3.7 1.9 3 2.6 3 4.8s-2.3 3-3 4.8c-.7 1.9.4 3.8-1.1 5.3s-3.4.2-5.4.8c-2 .5-2.5 2.6-5 2.6s-3-2.1-5-2.6c-2-.6-3.9.8-5.4-.8s-.4-3.4-1.1-5.3C3.8 17.5 1.5 16.7 1.5 14.5s2.3-2.9 3-4.8c.7-1.9-.4-3.8 1.1-5.3S9 4.2 11 3.6C13 3.1 13.5 1 16 1Z\" fill=\"currentColor\"></path><circle cx=\"16\" cy=\"14.5\" fill=\"var(--medal-center)\" r=\"10\"></circle>";
  function medalSVG(id, compact=false){
    return (compact ? '<svg aria-hidden="true" class="medal" viewBox="6 4.5 20 20">' : medalFrame) + medalMarks[id] + '</svg>';
  }
  const collection = {reached:new Set(),reportExperienced:false};
  const normalEndingCount=()=>ENDINGS.filter(e=>collection.reached.has(e.id)).length;
  const LOOP_SETTING_KEY = SAVE_KEY + '_loop_preference_v1';
  let loopSelected=false;
  try { loopSelected = localStorage.getItem(LOOP_SETTING_KEY) === '1'; } catch (_) { /* private mode */ }
  function selectLoop(value){
    loopSelected=Boolean(value);
    try {localStorage.setItem(LOOP_SETTING_KEY,loopSelected?'1':'0');}catch (_) { /* private mode */ }
  }
  function mergeCollection(){
    try {
      const data=JSON.parse(localStorage.getItem(COLLECTION_KEY));
      if(Array.isArray(data?.reached)) for(const e of [...ENDINGS,SECRET_ENDING]) if(data.reached.includes(e.id))collection.reached.add(e.id);
      if(data?.reportExperienced===true){collection.reportExperienced=true;collection.reached.add('detention');}
    } catch (_) { /* invalid/unavailable history: keep session record */ }
  }
  function recordEnding(id,report=false){
    mergeCollection();
    collection.reached.add(id);
    if(report)collection.reportExperienced=true;
    try {localStorage.setItem(COLLECTION_KEY,JSON.stringify({reached:[...collection.reached],reportExperienced:collection.reportExperienced}));}catch (_) { /* private mode */ }
  }
  function appleEndingPending(){
    return game.room==='desk' && game.stage===3 && game.stage3?.phase==='eating' && Boolean(game.stage3.sequence?.[game.stage3.index]?.appleAuto);
  }
  function completedEnding(){
    if(game.room==='desk'&&(game.ending==='firstEat'||appleEndingPending()))return ENDINGS.find(e=>e.id===(game.stage3?.outcome||'normal'))||ENDINGS[1];
    if(game.room==='detained'&&game.detention.phase==='ended'){
      if(game.ending==='secret')return SECRET_ENDING;
      // Preserve already completed legacy NG saves and their earned title.
      if(game.ending==='detention')return ENDINGS[4];
    }
    return null;
  }
  function canSelectLoop(){
    return !game.ui?.runStarted && game.room==='desk' && game.stage===1 && !game.ending && game.interaction.inputCount===0;
  }
  function renderCollection(){
    mergeCollection();
    const count=normalEndingCount();
    const secret=collection.reached.has(SECRET_ENDING.id);
    $('introEndCount').hidden=count===5;
    $('completeAchievement').hidden=count!==5;
    $('introEndCount').textContent=(count||secret)?`ENDING ${count} / 5`:'エンディングは全5種類';
    $('endingCollection').hidden=count===0&&!secret;
    // Do not put unreached names into the DOM, even as hidden tooltips.
    if(count||secret){
      $('endingCollection').replaceChildren(...ENDINGS.map(e=>{
        const item=document.createElement('div');item.className='ending-slot';
        if(collection.reached.has(e.id)){
          const type=document.createElement('span');type.className='ending-slot-type';type.textContent=e.type.replace(/ END$/, '');
          const icon=document.createElement('span');icon.className='collection-icon';icon.innerHTML=medalSVG(e.id,true);
          if(typeof item.replaceChildren==='function')item.replaceChildren(icon,type);else item.textContent=type.textContent;
        }else{item.className+=' unreached';item.textContent='？';}
        return item;
      }));
    }
    const secretRow=$('secretCollection');
    secretRow.hidden=!secret;
    if(secret){
      secretRow.innerHTML='<span class="secret-collection-icon"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 2.5 15 4.2 18.5 4.8 19.4 8.2 21.5 12 19.4 15.8 18.5 19.2 15 19.8 12 21.5 9 19.8 5.5 19.2 4.6 15.8 2.5 12 4.6 8.2 5.5 4.8 9 4.2Z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="m9 9 6 6m0-6-6 6" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg></span><span>SECRET END　助手失格</span>';
    }else secretRow.textContent='';
    // Both guide entrances use existing ending history, including SECRET.
    for(const id of ['guideAccess','catalogAccess']) {const link=$(id);if(link)link.hidden=!(count||secret);}
    $('loopSetting').hidden=!(collection.reached.size&&canSelectLoop());
    $('loopStatus').textContent=loopSelected?'ON':'OFF';
    $('loopToggle').classList.toggle('is-on',loopSelected);
    $('loopToggle').setAttribute?.('aria-checked',String(loopSelected));
  }
  function renderEndingBadge(ending){
    const detention=ending?.id==='detention'||ending?.id==='secret';
    $('endingBadge').hidden=!ending||detention;
    $('detentionEndingBadge').hidden=!detention;
    if(!ending)return;
    const ids=detention?['detentionEndingType','detentionEndingTitle','detentionEndingTotal']:['endingType','endingTitle','endingTotal'];
    const chip=$(detention?'detentionEndingBadge':'endingBadge').querySelector?.('.ending-title-line');
    if(chip && chip.dataset.medal!==ending.id){
      const svg=chip.querySelector('svg');
      if(svg)svg.outerHTML=medalSVG(ending.id);
      chip.dataset.medal=ending.id;
    }
    $(ids[0]).textContent=ending.type;$(ids[1]).textContent=ending.title;$(ids[2]).textContent=`ENDING ${normalEndingCount()} / 5`;
  }
  mergeCollection();

  // Keep the original PNGs. Warm the actual URL once, without blocking play.
  const portraitCache = new Map();
  let desiredPortrait = null;
  let inputPortraitOverride=false;
  function warmPortrait(id) {
    const url = `images/${id}.png`;
    if (typeof window.Image !== 'function') return null;
    if (portraitCache.has(url)) return portraitCache.get(url);
    const image = new window.Image();
    const entry = {image, ready:false, promise:null};
    portraitCache.set(url,entry);
    entry.promise = new Promise(resolve => {
      image.onload=()=>{
        const done=()=>{entry.ready=true;resolve(true);};
        if(typeof image.decode==='function') image.decode().then(done,done); else done();
      };
      image.onerror=()=>{portraitCache.delete(url);resolve(false);};
    });
    image.src=url;
    return entry;
  }
  function showPortrait(id) {
    const url=`images/${id}.png`, portrait=$('portrait');
    if(desiredPortrait===url)return;
    const first=desiredPortrait===null;
    desiredPortrait=url;
    const entry=warmPortrait(id);
    if(first || !entry || entry.ready) {portrait.src=url;return;}
    entry.promise.then(()=>{if(desiredPortrait===url)portrait.src=url;});
  }
  function warmLater() {
    const ids=['aware-no-look','aware-look','aware-front','aware-eating','aware-annoyed-eating','annoyed-away','annoyed-look','annoyed-front','eating-normal','eating-annoyed','end-normal','end-waiting','end-waiting-look','end-guarded','end-severe','end-best','detention-warning','detention-room','detention-call'];
    const next=()=>{const id=ids.shift();if(!id)return;const entry=warmPortrait(id);if(entry)entry.promise.then(schedule);};
    const schedule=()=>{if(typeof window.requestIdleCallback==='function')window.requestIdleCallback(next,{timeout:1500});else setTimeout(next,150);};
    if(typeof window.Image==='function')schedule();
  }
  if(typeof window.Image==='function') ['normal','look','front'].forEach(warmPortrait);
  let game;
  let appleLayoutPrior=null;
  try {
    game = State.ensureStage3(State.migrate(JSON.parse(localStorage.getItem(SAVE_KEY))));
  } catch (_) { /* The browser may have an invalid or unavailable save. */ }
  if (!State.isValid(game)) game = Engine.fresh();
  // A report restored from a previous document resumes its visible progress.
  if(game.room==='detained'&&game.detention.phase==='report'){
    const d=game.detention;
    d.reportResumed=true;
    const total=d.reportText.length+'q.e.d.\n.... L'.length;
    if(Number(d.reportShown)>=total)Engine.action(game,'advanceEnding');
  }

  function save() {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(game)); } catch (_) { /* private mode */ }
  }

  let sceneTimer = null;
  let resetRenderDeferred=false;
  const resetDialogOpen=()=>$('resetDialog')?.open===true;
  function cancelSceneTimer() {
    if (sceneTimer !== null) { clearTimeout(sceneTimer); sceneTimer = null; }
  }
  // Keep both scenes, but render exactly one. Detention never reuses the normal
  // portrait, sweet form or gauges: it is a different physical space.
  let previousDetentionPhase = null;
  // Protect the first answer from clicks/taps intended for the room actions.
  let detentionAnswerReadyAt=0, detentionAnswerPress=null;
  const DETENTION_ANSWER_GUARD_MS=500;
  let reportFrame=null, reportActive=false, alertOpen=false, waitLast=Date.now();
  const CUE_TEXT=['','質問に答えろ。','随分と考え込んでいるな。時間をかければ、都合のいい答えが見つかるとでも？'];
  let reportCanClose=false;
  function cancelReport(){
    reportCanClose=false;$('closeReport').hidden=true;
    if(reportFrame!==null && typeof cancelAnimationFrame==='function')cancelAnimationFrame(reportFrame);
    reportFrame=null;reportActive=false;$('detentionReport').hidden=true;
  }
  function finishReport(){
    if(!reportActive||game.room!=='detained'||game.detention.phase!=='report')return;
    cancelReport();Engine.action(game,'advanceEnding');render();window.scrollTo?.(0,0);
  }
  function renderReport(){
    if(reportActive)return;
    reportActive=true;reportCanClose=false;$('closeReport').hidden=true;
    $('play').hidden=true;$('detained').hidden=true;
    $('reset').hidden=true;
    const report=$('detentionReport'), body=game.detention.reportText, sig='q.e.d.\n.... L', all=body+sig;
    const verdict=body.indexOf('RELEASE : DENIED'), timeline=[];let elapsed=0;
    for(let i=0;i<all.length;i++){
      let interval=6;
      if(i>=verdict&&i<body.length){interval=40;if(i===verdict)interval+=200;}
      if(i>=body.length&&i<body.length+6){interval=180;if(i===body.length)interval+=250;}
      if(i===body.length+6)interval=250;
      elapsed+=interval;timeline.push(elapsed);
    }
    // 初回の演出は4秒、既読OFFは旧単語数計算を短縮、既読ONは手動終了。
    const readBefore=collection.reportExperienced||game.ui?.reportShortcut===true;
    const manualClose=game.ui?.loopMode===true&&game.ui?.reportShortcut===true;
    const wordCount=(all.trim().match(/\S+/g)||[]).filter(w=>/[\p{L}\p{N}]/u.test(w)).length;
    const hold=readBefore?Math.max(6000,Math.round(wordCount/15)*1000):4000;
    const d=game.detention;
    const resumed=d.reportResumed===true;
    let shown=Math.min(all.length,Math.max(0,Math.floor(Number(d.reportShown)||0)));
    let elapsedVisible=Math.min(timeline[timeline.length-1],Math.max(shown?timeline[shown-1]:0,Number(d.reportElapsedMs)||0)), last=null, blinkStart=null, lastSaved=elapsedVisible;
    $('detentionRecord').textContent=body.slice(0,shown);
    $('detentionSignature').textContent=sig.slice(0,Math.max(0,shown-body.length));
    if(resumed&&shown===timeline.length){finishReport();return;}
    report.hidden=false;report.scrollTop=report.scrollHeight;
    const tick=now=>{
      if(!reportActive||game.detention.phase!=='report')return;
      if(last!==null&&document.visibilityState==='visible'&&$('intro').hidden)elapsedVisible+=Math.min(Math.max(0,now-last),100);
      last=now;d.reportElapsedMs=elapsedVisible;
      let n=shown;while(n<timeline.length&&timeline[n]<=elapsedVisible)n++;
      if(n!==shown){shown=n;d.reportShown=shown;$('detentionRecord').textContent=body.slice(0,n);$('detentionSignature').textContent=sig.slice(0,Math.max(0,n-body.length));report.scrollTop=report.scrollHeight;}
      if(elapsedVisible-lastSaved>=250){save();lastSaved=elapsedVisible;}
      if(shown===timeline.length&&blinkStart===null){
        d.reportShown=shown;save();
        blinkStart=elapsedVisible;
        if(!resumed){
          $('detentionSignature').textContent=sig.slice(0,-1);
          const l=document.createElement('span');l.className='detention-report-blink';l.textContent='L';$('detentionSignature').append(l);
        }
        // A resumed report holds a steady, readable signature for one second.
        reportCanClose=manualClose;
        $('closeReport').hidden=!reportCanClose;report.scrollTop=report.scrollHeight;
      }
      if(!manualClose&&blinkStart!==null&&elapsedVisible-blinkStart>=(resumed?1000:hold)){finishReport();return;}
      reportFrame=requestAnimationFrame(tick);
    };
    if(typeof requestAnimationFrame==='function')reportFrame=requestAnimationFrame(tick);
  }
  function renderDetention(line, autonomousSpeech=false) {
    const d=game.detention;
    if(d.phase==='report'){save();if($('intro').hidden)renderReport();else{$('play').hidden=true;$('detained').hidden=true;}return;}
    if(reportActive)cancelReport();
    $('play').hidden=true;$('detained').hidden=false;
    const cameraVisible=!['entry','ended'].includes(d.phase);
    const callJustStarted=previousDetentionPhase==='entry'&&cameraVisible;
    if(d.phase==='question'&&previousDetentionPhase!=='question')waitLast=Date.now();
    if(callJustStarted&&d.phase==='question')detentionAnswerReadyAt=Date.now()+DETENTION_ANSWER_GUARD_MS;
    if(d.phase!=='question')detentionAnswerReadyAt=0;
    detentionAnswerPress=null;
    const scene=$('detainedScene');
    scene.classList.toggle('detained-crossfade',callJustStarted);
    scene.classList.toggle('detained-camera-visible',cameraVisible);
    const detainedText=$('detainedText');
    // Restart the CSS animation even if the previous timed utterance left the class set.
    if(autonomousSpeech){
      detainedText.classList.toggle('detained-autonomous-utterance',false);
      void detainedText.offsetWidth;
    }
    detainedText.classList.toggle('detained-autonomous-utterance',autonomousSpeech);
    previousDetentionPhase=d.phase;
    $('detainedSpeaker').hidden=true;
    $('detainedSpeaker').textContent='';
    const isQuestion=d.phase==='question'&&game.interaction.pending==='detainedAnswer';
    const aside=isQuestion?d.questionAside:line.aside;
    const cue=isQuestion&&d.cue&&CUE_TEXT[d.cue];
    const base=line.who==='L'?spoken(cue?line.text+'\n'+cue:line.text):line.text;
    $('detainedAside').hidden=!aside;
    $('detainedAside').textContent=aside||'';
    $('detainedMessage').textContent=base;
    $('detainedText').classList.toggle('narration',line.who!=='L');
    const answers=isQuestion?Engine.choices(game):[];
    const buttons=answers.map(choice=>{const b=document.createElement('button');b.type='button';b.dataset.answer=choice.id;b.textContent=choice.label;return b;});
    $('detainedChoices').replaceChildren(...buttons);$('detainedChoices').hidden=!buttons.length;$('detainedReplyBlock').hidden=!buttons.length;
    $('detainedQuestionReminder').hidden=true;$('detainedEndStatus').hidden=true;
    const canExplore=['entry','ended'].includes(d.phase);
    $('detainedActions').hidden=!canExplore;$('detainedActionBlock').hidden=!canExplore;
    save();
    if(!$('intro').hidden)return;
    if(d.phase==='entry'&&Number.isFinite(d.firstActionAt)){
      sceneTimer=setTimeout(()=>{sceneTimer=null;if(Engine.detainedTick(game))render({autonomousSpeech:true});},Math.max(0,d.firstActionAt+5000-Date.now()));
    }else if(['finalEcho','finalVerdict','admitEnd','timeoutEnd'].includes(d.phase)){
      const duration={finalEcho:1300,finalVerdict:1700,admitEnd:2500,timeoutEnd:4000}[d.phase];
      if(d.beatPhase!==d.phase||!Number.isFinite(d.beatUntil)){d.beatPhase=d.phase;d.beatUntil=Date.now()+duration;save();}
      sceneTimer=setTimeout(()=>{sceneTimer=null;Engine.action(game,'advanceEnding');render();},Math.max(0,d.beatUntil-Date.now()));
    }
  }


  // Preserve the authored text and line breaks; wrapping is handled by CSS.
  function spoken(text) {
    const content=String(text ?? '');
    const enclosed=content.startsWith('「') && content.endsWith('」');
    const raw=enclosed?content.slice(1,-1):content;
    return `「${raw}」`;
  }

  const transitionTiming=Engine.DETENTION_TIMING;
  function transitionLocked() {
    return game.room==='detentionNotice' && game.detention.phase==='fade' ||
      game.room==='detained' && Date.now() < (game.detention.revealUntil||0);
  }
  function scheduleRender(at) {
    if(!$('intro').hidden)return;
    sceneTimer=setTimeout(()=>{sceneTimer=null;if(resetDialogOpen()){resetRenderDeferred=true;return;}render();},Math.max(0,at-Date.now()));
  }
  function render({autonomousSpeech=false}={}) {
    cancelSceneTimer();
    if($('intro').hidden && Engine.detentionTransitionTick) Engine.detentionTransitionTick(game);
    const d=game.detention;
    const fading=game.room==='detentionNotice' && d.phase==='fade';
    const reveal=game.room==='detained' && Date.now() < (d.revealUntil||0);
    $('detentionBlackout').classList.toggle('active',fading);
    $('detentionBlackout').classList.toggle('locked',fading||reveal);
    const line=game.dialogue.last;
    const ending=completedEnding();
    if(ending)recordEnding(ending.id,ending.id==='detention'&&Boolean(d.reportText)&&!d.ngExit);
    renderCollection();renderEndingBadge(ending);


    const textBox=$('current');
    const ordinaryCue=autonomousSpeech && game.room==='desk' && line.who==='L' && !Array.isArray(line.parts);
    if(ordinaryCue){
      textBox.classList.toggle('l-autonomous-utterance',false);
      void textBox.offsetWidth;
    }
    textBox.classList.toggle('l-autonomous-utterance',ordinaryCue);

    const appleAuto=appleEndingPending();
    $('reset').hidden = appleAuto || (game.ending === 'firstEat' && game.room === 'desk') || (game.room==='detained' && d.phase==='report');
    $('detentionNotice').hidden = game.room !== 'detentionNotice';
    if (game.room==='detentionNotice') {
      $('play').hidden = true;
      $('detained').hidden = true;
      $('detentionNoticeMessage').textContent = line.text;
      $('continueDetention').disabled=fading;
      save();
      scheduleRender(fading ? d.fadeAt+transitionTiming.fade : d.noticeAt+transitionTiming.notice);
      return;
    }
    if (game.room==='detained') {
      renderDetention(line, autonomousSpeech);
      if(reveal && (d.phase==='ended'||d.phase==='entry' && !Number.isFinite(d.firstActionAt)))scheduleRender(d.revealUntil);
      return;
    }
    if(reportActive)cancelReport();
    previousDetentionPhase = null;
    detentionAnswerReadyAt=0;detentionAnswerPress=null;
    $('play').hidden = false;
    $('detained').hidden = true;
    // Resolve unavailable image IDs to an installed expression.
    const fallback = {
      'aware-no-look':'normal', 'annoyed-away':'normal', 'annoyed-look':'look','annoyed-front':'front',
      'end-normal':'normal','end-waiting':'normal','end-waiting-look':'end-waiting','end-guarded':'look','end-severe':'normal','end-best':'look',
      'stage4-warm':'look','stage4-happy':'look',
      'detention-warning':'front','detention-room':'front','detention-call':'front'
    };


    const imageId = game.ending === 'firstEat' && ['normal','guarded','severe','best'].includes(game.stage3?.outcome)
      ? (line.image==='end-waiting-look' ? line.image : game.stage3.outcome==='normal' && (game.stage3.eatingMode==='wait' || (game.stage3.eatingMode==='prompt' && game.stage3.cRefusalShown && game.stage3.cReconsiderationShown && !game.stage3.cIgnoredRefusal)) ? 'end-waiting' : `end-${game.stage3.outcome}`)
      : (line.image || 'normal');


    const installed = ['normal','look','front','aware-no-look','aware-look','aware-front','aware-eating','aware-annoyed-eating','annoyed-away',
      'annoyed-look','annoyed-front','end-normal','end-waiting','end-waiting-look','end-guarded','end-severe','end-best',
      'eating-normal','eating-annoyed','detention-warning'];
    const displayId=installed.includes(imageId) ? imageId : (fallback[imageId]||'normal');
    const forced=game.interaction.pending==='forcedYes';
    showPortrait(forced ? 'detention-warning' : inputPortraitOverride ? (displayId.includes('front')?'annoyed-front':'annoyed-look') : displayId);
    $('speaker').textContent = '';
    $('speaker').hidden = true;
    $('message').textContent = line.who === 'L' ? spoken(line.text) : line.text;
    $('sceneAside').hidden = !line.aside;
    $('sceneAside').textContent = line.aside || '';


    const parts=Array.isArray(line.parts)?line.parts:null;
    $('sceneParts').hidden=!parts;
    $('speaker').hidden = true;
    $('message').hidden=Boolean(parts);
    if(parts) $('sceneParts').replaceChildren(...parts.map(part=>{
      const el=document.createElement('div');
      el.className='scenePart';
      if (game.interaction.pending==='cPlacementConfirm' && part.who==='L' && part.text.startsWith('…………型に')) el.className+=' heart-placement-line';
      el.textContent=part.who==='L'?spoken(part.text):part.text;
      // Emphasize only the authored waiting instruction, never user input or brackets.
      if(game.interaction.pending==='cPlacementConfirm' && part.who==='L') {
        const instruction=part.text==='しばらく、そのままにしておいてください。'
          ? part.text : part.text.startsWith('…………型に') && part.text.endsWith('しばらくそのままにしておいてください。')
            ? 'しばらくそのままにしておいてください。' : null;
        if(instruction){
          const full=spoken(part.text), start=full.lastIndexOf(instruction);
          const bold=document.createElement('strong');bold.textContent=instruction;
          el.textContent=full.slice(0,start);
          el.append(bold,full.slice(start+instruction.length));
        }
      }
      return el;
    }));
    // The next apple beat may be taller than the current one. Measure it in the
    // same grid cell, then keep the prior beat as the measurement after the switch.
    const measure=$('appleMeasure');
    if(measure){
      let reserve=null;
      if(appleAuto){appleLayoutPrior=line;reserve=game.stage3.sequence[game.stage3.index+1];}
      else if(game.ending==='firstEat'&&appleLayoutPrior){reserve=appleLayoutPrior;}
      else appleLayoutPrior=null;
      textBox.classList.toggle('apple-layout',Boolean(reserve));
      measure.hidden=!reserve;
      if(reserve)measure.replaceChildren(...(reserve.parts||[reserve]).map(part=>{
        const el=document.createElement('div');el.className='scenePart';el.textContent=part.who==='L'?spoken(part.text):part.text;return el;
      }));
      else measure.replaceChildren();
    }
    $('freeInputRow').hidden = game.stage === 1;
    $('current').classList.toggle('narration', line.who !== 'L' && !Array.isArray(line.parts));

    $('interestBar').style.width = `${game.l.interest / State.MAX_INTEREST * 100}%`;
    $('suspicionBar').style.width = `${game.l.warning / State.MAX_WARNING * 100}%`;

    const responses = Engine.choices(game).map(choice => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = choice.label;
      button.dataset.answer = choice.id;
      return button;
    });
    $('response').classList.toggle('forced-choice',forced);
    // The rejected option becomes unclickable immediately, then disappears.
    // A timestamp prevents restarting the disappearance on repeated input/reload.
    if(forced && Number.isFinite(d.noGoneAt) && Date.now()-d.noGoneAt<transitionTiming.vanish) {
      const no=document.createElement('button');no.type='button';no.textContent='いいえ';no.disabled=true;
      no.className='vanishing-no';responses.push(no);
      scheduleRender(d.noGoneAt+transitionTiming.vanish);
    } else if(forced && !Number.isFinite(d.noGoneAt)) {
      if(Number.isFinite(d.warningAt))scheduleRender(d.warningAt+transitionTiming.warning);
    }
    if(game.interaction.pending==='ngExit')scheduleRender(d.ngUntil);
    $('response').replaceChildren(...responses);
    // Keep the ordinary actions available and restore a preferred sweet in the input.
    $('response').hidden = responses.length === 0;
    const preferred=Engine.rememberedSweetReoffer?.(game)||null;


    $('rememberedHint').hidden=true;
    $('rememberedHint').textContent='';
    if(preferred && game.ui?.sweetDraftConfirmed!==true) {
      $('sweetname').value=preferred;
      game.ui={...(game.ui||{}),sweetDraft:preferred,sweetDraftConfirmed:false};
    } else if(typeof game.ui?.sweetDraft==='string' && $('sweetname').value!==game.ui.sweetDraft) {
      $('sweetname').value=game.ui.sweetDraft;
    }
    $('detentionQuestionReminder').hidden = true;
    $('controls').hidden = Boolean(game.interaction.pending) || Boolean(game.ending) || (game.stage===3 && ['eating','thinkingBeforeEat'].includes(game.stage3?.phase)) || (!window.LGameC && game.objects.desk !== null);
    $('foodNext').disabled=Date.now()<cAutoReadUntil;
    $('foodNextArea').hidden = !(game.stage===3 && ['eating','thinkingBeforeEat'].includes(game.stage3?.phase) && !game.ending && !appleAuto);


    const bSweetEligible=game.stage===2 && game.objects.desk===null && !game.ending;
    if(game.stage===2 || game.stage===3 || game.ending) {
      $('sweetform').hidden = !bSweetEligible || Boolean(game.interaction.pending) || game.ui?.sweetFormOpen!==true;
    }
    const sweetsLocked=Boolean(game.interaction.pending);
    $('cancel').hidden=false;
    for(const id of ['sweetname','give','cancel']) $(id).disabled=sweetsLocked;
    for(const button of ($('sweetPicks').querySelectorAll?.('button') || [])) button.disabled=sweetsLocked;

    const sweetOnDesk = game.objects.desk;
    const leftover = game.ending === 'firstEat' ? game.stage3?.leftoverSweet : null;
    $('deskStatus').hidden = appleAuto || (!sweetOnDesk && !leftover);
    $('deskStatus').textContent = sweetOnDesk ? `机の上：${sweetOnDesk} ×1` : (leftover ? `机の上：${window.LGameItems.foodInfo(leftover)?.drink?'飲みかけ':'食べかけ'}の${leftover}` : '');
    const cMode=game.stage===3 && game.objects.desk!==null;
    if(typeof $('controls').querySelector==='function') for(const [key,label] of [['talk',cMode?'話す':'話しかける'],['observe',cMode?'観察':'観察する'],['sweet',cMode?'お菓子':'お菓子を渡す']]) {const btn=$('controls').querySelector(`[data-action="${key}"]`);if(btn)btn.textContent=label;}
    const showOutcome=game.ending==='firstEat'||appleAuto;
    $('outcome').hidden = !showOutcome;
    $('replay').disabled=appleAuto;
    const results={normal:'食べてもらえました！',guarded:'なんとか食べてもらえました。',severe:'嫌々食べてもらえましたが、\nもう食べる気はないようです。',best:'食べてもらえました！\nLに喜んでもらえたようです。'};
    const resultText=(results[game.stage3?.outcome]||results.normal).replaceAll('\\n','\n');
    $('outcomeText').textContent = showOutcome ? (window.LGameItems.foodInfo(game.stage3?.eatenSweet)?.drink?resultText.replaceAll('食べて','飲んで').replaceAll('食べる','飲む'):resultText) : '';
    save();
  }

  // Rejected easter eggs are input feedback only, not game events or saved dialogue.
  function clearSweetError(){
    $('sweetError').hidden=true;
    $('sweetError').textContent='食べられません。';
    if(inputPortraitOverride){inputPortraitOverride=false;showPortrait(game.dialogue.last.image||'normal');}
  }
  function dispatch(action, sweet, source) {
    if(transitionLocked())return;
    clearSweetError();
    // Any completed offer or normal action returns to the three main buttons.
    if(game.stage===2 && game.ui?.sweetFormOpen) {
      game.ui={...(game.ui||{}),sweetFormOpen:false};
    }
    mergeCollection();
    Engine.action(game, action, sweet, source, collection.reached.has('best'));
    cLastTick=Date.now();
    if(action!=='observe')cLastObserveAt=-Infinity;
    waitLast=Date.now();
    if(game.stage!==2) $('sweetform').hidden = true;
    render();
  }

  $('controls').addEventListener('click', event => {
    const button = event.target.closest('[data-action]');
    if (!button || button.disabled || $('controls').hidden) return;
    if (button.dataset.action === 'sweet' && game.stage !== 3) {
      // The previously typed sweet is restored across a reload. When L
      // requests an earlier custom sweet, show that name in the same input;
      // the player may still change it or use any of the presets.
      const preferred=Engine.rememberedSweetReoffer?.(game)||null;
      if(preferred && game.ui?.sweetDraftConfirmed!==true) {
        $('sweetname').value=preferred;
      } else if(typeof game.ui?.sweetDraft==='string') {
        $('sweetname').value=game.ui.sweetDraft;
      }
      game.ui={...(game.ui||{}),sweetDraft:$('sweetname').value,sweetFormOpen:game.stage===2};
      clearSweetError();
      if(Engine.finishR17Conversation?.(game)||Engine.finishFullName?.(game)||Engine.finishHappyRejection?.(game))render();
      save();
      $('sweetform').hidden = false;
      return;
    }
    // Account for the elapsed foreground time *before* an observation click
    // resets the dispatch timestamp. If the autonomous cue has become due,
    // render it once and consume this now-stale observation, not a food-next click.
    if(button.dataset.action==='observe' && game.stage===3 && game.stage3?.phase==='placed' && !game.interaction.pending){
      cLastObserveAt=Date.now();
      if(updateCClock())return;
    }
    clearCOperation();
    dispatch(button.dataset.action);
  });

  $('sweetPicks').addEventListener('click', event => {
    const button = event.target.closest('[data-pick]');
    if (button) dispatch('sweet', button.dataset.pick, 'preset');
  });

  if(typeof game.ui?.sweetDraft==='string') $('sweetname').value=game.ui.sweetDraft;
  $('sweetname').addEventListener('input', () => {
    clearSweetError();
    game.ui={...(game.ui||{}),sweetDraft:$('sweetname').value.slice(0,256),sweetDraftConfirmed:true};
    save();
  });
  $('give').addEventListener('click', () => {


    const typed = $('sweetname').value.trim();
    mergeCollection();
    const decision=Engine.classifySweet(typed,collection.reached.has('best'));
    clearSweetError();
    const conversation=Engine.r17ConversationStatus?.(game,decision,collection.reached.has('best'));
    if(conversation){
      if(conversation.available){
        dispatch('sweet',typed,'custom');
      }else if(conversation.message!==null){
        $('sweetError').textContent=conversation.message;
        $('sweetError').hidden=false;
      }
      return;
    }
    const fullNameEvent=decision==='fullName'&&game.stage===2&&!game.memory.events.includes('fullname_reaction');
    if(game.stage===2&&!fullNameEvent&&['light','fullName'].includes(decision)){
      Engine.action(game,'sweet',typed,'custom',collection.reached.has('best'));
      render();
      if(game.interaction.pending==='kiraStop')return;
      $('sweetError').textContent=window.LGameItems.specialMessage(decision,typed);
      $('sweetError').hidden=false;
      if(decision==='light'){
        inputPortraitOverride=true;
        showPortrait((game.dialogue.last.image||'').includes('front')?'annoyed-front':'annoyed-look');
      }
      return;
    }
    if(!['ok','ng','ngSexual','ngDirty'].includes(decision)&&!fullNameEvent){
      $('sweetError').textContent=window.LGameItems.specialMessage(decision,typed)||'食べられません。';
      $('sweetError').hidden=false;
      if(decision==='light'){
        inputPortraitOverride=true;
        showPortrait((game.dialogue.last.image||'').includes('front')?'annoyed-front':'annoyed-look');
      }
      return;
    }
    game.ui={...(game.ui||{}),sweetDraft:typed,sweetDraftConfirmed:false};
    dispatch('sweet', typed || 'チョコレート', typed ? 'custom' : 'preset');
  });
  $('cancel').addEventListener('click', () => {
    clearSweetError();

    if(game.stage===2){
      game.ui={...(game.ui||{}),sweetFormOpen:false};
      save();
    }
    $('sweetform').hidden = true;
  });

  function answerClick(event) {
    const button = event.target.closest('[data-answer]');
    if (!button || button.disabled || transitionLocked()) return;
    if(game.room==='detained') {
      if(Date.now()<detentionAnswerReadyAt)return;
      // Real pointer clicks must begin on this exact answer after the guard.
      // Keyboard/assistive-technology clicks (detail 0) remain available.
      if(typeof window.PointerEvent==='function'&&event.detail>0&&detentionAnswerPress!==button)return;
      detentionAnswerPress=null;
      if(updateWait())return;
    }
    Engine.answer(game, button.dataset.answer);
    cLastTick=Date.now();
    waitLast=Date.now();
    render();
  }
  $('response').addEventListener('click', answerClick);
  $('foodNext').addEventListener('click', () => {
    if($('foodNextArea').hidden || Date.now()<cAutoReadUntil)return;
    dispatch('continue');
  });
  $('detainedChoices').addEventListener('pointerdown', event => {
    detentionAnswerPress=Date.now()>=detentionAnswerReadyAt?event.target.closest('[data-answer]'):null;
  });
  $('detainedChoices').addEventListener('pointercancel', () => {detentionAnswerPress=null;});
  $('detainedChoices').addEventListener('click', answerClick);
  $('detainedActions').addEventListener('click', event => {
    const button=event.target.closest('[data-detained-action]');
    if (!button) return;
    dispatch(button.dataset.detainedAction);
  });

  function returnToIntro(){
    cancelReport();clearSweetError();
    game=Engine.fresh();appleLayoutPrior=null;cLastObserveAt=-Infinity;cAutoReadUntil=0;
    $('sweetform').hidden=true;$('sweetname').value='';
    $('intro').hidden=false;
    try{localStorage.removeItem(SAVE_KEY);sessionStorage.removeItem(STARTED_KEY);}catch(_){ /* private mode */ }
    render();window.scrollTo?.(0,0);
  }
  // The adopted SUGAR packet opens briefly on ordinary touch taps.
  const catalogLink=$('catalogAccess');
  if(catalogLink){
    let touch=false;
    catalogLink.addEventListener('pointerdown',e=>{touch=e.pointerType==='touch';if(touch)catalogLink.classList.add('touching');});
    catalogLink.addEventListener('pointercancel',()=>{touch=false;catalogLink.classList.remove('touching');});
    catalogLink.addEventListener('click',e=>{
      if(!touch||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey||e.button!==0||window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
      e.preventDefault();touch=false;setTimeout(()=>window.location.assign(catalogLink.href),350);
    });
    if(typeof window.addEventListener==='function')window.addEventListener('pageshow',()=>{touch=false;catalogLink.classList.remove('touching');});
  }
  $('loopToggle').addEventListener('click',()=>{
    if($('intro').hidden||!canSelectLoop()||collection.reached.size===0)return;
    selectLoop(!loopSelected);renderCollection();
  });
  $('closeReport').addEventListener('click',()=>{if(reportCanClose)finishReport();});

  $('reset').addEventListener('click', () => {
    if(game.room==='detained'&&game.detention.phase!=='ended'){
      if(game.detention.phase==='report'||alertOpen)return;
      if(updateWait())return;
      alertOpen=true;
      const before=Date.now();cancelSceneTimer();
      try{window.alert('「お前にその権限はない。」');}finally{
        alertOpen=false;waitLast=Date.now();
        if(game.detention.phase==='entry'&&Number.isFinite(game.detention.firstActionAt))game.detention.firstActionAt+=Date.now()-before;
        if(game.detention.beatPhase===game.detention.phase&&Number.isFinite(game.detention.beatUntil))game.detention.beatUntil+=Date.now()-before;
        render();
      }
      return;
    }
    if(appleEndingPending())return;
    if(game.room==='detained'&&game.detention.phase==='ended'&&['detention','secret'].includes(game.ending)){
      const ending=completedEnding();
      const dialog=$('detentionEndDialog');
      if(typeof dialog.showModal==='function'){if(!dialog.open)dialog.showModal();return;}
      // Fallback for browsers without native dialog support.
      if(!confirm(ending.type+'\n'+ending.title+'\nENDING '+normalEndingCount()+' / 5\n\n最初から遊びますか？'))return;
      returnToIntro();return;
    }
    const dialog=$('resetDialog');
    if(typeof dialog.showModal==='function'){
      if(!dialog.open){clearCOperation();dialog.showModal();}
      return;
    }
    // Older browsers without HTML dialog support keep the original confirmation.
    if (!confirm('最初から始めますか？')) return;
    returnToIntro();
  });

  function closeResetDialog(restart=false){
    const dialog=$('resetDialog');
    if(!dialog.open)return;
    dialog.close();clearCOperation();waitLast=Date.now();
    const deferred=resetRenderDeferred;resetRenderDeferred=false;
    if(restart)returnToIntro();
    else if(deferred)render();
  }
  $('resetBack').addEventListener('click',()=>closeResetDialog());
  $('resetRestart').addEventListener('click',()=>closeResetDialog(true));
  $('resetDialog').addEventListener('cancel',event=>{event.preventDefault();closeResetDialog();});

  $('detentionEndBack').addEventListener('click',()=>{const dialog=$('detentionEndDialog');if(dialog.open)dialog.close();});
  $('detentionEndRestart').addEventListener('click',()=>{const dialog=$('detentionEndDialog');if(!dialog.open)return;dialog.close();returnToIntro();});

  $('startGame').addEventListener('click', () => {
    if(canSelectLoop()){
      mergeCollection();
      const enabled=loopSelected&&collection.reached.size>0;
      game.ui={...(game.ui||{}),runStarted:true,loopMode:enabled,reportShortcut:enabled&&collection.reportExperienced};
    }
    $('intro').hidden = true;
    waitLast=Date.now();cLastTick=Date.now();
    try { sessionStorage.setItem(STARTED_KEY, '1'); } catch (_) { /* private mode */ }
    render();
  });

  try {
    if (sessionStorage.getItem(STARTED_KEY) === '1') {
      $('intro').hidden = true;
      if(canSelectLoop())game.ui={...(game.ui||{}),runStarted:true,loopMode:false,reportShortcut:false};
    }
  } catch (_) { /* private mode */ }

  $('continueDetention').addEventListener('click', () => dispatch('beginDetentionFade'));

  $('replay').addEventListener('click', () => {
    if(game.ending==='firstEat')returnToIntro();
  });


  let waitLastSave=Date.now();
  function updateWait(){
    const now=Date.now(),elapsed=Math.max(0,now-waitLast);waitLast=now;
    if(alertOpen||document.visibilityState!=='visible'||!$('intro').hidden||game.room!=='detained'||game.detention.phase!=='question')return false;
    if(Engine.detentionWait(game,elapsed)){render({autonomousSpeech:true});return game.detention.phase!=='question';}
    if(now-waitLastSave>=1000){save();waitLastSave=now;}return false;
  }
  if(typeof setInterval==='function')setInterval(updateWait,250);
  // C: protect a genuine operation from the autonomous wait transition.
  // No state/score changes; idle time resumes on release/cancel. Never block
  // merely for hover/focus: waiting after a refusal must still be possible.
  let cLastTick=Date.now(),cLastSave=Date.now();
  let cLastObserveAt=-Infinity,cAutoReadUntil=0;
  const cPointers=new Set(),cKeys=new Set();
  let cReleaseUntil=0;
  function cControlEvent(event){
    const button=event.target.closest?.('[data-action]');
    return game.room==='desk' && game.stage===3 && game.stage3?.phase==='placed' &&
      !game.interaction.pending && !game.ending && $('intro').hidden &&
      !$('controls').hidden && button && !button.disabled && button.dataset.action!=='observe';
  }
  function releaseCOperation(){
    cLastTick=Date.now();
    cReleaseUntil=cLastTick+350; // allow the associated touch/click to dispatch
  }
  function clearCOperation(){
    cPointers.clear();cKeys.clear();cReleaseUntil=0;cLastTick=Date.now();
  }
  $('controls').addEventListener('pointerdown',event=>{
    if(event.button===0 && cControlEvent(event)){
      cPointers.add(event.pointerId);cLastTick=Date.now();
    }
  });
  $('controls').addEventListener('keydown',event=>{
    if((event.key===' '||event.key==='Enter') && cControlEvent(event)){
      cKeys.add(event.key);cLastTick=Date.now();
    }
  });
  $('controls').addEventListener('focusout',()=>{
    if(cKeys.size){cKeys.clear();releaseCOperation();}
  });
  if(typeof window.addEventListener==='function'){
    window.addEventListener('pointerup',event=>{if(cPointers.delete(event.pointerId))releaseCOperation();},true);
    window.addEventListener('pointercancel',event=>{if(cPointers.delete(event.pointerId))releaseCOperation();},true);
    window.addEventListener('keyup',event=>{if(cKeys.delete(event.key))releaseCOperation();},true);
    window.addEventListener('blur',clearCOperation);
  }
  function updateCClock(){
    const now=Date.now(),elapsed=Math.max(0,now-cLastTick);cLastTick=now;
    if(cAutoReadUntil && now>=cAutoReadUntil){cAutoReadUntil=0;$('foodNext').disabled=false;}
    if(resetDialogOpen()||document.visibilityState!=='visible'||!$('intro').hidden) return;
    if(game.stage!==3||game.ending||game.room!=='desk') return;
    if(game.stage3?.phase==='placed' && !game.interaction.pending &&
       (cPointers.size || cKeys.size || now<cReleaseUntil)) return;
    // An apple follow-up continues the existing conversation, not a new unsolicited cue.
    const continuingAppleLine=appleEndingPending();
    const wasPlaced=game.stage3?.phase==='placed';
    if(Engine.stage3Tick(game,elapsed)) {
      // The new central watch button can occupy the old observation button's
      // position. Protect the first automatic cue from the tail of a burst.
      if(wasPlaced && now-cLastObserveAt<=window.LGameC.TECH_TIMING.observeHold){
        cAutoReadUntil=now+window.LGameC.TECH_TIMING.observeHold;
      }
      render({autonomousSpeech:!continuingAppleLine});return true;
    }
    if(game.stage3?.sequence?.[game.stage3.index]?.appleAuto || now-cLastSave>=4000) {save();cLastSave=now;}
    return false;
  }
  if(typeof setInterval === 'function')setInterval(updateCClock,500);
  if (typeof document.addEventListener === 'function') document.addEventListener('visibilitychange', () => {
    clearCOperation();waitLast=Date.now();
    if(document.visibilityState === 'visible' && !$('intro').hidden){renderCollection();return;}
    if (document.visibilityState !== 'visible') return;
    if(resetDialogOpen()){resetRenderDeferred=true;return;}
    if (Engine.detainedTick(game)) render({autonomousSpeech:true});
    else if(game.room==='detentionNotice'||['forcedYes','ngExit'].includes(game.interaction.pending))render();
  });
  if (typeof window.addEventListener === 'function') window.addEventListener('pagehide',()=>{if(game.room==='detained'||game.stage3?.sequence?.[game.stage3.index]?.appleAuto||(game.stage===3&&game.stage3?.phase==='placed'))save();});
  if (typeof window.addEventListener === 'function') window.addEventListener('pageshow', () => {
    waitLast=Date.now();cLastTick=Date.now();
    if(resetDialogOpen()){resetRenderDeferred=true;return;}
    if(!$('intro').hidden){renderCollection();return;}
    if (Engine.detainedTick(game)) render({autonomousSpeech:true});
    else if(game.room==='detentionNotice'||['forcedYes','ngExit'].includes(game.interaction.pending))render();
  });
  render();
  document.documentElement?.classList.remove('restoring-scene');
  warmLater();
})();
