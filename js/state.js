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
    // Legacy saves: recover only a recognition actually displayed in the saved log.
    if (s.memory?.events && root.LGameC) {
      for (const entry of [s.dialogue?.last,...(s.dialogue?.log||[])]) {
        if (entry?.parts) root.LGameC.rememberHeartPlacement(s,entry.parts);
      }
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

  // Item data is display/report-only: never used by relationship scoring.
  const itemKey = raw => String(raw??'').trim().normalize('NFKC').toLowerCase()
    .replace(/[ァ-ヶ]/g,c=>String.fromCharCode(c.charCodeAt(0)-0x60));
  const compact = raw => itemKey(raw).replace(/[\s・･\-‐－]/g,'');
  const items = new Map();
  function item(en, aliases, detail={}) {
    const entry={en,...detail};
    for(const alias of aliases)items.set(compact(alias),entry);
  }
  const existingFoodEnglish={ 'チョコレート':'CHOCOLATE','ショートケーキ':'SHORTCAKE','プリン':'PUDDING','マカロン':'MACARON','シュークリーム':'CREAM PUFF','ケーキ':'CAKE','クッキー':'COOKIE','ビスケット':'BISCUIT','ドーナツ':'DOUGHNUT','アイス':'ICE CREAM','アイスクリーム':'ICE CREAM','パフェ':'PARFAIT','ゼリー':'JELLY','タルト':'TART','チーズケーキ':'CHEESECAKE','ブラウニー':'BROWNIE','カヌレ':'CANELE','エクレア':'ECLAIR','マドレーヌ':'MADELEINE','フィナンシェ':'FINANCIER','キャンディ':'CANDY','飴':'CANDY','角砂糖':'SUGAR CUBE','大福':'DAIFUKU','いちご大福':'ICHIGO DAIFUKU','羊羹':'YOKAN','ようかん':'YOKAN','団子':'DANGO','みたらし団子':'MITARASHI DANGO','どら焼き':'DORAYAKI','たい焼き':'TAIYAKI','饅頭':'MANJU','まんじゅう':'MANJU','最中':'MONAKA','せんべい':'SENBEI','わらび餅':'WARABI MOCHI','おはぎ':'OHAGI','カステラ':'CASTELLA','桜餅':'SAKURA MOCHI','柏餅':'KASHIWA MOCHI','チョコ':'CHOCOLATE','パンケーキ':'PANCAKE','ワッフル':'WAFFLE','スコーン':'SCONE','ロールケーキ':'ROLL CAKE','モンブラン':'MONT BLANC','ティラミス':'TIRAMISU','バウムクーヘン':'BAUMKUCHEN','グミ':'GUMMY CANDY','マシュマロ':'MARSHMALLOW'};
  for(const [name,en] of Object.entries(existingFoodEnglish))item(en,[name]);

  item('COFFEE',['コーヒー','珈琲','coffee'],{drink:true,sugar:'cubeCoffee'});
  item('BLACK TEA',['紅茶','black tea'],{drink:true,sugar:'cubeTea'});
  item('STRAWBERRY',['いちご','苺','strawberry']);
  item('FRUIT SANDWICH',['フルーツサンド','フルーツサンドイッチ','fruit sandwich']);
  item("HORS D'OEUVRES",['オードブル',"hors d'oeuvres"]);
  item('CHAMPAGNE',['シャンパン','champagne'],{drink:true});
  // 第十四・作者承認: 明示的な飲料名だけ。既存の糖分演出を持つ飲料は上書きしない。
  for (const [en, aliases] of [
    ['WATER',['水','water']], ['MINERAL WATER',['ミネラルウォーター','mineral water']],
    ['MILK',['牛乳','ミルク','milk']], ['TEA',['お茶','茶','tea']],
    ['GREEN TEA',['緑茶','green tea']], ['MATCHA',['抹茶','matcha']],
    ['HOJICHA',['ほうじ茶','焙じ茶','hojicha','roasted green tea']],
    ['BARLEY TEA',['麦茶','barley tea','mugicha']], ['OOLONG TEA',['ウーロン茶','烏龍茶','oolong tea']],
    ['LEMON TEA',['レモンティー','レモン紅茶','lemon tea']], ['STRAIGHT TEA',['ストレートティー','straight tea']],
    ['COCOA',['ココア','cocoa','hot cocoa']], ['HOT CHOCOLATE',['ホットチョコレート','hot chocolate']],
    ['JUICE',['ジュース','juice']], ['ORANGE JUICE',['オレンジジュース','orange juice']],
    ['APPLE JUICE',['りんごジュース','林檎ジュース','アップルジュース','apple juice']],
    ['GRAPE JUICE',['ぶどうジュース','葡萄ジュース','グレープジュース','grape juice']],
    ['GRAPEFRUIT JUICE',['グレープフルーツジュース','grapefruit juice']],
    ['PINEAPPLE JUICE',['パイナップルジュース','パインジュース','pineapple juice']],
    ['PEACH JUICE',['桃ジュース','ピーチジュース','peach juice']],
    ['COLA',['コーラ','cola']], ['SODA',['サイダー','soda','cider']],
    ['SPARKLING WATER',['炭酸水','sparkling water','carbonated water']],
    ['GINGER ALE',['ジンジャーエール','ginger ale']], ['LEMONADE',['レモネード','lemonade']],
    ['SMOOTHIE',['スムージー','smoothie']], ['MILKSHAKE',['ミルクシェイク','ミルクセーキ','milkshake']]
  ]) item(en,aliases,{drink:true});

  item('PROSCIUTTO AND MELON',['生ハムメロン','生ハムとメロン','prosciutto and melon'],{scene:'Lは生ハムをよけ、メロンだけを食べた。',complete:true});
  item('MELON',['メロン','melon']);
  item('CHERRIES',['さくらんぼ','桜桃','チェリー','cherry','cherries'],{scene:'Lは{お菓子}を食べた。\n口から取り出した枝は器用に結ばれていた。',complete:true});
  item('ANMITSU',['あんみつ','餡蜜','anmitsu'],{scene:'Lは{お菓子}を食べ終えると、器に残ったシロップまで飲み干した。',complete:true});
  item('BANANA',['バナナ','banana']);
  item('SOFT-SERVE ICE CREAM',['ソフトクリーム','soft serve','soft serve ice cream']);
  item('PUDDING À LA MODE',['プリンアラモード','プリン・ア・ラ・モード','pudding a la mode','pudding à la mode'],{scene:'Lは{お菓子}を手に取り、プリンを穴だらけにして食べ進めている。\n最後に残していたさくらんぼを口に運んだ。',complete:true});
  item('CHOCOLATE SNACK',['チョコスナック','チョコレートスナック','chocolate snack']);
  item('YOKAN',['羊羹','ようかん','yokan'],{scene:'Lは{お菓子}に楊枝をさしたり、角砂糖を積み上げたりして遊んでいる。\nしばらくして飽きたのか、口に運んだ。'});
  item('SUGAR CUBE',['角砂糖','かくざとう','sugar cube','sugar cubes'],{scene:'Lは{お菓子}を口に放り込み、ぼりぼり噛み砕いた。',complete:true});
  item('POTATO CHIPS',['ポテチ','ポテトチップス','potato chips']);
  item('CONSOMMÉ',['コンソメ','consomme','consommé'],{speech:'コンソメ……あなたもコンソメ味が好きなんですか？'});
  item('CONSOMMÉ FLAVOR',['コンソメ味','consomme flavor','consommé flavor'],{speech:'コンソメ……あなたもコンソメ味が好きなんですか？'});
  item('SEAWEED AND SALT FLAVOR',['のりしお','のり塩','海苔塩','のり塩味','のりしお味']);
  item('APPLE',['りんご','林檎','アップル','apple']);
  item('APPLE PIE',['アップルパイ','りんごパイ','apple pie']);
  item('PANDA NO MARCH',['パンダのマーチ','panda no march']);
  item("KOALA'S MARCH",['コアラのマーチ',"koala's march"]);
  item('COFFEE CREAMER',['コーヒーポーション','コーヒーフレッシュ','フレッシュ','ポーションミルク','コーヒーミルク','coffee creamer']);
  item('MOONCAKE',['月餅','げっぺい','mooncake']);
  item('MOON-VIEWING DANGO',['月見団子','月見だんご','お月見団子','お月見だんご']);
  item('TSUKIGESHO',['月化粧']);
  item('HAGI NO TSUKI',['萩の月']);
  item('MOONLIGHT COOKIE',['ムーンライト','ムーンライトクッキー']);
  // Only supported combinations are interpreted, not arbitrary free-form text.
  function foodInfo(raw) {
    const k=compact(raw), exact=items.get(k);
    if(exact)return exact;
    if(/^(?:あいすこーひー|あいす珈琲|icedcoffee)$/.test(k))return {en:'ICED COFFEE',drink:true,sugar:'syrup'};
    if(/^(?:あいすてぃー|あいす紅茶|icedtea)$/.test(k))return {en:'ICED TEA',drink:true,sugar:'syrup'};
    if(/^(?:りんご|林檎|あっぷる|apple)(?:の)?(?:紅茶|てぃー|tea)$/.test(k))return {en:'APPLE TEA',drink:true,sugar:'cubeTea'};
    if(/^(?:あいす|iced)?(?:かふぇらて|かふぇおれ|らて|みるくてぃー|cafelatte|latte|cafeaulait|milktea)$/.test(k)){const cold=/^(?:あいす|iced)/.test(k);return {en:(cold?'ICED ':'')+(/みるくてぃー|milktea/.test(k)?'MILK TEA':/おれ|aulait/.test(k)?'CAFÉ AU LAIT':'CAFÉ LATTE'),drink:true,sugar:cold?'syrup':'stick'};}

    const chips='(?:ぽてち|ぽてとちっぷす|potatochips)';
    const flavors=[['(?:こんそめ味?|consomm[eé](?:flavor(?:ed)?)?)','CONSOMMÉ-FLAVORED POTATO CHIPS','コンソメ味……あなたもコンソメ味派なんですか？'],['(?:のりしお|のり塩|海苔塩)味?','SEAWEED AND SALT POTATO CHIPS']];
    for(const [flavor,en,speech] of flavors)if(new RegExp(`^(?:${chips}(?:の)?${flavor}|${flavor}(?:の)?${chips})(?:味)?$`).test(k))return {en,speech};
    for(const [fruit,en] of [['(?:いちご|苺|strawberry)','STRAWBERRY'],['(?:りんご|林檎|あっぷる|apple)','APPLE'],['(?:ばなな|banana)','BANANA']]){
      if(new RegExp(`^${fruit}(?:の)?(?:けーき|cake|しょーとけーき|shortcake)$`).test(k))return {en:en+(/しょーと|shortcake/.test(k)?' SHORTCAKE':' CAKE')};
    }
    return null;
  }
  function appleItem(raw){const k=compact(raw);return /りんご|林檎|あっぷる|apple/.test(k.replaceAll('pineapple',''));}
  const lightNames=new Set(['夜神月','夜神','月','らいと','light','light yagami','yagami light','やがみらいと','やがみ','ライトくん','月くん','夜神ライト','ライトヤガミ','ヤガミライト','キラ','Kira'].map(compact));
  // R11: full names only; do not extend short aliases (light, らいと, キラ, etc.) to substring matching.
  const lightFullNames=['夜神月','light yagami','yagami light','やがみらいと','夜神ライト','ライトヤガミ','ヤガミライト'].map(compact);
  const characterNames=new Set(['L','エル','竜崎','龍崎','りゅうざき','L Lawliet','エルローライト','ローライト','Ryuzaki','Ryūzaki','リューク','Ryuk','弥海砂','海砂','ミサ','ミサミサ','Misa Amane','Misa','Amane Misa','ワタリ','Watari','渡','キルシュワイミー','Quillsh Wammy','ニア','Near','Nate River','ネイトリバー','メロ','Mello','Mihael Keehl','ミハエルケール','マット','Matt','Mail Jeevas','夜神総一郎','総一郎','Soichiro Yagami','夜神粧裕','粧裕','Sayu Yagami','夜神幸子','幸子','Sachiko Yagami','松田桃太','松田','Touta Matsuda','Tota Matsuda','相沢周市','相沢','Shuichi Aizawa','模木完造','模木','Kanzo Mogi','宇生田広数','宇生田','Hirokazu Ukita','伊出英基','伊出','Hideki Ide','南空ナオミ','ナオミ','Naomi Misora','レイペンバー','Raye Penber','レム','Rem','ジェラス','Jealous','Gelus','魅上照','魅上','Teru Mikami','高田清美','高田','Kiyomi Takada','出目川仁','出目川','Hitoshi Demegawa','火口卿介','火口','Kyosuke Higuchi','ロジャー','Roger','シドウ','Sidoh','死神大王','キングオブデス','Beyond Birthday','ビヨンドバースデイ','BB'].map(compact));
  // Explicit aliases only; no inference of real names or personal information.
  const specialAliases=new Map();
  function aliases(kind,names){for(const name of names.split('|'))specialAliases.set(compact(name),kind);}
  aliases('lName','L|エル|える|えゆ|えぅ|えゅ|ぇる|ぇーる|竜崎|龍崎|りゅうざき|Ryuzaki|Ryūzaki|流河旱樹|流河ひでき|流河|りゅうがひでき|りゅうが|Ryuga Hideki|Ryūga Hideki|Hideki Ryuga');
  aliases('fullName','エルローライト|エル・ローライト|ローライト|L Lawliet|Lawliet|エル＝ローライト|エル=ローライト');
  aliases('detective','世界一の探偵|世界一の名探偵|世界最高の探偵|世界最高の名探偵|エラルド＝コイル|エラルド・コイル|エラルドコイル|Eraldo Coil|ドヌーヴ|ドヌーブ|Deneuve|最後の切り札|最期の切り札|影のトップ|影の世界のトップ');
  aliases('shoes','靴|くつ|シューズ|靴下|くつした|ソックス|スリッパ|上履き|shoes|shoe|socks|sock');
  aliases('self','私|わたし|わたくし|あたし|あたくし|僕|ぼく|ボク|俺|おれ|オレ|自分|うち|わし|わい|おいら|おら|あたい|拙者|吾輩|我|小生|余|わたし自身|私自身|僕自身|俺自身|me|myself|I');
  aliases('love','愛|あい|愛情|恋|こい|恋心|好き|すき|大好き|だいすき|愛してる|愛している|恋愛|ラブ|LOVE|アイラブユー|I love you|love you|好意');
  aliases('kiss','キス|きす|ちゅー|ちゅう|チュー|接吻|せっぷん|kiss|kisses');
  aliases('camera','監視カメラ|かんしかめら|防犯カメラ|隠しカメラ|監視用カメラ|CCTV|surveillance camera|security camera');
  aliases('handcuffs','手錠|てじょう|手枷|手かせ|ハンドカフ|handcuffs|handcuff');
  function heartItem(raw){return /はーと|♡|♥|heart/.test(compact(raw));}
  function timedItem(raw){const k=compact(raw);if(/誕生日|たんじょうび|ばーすでー|birthday/.test(k))return 'birthday';if(/ばれんたいん|valentine|本命ちょこ|ほんめいちょこ/.test(k))return 'valentine';return appleItem(raw)?'apple':null;}
  function specialItem(raw){
    const k=compact(raw);
    if(foodInfo(raw))return null;
    if(['ですのーと','ですの','deathnote'].includes(k))return 'notebook';
    // Exact known names first (Light's family are not Light).
    if(lightNames.has(k))return 'light';
    const alias=specialAliases.get(k);
    if(alias==='lName'||alias==='fullName'||alias==='detective')return alias;
    if(characterNames.has(k))return 'character';
    if(alias)return alias;
    if(lightFullNames.some(name=>k.includes(name))||k.includes('月'))return 'light';
    return null;
  }
  const specialMessages={notebook:'Lに押収されてしまいました。',light:'絶対に食べたくないそうです',character:'Lは食用ではないと言っています。食べるつもりはないそうです。',lName:'Lは食べ物ではありません。',fullName:'Lは食べ物ではありません。',detective:'食べる側です。',shoes:'履くつもりも食べるつもりもないそうです。',self:'Lに食べてもらうには、まず信頼を得る必要がありそうです。',love:'形のあるものにしてください。',kiss:'差し入れとして受け取るつもりはないそうです。',camera:'既に設置されています。',handcuffs:'今のところ必要ないそうです。'};
  root.LGameItems={itemKey,foodInfo,appleItem,heartItem,timedItem,specialItem,specialMessages};
  root.LGameState = { SCHEMA_VERSION, MAX_WARNING, MAX_INTEREST, fresh, isValid, migrate, ensureStage3, sweetMemory };
})(typeof window === 'undefined' ? globalThis : window);
