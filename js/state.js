/* 保存データの初期化、検証、互換処理。 */
(function (root) {
  'use strict';

  // Data schema is separate from game rules. Only state.js creates save data.
  const SCHEMA_VERSION = 13052;
  const MAX_WARNING = 6;
  const MAX_INTEREST = 4;

  function fresh() {
    return {
      schemaVersion: SCHEMA_VERSION,
      stage: 1,
      progress: {
        noticed: false,
        originAsked: false,
        originAnswered: false,
        offered: false,
        motiveAsked: false,
        motiveRecalled: false,
        motiveFollowupAnswered: false,
        deskOffered: false,
        deskHintSeen: false,
        motiveFollowupReady: false,
        insisted: 0
      },
      l: {
        warning: 0,
        interest: 0,
        work: 'busy',
        workSteps: 0,
        breakOpen: false
      },
      memory: {
        sweets: Object.create(null),
        stage2: { offers: 0, distinct: [], byName: Object.create(null), lastName: null },
        customOffers: { byName: Object.create(null), order: [] },
        // Stage A actions are remembered independently of stage B offers.
        stage1Actions: { talk: 0, observe: 0, sweet: 0, bySweet: Object.create(null),
          maxSameTypeRun: {talk:0, observe:0, sweet:0}, recent: [] },
        originContext: null, // Source answer tied to the original presentation.
        answers: Object.create(null),
        events: []
      },
      objects: {
        lastSweet: null,
        lastSweetPresentation: null,
        offer: null,
        desk: null
      },
      interaction: {
        turn: 0,
        pending: null,
        quietActions: 0,
        calmProgress: 0,
        actionsAfterMotive: 0,
        lastType: '',
        sameActionRun: 0,
        inputCount: 0,
        originRecallInput: null, // One-turn reply after origin recall.
        offeringStreak: 0,
        pushDepth: 0,
        heardWarning: false
      },
      dialogue: {
        last: {
          who: '状況',
          text: 'Lはモニターに向かっている。キーボードの音が絶えない。',
          image: 'normal'
        },
        log: []
      },
      room: 'desk',
      detention: { step: 0, questionId: 'opening', phase: 'entry', entryAt: null, firstActionAt: null, contradiction: false, falseWatariClaim: false, prior: null, priorReason: null, questions: 0, silence: 0, apologies: 0, observations: 0 },
      stage3: { phase: 'none', waited: false, rushed: 0, stared: false, eatenSweet: null },
      ending: null
    };
  }

  // Reject a save with a different schema, rather than guessing at migration.
  function isValid(s) {
    return !!(s && s.schemaVersion === SCHEMA_VERSION &&
      Number.isInteger(s.stage) && s.stage >= 1 && s.stage <= 3 &&
      s.progress && s.l && s.memory && s.objects && s.interaction && s.dialogue &&
      typeof s.l.warning === 'number' && typeof s.l.interest === 'number' &&
      s.memory.sweets && s.memory.stage2 && s.memory.answers && s.dialogue.last &&
      s.l.warning >= 0 && s.l.warning <= MAX_WARNING &&
      s.l.interest >= 0 && s.l.interest <= MAX_INTEREST);
  }


  function migrate(s) {
    if (!s || ![13050, 13051].includes(s.schemaVersion)) return s;
    const defaults = fresh().detention;
    s.detention = Object.assign({}, defaults, s.detention || {});
    if (s.room === 'detained') {
      // Restore only recognized question IDs: opening / motive / corner.
      const oldStep = Math.max(0, Number(s.detention.step) || 0);
      const oldId = s.detention.questionId;
      if (!['opening','motive','corner'].includes(oldId) || s.schemaVersion === 13050) {
        s.detention.questionId = oldStep === 0 ? 'opening' : oldStep >= 5 ? 'corner' : 'motive';
      }
      if (s.interaction.pending === 'detainedAnswer') {
        s.detention.phase = 'question';
        s.detention.activeQuestion = null; // renderer can show the current prompt
      } else if (!['entry','question','ready','paused','finalEcho','finalVerdict','ended'].includes(s.detention.phase)) {
        s.detention.phase = 'entry';
      }
    }
    s.schemaVersion = SCHEMA_VERSION;
    return s;
  }

  function sweetMemory(s, name) {
    // Null-prototype dictionary prevents specially named sweets becoming properties.
    if (!Object.hasOwn(s.memory.sweets, name)) {
      Object.defineProperty(s.memory.sweets, name, {
        value: { offered: 0, refused: 0, eaten: 0 },
        writable: true, enumerable: true, configurable: true
      });
    }
    return s.memory.sweets[name];
  }

  function ensureStage3(s) {
    if (!s) return s;
    // JSON restores dictionaries as plain objects; restore null prototypes so
    // arbitrary free-input names (e.g. __proto__) remain literal item keys.
    for(const [obj,key] of [[s.memory?.stage2,'byName'],[s.memory?.stage1Actions,'bySweet'],[s.memory?.customOffers,'byName']]){
      if(obj && obj[key] && typeof obj[key]==='object')obj[key]=Object.assign(Object.create(null),obj[key]);
    }
    if (s.memory && !s.memory.customOffers) s.memory.customOffers = {byName:Object.create(null),order:[]};


    if (s.memory && !s.memory.stage1Actions) s.memory.stage1Actions = fresh().memory.stage1Actions;
    if (!s.stage3) s.stage3 = {phase:s.objects && s.objects.desk !== null ? 'placed' : 'none',waited:false,rushed:0,stared:false,eatenSweet:null};


    if (s.ending === 'firstEat') {
      if (s.objects && s.objects.desk !== null) {
        s.stage3.eatenSweet = s.stage3.eatenSweet || s.objects.desk;
        s.objects.desk = null;
      }
      return s;
    }
    if (s.objects && s.objects.desk !== null && s.ending !== 'firstEat') {
      s.stage = 3;
      if (root.LGameC) root.LGameC.ensure(s);
      else if (!s.interaction.pending) s.interaction.pending = 'stage3First';
    }
    return s;
  }
  root.LGameState = { SCHEMA_VERSION, MAX_WARNING, MAX_INTEREST, fresh, isValid, migrate, ensureStage3, sweetMemory };
})(typeof window === 'undefined' ? globalThis : window);
