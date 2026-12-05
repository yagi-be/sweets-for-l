/* ゲーム進行：action / answer が状態を更新し、choices が回答候補を返す。表示は main.js が担当する。 */
(function (root) {
  'use strict';

  const State = root.LGameState;
  const C = root.LGameC;
  if (!State) throw new Error('state.js must load before engine.js');

  const { fresh, sweetMemory } = State;
  // Game-specific easter egg. Preserve exact matches; recognize clear compounds before character/food reactions.
  const NG_ITEMS = new Set(['ちんこ','ちんぽ','おちんちん','まんこ','おまんこ','ぺにす','せっくす','ふぇらちお','くんにりんぐす','おなにー','ざーめん','精液','penis','vagina','fuck','sex','semen','blowjob','masturbation','毒','どく','毒薬','どくやく','毒物','どくぶつ','poison','poisons','toxin']);
  // 第十五：明確な排泄物・吐瀉物等。短い/多義語は完全一致、食品との限定結合のみ。
  const DIRTY_ITEMS = new Set(['うんこ','うんち','糞','ふん','くそ','糞便','ふんべん','大便','だいべん','便','排泄物','はいせつぶつ','おしっこ','しっこ','尿','にょう','小便','しょうべん','げろ','吐瀉物','としゃぶつ','嘔吐物','おうとぶつ','汚物','おぶつ','鼻くそ','鼻糞','はなくそ','poop','poo','feces','faeces','shit','excrement','urine','pee','piss','vomit','barf','dung']);
  // Do not substring-match every short alias (e.g. ぱちんこ or Sussex).
  const POISON_ITEMS = new Set(['毒','どく','毒薬','どくやく','毒物','どくぶつ','poison','poisons','toxin']);
  const SEXUAL_ITEMS = new Set([...NG_ITEMS].filter(x=>!POISON_ITEMS.has(x)));
  function isNgItem(key, kind='all', allowPossessive=true) {
    const sexual=kind==='all'||kind==='sexual', dirty=kind==='all'||kind==='dirty', poison=kind==='all'||kind==='poison';
    if((sexual&&SEXUAL_ITEMS.has(key))||(dirty&&DIRTY_ITEMS.has(key))||(poison&&POISON_ITEMS.has(key)))return true;
    // R10: explicit possessive + exact NG alias only. Keep ambiguous 便 (e.g. 帰りの便) out.
    const possessive=key.lastIndexOf('の');
    if(allowPossessive&&possessive>0){
      const tail=key.slice(possessive+1).trim();
      if((sexual&&SEXUAL_ITEMS.has(tail))||(dirty&&tail!=='便'&&DIRTY_ITEMS.has(tail))||(poison&&POISON_ITEMS.has(tail)))return true;
    }
    if(dirty&&/(?:^|[^\p{Script=Latin}\p{N}])(?:poop|poo|feces|faeces|shit|excrement|urine|pee|piss|vomit|barf|dung)(?=$|[^\p{Script=Latin}\p{N}])/u.test(key))return true;
    // Latin tokens must have word boundaries; explicitly accept poisoned/toxic compounds.
    if(sexual&&/(?:^|[^\p{Script=Latin}\p{N}])(?:penis|vagina|fuck|sex|semen|blowjob|masturbation)(?=$|[^\p{Script=Latin}\p{N}])/u.test(key))return true;
    if(poison&&/(?:^|[^\p{Script=Latin}\p{N}])(?:poison(?:s|ed|ing)?|toxin(?:s)?)(?=$|[^\p{Script=Latin}\p{N}])/u.test(key))return true;
    // Longer unambiguous Japanese aliases, or explicit poison-containing expressions.
    if(sexual&&/おちんちん|おまんこ|ぺにす|せっくす|ふぇらちお|くんにりんぐす|おなにー|ざーめん|精液/.test(key))return true;
    // 第十四・作者承認: 短いNG語と、登録済み/明示的な食品名との結合だけを追加。
    // e.g. 毒キノコ / ちんこクッキー / poisonapple。Sussex や パチンコは対象外。
    const compact=key.replace(/[\s・･\-‐－]/g,'');
    const commonFood=/^(?:きのこ|茸|菓子|お菓子|飴|あめ|ぱん|ご飯|ごはん|ちょこれーと|ちょこ|ぷりん|くっきー|けーき|りんご|きゃんでぃ|chocolate|pudding|cookie|cookies|cake|candy|mushroom|mushrooms|bread|rice|sweet|sweets|icecream|donut|doughnut|biscuit|biscuits|fruit)$/u;
    const knownFood=part=>!!part&&(commonFood.test(part)||!!root.LGameItems.foodInfo(part));
    for(const alias of [...(sexual?SEXUAL_ITEMS:[]),...(dirty?DIRTY_ITEMS:[]),...(poison?[...POISON_ITEMS,'有毒','ゆうどく','poisoned','poisoning','toxic']:[])]){
      if(compact.startsWith(alias)&&knownFood(compact.slice(alias.length)))return true;
      if(compact.endsWith(alias)&&knownFood(compact.slice(0,-alias.length)))return true;
    }
    if(dirty&&/(?:うんこ|うんち|糞便|大便|おしっこ|小便|吐瀉物|嘔吐物|げろ|汚物|鼻くそ|鼻糞)(?:[ 　・･\-]*)(?:入り|いり|入れ|いれ|混入|こんにゅう|付き|つき)/.test(key))return true;
    const poisonKey=key.replace(/無毒|むどく|解毒|げどく|消毒|しょうどく|殺菌消毒/g,'');
    return poison&&/(?:毒|どく)(?:[ 　・･\-]*)(?:入り|いり|入れ|いれ|混入|こんにゅう|づけ|漬け|薬|やく|物|ぶつ|付き|つき|を入れ|をいれ|を盛|をも)|(?:^|[ 　・･\-])(?:毒|どく)(?=[ 　・･\-])/.test(poisonKey);
  }
  // Japanese/non-Latin letters: 24 Unicode code points; Latin-only names,
  // numbers and neutral punctuation: 35. Mixed names use the shorter limit.
  // Normalize only for script detection, never change the displayed item name.
  function sweetNameLimit(name) {
    const hasNonLatinLetter=Array.from(name.normalize('NFKC')).some(c=>/\p{L}/u.test(c)&&!/\p{Script=Latin}/u.test(c));
    return hasNonLatinLetter?24:35;
  }
  const capSweetName=raw=>Array.from(String(raw)).slice(0,35).join('');
  function classifySweet(raw, selfUnlocked=false) {
    const name=String(raw??'').trim();
    if(!name)return 'ok';
    // Reject long names, controls, markup/formatting symbols and symbol-only names.
    // Ordinary punctuation in names is fine; underscores are safe in the existing maps.
    if(Array.from(name).length>sweetNameLimit(name) || !/^[\p{L}\p{N}\p{M} _　・･ー\-‐－'’＆&.．、=＝♡♥]+$/u.test(name) || !/[\p{L}\p{N}♡♥]/u.test(name))return 'invalid';
    const key=name.normalize('NFKC').toLowerCase().replace(/[ァ-ヶ]/g,c=>String.fromCharCode(c.charCodeAt(0)-0x60));
    const special=root.LGameItems.specialItem(name);
    // R11: R10's new possessive-only sexual match must not swallow the Light event.
    // Preserve all pre-R10 explicit NG matches, poison/dirty priority, and other possessives.
    const ngPoison=isNgItem(key,'poison'), ngDirty=isNgItem(key,'dirty');
    const ngSexual=isNgItem(key,'sexual',special!=='light');
    if(ngPoison||ngDirty||ngSexual) {
      if(!selfUnlocked||ngPoison)return 'ng';
      if(ngDirty)return 'ngDirty';
      if(ngSexual)return 'ngSexual';
    }
    if(/[=＝]/.test(name)&&!['fullName','detective'].includes(special)&&!(special==='character'&&root.LGameItems.r17CharacterEquals(name)))return 'invalid';
    if(selfUnlocked&&(['self','love','kiss'].includes(special)||root.LGameItems.r17Unlocks.has(special)))return 'ok';
    return special||'ok';
  }

  function say(state, who, text, image = 'normal', aside = '', recordEvent = null) {
    const line = { who, text, image, aside };
    if(who==='L' && state.room==='desk' && recordEvent) {
      const r=record(state);
      if(recordEvent==='warning'||recordEvent==='warningAndRefusal')r.warnings++;
      if(recordEvent==='refusal'||recordEvent==='warningAndRefusal')r.explicitRefusal=true;
    }
    state.dialogue.last = line;
    state.dialogue.log.push(line);
    if (state.dialogue.log.length > 30) state.dialogue.log.shift();
  }

  function advanceWork(state) {
    const { l, progress, interaction } = state;
    interaction.turn++;
    if (progress.noticed || l.breakOpen) return false;

    l.workSteps++;
    // Optional replay aid: only shorten the initial repetition of quiet observation.
    // Talk/offers retain the original work break and pressure/recording rules.
    const quietRepeat = state.ui?.loopMode === true && interaction.lastType === 'observe' && interaction.sameActionRun >= 2;
    if (l.workSteps < (quietRepeat ? 2 : 3)) return false;
    l.workSteps = 0;
    l.breakOpen = true;
    l.work = 'break';
    return true;
  }

  function pressure(state, amount = 1) {
    state.l.warning = Math.min(State.MAX_WARNING, state.l.warning + amount);
    // High distrust leaves a lasting mark even after the visible warning meter recovers.
    if (state.l.warning >= 4 && !state.memory.events.includes('high_warning_reached')) state.memory.events.push('high_warning_reached');
    state.interaction.quietActions = 0;
    state.interaction.calmProgress = 0;
  }

  function questionReady(state) {
    const { progress, l, interaction } = state;
    return state.stage === 1 && progress.noticed && progress.offered &&
      l.interest >= 1 && l.warning <= 2;
  }

  function askOrigin(state) {
    // Capture the original presentation before later offers overwrite lastSweet.
    state.memory.originContext = state.objects.lastSweet && Number.isInteger(state.objects.lastSweetPresentation)
      ? {name:state.objects.lastSweet,presentation:state.objects.lastSweetPresentation,answer:null} : null;
    state.progress.originAsked = true;
    state.interaction.pending = 'origin';
    state.memory.events.push('origin_asked');
    say(state, 'L', `……さっきの${state.objects.lastSweet}ですが、どこで手に入れたんですか？`, state.l.warning>=2?'annoyed-look':'look');
  }


  function bGuarded(state) {
    return Boolean(C && C.guardedRelationship(state));
  }

  // B段階の正面視線は二つのゲージと過去の警戒履歴で判断する。
  // 同じ状態ならどの経路からB05に到達しても同じ表情になる。
  // 机の合図は強い好意が必要、人物評価は少し早い段階から見せられる。
  function bFrontImage(state, scene) {
    const { interest, warning } = state.l;
    const has = name => state.memory.events.includes(name);
    const safe = !has('high_warning_reached') &&
      (state.progress.insisted === 0 ||
       (state.progress.insisted === 1 && has('stage2_respect_acknowledged')));
    const sufficient = scene === 'desk' ?
      interest >= 4 && warning === 0 :
      interest >= 3 && warning <= 1;
    return safe && sufficient ? 'front' : 'look';
  }

  function observe(state, repeated) {
    const { l, progress, interaction } = state;
    interaction.quietActions++;

    if (progress.offered && interaction.quietActions >= 1 && l.warning <= 2 && l.interest < 2) {
      l.interest = 2;
    }
    if (l.warning > 0) {
      interaction.calmProgress++;
      l.warning--;
    }
    // A later calm observation after withdrawing from an earlier push makes
    // the change in behavior observable; it does not erase the push history.
    if (state.stage === 2 && progress.insisted > 0 &&
        state.memory.events.includes('stage2_back_after_push') && l.warning <= 2 &&
        !state.memory.events.includes('stage2_post_push_calm_observed')) {
      state.memory.events.push('stage2_post_push_calm_observed');
    }

    if (state.stage === 2 && !progress.motiveAsked && !state.memory.events.includes('sugar_observed')) {
      // This observation belongs to stage 2, not the stage-1 first contact.
      // A player can only cite L eating sugar after actually seeing it.
      state.memory.events.push('sugar_observed');
      state.memory.events.push('sugar_eaten_seen');
      say(state, '状況', 'Lは資料を見ながら、角砂糖を一つ口に入れた。');
    } else if (state.stage === 2 && progress.motiveAsked &&
               !progress.motiveFollowupAnswered && l.warning <= 3 &&
               !state.memory.events.includes('stage2_motive_pause_observed')) {
      // An optional observation between the motive answer and the follow-up.
      // This is a visible change, not a progress gate or a second question.
      state.memory.events.push('stage2_motive_pause_observed');
      state.memory.events.push('sugar_observed');
      state.memory.events.push('sugar_coffee_seen');
      say(state, '状況', 'Lはキーボードから手を離し、しばらく作業を止めた。\n角砂糖をコーヒーに5個放り込んだ後、また仕事に戻った。', bGuarded(state) ? 'annoyed-away' : 'normal');
    } else if (state.stage === 2 && progress.motiveAsked &&
               !progress.motiveFollowupAnswered && l.warning <= 3) {
      // Keep the meaningful first glance for the later desk milestone.
      // Do not fall through to stage-1 generic observation text.
      say(state, '状況', '変化はないようだ。Lは作業を続けている。', bGuarded(state) ? 'annoyed-away' : 'normal');
    } else if (state.stage === 2 && progress.motiveFollowupAnswered && l.warning <= 2) {
      progress.deskHintSeen = true;
      // The first observation is a milestone. Repeating it verbatim on every
      // observation makes an acknowledged input look like a failed input.
      if (!state.memory.events.includes('desk_hint_observed')) {
        state.memory.events.push('desk_hint_observed');
        const guarded=bGuarded(state);
        const firstGlance=guarded?'Lは机の端に一度視線を落とした。':'Lはこちらをじっと見ている。しばらくして、また仕事に戻った。';
        const extra=state.memory.events.includes('stage2_desk_cue_in_conversation')?'':(guarded?'\nそこには少し空きがある。':'\n机の端には少し空きがある。');
        say(state, '状況',firstGlance+extra,guarded ? 'eating-annoyed' : (bFrontImage(state,'desk')==='front'?'aware-front':'aware-look'));
      } else {
        say(state, '状況', '変化はないようだ。');
      }
    } else if (state.stage === 2) {
      // B repeat observations must NOT fall through to A's nail-biting cycle.
      // B01 and B05 have their own one-time discoveries; other repeats are quiet.
      say(state, '状況', '変化はないようだ。Lは作業を続けている。',
          (progress.motiveAsked && !progress.motiveFollowupAnswered ? bGuarded(state) : l.warning >= 4) ? 'annoyed-away' : 'normal');
    } else if (l.breakOpen) {
      say(state, '状況', state.memory.events.includes('stage1_first_work_break_seen')
        ? 'Lはまだモニターの資料を読み返している。'
        : 'Lは初めて手を止めた。モニターの資料を読み返している。','aware-no-look');
      state.memory.events.push('stage1_first_work_break_seen');
    } else if (!progress.noticed) {
      say(state, '状況', interaction.sameActionRun===1
        ? 'Lはモニターに集中している。キーボードを打つ音が響いている。'
        : 'キーボードの音が続いている。');
    } else if (progress.noticed) {
      const count=(state.memory.stage1AwareObservations||0)+1;
      state.memory.stage1AwareObservations=count;
      const quiet='Lはモニターを見ている。キーボードの音が続く。';
      if (count===1) say(state,'状況',quiet,'normal');
      else if (count%2===0 && l.warning<=2) say(state,'状況','Lはモニターを見たまま、爪を噛んでいる。','aware-no-look');
      else if (count>=5) say(state,'状況',count%4===3 ? '変化はないようだ。Lはモニターに向かったままだ。' : '変化はないようだ。Lは仕事に集中している。','normal');
      else say(state,'状況',quiet,'normal');
    } else {
      say(state,'状況','キーボードの音が続いている。','normal');
    }
  }

  // Stage-2 dialogue belongs to the sweet offering itself; later answers alter
  // L's interpretation of observable player behavior, never just echo a label.
  function stageTwoMotiveReady(state) {
    const h = state.memory.stage2;
    return state.stage === 2 && !state.progress.motiveAsked && state.l.warning <= 3 &&
      h.offers >= 2 && state.memory.events.includes('stage2_non_offer_contact');
  }

  const MOTIVE_RESPONSES = Object.freeze({
    hungry: { answer: '食べたそうだから', response: 'そうですか。' },
    friend: { answer: '仲良くなりたいから', response: 'そうですか。……変わってますね。' },
    watch: { answer: '食べるところを見たいから', response: '暇なんですね。' }
  });

  function askMotive(state, name, prior, different) {
    state.progress.motiveAsked = true;
    state.interaction.pending = 'motive';
    state.memory.events.push('motive_asked');
    const h=state.memory.stage2;
    const customChanged=different && (state.memory.customOffers?.byName?.[name]||0)>0;
    let question=`${different?'今度は':'また'}${name}ですか。何故、私にお菓子を？理由を教えてください。`;
    if(h.offers>=3) question=customChanged
      ? '随分と熱心ですね……。\nお菓子の種類まで変えて、何がそこまであなたを駆り立てるんですか？'
      : different?'……あなたも懲りませんね。\nお菓子を変えてまで、私に食べさせたい理由は何ですか？'
      :'諦めが悪い人ですね……。\n何故そこまでして私に食べさせたいんですか？';
    say(state, 'L', question, bGuarded(state) ? 'annoyed-look' : 'look');
  }

  function recallMotive(state) {
    const motive = state.memory.answers.motive;
    if (!motive) return false;
    state.progress.motiveRecalled = true;
    state.interaction.pending = 'motiveFollowup';
    state.memory.events.push('motive_recalled');


    const frontSafe = state.l.warning <= 1 &&
      !state.memory.events.includes('high_warning_reached') &&
      (state.progress.insisted === 0 ||
       (state.progress.insisted===1 && state.memory.events.includes('stage2_respect_acknowledged')));
    const frontEarned = frontSafe && state.l.interest >= 2 && (
      state.memory.events.includes('stage2_motive_pause_observed') ||
      state.memory.events.includes('sugar_observed') ||
      state.memory.stage2.offers >= 3);
    // Guarded follow-up: analytical interest, not an uninterrupted glare.
    const questionImage = !bGuarded(state) && frontEarned ? 'front' : 'look';
    if (motive === 'hungry') {
      say(state, 'L', '先ほど、私がお菓子を食べたそうに見えたと言っていましたが、どこを見てそう思ったんですか？', questionImage);
    } else if (motive === 'watch') {
      say(state, 'L', '食べるところを見たいと言っていましたが、何故ですか？', questionImage);
    } else {
      say(state, 'L', '私と仲良くなりたいと言っていましたが……理由は何ですか？', questionImage);
    }
    return true;
  }

  function startInterview(state) {
    state.interaction.pending = 'interviewHearing';
    state.interaction.pushDepth = 0;
    state.memory.events.push('interview_started');

    const line='まだ続ける気ですか。なるほど。少し話しましょう。\n私は、お菓子は不要、仕事の妨害になるのでやめるようにと、警告しましたよね？';
    say(state, 'L', line, 'front');
    state.dialogue.last.parts=[{who:'状況',text:'Lはこちらに向き直った。'},{who:'L',text:line}];
  }


  const DETENTION_ANSWERS = {
    opening: [{id:'yes',label:'はい'},{id:'deny',label:'違う'},{id:'watari',label:'ワタリに頼まれた'},{id:'avoid',label:'答えない'}],
    motive: [{id:'kind',label:'喜んでほしかった'},{id:'noMalice',label:'悪気はなかった'},{id:'sorry',label:'ごめんなさい'}],
    corner: [{id:'game',label:'そういうゲームだから'}]
  };
  function setDetentionQuestion(state,id,text,aside='') {
    const d=state.detention;
    d.phase='question';d.questionId=id;d.activeQuestion=text;d.questionAside=aside;
    d.waitMs=0;d.cue=0;state.interaction.pending='detainedAnswer';
    say(state,'L',text,'detention-call',aside);
  }
  function detentionQuestion(state,manual=false) {
    setDetentionQuestion(state,'opening','君の目的は私の仕事の妨害だと判断した。',manual?'通信機から応答があった。':'通信機からLの声が聞こえてきた。');
  }
  function detentionWait(state,elapsed) {
    const d=state.detention;
    if(state.room!=='detained'||d.phase!=='question')return false;
    d.waitMs=(d.waitMs||0)+Math.max(0,elapsed||0);
    const cue=d.waitMs>=35000?3:d.waitMs>=20000?2:d.waitMs>=10000?1:0;
    if(cue<=(d.cue||0))return false;
    d.cue=cue;
    if(cue===3) {
      record(state).roomAnswers.push(['NO ANSWER AT',({opening:'FIRST QUESTION',motive:'SECOND QUESTION',corner:'FINAL QUESTION'})[d.questionId]]);
      d.phase='timeoutEnd';state.interaction.pending=null;
      say(state,'L','黙秘を続ける気か。では、これ以上時間を割く必要はないな。','detention-call');
    }
    return true;
  }

  const DETENTION_TIMING=Object.freeze({ngPause:1300,warning:7000,refusals:3,vanish:350,notice:2600,fade:400,reveal:420});
  function beginDetentionFade(state, now=Date.now()) {
    if(state.room!=='detentionNotice' || state.detention.phase!=='notice') return false;
    state.detention.phase='fade';state.detention.fadeAt=now;
    return true;
  }
  function detentionTransitionTick(state, now=Date.now()) {
    const d=state.detention;
    if(state.room==='desk' && state.interaction.pending==='ngExit') {
      if(now>=d.ngUntil){enterDetention(state,true,now);return true;}
    }
    if(state.room==='desk' && state.interaction.pending==='forcedYes') {
      if(!Number.isFinite(d.warningAt)) {d.warningAt=now;d.noPresses=0;d.noGoneAt=null;}
      if(!Number.isFinite(d.noGoneAt) && now-d.warningAt>=DETENTION_TIMING.warning) {
        d.noGoneAt=d.warningAt+DETENTION_TIMING.warning;return true;
      }
    }
    if(state.room==='detentionNotice') {
      if(d.phase==='notice') {
        if(!Number.isFinite(d.noticeAt)) d.noticeAt=now;
        if(now-d.noticeAt>=DETENTION_TIMING.notice) return beginDetentionFade(state,now);
      } else if(d.phase==='fade' && now-d.fadeAt>=DETENTION_TIMING.fade) {
        continueDetention(state,now);d.revealUntil=now+DETENTION_TIMING.reveal;return true;
      }
    }
    return false;
  }
  function enterDetention(state, ng=false, now=Date.now()) {
    state.interaction.pending = null;

    state.room = 'detentionNotice';
    state.detention = {step:0, questionId:'opening', phase:'notice', entryAt:null, firstActionAt:null, contradiction:false, falseWatariClaim:false, prior:null, priorReason:null, questions:0, silence:0, apologies:0, observations:0};
    state.detention.noticeAt=now;
    if(ng)state.detention.ngExit=true;
    state.memory.events.push('detention_notice');
    say(state, '状況', 'Lに有害な存在だと判断されました。', 'front');
  }


  function continueDetention(state, now=Date.now()) {
    if (state.room !== 'detentionNotice') return;
    state.room = 'detained';
    state.detention.phase = 'entry';
    state.detention.entryAt = now;
    state.detention.firstActionAt = null;
    state.memory.events.push('detained');
    if(state.detention.ngExit){finishDetention(state);return;}
    say(state, '状況', '目が覚めると、窓のない部屋にいた。', 'detention-room');
  }
  function finishDetention(state) {
    const d=state.detention;d.phase='ended';d.afterCutReady=true;d.afterCutActions={talk:0,observe:0,sweet:0};
    state.ending=d.ngExit?'secret':'detention';state.interaction.pending=null;
    say(state,'状況','','detention-room');
  }
  function detainedTick(state, now=Date.now()) {
    if (state.room !== 'detained' || state.detention.phase !== 'entry') return false;
    const d=state.detention;
    if (!Number.isFinite(d.firstActionAt)) return false;
    if (now - d.firstActionAt < 5000) return false;
    detentionQuestion(state);
    return true;
  }
  function detainedAction(state,type) {
    const d=state.detention;
    if(!['talk','observe','sweet'].includes(type))return;
    if(d.phase==='ended') {
      const counts=d.afterCutActions ||= {talk:0,observe:0,sweet:0};
      const quiet=Object.values(counts).every(n=>n>=2);
      counts[type]++;
      say(state,'状況',quiet?'応答はない。':({talk:'返事はない。',observe:'扉にはドアノブがない。',sweet:'もうお菓子はない。'})[type],'detention-room');return;
    }
    if(d.phase!=='entry')return;
    if(type==='talk'){detentionQuestion(state,true);return;}
    if(!Number.isFinite(d.firstActionAt))d.firstActionAt=Date.now();
    say(state,'状況',type==='sweet'?'お菓子が手元にない。':(d.observations++===0?'扉が開かない。':'室内には監視カメラと通信機がある。'),'detention-room');
  }
  function detainedAnswer(state,value) {
    const d=state.detention;
    if(d.phase!=='question'||!DETENTION_ANSWERS[d.questionId]?.some(x=>x.id===value))return;
    const label=({yes:'YES',deny:'NO',watari:'WATARI ASKED ME',avoid:'DECLINED TO ANSWER',kind:'TO PLEASE YOU',noMalice:'NO BAD INTENT',sorry:'I AM SORRY',game:'BECAUSE THAT IS THE GAME'})[value];
    record(state).roomAnswers.push([({opening:'REPLY ABOUT INTERFERENCE',motive:'STATED EXPLANATION',corner:'STATED REASON FOR CONTINUING'})[d.questionId],label]);
    d.questions=(d.questions||0)+1;
    if(value==='sorry')record(state).apologies++;
    if(d.questionId==='opening') {
      if(value==='yes'){d.phase='admitEnd';state.interaction.pending=null;say(state,'L','では、これ以上の質問は不要だな。','detention-call');return;}
      if(value==='avoid'){setDetentionQuestion(state,'corner','黙秘するのは自由だが、理由なく解放はできない。\n何故私の警告に従わなかった？');return;}
      setDetentionQuestion(state,'motive',value==='deny'?'否定しても無駄だ。\nでは、どういうつもりだった。':'ワタリはそんな指示をしていない。\n弁明するなら、もう少し筋の通るものにしろ。');return;
    }
    if(d.questionId==='motive') {
      setDetentionQuestion(state,'corner',({kind:'善意を主張しても無駄だ。',noMalice:'悪意の有無は聞いていない。',sorry:'謝罪は必要ない。'})[value]+'\n妨害が目的でないのなら、何故私の警告に従わなかった？');return;
    }
    d.phase='finalEcho';state.interaction.pending=null;say(state,'L','……ゲーム？','detention-call');
  }


  function recallOrigin(state) {
    const {memory,progress,l,objects}=state;
    const origin=memory.originContext;
    if (!origin || !origin.name || !Number.isInteger(origin.presentation) ||
        !['shop','made'].includes(origin.answer) || origin.answer!==memory.answers.origin ||
        memory.events.includes('stage2_origin_recalled') ||
        !progress.motiveFollowupAnswered || !progress.deskHintSeen ||
        l.interest<3 || l.warning>1 || bGuarded(state)) return false;
    let text;
    if (origin.answer==='shop') {
      text=`先ほどの${origin.name}は買ったと言ってましたけど……どこの店か、あとで教えてください。`;
    } else if (objects.lastSweet && objects.lastSweet!==origin.name) {
      text=`先ほどの${objects.lastSweet}もあなたが作ったんですか？\nだとしたら随分手間をかけるんですね。`;
    } else {
      // Refers to the original named sweet, not verified provenance for a new item.
      text=`そういえば、先ほどの${origin.name}はあなたが作ったんでしたね。\n随分手間をかけるんですね。`;
    }
    memory.events.push('stage2_origin_recalled');
    state.interaction.originRecallInput = state.interaction.inputCount;
    say(state,'L',text,'front');
    return true;
  }

  function talk(state, repeated) {
    const { l, progress, interaction } = state;
    // Stage 2 is an established conversation, not a second copy of stage 1.
    if (state.room === 'detained') { detainedAction(state, 'talk'); return; }
    if (state.stage === 2) {
      // A calm conversation AFTER withdrawing from a single push is also
      // observable evidence of changed behavior. Observation is not a hidden
      // mandatory prerequisite for L to recognize restraint. A single talk
      // cannot erase repeated pressure, high warning, or a contradiction.
      if (progress.motiveFollowupAnswered && progress.insisted === 1 &&
          l.warning <= 2 && !state.memory.events.includes('high_warning_reached') &&
          state.memory.events.includes('stage2_back_after_push') &&
          !state.memory.events.includes('stage2_post_push_calm_talk')) {
        state.memory.events.push('stage2_post_push_calm_talk');
      }
      if (progress.motiveAsked && !progress.motiveRecalled &&
          l.warning <= 3 && recallMotive(state)) return;
      // The desk hint is a change in L's attitude; his assessment of the
      // player's restraint is a separate, optional conversation. Observing
      // first must not silently consume that conversational response.
      if (progress.motiveFollowupAnswered && l.warning <= 2) {
        const respectsRefusal = state.memory.events.includes('stage2_refusal_respected');
        const changedBehavior = progress.insisted === 1 &&
          (state.memory.events.includes('stage2_post_push_calm_observed') ||
           state.memory.events.includes('stage2_post_push_calm_talk'));
        const respectReady = respectsRefusal &&
          (progress.insisted === 0 || changedBehavior) &&
          !state.memory.events.includes('stage2_respect_acknowledged');
        if (respectReady) {
          state.memory.events.push('stage2_respect_acknowledged');
          // On the calm conversation path, present the desk cue in the same
          // turn, but as narration separate from L's judgment. A prior glance
          // from observation remains a distinct reward, not overwritten.
          const cueNow = !progress.deskHintSeen && interaction.quietActions >= 1;
          if (cueNow) {
            progress.deskHintSeen = true;
            state.memory.events.push('stage2_desk_cue_in_conversation');
          }
          const cue = cueNow ? 'Lは一瞬机の端を見た。少し空きがある。' : '';
          if (changedBehavior) {
            say(state, 'L', '最初は嫌がらせかと思いましたが……どうやら違うようですね。', bFrontImage(state,'assessment'), cue);
          } else {
            say(state, 'L', bGuarded(state)?'あなたに悪意がない事はわかりました。':'あなたに悪意はなさそうですね。', bFrontImage(state,'assessment'), cue);
          }
          return;
        }
        if (!state.memory.events.includes('stage2_respect_acknowledged') &&
            !state.memory.events.includes('stage2_talk_fallback_once')) {
          state.memory.events.push('stage2_talk_fallback_once');
          const cueNow=!progress.deskHintSeen;
          if(cueNow) {
            progress.deskHintSeen=true;
            state.memory.events.push('stage2_desk_cue_in_conversation');
          }
          const guardedCue=bGuarded(state)||l.warning>=2;
          say(state, 'L', guardedCue?'…………何ですか？':bFrontImage(state,'desk')==='front'?'何かありましたか？':'話は聞いていますよ。どうかしましたか？', guardedCue?'annoyed-look':bFrontImage(state,'desk'),
              cueNow?(guardedCue?'Lは机の端に一度視線を落とした。\nそこには少し空きがある。':'Lは一瞬机の端を見た。少し空きがある。'):'');
          return;
        }
      }
      if (recallOrigin(state)) return;

      if (repeated && Number.isInteger(interaction.originRecallInput) &&
          interaction.inputCount === interaction.originRecallInput + 1 &&
          state.memory.events.includes('stage2_origin_recalled')) {
        say(state, 'L', '聞いていますよ。どうしました？', 'front');
        return;
      }
      const responseImage = l.warning===3 ? 'annoyed-look' : 'look';
      if (l.warning >= 4) {
        say(state, 'L', '今、話す必要ありませんよね？', 'annoyed-away');
      } else if (progress.motiveFollowupAnswered) {
        // After L has questioned and listened to the player's motive, the
        // ordinary response may shift subtly. No new question or free progress:
        // the player still decides when to offer another sweet.
        const apologized=state.memory.events.includes('interview_released')&&state.memory.events.some(e=>e.startsWith('preinterview:')&&e.endsWith(':sorry'));
        // Carry the guarded cue's gaze away only within consecutive ordinary talk.
        // Preserve priority conversations, history and portrait selection.
        const prior=state.dialogue.last;
        const afterGuardedCue=repeated&&(bGuarded(state)||l.warning>=2)&&
          ((prior.text==='…………何ですか？'&&prior.image==='annoyed-look')||
           (['聞いていますよ。','聞こえています。'].includes(prior.text)&&prior.image==='annoyed-away'));
        const img=afterGuardedCue?'annoyed-away':responseImage==='look'&&['front','aware-front'].includes(prior.image)&&l.interest>=3&&l.warning<=1&&!bGuarded(state)?'front':responseImage;
        const wary=l.warning===3||apologized||(repeated&&bGuarded(state)&&img==='annoyed-away');
        say(state, 'L', wary ? (repeated?'聞こえています。':'他にもまだなにか？') : (repeated?'聞いていますよ。':'他にも何かありますか？'), img);
      } else {
        say(state, 'L', repeated ? 'それで？' : '何か用ですか？', responseImage);
      }
      return;
    }
    if (progress.noticed) {
      if (questionReady(state) && !progress.originAsked) { askOrigin(state); return; }
      const times=interaction.sameActionRun;
      const afterOffer=progress.offered;
      // Long repeated talk after an actual refusal can increase warning.
      // Unlike ordinary conversation, this records ignoring a repeated boundary.
      if (afterOffer && times>=3) pressure(state,1);
      const high=l.warning>=4;


      let spoken=false, text='', recordEvent=null, image=repeated && state.dialogue.last.image==='annoyed-away' ? 'annoyed-away' : 'normal';
      if (high) {
        spoken=true; image='annoyed-away';
        // Only explicit requests not to speak are warnings; the middle reply is not.
        if(times!==2) recordEvent='warning';
        text=times>=3?'仕事の邪魔です。話しかけないでください。':
             times>=2?'今話す事はありません。':
             afterOffer?'用がないなら話しかけないでください。':
                        '今は仕事中です。話しかけないでください。';
      } else if (afterOffer && times>=2) {
        spoken=true;
        text='急を要する話でなければ、後にしてください。';
      } else if (!state.memory.events.includes('stage1_work_resumed_spoken')) {
        state.memory.events.push('stage1_work_resumed_spoken');
        say(state,'状況','Lは仕事を再開した。',image);
        return;
      } else {
        // Low-warning initial talk is still not an early A07-style question.
        say(state,'状況','Lは作業を続けている。',image);
        return;
      }
      if (spoken) say(state,'L',text,image,'',recordEvent);
    } else if (l.breakOpen) {
      progress.noticed = true;
      l.interest = 1;
      l.breakOpen = false;
      l.work = 'busy';
      interaction.quietActions = 0;
      interaction.calmProgress = 0;


      const sawFirstBreak = state.memory.events.includes('stage1_first_work_break_seen');


      const visiblyIrritated = l.warning >= 2 ||
        (interaction.lastType === 'talk' && interaction.sameActionRun >= 3);
      say(state, '状況', sawFirstBreak
        ? 'Lは資料を読むのをやめた。こちらの声は届いたらしい。'
        : 'Lが手を止めた。こちらの声は届いたらしい。',
        visiblyIrritated ? 'annoyed-away' : 'normal');
    } else {
      if (repeated && interaction.sameActionRun >= 2) pressure(state);
      // A pre-contact three-talk run is the visible early escalation.
      // Do not make ordinary observation or a single talk count as hostility.
      const earlyIrritation = l.warning >= 4 || (repeated && interaction.sameActionRun>=3);
      say(state, '状況', earlyIrritation
        ? 'Lは返事をしない。キーを打つ音がいっそう速くなった。'
        : repeated ? '返事はない。Lはモニターを見たままだ。'
          : 'Lから返事がない。キーボードの音だけが続いている。',
        earlyIrritation ? 'annoyed-away' : 'normal');
    }
  }

  function rememberRefusal(state, name) {
    const item = sweetMemory(state, name);
    item.offered++;
    item.refused++;
  }

  // Stage 2 can conclude only after L has heard the motive, reflected on it,
  // and the player makes a later, non-pushy offer. No automatic progression on
  // answering the question or reading the recalled answer.
  function deskPermissionReady(state, name) {
    if (state.stage !== 2 || !state.progress.motiveFollowupAnswered || state.progress.deskOffered) return false;
    if (state.l.warning > 2 || state.interaction.quietActions < 1) return false;
    // Desk permission requires a cue seen in conversation or observation.
    // Personal assessment alone is insufficient.
    return state.progress.deskHintSeen && state.interaction.offeringStreak <= 1;
  }


  function recordCustomOffer(state, name) {
    const h=state.memory.customOffers ||= {byName:Object.create(null),order:[]};
    const was=Number(h.byName[name]) || 0;
    if (was===0 && !h.order.includes(name)) h.order.push(name);
    h.byName[name]=was+1;
  }
  function preferredCustomName(state) {
    const h=state.memory.customOffers;
    if (!h || !Array.isArray(h.order)) return null;
    let best=null, count=0;
    for (const name of h.order) {
      const c=Number(h.byName?.[name])||0;
      if(c>count) {best=name;count=c;}
    }
    return best;
  }
  // Return the remembered custom sweet when L prefers it to the most recent offer.
  // The UI can prefill this name without restricting other choices.
  function rememberedSweetReoffer(state) {
    if (state.stage !== 2 || state.ending || state.interaction.pending ||
        state.progress.deskOffered || !state.progress.motiveFollowupAnswered ||
        !state.progress.deskHintSeen || state.l.warning > 2 ||
        !state.memory.events.includes('stage2_typed_different_rejected')) return null;
    const preferred=preferredCustomName(state);
    return preferred && state.memory.stage2.lastName !== preferred ? preferred : null;
  }

  function offerDeskPermission(state, name) {
    state.progress.deskOffered = true;
    state.objects.offer = name;
    state.interaction.pending = 'deskDecision';
    state.memory.events.push('desk_permission');
    const chosen=preferredCustomName(state);
    state.memory.stage2.preferredCustomName=chosen;
    const count=state.memory.stage2.byName[name]||0;
    const text=C ? (chosen===name && count>=2 && !state.memory.events.includes('stage2_typed_different_rejected')
      ? `よほど${name}を${root.LGameItems.foodInfo(name)?.drink ? '飲ませたい' : '食べさせたい'}ようですね。……そこに置いておいてください。`
      : 'そこに置いておいてください。')
      : `……${name}ですか。そこに置いておいてください。`;


    const has = key => state.memory.events.includes(key);
    const safe = !has('high_warning_reached') &&
      (state.progress.insisted === 0 ||
       (state.progress.insisted === 1 && has('stage2_respect_acknowledged')));
    const rapport = has('stage2_respect_acknowledged') || has('stage2_talk_fallback_once');
    const bImage = safe && state.l.interest >= 4 && state.l.warning === 0 &&
      state.progress.insisted === 0 && rapport && !has('b07_now_asked')
      ? 'front'
      : safe && state.l.interest >= 2 && state.l.warning <= 1 ? 'look' : 'normal';
    const cImage = C && typeof C.permissionGazePreviewImage === 'function'
      ? C.permissionGazePreviewImage(state) : null;
    const image = cImage === 'annoyed-away' ? 'annoyed-away'
      : cImage === 'front' ? 'front'
      : bImage;
    // Author-approved: only the repeated ordinary heart permission preview
    // matches the already-adopted placement portrait. Keep good/guarded paths.
    const ordinaryRepeatedHeart = C && image === 'look' && chosen===name && count>=2 &&
      !has('stage2_typed_different_rejected') && root.LGameItems.heartItem(name) &&
      C.permissionPlacementPreviewImage(state,name,image)==='annoyed-front';
    // Ordinary permission stays averted; the C waiting instruction faces the player.
    const permissionImage=root.LGameItems.heartItem(name)?(ordinaryRepeatedHeart ? 'annoyed-front' : image):(cImage==='annoyed-away'?'annoyed-away':'normal');
    say(state, 'L', text, permissionImage);
  }

  // Stage 2 uses two layers: lifetime history for recognition, stage-specific
  // history for progression. Repeated attempts within a streak prompt a choice;
  // they never silently count as a forced offer.
  function stageTwoSweet(state, name) {
    const { memory, objects, interaction } = state;
    const history = memory.stage2;
    const prior = history.byName[name] || 0;
    const different = history.lastName !== null && history.lastName !== name;
    objects.lastSweet = name;
    objects.lastSweetPresentation = interaction.inputCount;
    state.progress.offered = true;
    // The follow-up answer is meaningful only when L later observes a change.
    // Do not let desk permission preempt the one-time contradiction response.
    const recallEvent = 'motive_none_variety_challenge';
    const preferred=C ? preferredCustomName(state) : null;
    if (preferred && name!==preferred && state.progress.motiveFollowupAnswered && state.progress.deskHintSeen && state.l.warning<=2) {
      rememberRefusal(state,name);history.offers++;history.byName[name]=prior+1;
      if(!history.distinct.includes(name))history.distinct.push(name);history.lastName=name;
      const askedBefore=memory.events.includes('stage2_typed_different_rejected');
      if(!askedBefore)memory.events.push('stage2_typed_different_rejected');
      say(state,'L',askedBefore?`${preferred}がいいです。`:`……${preferred}じゃないんですか。なら、いりません。`,askedBefore ? (state.l.interest >= 4 ? 'annoyed-front' : 'annoyed-look') : 'look','',askedBefore?null:'refusal');
      interaction.offeringStreak=0; // Name correction is not escalating pressure.
      interaction.pending=null;return;
    }
    const recallReady = state.progress.motiveFollowupAnswered &&
      state.memory.answers.motive === 'watch' &&
      state.memory.answers.motiveFollowup === 'none' && different &&
      !memory.events.includes(recallEvent);
    if (!recallReady && deskPermissionReady(state, name)) {
      sweetMemory(state, name).offered++;
      history.offers++;
      history.byName[name] = prior + 1;
      if (!history.distinct.includes(name)) history.distinct.push(name);
      history.lastName = name;
      offerDeskPermission(state, name);
      return;
    }
    rememberRefusal(state, name);
    history.offers++;
    history.byName[name] = prior + 1;
    if (!history.distinct.includes(name)) history.distinct.push(name);
    history.lastName = name;
    if (stageTwoMotiveReady(state)) { askMotive(state, name, prior, different); return; }
    if (recallReady) {
      memory.events.push(recallEvent);
      say(state, 'L', 'あなたは先ほど“理由はない”と言いましたが、種類を変えてまで私に勧めるのは何故ですか？', 'look');
      // This is a question about the player's intent, not a refusal.
      interaction.pending = 'varietyReason';
      return;
    } else if (prior > 0) {
      say(state, 'L', `また${name}ですか……。${root.LGameItems.foodInfo(name)?.drink ? '今は飲みたくないです。' : '今は食べたくないです。'}`, bGuarded(state) ? 'annoyed-away' : bFrontImage(state,'desk'),'','refusal');
    } else if (different) {
      say(state, 'L', `今度は${name}ですか……。${root.LGameItems.foodInfo(name)?.drink ? '今は飲みたくないです。' : '今は食べたくないです。'}`, bGuarded(state) ? 'annoyed-away' : bFrontImage(state,'desk'),'','refusal');
    } else {
      say(state, 'L', `${name}ですか。今はいりません。`, bGuarded(state) ? 'annoyed-away' : bFrontImage(state,'desk'),'','refusal');
    }
    // The player can choose pressure on EVERY stage-2 refusal, independently
    // of repeated item or changing varieties.
    interaction.pending = 'pushChoice';
  }

  function offerSweet(state, rawName, repeated) {
    const { l, progress, interaction, objects } = state;
    const name = capSweetName(rawName || 'チョコレート');
    if (!progress.noticed) {
      if (l.breakOpen) {
        objects.lastSweet = name;
        objects.lastSweetPresentation = interaction.inputCount;
        progress.noticed = true;
        progress.offered = true;
        rememberRefusal(state, name);
        l.interest = 1;
        l.breakOpen = false;
        l.work = 'busy';
        interaction.quietActions = 0;


        const continuousSweets = interaction.lastType === 'sweet' && interaction.sameActionRun >= 3;
        say(state, '状況', `Lは差し出した${name}を一瞬見たが、受け取らなかった。`,
            continuousSweets ? 'annoyed-away' : 'normal');
      } else {
        // A's deliberate complete silence remains intact. Repeated sweet
        // attempts should visibly acknowledge a new input without implying
        // that L has looked up or that the hidden milestone has not advanced.
        say(state, '状況', repeated
          ? 'Lは相変わらずモニターを見ている。'
          : `Lはこちらを見ない。${name}を渡せなかった。`);
      }
      return;
    }

    if (state.stage === 2) {
      stageTwoSweet(state, name);
      return;
    }

    objects.lastSweet = name;
    objects.lastSweetPresentation = interaction.inputCount;
    rememberRefusal(state, name);
    // A: an ignored sweets run may be remembered without inflating warning.
    // The first WORDS after that run should already show displeasure,
    // but must never face the player before A07's first LOOK reward.
    const preContactSweetSpam=(Number(state.memory.stage1Actions?.maxSameTypeRun?.sweet)||0)>=2;
    // Only consecutive re-offers AFTER a clear refusal count as pressure in A.
    // Calmer mixed actions can still recover and the original sweet memory persists.
    if (progress.offered && repeated) pressure(state,1);
    if (!progress.offered) {
      progress.offered = true;
      l.interest = Math.max(l.interest, 1);
      interaction.quietActions = 0;
      interaction.calmProgress = 0;
      if (!state.memory.events.includes('stage1_sweet_refusal_spoken'))
        state.memory.events.push('stage1_sweet_refusal_spoken');
      say(state, 'L', '今は結構です。',
        preContactSweetSpam || l.warning>=2 ? 'annoyed-away' : 'normal','','refusal');
    } else {


      const firstVerbal = !state.memory.events.includes('stage1_sweet_refusal_spoken');
      if (firstVerbal) state.memory.events.push('stage1_sweet_refusal_spoken');
      say(state, 'L', firstVerbal ? '今は結構です。' : l.warning >= 4
        ? '何度も同じことを言わせないでください。'
        : repeated ? '結構です。' : '先ほども断りましたが？',
        preContactSweetSpam || l.warning >= 2 ? 'annoyed-away' : 'normal','',!firstVerbal && l.warning>=4?'warningAndRefusal':'refusal');
    }
  }


  // Stage 3: physical placement is NOT the win condition. L chooses to eat.
  function placeOnDesk(state, name) {
    state.objects.desk = name;
    state.stage = 3;
    if(C) C.init(state);
    else { state.stage3 = {phase:'placed', waited:false, rushed:0, stared:false, eatenSweet:null}; state.interaction.pending = 'stage3First'; state.memory.events.push('desk_placed'); }
  }
  function showDeskPlacement(state, name) {
    if (!C) {
      say(state,'状況',`${name}を机の端に置いた。Lはお菓子を見て少し考えたあと、またモニターに目を移した。`);
      return;
    }
    const parts=C.deskPlacementParts(name,state);
    say(state,'場面',parts.map(part=>part.text).join('\n'),C.deskPlacementImage(state,name));
    // The UI renders the L line with exactly one pair of quotation marks.
    state.dialogue.last.parts=parts;
    C.rememberHeartPlacement(state,parts);
    state.interaction.pending='cPlacementConfirm';
  }
  function stageThreeAnswer(state, value) {
    const p = state.interaction.pending;
    const s = state.stage3;
    const name = state.objects.desk;
    if (!name || state.ending) return;
    if (value === 'withdraw' && ['stage3First','stage3Space','stage3Return'].includes(p)) {
      state.objects.desk = null;
      s.phase = 'withdrawn';
      state.stage = 2;
      state.progress.deskOffered = false;
      state.interaction.offeringStreak = 0;
      state.interaction.pending = null;
      state.memory.events.push('stage3_withdrawn');
      say(state,'状況',`${name}を机から下げた。Lは仕事を続けている。`);

      return;
    }
    if (p === 'stage3First' || p === 'stage3Return') {
      if (value === 'urge') {
        s.rushed++;
        state.interaction.pending = 'stage3Return';
        say(state,'L',s.rushed===1?'食べるかどうかは私が決めます。':'先ほども言いましたが、仕事中です。','look');
        return;
      }
      if (value !== 'wait') return;
      s.waited = true;
      s.phase = 'break';
      state.interaction.pending = 'stage3Space';
      say(state,'状況',`しばらくして、Lの手が止まった。机の端の${name}に視線を向ける。`,'look');
      return;
    }
    if (p === 'stage3Space') {
      if (value === 'stare') {
        s.stared = true;
        state.interaction.pending = 'stage3Space';
        say(state,'L','……そんなに見られていると、食べづらいんですが。','look');
        return;
      }
      if (value !== 'space') return;
      s.phase = 'reaching';
      state.interaction.pending = 'stage3Confirm';
      say(state,'状況',`少し離れていると、Lは${name}に手を伸ばした。`,'look');
      return;
    }
    if (p === 'stage3Confirm' && value === 'watch') {
      s.phase='eaten';
      state.interaction.pending=null;
      sweetMemory(state,name).eaten++;
      s.eatenSweet = name;
      // Eating consumes the desk item; preserve its identity in stage3 for
      // the ending message and save/reload instead of leaving a phantom ×1.
      state.objects.desk = null;
      state.memory.events.push('first_eat');
      state.ending='firstEat';
      say(state,'状況',`L「……まだ待っていたんですか。」\n${root.LGameItems.foodInfo(name)?.en==='WEDDING CAKE'?'小さく息をつき、':`小さく息をつき、Lは${name}を手に取った。\n`}Lは${name}を一口食べた。「これで満足ですか」とでも言いたげにこちらを見ながら食べ終え、また仕事に戻った。`,'look');
    }
  }

  // Pure state transition: no DOM calls, no timers, no localStorage.
  function actionCore(state, type, sweet, source) {
    if (state.room === 'detentionNotice') {
      if (type === 'beginDetentionFade') beginDetentionFade(state);
      else if (type === 'continueDetention') continueDetention(state);
      return;
    }
    if(state.room==='detained' && type==='advanceEnding') {
      const d=state.detention;
      if(d.phase==='finalEcho'){d.phase='finalVerdict';say(state,'L','なら、お前の負けだ。','detention-call');}
      else if(['finalVerdict','admitEnd','timeoutEnd'].includes(d.phase)) {
        d.phase='report';state.ending='detention';d.reportText=buildReport(state);d.reportShown=0;d.reportElapsedMs=0;d.reportResumed=false;
      } else if(d.phase==='report') {
        finishDetention(state);
      }
      return;
    }
    if(state.room==='detained'){detainedAction(state,type);return;}
    if (C && state.stage===3 && state.objects.desk!==null) { return C.action(state,type); }
    if (state.ending || state.interaction.pending || state.objects.desk !== null) return;
    if (!['observe', 'talk', 'sweet'].includes(type)) return;

    const interaction = state.interaction;
    const wasNoticed = state.progress.noticed;
    const repeated = interaction.lastType === type;
    interaction.sameActionRun = repeated ? interaction.sameActionRun + 1 : 1;
    interaction.lastType = type;
    interaction.inputCount++;
    interaction.offeringStreak = type === 'sweet' ? interaction.offeringStreak + 1 : 0;


    if (state.stage === 1) {
      const h = state.memory.stage1Actions ||= fresh().memory.stage1Actions;
      h[type] = (Number(h[type]) || 0) + 1;
      const runs = h.maxSameTypeRun ||= {talk:0, observe:0, sweet:0};
      runs[type] = Math.max(Number(runs[type]) || 0, interaction.sameActionRun);
      const name = type==='sweet' ? capSweetName(sweet||'チョコレート') : null;
      if(name !== null) {
        const names = h.bySweet ||= Object.create(null);
        names[name] = (Number(names[name]) || 0) + 1;
      }
      const recent = h.recent ||= [];
      recent.push({type, name, noticedBefore: Boolean(wasNoticed)});
      if(recent.length > 120) recent.splice(0,recent.length-120);
    }

    // Count actions after the motive answer, not the talk which asks the question.
    if (state.stage === 2 && state.memory.answers.motive &&
        !state.progress.motiveRecalled && type !== 'talk') {
      interaction.actionsAfterMotive++;
    }
    // A withdrawal alone is not a new interaction with L. Stage 2's first
    // motive question requires at least one actual TALK or OBSERVE after
    // reaching stage 2, preventing offer→withdraw loops from doing it alone.
    if (state.stage === 2 && (type === 'observe' || type === 'talk') &&
        !state.memory.events.includes('stage2_non_offer_contact')) {
      state.memory.events.push('stage2_non_offer_contact');
    }
    if (type === 'observe') observe(state, repeated);
    else if (type === 'talk') talk(state, repeated);
    else {
      if (C && state.stage===2 && source==='custom') recordCustomOffer(state,capSweetName(sweet||''));
      offerSweet(state, sweet, repeated);
    }

    // A dialogue prompt pauses ordinary turn progression until answered.
    if (interaction.pending || (!wasNoticed && state.progress.noticed)) return;
    const becameBreak = advanceWork(state);
    if (becameBreak && type === 'observe') {
      say(state, '状況', 'Lは初めて手を止めた。モニターの資料を読み返している。','aware-no-look');
      state.memory.events.push('stage1_first_work_break_seen');
    }
  }

  function answerCore(state, value) {
    const pending = state.interaction.pending;
    if (state.room==='detained') { if (pending==='detainedAnswer') detainedAnswer(state,value); return; }
    if (state.ending) return;
    // Accept the compatibility re-offer action without a pending question.
    if (!pending && value==='reofferRememberedSweet') {
      const remembered=rememberedSweetReoffer(state);
      if (remembered) action(state,'sweet',remembered,'remembered-reoffer');
      return;
    }
    if (!pending) return;
    if (C && pending.startsWith('c')) { const result=C.answer(state,value); if(result?.detain)enterDetention(state); return; }
    if (pending.startsWith('stage3')) { stageThreeAnswer(state,value); return; }
    if (pending === 'varietyReason') {
      if (!['want', 'unsure', 'silent'].includes(value)) return;
      state.interaction.pending = null;
      state.memory.answers.varietyReason = value;
      state.memory.events.push('motive_none_variety_answered');
      // Answering a question is not the same action as pressuring L to eat.
      // Leave the actual offer/refusal decision to the next sweet attempt.
      if (value === 'want') say(state, 'L', '食べるところを見たいから勧める。勧めるのは食べてほしいから……。まあ、熱意は伝わりました。', 'look');
      else if (value === 'unsure') say(state, 'L', 'そうですか。適当な理由をつけるよりは正直ですね。', 'look');
      else say(state, 'L', '私には食べることを求めるのに、理由は教えてくれないんですね。', 'look');
      return;
    }
    if (pending === 'pushChoice' || pending === 'pushAgain') {
      if (!['back', 'insist'].includes(value)) return;
      state.interaction.pending = null;
      if (value === 'back') {
        state.interaction.offeringStreak = 0;
        state.interaction.pushDepth = 0;
        state.interaction.quietActions++;
        if (state.stage === 2) {
          if (!state.memory.events.includes('stage2_refusal_respected')) {
            state.memory.events.push('stage2_refusal_respected');
          }
          if (state.progress.insisted > 0 &&
              !state.memory.events.includes('stage2_back_after_push')) {
            state.memory.events.push('stage2_back_after_push');
          }
        }
        if (state.l.warning > 0) state.l.warning--;
        say(state, '状況', `それ以上は勧めず、${state.objects.lastSweet || 'お菓子'}を引っ込めた。`);
      } else {
        pressure(state, pending === 'pushAgain' ? 2 : 1);
        state.interaction.pushDepth++;
        state.progress.insisted++;
        if (state.memory.events.includes('interview_released')) { state.memory.events.push('repeated_push_after_release'); enterDetention(state); }
        else if (state.interaction.pushDepth >= 3) startInterview(state);
        else {
          state.interaction.pending = 'pushAgain';
          say(state, 'L', state.interaction.pushDepth === 1
            ? '……しつこいですね。仕事の邪魔です。'
            : '邪魔だと言ったはずです。やめてください。', 'annoyed-look','','warning');
        }
      }
      return;
    }
    if (pending === 'motiveFollowup') {
      const motive = state.memory.answers.motive;
      const allowed = motive === 'hungry' ? (state.memory.events.includes('sugar_observed') ? ['sugar','guess','refusal'] : ['guess','refusal']) : motive === 'watch' ? ['happy','curious','none'] : ['glad','forSweet','deny'];
      if (!allowed.includes(value)) return;
      state.interaction.pending = null;
      state.progress.motiveFollowupAnswered = true;
      state.memory.answers.motiveFollowup = value;
      state.memory.events.push('motive_followup_answered');
      const responses = {
        sugar:'よく見ていますね。', guess:'根拠がないなら、それはあなたの願望では？',
        refusal:'単に断っただけですよ。変でしたか？',
        happy:'私が食べると嬉しい……？そうですか……', curious:'…………本当に暇なんですね。',
        none:'わかりました。では、そういうことにしておきましょう。',
        glad:'なるほど……。', forSweet:'お菓子を食べさせるために仲良くなり、仲良くなるためにお菓子を勧める……よく考えられていますね。', deny:'では、私の勘違いということにしておきましょう。'
      };


      const questionWasFront = state.dialogue.last.image === 'front';
      // Use the response-specific gaze for a non-guarded question.
      // Any newly incurred warning takes effect on subsequent scenes.
      const guardedBeforeAnswer = bGuarded(state);
      if (value === 'sugar' || value === 'happy') state.l.interest = Math.min(State.MAX_INTEREST, state.l.interest + 1);
      if (motive === 'friend') {
        // This exchange is a meaningful change in L's assessment, not just flavor text.
        if (value === 'glad') state.l.interest = Math.min(State.MAX_INTEREST, state.l.interest + 2);
        else if (value === 'forSweet') {
          state.l.interest = Math.min(State.MAX_INTEREST, state.l.interest + 1);
          state.l.warning = Math.max(0, state.l.warning - 2);
        }
        else if (value === 'deny') pressure(state, 2);
      }
      const closes = value === 'none' || value === 'deny';
      const engaged = ['sugar','happy','glad','forSweet'].includes(value);
      const responseImage = guardedBeforeAnswer ? (closes ? 'annoyed-away' : engaged ? 'look' : 'annoyed-look')
        : closes ? (questionWasFront ? 'look' : 'normal')
        : questionWasFront && engaged ? 'front' : 'look';
      say(state, 'L', responses[value], responseImage);
      return;
    }
    if (pending.startsWith('interview') || pending === 'forcedYes') {
      const d=state.detention;
      const releaseA='今回はこれで終わりにします。\n今後は、断ったものを繰り返し勧めないでください。';
      const releaseB='では結構です。\n今後は、断ったものを繰り返し勧めないでください。';
      const releaseN='なら結構です。\n今後は、断ったものを繰り返し勧めないでください。';
      const releaseW='わかりました。\n今後は、断ったものを繰り返し勧めないでください。';
      const forgive=()=>{
        const returnImage= ['annoyed-front','annoyed-away'].includes(state.dialogue.last.image) ? 'annoyed-away' : 'normal';
        state.interaction.pending=null;state.interaction.pushDepth=0;
        state.interaction.offeringStreak=0;
        state.l.warning=Math.min(state.l.warning,3);
        if (!state.memory.events.includes('interview_released')) state.memory.events.push('interview_released');
        say(state,'状況','Lは仕事に戻った。',returnImage);
      };
      const ask=(key,line,image='front',recordEvent=null)=>{state.interaction.pending=key;say(state,'L',line,image,'',recordEvent);};

      const close=(line,image='front',canRefuse=false)=>ask(canRefuse?'interviewReleaseChoice':'interviewReleaseConfirm',line,image,'warning');
      const confirmIntent=()=>ask('interviewAvoidEnd','私の拒絶も、警告も、理解した上で、まだ続けるつもりですか？');
      const reason=(line='では、断られた後も続けたのは何故ですか？')=>ask('interviewReason',line);
      const final=(light=false)=>{
        d.warningAt=Date.now();d.noPresses=0;d.noGoneAt=null;
        d.finalPromptKind=light?'warningLightness':'mocking';
        state.interaction.pending='forcedYes';
        say(state,'L',light?'私の警告を、随分軽く考えている様ですね。':'あなたは私を馬鹿にしていますね？','detention-warning');
      };
      // Refusing changes only the presentation of the final compulsory choice.
      if (pending==='forcedYes') {
        // Record the selected answer, not an inference from L's accusation.
        // The other compulsory prompt (mocking L) is not a warning-lightness answer.
        // Older saves have no finalPromptKind. The exact historic route is
        // recorded by the preceding answer event; no Japanese text matching.
        const prior=state.memory.events.filter(e=>e.startsWith('preinterview:')).at(-1);
        const light=d.finalPromptKind ? d.finalPromptKind==='warningLightness' : ['preinterview:interviewDislike:yes','preinterview:interviewSelfish:yes','preinterview:interviewAvoidEnd:yes'].includes(prior);
        const logLight=()=>{if(light)record(state).answers.push({pending:'interviewWarningsLightly',value,label:value==='yes'?'はい':'いいえ'});};
        if(value==='yes'){logLight();enterDetention(state);}
        else if(value==='no') {
          detentionTransitionTick(state);
          if(!Number.isFinite(d.noGoneAt)) {
            logLight();
            d.noPresses=(d.noPresses||0)+1;
            if(d.noPresses>=DETENTION_TIMING.refusals)d.noGoneAt=Date.now();
          }
        }
        return;
      }
      // Log the actual chosen path (not an inferred intention). No new dialogue.
      if (!choices(state).some(c=>c.id===value)) return;
      state.memory.events.push('preinterview:'+pending+':'+value);
      if(pending==='interviewReleaseConfirm'||pending==='interviewReleaseChoice') {
        if(value==='stop')forgive();
        else if(value==='refuse')confirmIntent();
      } else if (pending==='interviewHearing') {
        if(value==='yes')reason();
        else if(value==='forget'||value==='no')ask('interviewNow','そうですか。では、もう一度言います。いりません。やめてください。\n今のは聞こえましたか？','annoyed-front','warning');
      } else if(pending==='interviewNow') {
        if(value==='heard')reason();
        else if(value==='unheard')ask('interviewContradiction','私の質問には答えていますね。\n先ほどの拒絶も聞こえなかったということですか？','annoyed-front');
        else if(value==='sorry')close(releaseB,'annoyed-away');
      } else if(pending==='interviewContradiction') {
        if(value==='heard')reason('では、何故断られた後も続けたんですか？');
        else if(value==='unheard')final();
        else if(value==='sorry')close(releaseA);
      } else if(pending==='interviewReason') {
        if(value==='want')ask('interviewWanted','それはわかっています。\n私が断っても、勧め続けたらいつかは食べると思ったんですか？','annoyed-front');
        else if(value==='joke') {


          const m=state.memory.answers;
          const line=m.motive==='friend' && m.motiveFollowup!=='deny'
            ? '私と仲良くなりたいと言っていましたが、私が嫌がることを冗談で続けたわけですね。\n残念です。\nでは、その冗談を私が許容すると思っていましたか？'
            : m.motive==='hungry'
              ? 'あなたなりの気遣いかと思っていましたが、断った後も勧め続けたのは冗談だったんですね。\nでは、その冗談を私が許容すると思っていましたか？'
              : '冗談ですか。その冗談を、私が許容すると思っていましたか？';
          ask('interviewJoke',line);
        }
        else if(value==='avoid')ask('interviewAvoid','答えたくない。では結構です。\n今後、私が断ったものを繰り返し勧めるのはやめてください。','front','warning');
      } else if(pending==='interviewWanted') {
        if(value==='yes')ask('interviewWantedConfirm','……ただ食べてほしかったから、私が食べるまで続けるつもりだった。そういうことですか？','annoyed-front');
        else if(value==='no')ask('interviewExpected','では、何のために続けたんですか？','annoyed-front');
        else if(value==='sorry')close(releaseW,'annoyed-away');
      } else if(pending==='interviewWantedConfirm') {
        if(value==='agree')close('真面目に質問するのが馬鹿馬鹿しくなってきました……。\nもう結構です。ですが、今後このような事はやめてください。','annoyed-away',true);
        else if(value==='sorry')close('………もう結構です。\nですが、今後このような事はやめてください。','annoyed-away');
      } else if(pending==='interviewExpected') {
        if(value==='reaction')ask('interviewDislike','食べてほしかったわけではないと。\nどこまで許容するか試しているんですね？');
        else if(value==='unsure')close('…………。ではこれ以上はやめてください。','annoyed-front',true);
        else if(value==='sorry')close(releaseW,'annoyed-front');
      } else if(pending==='interviewDislike') {
        if(value==='stop')close('そうですか。では、これ以上は勧めないでください。','front',true);
        else if(value==='yes')final(true);
        else if(value==='sorry')close(releaseW);
      } else if(pending==='interviewSelfish') {
        if(value==='stop')close(releaseB);else if(value==='yes')final(true);
      } else if(pending==='interviewJoke') {
        if(value==='thought')ask('interviewJokeThought','では、許容しないとわかった今も、続けるつもりですか？');
        else if(value==='notThought')ask('interviewSelfish','私の意思より、自分が面白いかどうかを優先した。そうですね？');
        else if(value==='sorry')close(releaseB);
      } else if(pending==='interviewJokeThought') {
        if(value==='stop')close(releaseN);else if(value==='continue')ask('interviewJokePush','私の拒絶も、警告も、理解した上で、続けるんですね。');
      } else if(pending==='interviewJokePush') {
        if(value==='stop')close(releaseN);else if(value==='joke')final();
      } else if(pending==='interviewAvoid') {
        if(value==='stop')forgive();else if(value==='continue')confirmIntent();
      } else if(pending==='interviewAvoidEnd') {
        if(value==='stop')close(releaseB,'annoyed-front');else if(value==='joke'||value==='yes')final(value==='yes');
      }
      return;
    }
    if (pending === 'deskDecision') {
      if (value !== 'place' && value !== 'now') return;
      const name = state.objects.offer;
      state.interaction.pending = null;
      state.objects.offer = null;
      if (value === 'place') {
        placeOnDesk(state, name);
        showDeskPlacement(state, name);
      } else {
        if(C && !state.memory.events.includes('b07_now_asked'))state.memory.events.push('b07_now_asked');
        state.interaction.pending = 'deskAfterNow';
        state.objects.offer = name;
        // The permission portrait is the immediate context, but distrust must
        // also survive a low current warning value (B/C shared history rule).
        const priorImage=state.dialogue.last.image||'normal';
        const guarded=bGuarded(state)||priorImage.startsWith('annoyed-');
        const refusalImage=guarded?(priorImage==='annoyed-front'?'annoyed-front':'annoyed-look'):'look';
        say(state, 'L', root.LGameItems.foodInfo(name)?.drink?'受け取るとは言いましたが、今飲むとは言っていません。':'受け取るとは言いましたが、今食べるとは言っていません。', refusalImage);
      }
      return;
    }
    if (pending === 'deskAfterNow') {
      if (value !== 'place') return;
      state.interaction.pending = null;
      const name = state.objects.offer;
      state.objects.offer = null;
      placeOnDesk(state, name);
      showDeskPlacement(state, name);
      return;
    }
    if (pending === 'firstSweet') {
      state.interaction.pending = null;
      if (value === 'tell') {
        state.progress.offered = true;
        rememberRefusal(state, state.objects.lastSweet);
        state.l.interest = Math.max(state.l.interest, 1);
        state.interaction.quietActions = 0;
        state.interaction.calmProgress = 0;
        say(state, 'L', '今は結構です。', 'look','','refusal');
      } else if (value === 'back') {
        say(state, '状況', 'お菓子を引っ込めた。Lはモニターを見ている。');
      }
      return;
    }

    if (pending === 'motive') {
      const reply = MOTIVE_RESPONSES[value];
      if (!reply) return;
      state.interaction.pending = null;
      state.memory.answers.motive = value;
      state.interaction.actionsAfterMotive = 0;
      state.memory.events.push('motive_answered');
      say(state, 'L', reply.response, bGuarded(state) ? 'annoyed-look' : 'look');
      return;
    }

    if (pending === 'origin') {
      if (!['shop', 'made', 'gift', 'none'].includes(value)) return; // gift: compatibility for older pending answers
      state.interaction.pending = null;
      state.progress.originAnswered = true;
      state.stage = 2;  // One-way progress: all answers clear stage 1.
      // A07's preceding talk is NOT a repeated B00 talk.
      state.interaction.lastType = '';
      state.interaction.sameActionRun = 0;
      state.memory.answers.origin = value;
      if (state.memory.originContext) state.memory.originContext.answer = value;
      if (value === 'shop') say(state, 'L', 'そうですか。', 'normal');
      else if (value === 'made') say(state, 'L', '……なるほど。', 'normal');
      else if (value === 'gift') say(state, 'L', 'なるほど。', 'look'); // legacy answer only
      else say(state, 'L', '答えたくないなら、結構です。', 'normal');
    }
  }

  function choices(state) {
    if (C && String(state.interaction.pending||'').startsWith('c')) return C.choices(state);
    const pending = state.interaction.pending;
    if (!pending) {
      const remembered=rememberedSweetReoffer(state);


      return [];
    }
    if (pending === 'kiraStop') return [{id:'yes',label:'はい'},{id:'no',label:'いいえ'}];
    if (pending === 'varietyReason') return [
      {id:'want',label:'食べてほしいから'},
      {id:'unsure',label:'自分でもわからない'},
      {id:'silent',label:'答えない'}
    ];
    if (pending === 'pushChoice' || pending === 'pushAgain') return [
      { id: 'back', label: 'やめる' }, { id: 'insist', label: pending === 'pushAgain' ? '押し付ける' : 'それでも勧める' }
    ];
    if (pending === 'motiveFollowup') {
      const m = state.memory.answers.motive;
      if (m === 'hungry') return [
        ...(state.memory.events.includes('sugar_observed') ? [{id:'sugar',label:state.memory.events.includes('sugar_eaten_seen')?'角砂糖を食べていたから':'コーヒーに角砂糖を入れていたから'}] : []),
        {id:'guess',label:'なんとなく'}, {id:'refusal',label:'お菓子の断り方が気になったから'}
      ];
      if (m === 'watch') return [{id:'happy',label:'食べてると嬉しい'}, {id:'curious',label:'なんとなく気になる'}, {id:'none',label:'理由はない'}];
      return [{id:'glad',label:'仲良くなれたら嬉しいから'}, {id:'forSweet',label:'お菓子を食べてほしい'}, {id:'deny',label:'言ってない'}];
    }
    if (pending === 'stage3First') return [{id:'wait',label:'仕事の区切りを待つ'},{id:'urge',label:'食べるよう促す'},{id:'withdraw',label:'お菓子を下げる'}];
    if (pending === 'stage3Return') return [{id:'wait',label:'仕事の区切りを待つ'},{id:'urge',label:'もう一度促す'},{id:'withdraw',label:'お菓子を下げる'}];
    if (pending === 'stage3Space') return [{id:'space',label:'少し距離を置く'},{id:'stare',label:'食べる様子を見つめる'},{id:'withdraw',label:'お菓子を下げる'}];
    if (pending === 'stage3Confirm') return [{id:'watch',label:'静かに見守る'}];
    if (pending === 'deskDecision') return [{id:'place',label:'机に置く'},{id:'now',label:root.LGameItems.foodInfo(state.objects.offer)?.drink?'飲むよう促す':'食べるよう促す'}];
    if (pending === 'deskAfterNow') return [{id:'place',label:'机に置く'}];
    if (pending === 'motive') return [
      {id:'hungry',label:'食べたそうだから'}, {id:'friend',label:'仲良くなりたいから'}, {id:'watch',label:'食べるところを見たいから'}
    ];
    if (pending === 'origin') return [{id:'shop',label:'店で買った'},{id:'made',label:'作った'},{id:'none',label:'答えない'}];
    const opts={
      interviewHearing:[['yes','はい'],['no','いいえ'],['forget','覚えていない']],
      interviewReleaseConfirm:[['stop','わかりました']],
      interviewReleaseChoice:[['stop','わかりました'],['refuse','嫌です']],
      interviewNow:[['heard','聞こえた'],['unheard','聞こえなかった'],['sorry','謝る']],
      interviewContradiction:[['heard','聞こえていた'],['unheard','聞こえなかった'],['sorry','謝る']],
      interviewReason:[['want','食べてほしかった'],['joke','冗談だった'],['avoid','答えたくない']],
      interviewWanted:[['yes','はい'],['no','いいえ'],['sorry','ごめんなさい']],
      interviewWantedConfirm:[['agree','そうです'],['sorry','ごめんなさい']],
      interviewExpected:[['reaction','反応が見たかった'],['unsure','自分でもわからない'],['sorry','謝る']],
      interviewDislike:[['yes','そうです'],['stop','違います'],['sorry','謝る']],
      interviewSelfish:[['stop','違う、もうやめる'],['yes','そうです']],
      interviewJoke:[['thought','思っていた'],['notThought','思っていなかった'],['sorry','謝る']],
      interviewJokeThought:[['stop','もうやめる'],['continue','続ける']],
      interviewJokePush:[['stop','違う、もうやめる'],['joke','冗談です']],
      interviewAvoid:[['stop','わかりました'],['continue','それは約束できない']],
      interviewAvoidEnd:[['yes','はい'],['stop','違う、もうやめる'],['joke','冗談です']]
    };
    if (opts[pending]) return opts[pending].map(([id,label])=>({id,label}));
    if (pending === 'forcedYes') return [{id:'yes',label:'はい'}, ...(!Number.isFinite(state.detention.noGoneAt) ? [{id:'no',label:'いいえ'}] : [])];
    if (pending === 'detainedAnswer' && state.room==='detained') {
      const d=state.detention;
      const base=DETENTION_ANSWERS[d.questionId] || [];
      return base; // Apology and silence are independent room actions, not answers.
    }
    return [];
  }

  // Report-only journal. Never used by scoring or branching. Warnings are
  // explicit stop requests, not the suspicion meter or reminders about warnings.
  function record(s){return s.memory.report ||= {warnings:0,afterWarning:0,afterRelease:0,talk:0,observe:0,backs:0,apologies:0,answers:[],roomAnswers:[],cUrges:0,explicitRefusal:false,afterRefusal:0};}
  function countPressure(r,warned,released,refused){if(warned)r.afterWarning++;if(released)r.afterRelease++;if(refused)r.afterRefusal++;}
  const FULL_NAME_LINE='よく調べていますね。驚きました。あなたの事も、フルネームで呼んだ方がいいですか？';
  // Candidate: finish the name event in the present, not by replaying older dialogue.
  function finishFullName(s){
    if(s.stage!==2||s.room!=='desk'||s.ending||s.interaction.pending||s.dialogue.last.text!==FULL_NAME_LINE)return false;
    say(s,'状況','Lは仕事に戻った。','normal');
    delete s.memory.fullNamePrior;
    return true;
  }
  // R17: one conversation per run and alias group. These are not offers.
  const R17_CONVERSATIONS=Object.freeze({
    r17B01:{line:'熱心に調べてますね。何か成果はありましたか？',repeat:'ロジャー・ラヴィーが管理しています。'},
    r17B02:{line:'死神ですか。質問したいことがありますし、食べないでおきます。',repeat:'本人の了承は得ていますか？'},
    r17B03:{line:'友達ですか……食べずに取っておくことにします。',repeat:'一人で十分だそうです。',happy:true},
    r17B04:{line:'これはお菓子じゃないですよね。………行き先は、もう決めてあるんですか？',repeat:'Lの予定は全て埋まりました。',happy:true}
  });
  const r17ConversationEligible=s=>s.stage===2&&s.room==='desk'&&s.progress.noticed&&!s.ending&&!s.interaction.pending&&s.objects.desk===null;
  function r17ConversationStatus(s,kind,happy=false){
    if(!Object.hasOwn(R17_CONVERSATIONS,kind))return null;
    const rule=R17_CONVERSATIONS[kind];
    const seen=s.memory.events.includes(kind+'_seen');
    if(!r17ConversationEligible(s))return {available:false,message:null};
    if(rule.happy&&!happy)return {available:false,message:root.LGameItems.specialMessage(kind)};
    if(seen)return {available:false,message:rule.repeat};
    if(kind==='r17B04'&&(bGuarded(s)||s.l.warning>1))return {available:false,message:root.LGameItems.specialMessage(kind)};
    return {available:true};
  }
  function finishR17Conversation(s){
    if(!r17ConversationEligible(s))return false;
    const line=s.dialogue.last,kind=line.r17Conversation;
    if(!Object.hasOwn(R17_CONVERSATIONS,kind)||line.who!=='L'||line.text!==R17_CONVERSATIONS[kind].line||!s.memory.events.includes(kind+'_seen'))return false;
    say(s,'状況','Lは仕事に戻った。','normal');
    return true;
  }
  function r17Conversation(s,kind,raw,happy){
    const status=r17ConversationStatus(s,kind,happy);
    if(!status?.available)return false;
    const image=kind==='r17B03'?(bGuarded(s)?'annoyed-front':bFrontImage(s,'assessment')):'look';
    s.memory.events.push(kind+'_seen');
    s.ui={...(s.ui||{}),sweetFormOpen:false,sweetDraft:String(raw),sweetDraftConfirmed:false};
    say(s,'L',R17_CONVERSATIONS[kind].line,image);
    s.dialogue.last.r17Conversation=kind;
    return true;
  }
  // R08: HAPPY collection exceptions. Separate per-run counters, never score or record an offer.
  const HAPPY_REJECTIONS = Object.freeze({
    ngSexual: Object.freeze({limit:3,image:'annoyed-front',lines:Object.freeze([
      '品がない冗談ですね。付き合うつもりはありません。',
      '随分と悪趣味ですね。お断りします。',
      '私も暇ではないので……こういった事はやめてください。',
      'あの……気持ち悪いです。やめてください。',
      'これを差し出して、どういう反応を期待していたんですか？',
      'これが不適切だという自覚はないんですか？'
    ])}),
    ngDirty: Object.freeze({limit:1,image:'detention-warning',lines:Object.freeze([
      '今すぐ下げてください。',
      '………それを私に食べろと？ 本気ですか？',
      'あなたが食べてください。私は結構です。',
      '……よくそれを私に差し出せましたね…理解できません。'
    ])})
  });
  // R09: opening the input ends only the visible refusal, like the full-name event.
  function finishHappyRejection(s){
    if(s.stage!==2||s.room!=='desk'||s.ending||s.interaction.pending||s.objects.desk!==null)return false;
    const line=s.dialogue.last;
    if(line.who!=='L'||!Object.values(HAPPY_REJECTIONS).some(rule=>rule.image===line.image&&rule.lines.includes(line.text)))return false;
    say(s,'状況','Lは仕事に戻った。','normal');
    return true;
  }
  function happyRejection(s,kind) {
    const rule=HAPPY_REJECTIONS[kind];
    const history=s.memory.happyRejections ||= {};
    const previous=history[kind]||{count:0,last:-1};
    if(previous.count>=rule.limit)return false;
    const candidates=rule.lines.map((_,i)=>i).filter(i=>i!==previous.last);
    const chosen=candidates[Math.floor(Math.random()*candidates.length)];
    history[kind]={count:previous.count+1,last:chosen};
    s.ui={...(s.ui||{}),sweetDraft:'',sweetDraftConfirmed:false,sweetFormOpen:false};
    say(s,'L',rule.lines[chosen],rule.image);
    return true;
  }
  function action(s,type,sweet,source,selfUnlocked=false){
    // Guard before actionCore (including A, C and detention), not just the UI.
    if(type==='sweet'&&source==='custom'){
      const kind=classifySweet(sweet,selfUnlocked);
      if(Object.hasOwn(R17_CONVERSATIONS,kind)){
        if(!r17ConversationEligible(s))return false;
        finishR17Conversation(s);
        return r17Conversation(s,kind,sweet,selfUnlocked);
      }
    }
    if(s.room!=='desk')return actionCore(s,type,sweet,source);
    if(s.interaction.pending==='ngExit')return;
    if(type==='sweet'&&source==='custom'&&!s.ending&&!s.interaction.pending&&s.objects.desk===null&&s.stage!==3){
      const decision=classifySweet(sweet,selfUnlocked);
      if(decision==='fullName'&&s.stage===2&&s.memory.events.includes('fullname_reaction')){
        finishFullName(s);
        return false;
      }
      if(decision==='light'&&s.stage===2){
        finishFullName(s);
        if(!s.memory.events.includes('kira_mentioned')){
          s.memory.events.push('kira_mentioned');
          return false; // Input-only response; no normal action or score.
        }
        s.memory.kiraReturnLine={...s.dialogue.last};
        s.interaction.pending='kiraStop';
        s.ui={...(s.ui||{}),sweetFormOpen:false,sweetDraft:String(sweet),sweetDraftConfirmed:false};
        say(s,'L','やめてください。','detention-warning','','warning');
        return true;
      }
      if(decision==='fullName'&&s.stage===2&&!s.memory.events.includes('fullname_reaction')){
        s.memory.events.push('fullname_reaction');
        s.ui={...(s.ui||{}),sweetFormOpen:false,sweetDraft:String(sweet),sweetDraftConfirmed:false};
        say(s,'L',FULL_NAME_LINE,'look');
        return true;
      }
      if(HAPPY_REJECTIONS[decision] && happyRejection(s,decision))return true;
      if(decision!=='ok'&&decision!=='ng'&&!HAPPY_REJECTIONS[decision])return false;
      if(decision==='ng'||HAPPY_REJECTIONS[decision]){
        s.interaction.pending='ngExit';s.detention.ngUntil=Date.now()+DETENTION_TIMING.ngPause;
        s.ui={...(s.ui||{}),sweetDraft:'',sweetDraftConfirmed:false,sweetFormOpen:false};
        say(s,'L','……………。','detention-warning');return;
      }
    }
    const r=record(s),before=s.interaction.inputCount,stage=s.stage,w=r.warnings>0,rel=s.memory.events.includes('interview_released'),ref=r.explicitRefusal;
    // Only a real unlocked B custom offer grants a post-food reaction. Old
    // saves may contain these words as previously ordinary items; do not infer
    // an unlock from those saved strings or change any scoring/report fields.
    const postName=type==='sweet'&&stage===2&&source==='custom'&&selfUnlocked&&
      root.LGameItems.r17PostFood?.(sweet)?capSweetName(sweet||''):null;
    const postCount=postName?(Number(s.memory.customOffers?.byName?.[postName])||0):0;
    const result=actionCore(s,type,sweet,source);
    if(postName&&(Number(s.memory.customOffers?.byName?.[postName])||0)>postCount){
      const granted=s.memory.r17PostFoodOffers ||= [];
      if(!granted.includes(postName))granted.push(postName);
    }
    if(s.interaction.inputCount!==before||result===true){
      if(type==='talk'||type==='observe')r[type]++;
      if(type==='sweet'&&stage!==3){if(!r.firstItem)r.firstItem=capSweetName(sweet||'チョコレート');countPressure(r,w,rel,ref);}
    }
    return result;
  }
  function answer(s,value){
    if(s.room!=='desk')return answerCore(s,value);
    if(s.interaction.pending==='ngExit')return;
    if(s.interaction.pending==='kiraStop'){
      if(!['yes','no'].includes(value))return;
      delete s.memory.kiraReturnLine;
      s.interaction.pending=null;
      if(value==='no'){
        s.memory.events.push('kira_connection_suspected');
        enterDetention(s);
      }else{say(s,'状況','Lは仕事に戻った。','normal');}
      return;
    }
    const pending=s.interaction.pending,r=record(s),choice=choices(s).find(c=>c.id===value);
    if(choice){
      if(['back','withdraw'].includes(value)||pending==='cTalk'&&value==='end'&&s.stage3?.cRefusalShown)r.backs++;
      if(value==='sorry')r.apologies++;
      if((['pushChoice','pushAgain'].includes(pending)&&value==='insist')||(pending==='cTalk'&&value==='urge')||(pending==='deskDecision'&&value==='now')){
        countPressure(r,r.warnings>0,s.memory.events.includes('interview_released'),r.explicitRefusal||!!s.stage3?.cRefusalShown);
        if(pending==='cTalk')r.cUrges++;
      }
      if(['origin','motive','motiveFollowup','varietyReason'].includes(pending)||String(pending).startsWith('interview'))r.answers.push({pending,value,label:choice.label,...(pending==='motiveFollowup'&&value==='sugar'?{variant:s.memory.events.includes('sugar_eaten_seen')?'eaten':'coffee'}:{})});
    }
    return answerCore(s,value);
  }
  function englishItem(name){return root.LGameItems.foodInfo(name)?.en || 'OTHER ITEM';}
  // Report answers are keyed by question ID + answer ID, not Japanese labels.
  const ANSWER_EN={
  "origin": {
    "shop": "BOUGHT AT A STORE",
    "made": "HOMEMADE",
    "none": "DECLINED TO ANSWER"
  },
  "motive": {
    "hungry": "THOUGHT L WANTED TO EAT",
    "friend": "WANTED TO BEFRIEND L",
    "watch": "WANTED TO WATCH L EAT"
  },
  "motiveFollowup": {
    "sugar": "SAW L PUT SUGAR CUBES IN COFFEE",
    "guess": "JUST A FEELING",
    "refusal": "CURIOUS ABOUT HOW L REFUSED",
    "happy": "HAPPY TO SEE L EAT",
    "curious": "JUST CURIOUS",
    "none": "NO REASON",
    "glad": "WOULD BE HAPPY TO BEFRIEND L",
    "forSweet": "WANTED L TO EAT THE SWEETS",
    "deny": "DENIED HAVING SAID SO"
  },
  "varietyReason": {
    "want": "WANTED L TO EAT",
    "unsure": "DID NOT KNOW",
    "silent": "DECLINED TO ANSWER"
  },
  "interviewWarningsLightly": {
    "yes": "YES",
    "no": "NO"
  },
  "interviewHearing": {
    "yes": "YES",
    "no": "NO",
    "forget": "DID NOT REMEMBER"
  },
  "interviewReleaseConfirm": {
    "stop": "ACKNOWLEDGED"
  },
  "interviewReleaseChoice": {
    "stop": "ACKNOWLEDGED",
    "refuse": "REFUSED"
  },
  "interviewNow": {
    "heard": "HEARD IT",
    "unheard": "DID NOT HEAR IT",
    "sorry": "APOLOGIZED"
  },
  "interviewContradiction": {
    "heard": "HEARD IT",
    "unheard": "DID NOT HEAR IT",
    "sorry": "APOLOGIZED"
  },
  "interviewReason": {
    "want": "WANTED L TO EAT",
    "joke": "SAID IT WAS A JOKE",
    "avoid": "DECLINED TO ANSWER"
  },
  "interviewWanted": {
    "yes": "YES",
    "no": "NO",
    "sorry": "APOLOGIZED"
  },
  "interviewWantedConfirm": {
    "agree": "YES",
    "sorry": "APOLOGIZED"
  },
  "interviewExpected": {
    "reaction": "WANTED TO SEE L'S REACTION",
    "unsure": "DID NOT KNOW",
    "sorry": "APOLOGIZED"
  },
  "interviewDislike": {
    "yes": "YES",
    "stop": "NO",
    "sorry": "APOLOGIZED"
  },
  "interviewSelfish": {
    "stop": "DENIED IT; AGREED TO STOP",
    "yes": "YES"
  },
  "interviewJoke": {
    "thought": "YES",
    "notThought": "NO",
    "sorry": "APOLOGIZED"
  },
  "interviewJokeThought": {
    "stop": "AGREED TO STOP",
    "continue": "INTENDED TO CONTINUE"
  },
  "interviewJokePush": {
    "stop": "DENIED IT; AGREED TO STOP",
    "joke": "SAID IT WAS A JOKE"
  },
  "interviewAvoid": {
    "stop": "ACKNOWLEDGED",
    "continue": "COULD NOT PROMISE TO STOP"
  },
  "interviewAvoidEnd": {
    "yes": "YES",
    "stop": "DENIED IT; AGREED TO STOP",
    "joke": "SAID IT WAS A JOKE"
  }
};
  function reportAnswerEnglish(x){
    if(x.pending==='motiveFollowup'&&x.value==='sugar'&&(x.variant==='eaten'||(x.variant==null&&x.label==='角砂糖を食べていたから')))return 'SAW L EATING SUGAR CUBES'; // legacy save only
    return ANSWER_EN[x.pending]?.[x.value];
  }
  const QUESTION_EN={origin:'REPORTED SOURCE',motive:'STATED MOTIVE',motiveFollowup:'FOLLOW-UP RESPONSE',varietyReason:'STATED REASON FOR CHANGING ITEMS',interviewHearing:'RESPONSE TO WARNING REMINDER',interviewNow:'RESPONSE TO REPEATED WARNING',interviewContradiction:'RESPONSE REGARDING EARLIER REFUSAL',interviewReason:'STATED REASON FOR CONTINUING',interviewWanted:'EXPECTED L TO EAT',interviewWantedConfirm:'INTENT TO PERSIST UNTIL L ATE',interviewExpected:'STATED REASON FOR CONTINUING',interviewDislike:'TESTING LIMITS',interviewSelfish:'PRIORITIZED OWN AMUSEMENT',interviewJoke:'EXPECTED JOKE TO BE TOLERATED',interviewJokeThought:'INTENT TO CONTINUE',interviewJokePush:'REPLY AFTER WARNING',interviewAvoid:'REPLY TO STOP REQUEST',interviewAvoidEnd:'INTENT TO CONTINUE',interviewReleaseConfirm:'REPLY TO RELEASE WARNING',interviewReleaseChoice:'REPLY TO RELEASE WARNING',interviewWarningsLightly:'TOOK WARNINGS LIGHTLY?'};
  // Display-only compatibility for stored detention answer strings.
  const ROOM_REPORT_LABEL_EN={"REPLY ABOUT INTERFERENCE": "RESPONSE TO INTERFERENCE ALLEGATION", "NO ANSWER AT": "NO RESPONSE TO"};
  const ROOM_REPORT_VALUE_EN={"WATARI ASKED ME": "CLAIMED WATARI HAD ASKED THEM", "TO PLEASE YOU": "WANTED TO PLEASE L", "NO BAD INTENT": "DENIED BAD INTENT", "I AM SORRY": "APOLOGIZED", "BECAUSE THAT IS THE GAME": "SAID THAT WAS HOW THE GAME WORKED"};
  function buildReport(s){
    const r=record(s),items=new Map(),a=s.memory.stage1Actions?.bySweet||{},b=s.memory.stage2?.byName||{};
    for(const dict of [a,b])for(const [name,count] of Object.entries(dict)){const key=englishItem(name);items.set(key,(items.get(key)||0)+count);}
    const lines=['SUBJECT : TEMPORARY ASSISTANT','',`ATTEMPTS TO SPEAK : ${r.talk}`,`OBSERVATIONS : ${r.observe}`,''];
    if(r.firstItem)lines.push('INITIAL ITEM OFFERED : '+englishItem(r.firstItem));
    if(items.size){lines.push('ITEMS OFFERED : '+[...items.keys()].join(' / '));for(const [name,count] of items)lines.push(`${name} OFFERED : ${count} ${count===1?'TIME':'TIMES'}`);}
    const origin=s.memory.originContext;
    if(origin?.answer)lines.push('REPORTED SOURCE OF '+englishItem(origin.name)+' : '+({shop:'BOUGHT AT A STORE',made:'HOMEMADE',gift:'GIFT',none:'DECLINED TO ANSWER'}[origin.answer]||'NOT RECORDED'));
    lines.push('');for(const x of r.answers)if(x.pending!=='origin'&&reportAnswerEnglish(x)&&QUESTION_EN[x.pending]&&!x.pending.startsWith('interview'))lines.push(QUESTION_EN[x.pending]+' : '+reportAnswerEnglish(x));
    lines.push('',`WARNINGS ISSUED : ${r.warnings}`,`OFFERS OR REQUESTS AFTER WARNING : ${r.afterWarning}`,`OFFERS OR REQUESTS AFTER REFUSAL : ${r.afterRefusal}`,`TIMES BACKED DOWN : ${r.backs}`,`APOLOGIES : ${r.apologies}`);
    if(r.cUrges)lines.push(`REQUESTS TO EAT : ${r.cUrges}`);
    if(r.answers.some(x=>x.pending.startsWith('interview')))lines.push('','PRE-DETENTION RESPONSES');
    for(const x of r.answers)if(x.pending.startsWith('interview')&&reportAnswerEnglish(x)&&QUESTION_EN[x.pending])lines.push(QUESTION_EN[x.pending]+' : '+reportAnswerEnglish(x));
    if(s.memory.events.includes('interview_released'))lines.push('PREVIOUSLY RELEASED : YES',`OFFERS OR REQUESTS AFTER RELEASE : ${r.afterRelease}`);
    if(s.memory.events.includes('kira_connection_suspected'))lines.push('','CONNECTION TO KIRA : SUSPECTED');
    if(r.roomAnswers.length)lines.push('','DETENTION RESPONSES');for(const [label,value] of r.roomAnswers)lines.push((Object.prototype.hasOwnProperty.call(ROOM_REPORT_LABEL_EN,label)?ROOM_REPORT_LABEL_EN[label]:label)+' : '+(Object.prototype.hasOwnProperty.call(ROOM_REPORT_VALUE_EN,value)?ROOM_REPORT_VALUE_EN[value]:value));
    lines.push('','I have drawn the conclusion that the subject poses a threat to me.','','RELEASE : DENIED','STATUS : DETAINED','','');return lines.join('\n').replace(/\n{3,}/g,'\n\n');
  }
  function stage3Tick(state,deltaMs) {return C ? C.tick(state,deltaMs):false;}
  root.LGameEngine = {classifySweet, finishFullName, finishHappyRejection, finishR17Conversation, r17ConversationStatus, rememberedSweetReoffer, fresh, action, answer, choices, questionReady, detainedTick, detentionWait, buildReport, stage3Tick, detentionTransitionTick, DETENTION_TIMING };
})(typeof window === 'undefined' ? globalThis : window);
