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
  item('WEDDING CAKE',['ウェディングケーキ','ウエディングケーキ','wedding cake']);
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
  const lightNames=new Set(['夜神月','夜神くん','夜神君','やがみくん','Yagami-kun','Yagami kun','月','らいと','light','light yagami','yagami light','やがみらいと','ライトくん','月くん','夜神ライト','ライトヤガミ','ヤガミライト','キラ','Kira'].map(compact));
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
  // R17-02: exact additions only. B conversation and food events are not activated here.
  const r17Rules = [
    {"id":"r17Yagami","group":"夜神姓","words":["夜神","やがみ","Yagami"],"msg":"Lは下の名前を知りたいようです。","unlocked":false,"dynamic":false},
    {"id": "r17A01", "group": "まくら", "words": ["まくら", "枕", "pillow"], "msg": "まだ眠る予定はないそうです。", "unlocked": false, "dynamic": false},
    {"id": "r17A02", "group": "睡眠", "words": ["睡眠", "すいみん", "sleep"], "msg": "今のところ必要ないそうです。", "unlocked": false, "dynamic": false},
    {"id": "r17A03", "group": "椅子", "words": ["椅子", "いす", "chair"], "msg": "今の椅子が気に入ってるようです。", "unlocked": false, "dynamic": false},
    {"id": "r17A04", "group": "書類", "words": ["書類", "しょるい", "documents", "paperwork"], "msg": "仕事を増やさないでください。", "unlocked": false, "dynamic": false},
    {"id": "r17A05", "group": "メモ用紙", "words": ["メモ用紙", "メモ", "メモ帳", "notepad", "memo paper", "めもようし"], "msg": "仕事を増やさないでください。", "unlocked": false, "dynamic": false},
    {"id": "r17A06", "group": "紙", "words": ["紙", "paper"], "msg": "Lは紙を食べません。", "unlocked": false, "dynamic": false},
    {"id": "r17A07", "group": "探偵", "words": ["探偵", "たんてい", "detective"], "msg": "Lは同業者に興味がないそうです。", "unlocked": false, "dynamic": false},
    {"id": "r17A08", "group": "推理", "words": ["推理", "すいり", "deduction", "reasoning"], "msg": "Lは自分の推理を超えるものしか受け取らないそうです。", "unlocked": false, "dynamic": false},
    {"id": "r17A09", "group": "テニス", "words": ["テニス", "ラケット", "テニスラケット", "tennis", "tennis racket", "racket", "tennis racquet", "racquet"], "msg": "対戦相手は決まっているみたいです。", "unlocked": false, "dynamic": false},
    {"id": "r17A10", "group": "正義", "words": ["正義", "せいぎ", "justice"], "msg": "すでにLの手元にあるそうです。", "unlocked": false, "dynamic": false},
    {"id": "r17A11", "group": "嘘", "words": ["嘘", "嘘つき", "うそ", "うそつき", "lie", "liar"], "msg": "嘘かどうかは、Lが判断します。", "unlocked": false, "dynamic": false},
    {"id": "r17A12", "group": "証拠", "words": ["証拠", "しょうこ", "証拠品", "evidence"], "msg": "Lに保管されてしまいました。", "unlocked": false, "dynamic": false},
    {"id": "r17A13", "group": "容疑者", "words": ["容疑者", "ようぎしゃ", "suspect"], "msg": "Lは自分で検挙したいようです。", "unlocked": false, "dynamic": false},
    {"id": "r17A14", "group": "アリバイ", "words": ["アリバイ", "alibi"], "msg": "Lには必要ないようです。", "unlocked": false, "dynamic": false},
    {"id": "r17A15", "group": "携帯電話", "words": ["携帯電話", "携帯", "スマホ", "スマートフォン", "mobile phone", "cell phone", "smartphone", "けいたいでんわ"], "msg": "入手済みのようです。", "unlocked": false, "dynamic": false},
    {"id": "r17A16", "group": "チェス", "words": ["チェス", "chess"], "msg": "対局相手は決まっているようです。", "unlocked": false, "dynamic": false},
    {"id": "r17A17", "group": "休憩", "words": ["休憩", "休日", "きゅうけい", "きゅうじつ", "休み", "休息", "きゅうそく", "rest", "break", "day off"], "msg": "使い道がないようです。", "unlocked": false, "dynamic": false},
    {"id": "r17A18", "group": "毛布", "words": ["毛布", "布団", "もうふ", "ふとん", "blanket", "futon"], "msg": "気持ちだけ受け取ってもらえました。", "unlocked": false, "dynamic": false},
    {"id": "r17A19", "group": "ベッド", "words": ["ベッド", "寝台", "bed"], "msg": "移動する予定はないそうです。", "unlocked": false, "dynamic": false},
    {"id": "r17A20", "group": "死神の目", "words": ["死神の目", "しにがみのめ", "死神の眼", "shinigami eyes"], "msg": "寿命を半分にするつもりはないそうです。", "unlocked": false, "dynamic": false},
    {"id": "r17A21", "group": "事件", "words": ["事件", "じけん", "incident"], "msg": "依頼は差し入れとは別にお願いします。", "unlocked": false, "dynamic": false},
    {"id": "r17A22", "group": "心臓", "words": ["心臓", "しんぞう"], "msg": "心臓まで差し入れる必要はないそうです。", "unlocked": false, "dynamic": false},
    {"id": "r17A23", "group": "ハグ", "words": ["ハグ", "抱擁", "ほうよう", "hug", "embrace", "抱きしめる", "抱き締める", "だきしめる", "抱きしめて", "抱き締めて", "だきしめて", "抱きしめ", "抱き締め", "だきしめ", "抱きしめたい", "抱き締めたい", "だきしめたい", "抱きしめられたい", "抱き締められたい", "だきしめられたい", "hug me", "hug you", "hold me", "hold you", "embrace me", "embrace you", "I want to hug you", "I want to be hugged"], "msg": "気持ちだけ受け取ってもらえました。", "unlocked": true, "dynamic": false},
    {"id": "r17C01", "group": "信頼", "words": ["信頼", "信用", "しんらい", "しんよう", "trust"], "msg": "差し入れだけでは得られないようです。", "unlocked": true, "dynamic": false},
    {"id": "r17C02", "group": "心", "words": ["心", "こころ", "my feelings"], "msg": "まだ受け取ってもらえないようです。", "unlocked": true, "dynamic": false},
    {"id": "r17C03", "group": "約束", "words": ["約束", "やくそく", "promise"], "msg": "まずは信頼を得る必要がありそうです。", "unlocked": true, "dynamic": false},
    {"id": "r17C04", "group": "幸せ", "words": ["幸せ", "しあわせ", "幸福", "happiness"], "msg": "形のあるものにしてください。", "unlocked": true, "dynamic": false},
    {"id": "r17C05", "group": "未来", "words": ["未来", "みらい", "future"], "msg": "目の前の仕事を優先するそうです。", "unlocked": true, "dynamic": false},
    {"id": "r17D01", "group": "二人称", "words": ["あなた", "貴方", "君", "きみ", "お前", "おまえ", "あんた", "貴殿", "おたく", "you", "貴女", "貴男"], "msg": "", "unlocked": true, "dynamic": true},
    {"id": "r17D02", "group": "恋人", "words": ["恋人", "こいびと", "彼氏", "彼女", "lover", "boyfriend", "girlfriend", "かれし", "かのじょ"], "msg": "誰の恋人なのか、まず確認が必要だそうです。", "unlocked": true, "dynamic": false},
    {"id": "r17D03", "group": "指輪", "words": ["指輪", "ゆびわ", "リング", "ring"], "msg": "今のところ身につける予定はないそうです。", "unlocked": true, "dynamic": false},
    {"id": "r17D04", "group": "婚約指輪", "words": ["婚約指輪", "結婚指輪", "エンゲージリング", "マリッジリング", "ウェディングリング", "engagement ring", "wedding ring", "婚約ゆびわ", "こんやくゆびわ", "結婚ゆびわ", "けっこんゆびわ", "ウエディングリング", "こんやく指輪", "けっこん指輪"], "msg": "まずはLの信頼を得る必要がありそうです。", "unlocked": true, "dynamic": false},
    {"id": "r17D05", "group": "結婚", "words": ["結婚", "けっこん", "marriage"], "msg": "今はそういう話をする段階ではないようです。", "unlocked": true, "dynamic": false},
    {"id":"r17B01","group":"ワイミーズハウス","words":["ワイミーズハウス","Wammy's House","Wammy’s House"],"msg":"ロジャー・ラヴィーが管理しています。","unlocked":false,"dynamic":false},
    {"id":"r17B02","group":"死神","words":["死神","しにがみ","shinigami","god of death"],"msg":"本人の了承は得ていますか？","unlocked":false,"dynamic":false},
    {"id":"r17B03","group":"友達","words":["友達","友人","ともだち","ゆうじん","親友","friend","best friend","しんゆう"],"msg":"友達は必要ないそうです。","unlocked":false,"dynamic":false},
    {"id":"r17B04","group":"デート","words":["デート","date"],"msg":"今のところ予定は空いていないそうです。","unlocked":false,"dynamic":false}
  ];
  const r17Unlocks=new Set(r17Rules.filter(r=>r.unlocked).map(r=>r.id));
  const r17Messages=Object.fromEntries(r17Rules.map(r=>[r.id,r.msg]));
  for(const r of r17Rules)for(const name of r.words){
    const key=compact(name);
    if(specialAliases.has(key)||characterNames.has(key)||lightNames.has(key)||foodInfo(name)||heartItem(name)||timedItem(name))throw Error('R17 dictionary collision: '+name);
    specialAliases.set(key,r.id);
  }
  const r17CharacterNames=[
    "夜神さん", "やがみさん", "Yagami-san", "Yagami san",
    "シブタク", "渋井丸拓男", "しぶいまるたくお", "Shibutaku", "Takuo Shibuimaru", "Shibuimaru Takuo",
    "リンド・L・テイラー", "リンドLテイラー", "リンド＝L＝テイラー", "Lind L Tailor", "Lind L. Tailor", "アイバー",
    "ティエリ・モレロ", "Aiber", "Thierry Morello", "Tierry Morello", "ウエディ", "ウェディ",
    "メリー・ケンウッド", "Wedy", "Weddy", "Merrie Kenwood", "Mary Kenwood", "ハル・リドナー",
    "リドナー", "Halle Lidner", "ステファン・ジェバンニ", "ジェバンニ", "Stephen Gevanni", "アンソニー・レスター",
    "レスター", "Anthony Rester", "スティーブ・メイスン", "メイスン", "Steve Mason", "ロッド・ロス",
    "ロッドロス", "Rod Ross", "ジャック・ネイロン", "ネイロン", "Jack Neylon", "音原田九郎",
    "音原田", "恐田奇一郎", "恐田", "奈南川零司", "なみかわれいじ", "Reiji Namikawa",
    "三堂芯吾", "みどうしんご", "Shingo Mido", "尾々井剛", "紙村英", "樹多正彦",
    "きだまさひこ", "Masahiko Kida", "葉鳥新義", "鷹橋鋭一", "Eiichi Takahashi", "アラモニア・ジャスティン・ビヨンドメーソン",
    "アラモニア・ジャスティン・ビヨンドルメーソン", "アラモニア＝ジャスティン＝ビヨンドルメーソン", "Armonia Justin Beyondormason", "デリダブリー", "Deridovely", "ダリル・ギロオーザ",
    "ミードラ", "Midora", "グック", "マイル・ジーヴァス", "ロジャー・ラヴィー", "ロジャー＝ラヴィー",
    "Roger Ruvie", "レイ・ペンバー", "Raye Penber", "夜神総一郎", "やがみそういちろう", "Yagami Soichiro",
    "弥海砂", "あまねみさ", "魅上照", "みかみてる", "Mikami Teru", "松田",
    "松田桃太", "まつだ", "まつだとうた", "Matsuda", "Matuda", "Matsuda Touta", "Matsuda Tota",
    "南空ナオミ", "みそらなおみ", "Misora Naomi", "夜神粧裕", "やがみさゆ", "Yagami Sayu",
    "夜神幸子", "やがみさちこ", "Yagami Sachiko", "相沢周市", "あいざわしゅういち", "Aizawa Shuichi",
    "模木完造", "もぎかんぞう", "Mogi Kanzo", "宇生田広数", "うきたひろかず", "Ukita Hirokazu",
    "伊出英基", "いでひでき", "Ide Hideki", "高田清美", "たかだきよみ", "Takada Kiyomi",
    "出目川仁", "でめがわひとし", "Demegawa Hitoshi", "火口卿介", "ひぐちきょうすけ", "Higuchi Kyosuke",
    "おとはらだくろう", "Kuro Otoharada", "おそれだきいちろう", "Kiichiro Osoreda", "おおいたけし", "Takeshi Ooi",
    "しむらすぐる", "Suguru Shimura", "はとりあらよし", "Arayoshi Hatori", "たかはしえいいち", "ゼルオギー",
    "Zellogi", "カリカーチャ", "Calikarcha", "ダリル＝ギロオーザ", "Dalil Guillohrtha", "Dalil=Guillohrtha",
    "Daril Ghiroza", "Gukku", "ロッド＝ロス", "ジャック＝ネイロン", "レイ＝ペンバー", "ティエリ＝モレロ",
    "メリー＝ケンウッド", "ハル＝リドナー", "ステファン＝ジェバンニ", "アンソニー＝レスター", "スティーブ＝メイスン", "マイル＝ジーヴァス"
  ];
  for(const name of r17CharacterNames)characterNames.add(compact(name));
  const r17EqualsNames=new Set(r17CharacterNames.filter(name=>/[=＝]/.test(name)).map(compact));
  // Only registered whole names with equals punctuation, never arbitrary compounds.
  const r17CharacterEquals=raw=>r17EqualsNames.has(compact(raw));
  const matsudaPossessives=new Set(["松田", "松田桃太", "まつだ", "まつだとうた"].flatMap(prefix=>["髪の毛", "かみのけ", "髪", "手", "て", "靴下", "くつした", "ソックス", "足", "あし", "腕", "うで", "指", "ゆび", "顔", "かお", "服", "ふく", "靴", "くつ", "シャツ", "ネクタイ", "眼鏡", "めがね"].map(tail=>compact(prefix+'の'+tail))));
  function specialItem(raw){
    const k=compact(raw);
    if(foodInfo(raw))return null;
    if(['ですのーと','ですの','deathnote'].includes(k))return 'notebook';
    // Exact known names first (Light's family are not Light).
    if(lightNames.has(k))return 'light';
    const alias=specialAliases.get(k);
    if(alias==='lName'||alias==='fullName'||alias==='detective')return alias;
    if(characterNames.has(k)||matsudaPossessives.has(k))return 'character';
    if(alias)return alias;
    if(lightFullNames.some(name=>k.includes(name))||k.includes('月'))return 'light';
    return null;
  }
  // The exact same aliases as the already approved D01–D05 dictionary.
  function r17PostFood(raw){
    const kind=specialItem(raw);
    return /^r17D0[1-5]$/.test(kind||'')?kind:null;
  }
  const specialMessages={...r17Messages,notebook:'Lに押収されてしまいました。',light:'絶対に食べたくないそうです',character:'Lは食用ではないと言っています。食べるつもりはないそうです。',lName:'Lは食べ物ではありません。',fullName:'Lは食べ物ではありません。',detective:'食べる側です。',shoes:'履くつもりも食べるつもりもないそうです。',self:'Lに食べてもらうには、まず信頼を得る必要がありそうです。',love:'形のあるものにしてください。',kiss:'差し入れとして受け取るつもりはないそうです。',camera:'既に設置されています。',handcuffs:'今のところ必要ないそうです。'};
  function specialMessage(kind,raw){
    if(kind==='r17D01')return String(raw??'').trim()+'を食べる気はないそうです。';
    return specialMessages[kind];
  }
  root.LGameItems={itemKey,foodInfo,appleItem,heartItem,timedItem,specialItem,specialMessages,specialMessage,r17CharacterEquals,r17Unlocks,r17PostFood};
  root.LGameState = { SCHEMA_VERSION, MAX_WARNING, MAX_INTEREST, fresh, isValid, migrate, ensureStage3, sweetMemory };
})(typeof window === 'undefined' ? globalThis : window);
