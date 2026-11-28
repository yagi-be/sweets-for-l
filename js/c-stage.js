/* C段階：机への差し入れ、関係評価、待機、食事演出、結果。 */
(function (root) {
  'use strict';
  const TECH_TIMING = Object.freeze({ curious: 18000, ready: 36000, eat: 40000 });
  function n(x) { return Math.max(0, Number(x)||0); }
  function event(s, name) { if (!s.memory.events.includes(name)) s.memory.events.push(name); }
  function line(s, who, text, image='normal',parts=null) {
    const entry={who,text,image};if(parts)entry.parts=parts; s.dialogue.last=entry; s.dialogue.log.push(entry);
    if (s.dialogue.log.length>30) s.dialogue.log.shift();
  }
  function format(text,name) { return text.replaceAll('{お菓子}',()=>name||'お菓子'); }
  function food(s) { return s.objects.desk || s.stage3?.eatenSweet || 'お菓子'; }
  const script={


    c00Placed:'お菓子を机の端に置いた。',
    c00L:'しばらく、そのままにしておいてください。',
    c00Return:'そういうと、Lはまた仕事に戻った。',


    ordinary:'なにか気になる事でも？もしかして{お菓子}の話ですか？',
    afterRefusalOpen:'何ですか。また{お菓子}の話ですか？',
    reconsiderTalkOpen:'まだ何か？',
    guardedTalkOpen:'{お菓子}は受け取りましたし、もう話す事はないはずですが？',
    guardedTalkReply:'仕事中です。あとにしてください。',
    normalTalkReply:'きいてますよ。{お菓子}以外の話題でお願いします。',
    friendlyTalkOpen:'なにか気になる事でも？もしかして{お菓子}の話ですか？',
    friendlyTalkReply:'きいてますよ。どうしましたか？',

    coercedGuardedOpen:'………本当にしつこいですね……',
    early:'{お菓子}を食べるかどうかは私が判断します。',
    repeat:'急かしたところで結果は変わりませんよ。',


    ready:'またですか……あなたもめげませんね。\nいいでしょう。食べない理由もありませんしね。',

    firstAccepted:'いいでしょう。食べない理由もありませんしね。',
    working:'Lは仕事を続けている。',
    curious:'Lはちらちら机の端の{お菓子}を見ている。気にはなっているようだ。',
    observeReady:'Lは仕事の手を止め、{お菓子}に視線を向けた。',
    stare:'私が食べるまでそうしてるつもりですか？',
    withdrawReady:'もう下げるんですか。',
    withdrawKeep:'{お菓子}をそのまま机に置いておいた。',
    withdrawEarly:'{お菓子}を机から下げた。Lは仕事を続けている。',
    waitLine:'まだ待っていたんですか。',
    bestWaitLine:'まだ待っていたんですね。',
    normalAfter:'「これで満足ですか」とでも言いたげにこちらを見ながら食べ終え、また仕事に戻った。',
    guardedStart:'Lは少し考えてから、不本意そうに{お菓子}を手に取った。',
    guardedBite:'Lは気乗りしない様子で{お菓子}を突いたあと、少しだけ食べた。',
    guardedSmall:'Lは{お菓子}を少しだけ口にした。',
    guardedLeft:'食べかけのお菓子が机に残された。',
    guardedLine:'これであなたを信用したわけではありません。\n勘違いしないでください。',
    severeStart:'Lは眉間に皺を寄せ、{お菓子}を手に取り、黙ったまま食べ終えた。',

    severeLine:'気が済みましたか？\nこれ以上、あなたに付き合うつもりはありません。\n今後は勧めないでください。',
    bestEat:'Lは{お菓子}を手に取り、口に運んだ。\nそのまま手を止めることなく食べ進めている。',
    bestAfter:'食べ終えると、こちらに目を向けた。',
    bestLine:'ご馳走様でした。また持ってきてもいいですよ。',
    typedAfter:'悪くないですね。あなたが熱心に勧める理由が少しわかりました。',
    bestTypedLine:'美味しかったです。\nあなたが熱心に勧める理由が少しわかりました。\nまた持ってきてもいいですよ。',

    normalMotiveHungry:'今回は、あなたの読みが当たったようですね。',
    normalMotiveFriend:'仲良くなれたかどうかの判断は、あなたに任せます。',
    normalMotiveWatch:'ちゃんと見ていましたか？',
    bestMotiveHungry:'実はちょうど{お菓子}が欲しいと思ってました。よく気がつきましたね。',
    bestMotiveFriend:'最初に話した頃よりは、仲良くなれたかもしれませんね。',
    bestMotiveWatch:'ちゃんと見てましたよね……？期待には応えられましたか？',
  };


  function permissionGazeTier(s) {
    const tone=talkTone(s), c=s.stage3||{};
    if(tone==='guarded')return 'annoyed-away';
    if(c.b07Urged)return 'normal';
    // Strong rapport requires independent evidence beyond the two meter values.
    const exceptional=tone==='friendly' && n(s.l.interest)===4 &&
      n(s.l.warning)===0 && n(s.progress.insisted)===0 && rapportB(s);


    if(exceptional)return assessment(s)==='best' ? 'normal' : 'front';
    // Neutral interest determines whether L looks towards the desk or continues working.
    if(tone==='friendly' || (n(s.l.interest)>=2 && n(s.l.warning)<=1 && deepB(s)))
      return 'look';
    return 'normal';
  }


  function deskPlacementImage(s) {
    return talkTone(s)==='guarded' ? 'annoyed-away' : 'normal';
  }
  // B permission preview uses a copy; no original game state is touched.
  function placementPreviewState(s) {
    const future={
      ...s,
      stage:3,
      objects:{...s.objects,desk:s.objects.offer},
      interaction:{...s.interaction},
      memory:{...s.memory,events:[...s.memory.events]}
    };
    init(future); // preserves B07 urging and any prior C withdrawal snapshot
    return future;
  }
  function permissionPlacementPreviewImage(s) {
    return deskPlacementImage(placementPreviewState(s));
  }
  function permissionGazePreviewImage(s) {
    return permissionGazeTier(placementPreviewState(s));
  }
  function deskPlacementParts(name) {
    return [
      {who:'状況',text:format(script.c00Placed,name)},
      {who:'L',text:script.c00L},
      {who:'状況',text:script.c00Return}
    ];
  }
  function newStage() {return {
    phase:'placed',intent:'working',activeMs:0, beatMs:0, thoughtMs:0, sequence:[],index:0,
    withdrew:0,earlyUrges:0,ignoredExplicitRefusals:0,rushed:0,stared:false,

    cUrgeAttempts:0,cRefusalShown:false,cIgnoredRefusal:0,
    cCuriousShown:false,cTalkTone:null,
    cRespectShown:false,cReconsiderationShown:false,cAcceptanceMode:null,
    cLegacyUrgeUnknown:false,
    eatingMode:null,outcome:null,eatenSweet:null,leftoverSweet:null,typedReward:false,
    b07Urged:false, choiceOpen:false, politeContact:false, idleMs:0
  };}
  function ensure(s) {
    const old=s.stage3||{};
    if (s.stage!==3 || s.objects.desk===null || s.ending) return;
    if (!['working','curious','ready'].includes(old.intent) && old.phase!=='eating') {
      s.stage3=Object.assign(newStage(),old,{phase:'placed',intent:'working',activeMs:0,beatMs:0,sequence:[],index:0});
    } else s.stage3=Object.assign(newStage(),old);


    if (!Object.hasOwn(old,'cUrgeAttempts') && (old.earlyUrges||old.ignoredExplicitRefusals)) {
      s.stage3.cLegacyUrgeUnknown=true;
      s.stage3.cIgnoredRefusal=Math.max(0,old.ignoredExplicitRefusals||0);
      s.stage3.cRefusalShown=Boolean(old.earlyUrges);
    }
    // Restored saves require observable reconsideration before accepting a repeated request.
    if(s.stage3.phase!=='eating')
      s.stage3.intent=s.stage3.cReconsiderationShown?'ready':s.stage3.cCuriousShown?'curious':'working';
    if (String(s.interaction.pending||'').startsWith('stage3')) s.interaction.pending=null;


    const c=s.stage3;
    if(c.phase==='eating' && c.outcome==='normal' && c.eatingMode==='prompt' &&
       Array.isArray(c.sequence) && c.sequence.length>2 &&
       c.sequence[0]?.image==='look' && !c.sequence[0]?.parts) {
      const oldIndex=n(c.index);
      c.sequence=eatingBeats(s,'prompt','normal');
      c.index=0;
      // Before the bite, show the canonical combined acceptance/eating beat.
      // At or after the bite, preserve the already-displayed screen on load;
      // the next click proceeds directly to the canonical final beat.
      if(oldIndex<2)presentBeat(s,0);
    }

  }
  function init(s) {
    const last=s.memory.cWithdrawnSnapshot;
    s.stage3=newStage();
    // Replacing the same sweet does not erase interest or earlier pressure.
    if(last) {
      // Pressure and first requests survive removal, even if the sweet changes.
      // The observable reconsideration must be earned anew after re-placement.
      s.stage3.earlyUrges=last.earlyUrges||0;
      s.stage3.ignoredExplicitRefusals=last.ignoredExplicitRefusals||0;
      s.stage3.cUrgeAttempts=last.cUrgeAttempts||0;
      s.stage3.cIgnoredRefusal=last.cIgnoredRefusal ?? (last.ignoredExplicitRefusals||0);
      s.stage3.cRefusalShown=Boolean(last.cRefusalShown ?? last.earlyUrges);
      s.stage3.cLegacyUrgeUnknown=Boolean(last.cLegacyUrgeUnknown ||
        (!Object.hasOwn(last,'cUrgeAttempts') && (last.earlyUrges||last.ignoredExplicitRefusals)));
      s.stage3.stared=Boolean(last.stared);
      if(last.name===s.objects.desk) {
        s.stage3.politeContact=Boolean(last.politeContact);
        // Restoring unspent time is allowed only for L's self-initiated wait.
        s.stage3.activeMs=last.activeMs||0;
      }
    }
    // Withdrawal/replacement retains coercion but cannot restore a stale
    // time-based 'ready' sign from an old snapshot.
    s.stage3.intent='working';
    s.stage3.b07Urged=Boolean(s.memory.events.includes('b07_now_asked'));
    s.interaction.pending=null;
    event(s,'desk_placed');
  }
  function assessment(s) {
    const c=s.stage3; const events=s.memory.events;
    if (s.room==='detained'||s.ending==='detention') return 'detention';
    const pushes=n(s.progress.insisted), w=n(s.l.warning);
    const lastWarning=events.includes('interview_released');
    const ignored=Math.max(n(c.cIgnoredRefusal),n(c.ignoredExplicitRefusals));
    // The final warning's detention transition is owned by engine.js.
    // Serious A/B history plus repeated C coercion escalates to severe.
    // C pressure alone can end in guarded; it is not a route to a good ending.
    const seriousPast=pushes>=1 || w>=2 || events.includes('high_warning_reached') ||
      Boolean(s.memory.behavior?.contradictionEstablished);
    if ((lastWarning && ignored>=1) || ignored>=3 ||
        (ignored>=2 && seriousPast) ||
        (pushes>=2 && ignored>=1) || (pushes>=3 && w>=4)) return 'severe';
    // A single early push can be assessed as corrected behavior ONLY when L
    // has actually witnessed the withdrawal and acknowledged it in B05.
    // Preserve all stronger distrust, warning history, and C-stage pressure.
    const recoveredPush = pushes===1 && !lastWarning && w<=1 &&
      !events.includes('high_warning_reached') &&
      !Boolean(s.memory.behavior?.contradictionEstablished) &&
      (events.includes('stage2_post_push_calm_observed') ||
       events.includes('stage2_post_push_calm_talk')) &&
      events.includes('stage2_respect_acknowledged') &&
      ignored===0 && !c.cLegacyUrgeUnknown;
    if (lastWarning || (pushes>0 && !recoveredPush) || ignored>0 || w>=3 ||
        events.includes('high_warning_reached') ||
        Boolean(s.memory.behavior?.contradictionEstablished)) return 'guarded';
    const f=s.memory.answers?.motiveFollowup;
    const thoughtful=['sugar','glad','happy','curious','forSweet'].includes(f);
    // Each point of optional evidence must represent a distinct discovery or
    // choice. The B05 spoken evaluation and its desk aside occur in ONE action;
    // similarly, coffee-with-sugar and sugar_observed can arise together.
    // They must not inflate the score by counting two flags for one beat.
    // Free input / trying a different sweet are optional bonuses, not gates.
    const foodExploration=(s.memory.customOffers?.order?.length||0)>0 ||
      (s.memory.stage2?.distinct?.length||0)>=2;
    const extraEvidence = [
      events.includes('sugar_observed'),               // sugar discovery
      events.includes('desk_hint_observed'),          // first observed glance
      events.includes('stage2_respect_acknowledged'), // optional B05 assessment
      events.includes('stage2_talk_fallback_once'),   // additional conversation
      foodExploration                                // food exploration
    ].filter(Boolean).length;


    const deepEngagement = events.includes('stage2_motive_pause_observed') ||
      (s.memory.customOffers?.order?.length||0)>0 ||
      (s.memory.stage2?.distinct?.length||0)>=2;
    const best=n(s.l.interest)>=3 && w<=1 && pushes===0 &&
      Boolean(s.progress.motiveFollowupAnswered) &&
      events.includes('stage2_refusal_respected') && thoughtful &&
      (extraEvidence>=3 || (foodExploration && extraEvidence>=2)) &&
      deepEngagement && !c.stared && n(c.cUrgeAttempts)===0 &&
      !c.cLegacyUrgeUnknown && n(c.earlyUrges)===0;
    return best?'best':'normal';
  }
  function has(s,name) {return s.memory.events.includes(name);}
  function recoveredBPush(s) {
    return n(s.progress.insisted)===1 && s.l.warning<=1 &&
      !has(s,'high_warning_reached') &&
      !Boolean(s.memory.behavior?.contradictionEstablished) &&
      (has(s,'stage2_post_push_calm_observed') || has(s,'stage2_post_push_calm_talk')) &&
      has(s,'stage2_respect_acknowledged') && !has(s,'interview_released');
  }
  // Optional B05 evaluation is ONE possible rapport signal, not a progress gate.
  // The desk cue is an independent event and is not counted as spoken approval.
  function deepB(s) {
    return has(s,'stage2_motive_pause_observed') ||
      (s.memory.customOffers?.order?.length||0)>0 ||
      (s.memory.stage2?.distinct?.length||0)>=2;
  }
  function rapportB(s) {
    return has(s,'stage2_respect_acknowledged') ||
      has(s,'stage2_talk_fallback_once');
  }
  // C's contact response is an independent social evaluation, not an eating gate.
  // Distrust overrides curiosity. B05 is never a required action.
  // Shared B/C relationship judgement for portraits; no scoring changes.
  function guardedRelationship(s) {
    return n(s.l.warning)>=3 || has(s,'high_warning_reached') ||
      has(s,'interview_released') ||
      Boolean(s.memory.behavior?.contradictionEstablished) ||
      (n(s.progress.insisted)>0 && !recoveredBPush(s));
  }
  function talkTone(s) {
    const c=s.stage3||{};
    if(guardedRelationship(s) || n(c.cIgnoredRefusal)>0) return 'guarded';


    if(c.cRefusalShown) return 'normal';
    // Friendly speech depends on the established B relationship.
    const establishedContact=has(s,'stage2_motive_pause_observed') ||
      has(s,'stage2_respect_acknowledged') || has(s,'stage2_talk_fallback_once') ||
      (s.memory.customOffers?.order?.length||0)>0 ||
      (s.memory.stage2?.distinct?.length||0)>=2;
    if(n(s.l.warning)<=1 && n(s.l.interest)>=3 &&
       eligibleB(s) && establishedContact) return 'friendly';
    return 'normal';
  }


  function talkImage(tone,s) {
    if(tone==='guarded')return 'annoyed-away';
    // In B07 L was already asked to eat. Good numerical gauges do not turn
    // the next C conversation into a front-facing, unreserved reception.
    return tone==='friendly' && !s.stage3?.b07Urged ? 'front' : 'look';
  }
  function eligibleB(s) {
    return n(s.progress.insisted)===0 || recoveredBPush(s);
  }
  function firstPromptAllowed(s) {
    return Boolean(s.progress.motiveFollowupAnswered) && n(s.l.interest)>=3 &&
      n(s.l.warning)<=1 && deepB(s) && rapportB(s) && eligibleB(s) &&
      !has(s,'interview_released') &&
      !Boolean(s.memory.behavior?.contradictionEstablished);
  }
  function reconsiderAllowed(s) {
    return Boolean(s.progress.motiveFollowupAnswered) && n(s.l.interest)>=2 &&
      n(s.l.warning)<=2 && (deepB(s)||rapportB(s)) && eligibleB(s) &&
      !has(s,'interview_released') &&
      !Boolean(s.memory.behavior?.contradictionEstablished);
  }
  function respect(s) {
    const c=s.stage3;
    if(!c.cRefusalShown || c.cIgnoredRefusal>0 || c.cReconsiderationShown)return false;
    c.cRespectShown=true;
    if(!reconsiderAllowed(s))return false;
    // L's decision is visible before the next request is ever accepted.
    c.cReconsiderationShown=true;c.intent='ready';


    line(s,'状況',format(script.observeReady,food(s)),'eating-normal');
    return true;
  }
  function typedReward(s) {
    const name=food(s), records=s.memory.customOffers?.byName || {};
    return n(records[name])>0;
  }
  function beat(who, text, img='normal') {return {who,text,image:img};}
  function grouped(parts, img, finalScreen=false) {
    return {who:'場面',text:parts.map(p=>p.text).join('\n'),image:img,parts,finalScreen};
  }
  function isPortion(name) {
    return /(プリン|ケーキ|パフェ|タルト|パンケーキ|シュークリーム)/.test(name);
  }
  function motiveBeat(s, outcome) {
    // Missing B01 history produces no extra line; do not invent a motive.
    const motive=s.memory?.answers?.motive;
    if(!['hungry','friend','watch'].includes(motive))return null;
    const suffix={hungry:'Hungry',friend:'Friend',watch:'Watch'}[motive];
    const text=script[(outcome==='best'?'bestMotive':'normalMotive')+suffix];
    return beat('L',format(text,food(s)),'look');
  }
  function eatingBeats(s, mode, outcome) {
    const name=food(s), typed=typedReward(s);const ret=[];
    function add(who,key,img='normal'){ret.push(beat(who,format(script[key],name),img));}
    if(outcome==='best') {


      if(mode==='wait') add('L','bestWaitLine','front');


      add('状況','bestEat','eating-normal');
      const motive=motiveBeat(s,'best');

      ret.push(grouped([
        {who:'状況',text:format(script.bestAfter,name)},
        ...(motive?[{who:'L',text:motive.text}]:[])
      ],'end-normal'));
      ret.push(grouped([{who:'L',text:typed?script.bestTypedLine:script.bestLine}],'end-best',true));
    } else if(outcome==='severe') {


      ret.push(grouped([{who:'状況',text:format(script.severeStart,name)}],'eating-annoyed'));
      ret.push(grouped([{who:'L',text:script.severeLine}],'end-severe',true));
    } else if(outcome==='guarded') {
      if(mode==='coerced') add('L','coercedGuardedOpen','annoyed-look');


      ret.push(grouped([
        {who:'状況',text:format(script.guardedStart,name)},
        {who:'状況',text:format(script.guardedBite,name)}
      ],'eating-annoyed'));
      ret.push(grouped([
        {who:'L',text:script.guardedLine},
        {who:'状況',text:script.guardedLeft}
      ],'end-guarded',true));
    } else {


      if(mode==='prompt' && s.stage3.cRefusalShown && s.stage3.cReconsiderationShown && !s.stage3.cIgnoredRefusal) {
        add('L','ready','look');
        ret.push(grouped([
          {who:'状況',text:`Lは${name}を手に取り食べた。`},
          {who:'L',text:typed?format(script.typedAfter,name):'……まあ、悪くはありません。'},
          {who:'状況',text:'食べ終えると、また仕事に戻った。'}
        ],'end-waiting',true));
        return ret;
      }


      if(mode==='prompt') {
        // C07: first acceptance. C08 already returned above. A legacy save
        // missing B's motive still uses C07, without inventing a past answer.
        const firstMotive=s.memory?.answers?.motive;
        const motive=motiveBeat(s,'normal');
        const motiveText=motive ? (typed && firstMotive==='watch'?'食べる所、ちゃんと見てました？':motive.text) : null;
        const spoken=[...(typed?[script.typedAfter]:[]),...(motiveText?[motiveText]:[])].join('\n');
        ret.push(grouped([
          {who:'L',text:script.firstAccepted},
          {who:'状況',text:`Lは${name}を手に取ると、こちらをちらりと見て、${isPortion(name)?'一口食べた。':'口にした。'}`}
        ],'eating-normal'));
        ret.push(grouped([
          ...(spoken?[{who:'L',text:spoken}]:[]),
          {who:'状況',text:'食べ終えると、Lはまた仕事に戻った。'}
        ],'end-normal',true));
        return ret;
      }
      if(mode==='wait') {

        add('L','waitLine','look');
        ret.push(beat('状況',`小さく息をつき、Lは${name}を手に取り、${isPortion(name)?'一口食べた。':'口にした。'}`,'eating-normal'));
        if(typed) ret.push(grouped([
          {who:'L',text:'悪くないですね。あなたが熱心に勧める理由が少しわかりました。'},
          {who:'状況',text:'食べ終えると、Lはまた仕事に戻った。'}
        ],'end-waiting',true));
        else ret.push({...beat('状況',script.normalAfter,'end-waiting'),finalScreen:true});
        return ret;
      }

    }
    return ret;
  }
  // Group consecutive situation lines on one screen where there is no
  // intervening eye-contact image. All original source beats remain in c.sequence.
  function presentBeat(s, start) {
    const c=s.stage3,seq=c.sequence,first=seq[start];
    if(first.parts){c.index=start;line(s,first.who,first.text,first.image,first.parts);return;}
    let end=start,joined=first.text;
    while(first.who==='状況' && end+1<seq.length &&
      seq[end+1].who==='状況' && seq[end+1].image===first.image) {
      end++;joined+='\n'+seq[end].text;
    }
    c.index=end;
    line(s,first.who,joined,first.image);
  }
  function beginEating(s, mode) {
    const c=s.stage3;
    if(c.phase==='eating'||s.ending||s.objects.desk===null) return false;
    const outcome=assessment(s);
    if(outcome==='detention' || !['wait','prompt','coerced'].includes(mode) ||
       (mode==='coerced' && !['guarded','severe'].includes(outcome)))return false;
    c.outcome=outcome;
    c.eatingMode=mode;c.cAcceptanceMode=mode;c.phase='eating';c.intent='ready';c.beatMs=0;c.index=0;
    c.eatenSweet=s.objects.desk;c.typedReward=typedReward(s);
    c.sequence=eatingBeats(s,mode,c.outcome);
    s.interaction.pending=null;
    presentBeat(s,0);
    event(s,'stage3_eating_started');
    return true;
  }
  function finish(s) {
    const c=s.stage3;const name=c.eatenSweet;
    if(name)root.LGameState.sweetMemory(s,name).eaten++;
    c.leftoverSweet=c.outcome==='guarded' ? name : null;
    s.objects.desk=null;c.phase='eaten';c.sequence=[];c.beatMs=0;
    s.ending='firstEat';event(s,'first_eat');
    return true;
  }
  // deltaMs is ONLY foreground, unpaused visible time, supplied by the UI.
  function tick(s, deltaMs) {
    if(s.stage!==3||!s.stage3||s.ending||s.room!=='desk')return false;
    const c=s.stage3;
    if(s.interaction.pending) return false;
    const delta=Math.min(1500,Math.max(0,n(deltaMs)));
    if(c.phase==='eating') return false; // Deliberate click/tap forwarding; never auto-erase dialogue.
    if(!s.objects.desk)return false;

    if(c.phase==='thinkingBeforeEat') return false;
    c.activeMs+=delta;
    c.idleMs=(c.idleMs||0)+delta;
    // Time advances ONLY L's autonomous eating; no timed 'ready' for requests.
    if(c.idleMs>=TECH_TIMING.eat){


      if(['guarded','severe'].includes(assessment(s))){
        c.phase='thinkingBeforeEat';c.thoughtMs=0;
        line(s,'状況',format(script.observeReady,food(s)),'eating-annoyed');
        return true;
      }
      return beginEating(s,'wait');
    }
    return false;
  }
  function advanceBeat(s) {
    const c=s.stage3;
    if(!c || c.phase!=='eating' || s.ending || !Array.isArray(c.sequence))return false;
    c.index++;
    if(c.index>=c.sequence.length)return finish(s);
    presentBeat(s,c.index);
    if(c.sequence[c.index]?.finalScreen) finish(s);
    return true;
  }
  function action(s,type) {
    if(s.stage!==3||s.objects.desk===null||s.ending)return false;
    const c=s.stage3,name=food(s);
    if(c.phase==='thinkingBeforeEat') return type==='continue' ? beginEating(s,'wait') : false;
    if(type==='continue')return advanceBeat(s);
    if(c.phase==='eating'||s.interaction.pending)return false;
    // Only uninterrupted inactivity triggers the waiting route.
    c.idleMs=0;
    if(type==='talk') {
      c.cTalkTone=talkTone(s);
      s.interaction.pending='cTalk';
      const open={guarded:script.guardedTalkOpen,


        normal:c.cReconsiderationShown && c.cIgnoredRefusal===0
          ? script.reconsiderTalkOpen
          : (c.cRefusalShown?script.afterRefusalOpen:script.ordinary),
        friendly:script.friendlyTalkOpen}[c.cTalkTone];
      line(s,'L',format(open,name),talkImage(c.cTalkTone,s));
      return true;
    }
    if(type==='observe') {
      // Optional small discovery: high interest can show a single glance
      // without making observation, time, or 'curious' a food acceptance gate.
      const optionalGlance = c.intent!=='ready' && !c.cCuriousShown &&
        n(s.l.interest)>=2 && n(s.l.warning)<=2 &&
        (deepB(s)||rapportB(s));
      if(optionalGlance) {c.intent='curious';c.cCuriousShown=true;}
      const text=c.intent==='ready'?script.observeReady:
        optionalGlance?script.curious:script.working;
      line(s,'状況',format(text,name),'normal');
      if(c.intent==='ready')s.interaction.pending='cObserve';
      return true;
    }
    if(type==='sweet') {
      s.interaction.pending='cWithdraw';
      // The optional one-time 'curious' observation is a small reward, NOT
      // already a strong cue that L objects to removing the food.
      const readyToNoticeRemoval=c.intent==='ready';
      line(s,readyToNoticeRemoval?'L':'状況',
        readyToNoticeRemoval?script.withdrawReady:`机の端には、${name}が置かれている。`,
        readyToNoticeRemoval?'look':'normal');
      return true;
    }
    return false;
  }
  function answer(s,value) {
    const c=s.stage3,p=s.interaction.pending,name=food(s);
    if(!c||!p||!p.startsWith('c'))return null;
    if(p==='cTalk') {
      if(!['ordinary','urge','end'].includes(value))return null;
      s.interaction.pending=null;
      if(value==='ordinary') {
        c.politeContact=true;
        const tone=c.cTalkTone||talkTone(s);
        const reply={guarded:script.guardedTalkReply,normal:script.normalTalkReply,
          friendly:script.friendlyTalkReply}[tone];
        c.cTalkTone=null;

        line(s,'L',format(reply,name),talkImage(tone,s));
        return {};
      }
      if(value==='end') {
        if(respect(s))return {};
        line(s,'状況','Lは作業を続けている。');return {};
      }
      const alreadyRefused=c.cRefusalShown;
      c.cUrgeAttempts++;


      if(!alreadyRefused && !c.b07Urged && firstPromptAllowed(s)) {
        beginEating(s,'prompt');return {};
      }
      if(alreadyRefused && c.cReconsiderationShown && c.cIgnoredRefusal===0) {
        beginEating(s,'prompt');return {};
      }
      if(alreadyRefused && !c.cReconsiderationShown) {
        c.cIgnoredRefusal++;
        c.ignoredExplicitRefusals=c.cIgnoredRefusal; // legacy save/readability
      }
      c.cRefusalShown=true;c.earlyUrges++;
      if(has(s,'interview_released') && c.cIgnoredRefusal>=1) return {detain:true};


      if (c.cIgnoredRefusal >= 2) {
        beginEating(s,'coerced');
        return {};
      }
      const msg=alreadyRefused||c.b07Urged?script.repeat:script.early;
      // B-stage distrust is already present before the FIRST C refusal; L
      // turns towards the player with annoyance rather than a neutral glance.
      const refusalImage=c.cIgnoredRefusal>0 || talkTone(s)==='guarded' ? 'annoyed-look' : 'look';
      line(s,'L',format(msg,name),refusalImage);return {};
    }
    if(p==='cObserve') {
      if(!['stare','leave'].includes(value))return null;
      s.interaction.pending=null;
      if(value==='stare') {c.stared=true;line(s,'L',script.stare,'look');}
      else if(!respect(s)) line(s,'状況','Lは資料に目を戻した。');
      return {};
    }
    if(p==='cWithdraw') {
      if(!['withdraw','keep'].includes(value))return null;
      s.interaction.pending=null;
      if(value==='keep') {
        if(!respect(s))line(s,'状況',format(script.withdrawKeep,name));
        return {};
      }
      s.memory.cWithdrawnSnapshot={
        name, intent:c.intent, activeMs:c.activeMs, politeContact:c.politeContact,
        earlyUrges:c.earlyUrges, ignoredExplicitRefusals:c.ignoredExplicitRefusals, stared:c.stared,
        cUrgeAttempts:c.cUrgeAttempts,cIgnoredRefusal:c.cIgnoredRefusal,
        cRefusalShown:c.cRefusalShown,cLegacyUrgeUnknown:c.cLegacyUrgeUnknown
      };
      c.withdrew++;c.phase='withdrawn';s.objects.desk=null;s.stage=2;
      s.progress.deskOffered=false;s.interaction.offeringStreak=0;
      event(s,'stage3_withdrawn');
      line(s,'状況',format(script.withdrawEarly,name));return {};
    }
    return null;
  }
  function choices(s) {
    switch(s.interaction.pending) {
      case 'cTalk':return [{id:'ordinary',label:'話す'},{id:'urge',label:'食べるよう促す'},{id:'end',label:'話を終える'}];
      case 'cObserve':return [{id:'stare',label:'見守る'},{id:'leave',label:'観察を終える'}];
      case 'cWithdraw':return [{id:'keep',label:'そのままにする'},{id:'withdraw',label:'下げる'}];
      default:return [];
    }
  }
  root.LGameC={TECH_TIMING,script,guardedRelationship,deskPlacementParts,deskPlacementImage,permissionPlacementPreviewImage,permissionGazePreviewImage,newStage,ensure,init,assessment,beginEating,advanceBeat,tick,action,answer,choices};
})(typeof window==='undefined'?globalThis:window);
