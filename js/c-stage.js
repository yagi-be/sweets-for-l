/* C段階：机への差し入れ、関係評価、待機、食事演出、結果。 */
(function (root) {
  'use strict';
  const TECH_TIMING = Object.freeze({ curious: 18000, ready: 36000, eat: 11000, observeHold: 1500 });
  function n(x) { return Math.max(0, Number(x)||0); }
  function event(s, name) { if (!s.memory.events.includes(name)) s.memory.events.push(name); }
  function line(s, who, text, image='normal',parts=null) {
    const entry={who,text,image};if(parts)entry.parts=parts; s.dialogue.last=entry; s.dialogue.log.push(entry);
    if (s.dialogue.log.length>30) s.dialogue.log.shift();
  }
  function format(text,name) { const result=text.replaceAll('{お菓子}',()=>name||'お菓子');return root.LGameItems?.foodInfo(name)?.drink?drinkText(result,name):result; }
  function food(s) { return s.objects.desk || s.stage3?.eatenSweet || 'お菓子'; }
  const script={


    c00Placed:'{お菓子}を机の端に置いた。',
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
    working:'Lは仕事に集中している。今は話しかけない方が良さそうだ。',
    curious:'Lはちらちら机の端の{お菓子}を見ている。気にはなっているようだが、仕事を続けている。',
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
    guardedLeft:'食べかけの{お菓子}が机に残された。',
    guardedLine:'これであなたを信用したわけではありません。\n勘違いしないでください。',
    severeStart:'Lは眉間に皺を寄せ、{お菓子}を手に取り、黙ったまま食べ終えた。',

    severeLine:'気が済みましたか？\nこれ以上、あなたに付き合うつもりはありません。\n今後はお菓子を持ってこないでください。',
    bestEat:'Lは{お菓子}を手に取り、口に運んだ。\nそのまま手を止めることなく食べ進めている。',
    bestAfter:'食べ終えると、こちらを見た。',
    bestLine:'ご馳走様でした。また持ってきてもいいですよ。',
    typedAfter:'悪くないですね。あなたが熱心に勧める理由が少しわかりました。',
    bestTypedLine:'美味しかったです。\nあなたが熱心に勧める理由が少しわかりました。\nまた持ってきてもいいですよ。',

    normalMotiveHungry:'今回は、あなたの読みが当たったようですね。',
    normalMotiveFriend:'仲良くなれたかどうかの判断は、あなたに任せます。',
    normalMotiveWatch:'食べる所、ちゃんと見てました？',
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


  // One displayed recognition per run, not per item. Old saves may still
  // contain the exact prior recognition in the visible scene or recent log.
  const HEART_RECOGNITION_PREFIX='…………型に特に意味はありませんよね？';
  function hasHeartRecognition(parts) {
    return Array.isArray(parts) && parts.some(part=>part?.who==='L' &&
      typeof part.text==='string' && part.text.startsWith(HEART_RECOGNITION_PREFIX));
  }
  function heartRecognitionSeen(s) {
    return s.memory.events.includes('heart_placement_recognized') ||
      [s.dialogue.last,...s.dialogue.log].some(entry=>hasHeartRecognition(entry?.parts));
  }
  function heartRecognitionEligible(s,name) {
    return Boolean(s && name && root.LGameItems.heartItem(name) &&
      talkTone(s)!=='guarded' && !heartRecognitionSeen(s));
  }
  function deskPlacementImage(s,name) {
    const tone=talkTone(s);
    if(heartRecognitionEligible(s,name)){
      // Match the existing B permission portrait and strong rapport, not merely custom-input interest.
      const good=s.dialogue.last.image==='front'||(tone==='friendly'&&n(s.l.interest)>=4&&n(s.l.warning)===0&&rapportB(s));
      return good?'look':'annoyed-front';
    }
    return tone==='guarded' ? 'annoyed-front' : 'front';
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
  function permissionPlacementPreviewImage(s, name, permissionImage) {
    const future=placementPreviewState(s);
    if(permissionImage) future.dialogue={...s.dialogue,last:{...s.dialogue.last,image:permissionImage}};
    return deskPlacementImage(future,name);
  }
  function permissionGazePreviewImage(s) {
    return permissionGazeTier(placementPreviewState(s));
  }
  function deskPlacementParts(name,s) {
    const heart=heartRecognitionEligible(s,name);
    return [
      {who:'状況',text:format(script.c00Placed,name)},
      {who:'L',text:heart?'…………型に特に意味はありませんよね？ 勘違いしますよ？いいんですか？\n……とりあえず、それはしばらくそのままにしておいてください。':script.c00L}
    ];
  }
  function rememberHeartPlacement(s,parts) {
    if(hasHeartRecognition(parts))event(s,'heart_placement_recognized');
  }
  function newStage() {return {
    phase:'placed',intent:'working',activeMs:0, beatMs:0, thoughtMs:0, sequence:[],index:0,
    withdrew:0,earlyUrges:0,ignoredExplicitRefusals:0,rushed:0,stared:false,

    cUrgeAttempts:0,cRefusalShown:false,cIgnoredRefusal:0,
    cCuriousShown:false,cTalkTone:null,
    cRespectShown:false,cReconsiderationShown:false,cAcceptanceMode:null,
    cLegacyUrgeUnknown:false,
    eatingMode:null,outcome:null,eatenSweet:null,leftoverSweet:null,typedReward:false,
    b07Urged:false, choiceOpen:false, politeContact:false, idleMs:0, observeHoldMs:0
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
    if(c.phase==='eating' && !c.sequence?.some(b=>b.itemSpecific || b.appleAuto) && c.outcome==='normal' && c.eatingMode==='prompt' &&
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


    line(s,'状況',format(script.observeReady,food(s)),'aware-eating');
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
    const wedding=root.LGameItems.foodInfo(name)?.en==='WEDDING CAKE';
    function add(who,key,img='normal'){ret.push(beat(who,format(script[key],name),img));}
    if(outcome==='best') {


      if(mode==='wait') add('L','bestWaitLine','front');


      if(wedding)ret.push(beat('状況',`Lは${name}を食べ始めた。\nそのまま手を止めることなく食べ進めている。`,'eating-normal'));
      else add('状況','bestEat','eating-normal');
      const motive=motiveBeat(s,'best');

      ret.push(grouped([
        {who:'状況',text:format(script.bestAfter,name)},
        ...(motive?[{who:'L',text:motive.text}]:[])
      ],'end-normal'));
      ret.push(grouped([{who:'L',text:typed?script.bestTypedLine:script.bestLine}],'end-best',true));
    } else if(outcome==='severe') {


      ret.push(grouped([{who:'状況',text:wedding?`Lは眉間に皺を寄せ、${name}を黙ったまま食べ終えた。`:format(script.severeStart,name)}],'eating-annoyed'));
      ret.push(grouped([{who:'L',text:script.severeLine}],'end-severe',true));
    } else if(outcome==='guarded') {
      if(mode==='coerced') add('L','coercedGuardedOpen','annoyed-look');


      ret.push(grouped([
        {who:'状況',text:wedding?`Lは少し考えてから、不本意そうに${name}に視線を向けた。`:format(script.guardedStart,name)},
        {who:'状況',text:format(script.guardedBite,name)}
      ],'eating-annoyed'));
      ret.push(grouped([
        {who:'L',text:script.guardedLine},
        {who:'状況',text:format(script.guardedLeft,name)}
      ],'end-guarded',true));
    } else {


      if(mode==='prompt' && s.stage3.cRefusalShown && s.stage3.cReconsiderationShown && !s.stage3.cIgnoredRefusal) {
        add('L','ready','look');
        ret.push(grouped([
          {who:'状況',text:wedding?`Lは${name}を食べた。`:`Lは${name}を手に取り食べた。`},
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
          {who:'状況',text:wedding?`Lはこちらをちらりと見て、${name}を一口食べた。`:`Lは${name}を手に取ると、こちらをちらりと見て、${isPortion(name)?'一口食べた。':'口にした。'}`}
        ],'eating-normal'));
        ret.push(grouped([
          ...(spoken?[{who:'L',text:spoken}]:[]),
          {who:'状況',text:'食べ終えると、Lはまた仕事に戻った。'}
        ],'end-normal',true));
        return ret;
      }
      if(mode==='wait') {

        add('L','waitLine','look');
        ret.push(beat('状況',wedding?`小さく息をつき、Lは${name}を一口食べた。`:`小さく息をつき、Lは${name}を手に取り、${isPortion(name)?'一口食べた。':'口にした。'}`,'eating-normal'));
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
  const APPLE_LINE='………わざわざりんごを選んだのは、なにか意図がありますよね？今度詳しくきかせてください。';
  const SUGAR_BEST='美味しかったです。またもってきてもいいですよ。\nでも、今度は他のお菓子でお願いします。角砂糖は食べ飽きました。\n後でこれを勧めた理由を教えてください。';
  const SUGAR_NORMAL='悪くないです。とはいえただの角砂糖ですが……\n何故これを勧めたのか知りたいですね。';
  function drinkText(text,name){
    return text.replaceAll(`${name}を突いたあと、少しだけ食べた。`,`${name}を睨んだあと、少しだけ飲んだ。`)
      .replaceAll(`食べかけの${name}`,()=>`飲みかけの${name}`).replaceAll('食べ終え','飲み終え')
      .replaceAll('食べない理由','飲まない理由').replaceAll('食べる所、','飲む所、')
      .replaceAll('を食べるかどうか','を飲むかどうか').replaceAll('私が食べるまで','私が飲むまで')
      .replaceAll('食べるよう促す','飲むよう促す');
  }
  const R17_WEDDING_INTRO='Lはケーキの大きさを確認している。カットせず、一人で食べるつもりのようだ。';
  const R17_POST_FOOD_LINES={
    r17D01:'うっかり食べてしまいましたけど………別に構いませんよね？',
    r17D02:'うっかり食べてしまいましたけど………別に構いませんよね？',
    r17D03:'………せっかく頂いたので食べましたけど……食べてしまっては意味がないですよね？今度は私が用意しましょうか？',
    r17D04:'………せっかく頂いたので食べましたけど……食べてしまっては意味がないですよね？今度は私が用意しましょうか？',
    r17D05:'…………食べてしまいましたけど、これで成立するものなんですか？'
  };
  function r17FoodBeats(s,sequence,outcome){
    if(!['normal','best'].includes(outcome))return false;
    const name=food(s),items=root.LGameItems;
    if(items.foodInfo(name)?.en==='WEDDING CAKE'){
      // Place the authored introduction immediately before the actual eating
      // narration, after any acceptance line. Preserve every original word.
      const index=sequence.findIndex(b=>(b.parts||[b]).some(p=>p.who==='状況'&&p.text.includes(name)&&/口に|食べ/.test(p.text)));
      if(index<0)return false;
      const b=sequence[index], parts=b.parts||[b], i=parts.findIndex(p=>p.who==='状況'&&p.text.includes(name)&&/口に|食べ/.test(p.text));
      const intro=grouped([{who:'状況',text:R17_WEDDING_INTRO}],'look');
      if(i>0)sequence.splice(index,1,grouped(parts.slice(0,i),'look'),intro,grouped(parts.slice(i),b.image,b.finalScreen));
      else sequence.splice(index,0,intro);
      return true;
    }
    const kind=items.r17PostFood?.(name), text=R17_POST_FOOD_LINES[kind];
    if(!text||!Array.isArray(s.memory.r17PostFoodOffers)||!s.memory.r17PostFoodOffers.includes(name))return false;
    const final=sequence[sequence.length-1];
    if(!final?.finalScreen)return false;
    const parts=final.parts||[final], prior=[], after=[];
    for(const p of parts){
      if(p.who==='状況'&&p.text.endsWith('仕事に戻った。'))after.push({who:p.who,text:p.text});
      else prior.push({who:p.who,text:p.text});
    }
    // Every actual custom-offer success route has a spoken reward. Do not
    // manufacture a replacement line for damaged/legacy synthetic saves.
    if(!prior.length||!prior.some(p=>p.who==='L'))return false;
    const invitation='また持ってきてもいいですよ。';
    if(outcome==='best'){
      for(const p of prior)if(p.who==='L')p.text=p.text.replace(new RegExp('\\n?'+invitation+'$'),'');
    }
    const first=grouped(prior,final.image);first.appleAuto=true;
    const image=final.image==='end-waiting'?'end-waiting-look':final.image;
    const last=grouped([{who:'L',text:outcome==='best'&&['r17D01','r17D02'].includes(kind)?text+'\n'+invitation:text},...after],image,true);
    sequence.splice(sequence.length-1,1,first,last);
    return true;
  }
  function itemBeats(s, sequence, outcome) {
    const name=food(s), info=root.LGameItems.foodInfo(name), en=info?.en;
    const success=['normal','best'].includes(outcome);
    const reconsider=outcome==='normal' && s.stage3.cRefusalShown && s.stage3.cReconsiderationShown && s.stage3.eatingMode==='prompt' && !s.stage3.cIgnoredRefusal;
    const pudding=en==='PUDDING À LA MODE', sugar=en==='SUGAR CUBE';
    let changed=false;
    if(outcome==='guarded' && pudding){
      for(const b of sequence)for(const part of b.parts||[b])if(part.text===format(script.guardedBite,name))part.text='Lは気乗りしない様子でプリンを突いたあと、少しだけ食べた。';
      changed=true;
    }
    const useScene=success&&info?.scene&&!(reconsider&&(pudding||en==='YOKAN'));
    if(success&&(useScene||info?.speech||info?.drink)){
      const index=sequence.findIndex(b=>(b.parts||[b]).some(p=>p.who==='状況'&&p.text.includes(name)&&/口に|食べ/.test(p.text)));
      if(index>=0){
        const original=sequence[index], parts=(original.parts||[original]).map(p=>({who:p.who,text:p.text}));
        const i=parts.findIndex(p=>p.who==='状況'&&p.text.includes(name)&&/口に|食べ/.test(p.text));
        if(useScene){
          parts[i].text=format(info.scene,name);
          if((en==='PROSCIUTTO AND MELON'&&parts.length===1)||(sugar&&outcome==='best'))parts[i].text+='\nそのまま手を止めることなく食べ進めている。';
        }else if(info.speech){
          const pre=parts.slice(0,i), tail=parts.slice(i+1);
          const special=grouped([{who:'L',text:info.speech},{who:'状況',text:`Lはそう呟くと${name}を口に運んだ。`}],'eating-normal',original.finalScreen&&!tail.length);
          const replacement=[...(pre.length?[grouped(pre,'look')]:[]),special,...(tail.length?[grouped(tail,original.image,original.finalScreen)]:[])];
          sequence.splice(index,1,...replacement);
        }else if(info.drink){
          const prefix={cubeCoffee:'角砂糖をいくつか落とし、',cubeTea:'角砂糖をいくつか入れ、',stick:'スティックシュガーを何本か入れ、',syrup:'ガムシロップをいくつか入れ、'}[info.sugar]||'';
          parts[i].text=`Lは${prefix}${name}を口にした。`;
        }
        if(!info.speech)sequence[index]=grouped(parts,original.image,original.finalScreen);
      }
      if(useScene&&info.complete){
        for(const b of sequence)for(const part of b.parts||[b])if(part.who==='状況'){
          if(!pudding&&part.text===script.bestAfter)part.text=sugar&&outcome==='best'?'食べ終えると、Lはこちらを見た。':'Lはこちらを見た。';
          if(['食べ終えると、Lはまた仕事に戻った。','食べ終えると、また仕事に戻った。'].includes(part.text))part.text='Lはまた仕事に戻った。';
          if(part.text===script.normalAfter)part.text='「これで満足ですか」とでも言いたげにこちらを見て、Lはまた仕事に戻った。';
        }
      }
      changed=true;
    }
    if(success&&sugar){
      const final=sequence[sequence.length-1];
      if(outcome==='best')sequence[sequence.length-1]=grouped([{who:'L',text:SUGAR_BEST}],final.image,true);
      else {
        const parts=(final.parts||[final]).filter(p=>p.who!=='L');
        const motive=s.stage3.eatingMode==='prompt'&&!reconsider?motiveBeat(s,'normal'):null;
        // In a single spoken block, the item-specific line replaces the generic reward, not the motive.
        const spoken={who:'L',text:SUGAR_NORMAL+(motive?'\n'+motive.text:'')};
        if(reconsider)parts.splice(1,0,spoken);
        else if(parts.length===1 && parts[0].text.includes('とでも言いたげに'))parts.splice(0,1,spoken,{who:'状況',text:'Lはまた仕事に戻った。'});
        else parts.unshift(spoken);
        sequence[sequence.length-1]=grouped(parts,final.image,true);
      }
      changed=true;
    }
    if(info?.drink){
      for(const b of sequence)for(const part of b.parts||[b])part.text=drinkText(part.text,name);
      changed=true;
    }
    const timedKind=root.LGameItems.timedItem(name);
    if(success&&timedKind){
      const final=sequence[sequence.length-1];
      if(final?.finalScreen){
        const prior=[], after=[];
        for(const part of final.parts||[final]){
          if(part.who==='状況'&&part.text.includes('仕事に戻った。')){
            if(part.text.includes('とでも言いたげに')){
              prior.push({who:'状況',text:part.text.replace(/、また仕事に戻った。$/,'た。')});
              after.push({who:'状況',text:'Lはまた仕事に戻った。'});
            }else after.push({who:part.who,text:part.text});
          }else prior.push({who:part.who,text:part.text});
        }
        // A legacy save without a recorded motive may have only the work-return narration.
        if(!prior.length){prior.push({who:'状況',text:info?.drink?'そのまま残りも飲み干した。':'そのまま食べ進め、全て食べ終えた。'});if(after[0])after[0].text='Lはまた仕事に戻った。';}
        const rawApple=en==='APPLE';
        const first=grouped(prior,final.image,false);first.appleAuto=true;
        const appleText=timedKind==='birthday'?'あなたの誕生日は把握していますが、もしかしてあなたも私の誕生日を…？\n後で少し話しましょうか。':timedKind==='valentine'?'お返しは何がいいですか？':rawApple?APPLE_LINE:APPLE_LINE.replace('りんごを','りんごの物を');
        const lastImage=final.image==='end-waiting'?'end-waiting-look':final.image;
        const last=after.length?grouped([{who:'L',text:appleText},...after],lastImage,true):{...beat('L',appleText,lastImage),finalScreen:true};
        sequence.splice(sequence.length-1,1,first,last);changed=true;
      }
    }
    if(r17FoodBeats(s,sequence,outcome))changed=true;
    for(const b of sequence){if(b.parts)b.text=b.parts.map(p=>p.text).join('\n');if(changed)b.itemSpecific=true;}
    return sequence;
  }
  // Group consecutive situation lines on one screen where there is no
  // intervening eye-contact image. All original source beats remain in c.sequence.
  function presentBeat(s, start) {
    const c=s.stage3,seq=c.sequence,first=seq[start];
    if(first.parts){c.index=start;line(s,first.who,first.text,first.image,first.parts);armApple(s,first);return;}
    let end=start,joined=first.text;
    while(first.who==='状況' && end+1<seq.length &&
      seq[end+1].who==='状況' && seq[end+1].image===first.image) {
      end++;joined+='\n'+seq[end].text;
    }
    c.index=end;
    line(s,first.who,joined,first.image);armApple(s,seq[end]);
  }
  function armApple(s,b){
    if(b.appleAuto){
      const len=[...b.text.replace(/\n/g,'')].length;
      // 作者承認：改行を除く文字数×40ms＋300ms、100ms単位、最低2000ms（R12）。
      s.stage3.appleHoldMs=Math.max(2000,Math.round((300+40*len)/100)*100);
    }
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
    c.sequence=itemBeats(s,eatingBeats(s,mode,c.outcome),c.outcome);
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
    if(c.phase==='eating'){
      if(!c.sequence?.[c.index]?.appleAuto)return false;
      c.appleHoldMs=Math.max(0,n(c.appleHoldMs)-delta);
      return c.appleHoldMs===0 ? advanceBeat(s,true):false;
    }
    if(!s.objects.desk)return false;

    if(c.phase==='thinkingBeforeEat') return false;
    c.activeMs+=delta;
    c.idleMs=(c.idleMs||0)+delta;
    // Observation is not pressure. Its reading hold is separate from the idle clock.
    c.observeHoldMs=Math.max(0,n(c.observeHoldMs)-delta);
    // Time advances ONLY L's autonomous eating; no timed 'ready' for requests.
    if(c.idleMs>=TECH_TIMING.eat && c.observeHoldMs===0){


      if(['guarded','severe'].includes(assessment(s))){
        c.phase='thinkingBeforeEat';c.thoughtMs=0;
        line(s,'状況',format(script.observeReady,food(s)),'aware-annoyed-eating');
        return true;
      }
      return beginEating(s,'wait');
    }
    return false;
  }
  function advanceBeat(s,auto=false) {
    const c=s.stage3;
    if(!c || c.phase!=='eating' || s.ending || !Array.isArray(c.sequence))return false;
    if(c.sequence[c.index]?.appleAuto&&!auto)return false;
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
    // Observation is quiet waiting, not a new interruption. Conversation and
    // withdrawal still restart the autonomous clock (and choices pause it).
    if(!['talk','observe','sweet'].includes(type))return false;
    if(type!=='observe'){c.idleMs=0;c.observeHoldMs=0;}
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
      // A manual observation may replace its own reading hold immediately.
      // Once autonomous eating is due, preserve the current cue until tick.
      // Never renew an existing hold on a manual replacement.
      if(c.idleMs>=TECH_TIMING.eat)return true;
      // Optional small discovery: high interest can show a single glance
      // without making observation, time, or 'curious' a food acceptance gate.
      const optionalGlance = c.intent!=='ready' && !c.cCuriousShown &&
        n(s.l.interest)>=2 && n(s.l.warning)<=2 &&
        (deepB(s)||rapportB(s));
      if(optionalGlance) {c.intent='curious';c.cCuriousShown=true;}
      const text=c.intent==='ready'?script.observeReady:
        optionalGlance?script.curious:script.working;
      const message=format(text,name),image=c.intent==='ready'?'aware-eating':optionalGlance?(talkTone(s)==='guarded'?'eating-annoyed':'eating-normal'):'normal';
      // Only a new visible observation needs reading time.
      const prior=s.dialogue.last;
      // Same working scene: acknowledge one repeat, without extending the clock
      // or replacing any protected/new discovery. Further repeats stay put.
      if(!optionalGlance && c.intent!=='ready' && prior.who==='状況' && prior.image===image && !prior.parts){
        if(prior.text==='変化はないようだ。')return true;
        if(prior.text===message || prior.text==='Lは仕事を続けている。'){line(s,'状況','変化はないようだ。',image);return true;}
      }
      if(prior.who!=='状況'||prior.text!==message||prior.image!==image||prior.parts){
        line(s,'状況',message,image);
        if(c.observeHoldMs<=0)c.observeHoldMs=TECH_TIMING.observeHold;
      }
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
      c.idleMs=0;c.observeHoldMs=0;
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
      c.idleMs=0;c.observeHoldMs=0;
      s.interaction.pending=null;
      if(value==='stare') {
        c.stared=true;
        line(s,'L',format(script.stare,name),'look');
      }
      else if(!respect(s)) line(s,'状況','Lは資料に目を戻した。');
      return {};
    }
    if(p==='cPlacementConfirm'||p==='cWithdraw') {
      const placement=p==='cPlacementConfirm';
      if(!['withdraw','keep'].includes(value))return null;
      c.idleMs=0;c.observeHoldMs=0;
      s.interaction.pending=null;
      if(value==='keep') {
        if(placement){line(s,'状況','Lは仕事に戻った。',talkTone(s)==='guarded'?'annoyed-away':'normal');return {};}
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
      line(s,'状況',placement?`${name}を机から下げた。`:format(script.withdrawEarly,name));return {};
    }
    return null;
  }
  function choices(s) {
    switch(s.interaction.pending) {
      case 'cTalk':return [{id:'ordinary',label:'話す'},{id:'urge',label:format('食べるよう促す',food(s))},{id:'end',label:'話を終える'}];
      case 'cObserve':return [{id:'stare',label:'見守る'},{id:'leave',label:'観察を終える'}];
      case 'cPlacementConfirm':return [{id:'keep',label:'はい'},{id:'withdraw',label:'いいえ'}];
      case 'cWithdraw':return [{id:'keep',label:'そのままにする'},{id:'withdraw',label:'下げる'}];
      default:return [];
    }
  }
  root.LGameC={TECH_TIMING,script,guardedRelationship,deskPlacementParts,deskPlacementImage,rememberHeartPlacement,permissionPlacementPreviewImage,permissionGazePreviewImage,newStage,ensure,init,assessment,beginEating,advanceBeat,tick,action,answer,choices};
})(typeof window==='undefined'?globalThis:window);
