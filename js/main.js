/* ブラウザUI、操作受付、保存と復帰、タイマー管理。ゲームの進行は engine.js に委譲する。 */
(function () {
  'use strict';

  // UI / persistence only. All game decisions belong to engine.js.
  const Engine = window.LGameEngine;
  const State = window.LGameState;
  const $ = id => document.getElementById(id);
  const SAVE_KEY = window.LGameC ? 'lproto_DETENTION_NINTH_20261127_p1' : 'lproto_v13_5_53_check'; // 保存キーは互換性のため固定する。
  const STARTED_KEY = window.LGameC ? 'lv_DETENTION_NINTH_20261127_started' : 'lv13_5_53_check_started';

  let game;
  try {
    game = State.ensureStage3(State.migrate(JSON.parse(localStorage.getItem(SAVE_KEY))));
  } catch (_) { /* The browser may have an invalid or unavailable save. */ }
  if (!State.isValid(game)) game = Engine.fresh();

  function save() {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(game)); } catch (_) { /* private mode */ }
  }

  let sceneTimer = null;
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
  function cancelReport(){
    if(reportFrame!==null && typeof cancelAnimationFrame==='function')cancelAnimationFrame(reportFrame);
    reportFrame=null;reportActive=false;$('detentionReport').hidden=true;
  }
  function renderReport(){
    if(reportActive)return;
    reportActive=true;
    $('play').hidden=true;$('detained').hidden=true;$('detentionReport').hidden=false;
    $('reset').hidden=true; $('detentionRecord').textContent='';$('detentionSignature').textContent='';
    const report=$('detentionReport'), body=game.detention.reportText, sig='q.e.d.\n.... L', all=body+sig;
    const verdict=body.indexOf('RELEASE : DENIED'), timeline=[];let elapsed=0;
    for(let i=0;i<all.length;i++){
      let interval=6;
      if(i>=verdict&&i<body.length){interval=40;if(i===verdict)interval+=200;}
      if(i>=body.length&&i<body.length+6){interval=180;if(i===body.length)interval+=250;}
      if(i===body.length+6)interval=250;
      elapsed+=interval;timeline.push(elapsed);
    }
    const hold=Math.max(12000,Math.round((all.trim().match(/\S+/g)||[]).filter(w=>/[\p{L}\p{N}]/u.test(w)).length/82*16)*1000);
    let shown=0, elapsedVisible=0, last=null, blinkStart=null;
    report.scrollTop=0;
    const tick=now=>{
      if(!reportActive||game.detention.phase!=='report')return;
      if(last!==null&&document.visibilityState==='visible'&&$('intro').hidden)elapsedVisible+=Math.min(Math.max(0,now-last),100);
      last=now;
      let n=shown;while(n<timeline.length&&timeline[n]<=elapsedVisible)n++;
      if(n!==shown){shown=n;$('detentionRecord').textContent=body.slice(0,n);$('detentionSignature').textContent=sig.slice(0,Math.max(0,n-body.length));report.scrollTop=report.scrollHeight;}
      if(shown===timeline.length&&blinkStart===null){
        blinkStart=elapsedVisible;$('detentionSignature').textContent=sig.slice(0,-1);
        const l=document.createElement('span');l.className='detention-report-blink';l.textContent='L';$('detentionSignature').append(l);report.scrollTop=report.scrollHeight;
      }
      if(blinkStart!==null&&elapsedVisible-blinkStart>=hold){cancelReport();Engine.action(game,'advanceEnding');render();window.scrollTo?.(0,0);return;}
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


  function spoken(text) {
    const content=String(text ?? '');
    return content.startsWith('「') && content.endsWith('」')
      ? content : `「${content}」`;
  }

  const transitionTiming=Engine.DETENTION_TIMING;
  function transitionLocked() {
    return game.room==='detentionNotice' && game.detention.phase==='fade' ||
      game.room==='detained' && Date.now() < (game.detention.revealUntil||0);
  }
  function scheduleRender(at) {
    if(!$('intro').hidden)return;
    sceneTimer=setTimeout(()=>{sceneTimer=null;render();},Math.max(0,at-Date.now()));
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


    const textBox=$('current');
    const ordinaryCue=autonomousSpeech && game.room==='desk' && line.who==='L' && !Array.isArray(line.parts);
    if(ordinaryCue){
      textBox.classList.toggle('l-autonomous-utterance',false);
      void textBox.offsetWidth;
    }
    textBox.classList.toggle('l-autonomous-utterance',ordinaryCue);

    $('reset').hidden = (game.ending === 'firstEat' && game.room === 'desk') || (game.room==='detained' && d.phase==='report');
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
      'end-normal':'normal','end-waiting':'normal','end-guarded':'look','end-severe':'normal','end-best':'look',
      'stage4-warm':'look','stage4-happy':'look',
      'detention-warning':'front','detention-room':'front','detention-call':'front'
    };


    const imageId = game.ending === 'firstEat' && ['normal','guarded','severe','best'].includes(game.stage3?.outcome)
      ? (game.stage3.outcome==='normal' && (game.stage3.eatingMode==='wait' || (game.stage3.eatingMode==='prompt' && game.stage3.cRefusalShown && game.stage3.cReconsiderationShown && !game.stage3.cIgnoredRefusal)) ? 'end-waiting' : `end-${game.stage3.outcome}`)
      : (line.image || 'normal');


    const installed = ['normal','look','front','aware-no-look','annoyed-away',
      'annoyed-look','annoyed-front','end-normal','end-waiting','end-guarded','end-severe','end-best',
      'eating-normal','eating-annoyed','detention-warning'];
    const displayId=installed.includes(imageId) ? imageId : (fallback[imageId]||'normal');
    const forced=game.interaction.pending==='forcedYes';
    $('portrait').src = `images/${forced ? 'detention-warning' : displayId}.png`;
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
      el.textContent=part.who==='L'?spoken(part.text):part.text;
      return el;
    }));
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
    $('foodNextArea').hidden = !(game.stage===3 && ['eating','thinkingBeforeEat'].includes(game.stage3?.phase) && !game.ending);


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
    $('deskStatus').hidden = !sweetOnDesk && !leftover;
    $('deskStatus').textContent = sweetOnDesk ? `机の上：${sweetOnDesk} ×1` : (leftover ? `机の上：食べかけの${leftover}` : '');
    const cMode=game.stage===3 && game.objects.desk!==null;
    if(typeof $('controls').querySelector==='function') for(const [key,label] of [['talk',cMode?'話す':'話しかける'],['observe',cMode?'観察':'観察する'],['sweet',cMode?'お菓子':'お菓子を渡す']]) {const btn=$('controls').querySelector(`[data-action="${key}"]`);if(btn)btn.textContent=label;}
    $('outcome').hidden = game.ending !== 'firstEat';
    const results={normal:'食べてもらえました！',guarded:'なんとか食べてもらえました。',severe:'嫌々食べてもらえましたが、\nもう食べる気はないようです。',best:'食べてもらえました！\nLに喜んでもらえたようです。'};
    $('outcomeText').textContent = game.ending === 'firstEat' ? (results[game.stage3?.outcome]||results.normal).replaceAll('\\n','\n') : '';
    save();
  }

  function dispatch(action, sweet, source) {
    if(transitionLocked())return;
    // Any completed offer or normal action returns to the three main buttons.
    if(game.stage===2 && game.ui?.sweetFormOpen) {
      game.ui={...(game.ui||{}),sweetFormOpen:false};
    }
    Engine.action(game, action, sweet, source);
    waitLast=Date.now();
    if(game.stage!==2) $('sweetform').hidden = true;
    render();
  }

  $('controls').addEventListener('click', event => {
    const button = event.target.closest('[data-action]');
    if (!button) return;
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
      save();
      $('sweetError').hidden=true;
      $('sweetform').hidden = false;
      return;
    }
    dispatch(button.dataset.action);
  });

  $('sweetPicks').addEventListener('click', event => {
    const button = event.target.closest('[data-pick]');
    if (button) dispatch('sweet', button.dataset.pick, 'preset');
  });

  if(typeof game.ui?.sweetDraft==='string') $('sweetname').value=game.ui.sweetDraft;
  $('sweetname').addEventListener('input', () => {
    $('sweetError').hidden=true;
    game.ui={...(game.ui||{}),sweetDraft:$('sweetname').value.slice(0,256),sweetDraftConfirmed:true};
    save();
  });
  $('give').addEventListener('click', () => {


    const typed = $('sweetname').value.trim();
    if(Engine.classifySweet(typed)==='invalid'){
      $('sweetError').hidden=false;return;
    }
    $('sweetError').hidden=true;
    game.ui={...(game.ui||{}),sweetDraft:typed,sweetDraftConfirmed:false};
    dispatch('sweet', typed || 'チョコレート', typed ? 'custom' : 'preset');
  });
  $('cancel').addEventListener('click', () => {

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
    waitLast=Date.now();
    render();
  }
  $('response').addEventListener('click', answerClick);
  $('foodNext').addEventListener('click', () => dispatch('continue'));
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
    if (!confirm('最初から始めますか？')) return;
    cancelReport();
    game = Engine.fresh();
    $('intro').hidden = false;
    try {
      localStorage.removeItem(SAVE_KEY);
      sessionStorage.removeItem(STARTED_KEY);
    } catch (_) { /* private mode */ }
    render();
  });

  $('startGame').addEventListener('click', () => {
    $('intro').hidden = true;
    waitLast=Date.now();
    try { sessionStorage.setItem(STARTED_KEY, '1'); } catch (_) { /* private mode */ }
    render();
  });

  try {
    if (sessionStorage.getItem(STARTED_KEY) === '1') $('intro').hidden = true;
  } catch (_) { /* private mode */ }

  $('continueDetention').addEventListener('click', () => dispatch('beginDetentionFade'));

  $('replay').addEventListener('click', () => {
    game = Engine.fresh();
    render();
  });


  let waitLastSave=Date.now();
  function updateWait(){
    const now=Date.now(),elapsed=Math.max(0,now-waitLast);waitLast=now;
    if(alertOpen||document.visibilityState!=='visible'||!$('intro').hidden||game.room!=='detained'||game.detention.phase!=='question')return false;
    if(Engine.detentionWait(game,elapsed)){render({autonomousSpeech:true});return game.detention.phase!=='question';}
    if(now-waitLastSave>=1000){save();waitLastSave=now;}return false;
  }
  if(typeof setInterval==='function')setInterval(updateWait,250);
  let cLastTick=Date.now(),cLastSave=Date.now();
  if(typeof setInterval === 'function') setInterval(() => {
    const now=Date.now(),elapsed=Math.max(0,now-cLastTick);cLastTick=now;
    if(document.visibilityState!=='visible'||!$('intro').hidden) return;
    if(game.stage!==3||game.ending||game.room!=='desk') return;
    if(Engine.stage3Tick(game,elapsed)) render({autonomousSpeech:true});
    else if(now-cLastSave>=4000) {save();cLastSave=now;}
  },500);
  if (typeof document.addEventListener === 'function') document.addEventListener('visibilitychange', () => {
    waitLast=Date.now();
    if (document.visibilityState !== 'visible' || !$('intro').hidden) return;
    if (Engine.detainedTick(game)) render({autonomousSpeech:true});
    else if(game.room==='detentionNotice'||['forcedYes','ngExit'].includes(game.interaction.pending))render();
  });
  if (typeof window.addEventListener === 'function') window.addEventListener('pagehide',()=>{if(game.room==='detained')save();});
  if (typeof window.addEventListener === 'function') window.addEventListener('pageshow', () => {
    waitLast=Date.now();
    if(!$('intro').hidden)return;
    if (Engine.detainedTick(game)) render({autonomousSpeech:true});
    else if(game.room==='detentionNotice'||['forcedYes','ngExit'].includes(game.interaction.pending))render();
  });
  render();
})();
