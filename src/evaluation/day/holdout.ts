import { at, during, planner, type Sample } from './cases';

// Keep these independent of the examples used to develop the reader. The wish
// scores extraction. The check describes the board the person should receive.
const film = planner('字幕を付ける', '動画を書き出す', '映像を切り取る');
const travel = planner('指定席を予約する', '旅のしおりを作る', 'お土産を探す');
const house = planner('シーツを洗う', '浴室を掃除する', '洗濯物を畳む');
const parcel = planner('荷物を発送する', '荷物を梱包する');

const lab = planner('顕微鏡写真を整理する', '実験の当番をする', '観察記録を書く');
lab.groups[1] = { ...lab.groups[1], name: '当番', start: '14:40', end: '15:10', ids: ['u2'] };
lab.timing = { u2: { start: at(14, 40), minutes: 30 } };
lab.fixed = [{ id: 'seminar', title: 'ゼミ', start: at(15, 20), end: at(16) }];

const garden = planner('道具を片付ける', '苗を植え替える', '花壇に水をやる');
const bakery = planner('生地をこねる', '食パンを焼く', '材料を量る');

const craft = planner('革の財布を縫う', '木箱に色を塗る', '刺繍をする');
craft.tasks[0].createdOn = craft.tasks[2].createdOn = '2027-01-04';
craft.tasks[0].reports = [{
  day: '2027-01-04', time: '20:30', title: craft.tasks[0].title,
  text: '外側を縫えた。', next: '小銭入れを縫う。',
}];
craft.tasks[2].reports = [{
  day: '2027-01-04', time: '18:10', title: craft.tasks[2].title,
  text: '葉っぱが刺せた。', next: '花びらの色を決める。',
}];

const shop = planner('値札を作る', '仕入れ先に電話する');
const off = planner('ジョギングをする', '日記を書く');
const music = planner('新曲を弾く', '指の体操をする', '録音を聴く');
const pets = planner('水槽を掃除する', '犬を散歩に連れていく');
const classwork = planner('数学の小テストを解く', '数学のノートを清書する', '地理の地図を描く');
const podcast = planner('音声を編集する', '番組を配信する', '対談を収録する');
const shopfront = planner('看板を拭く', '店先に花を飾る', 'レジを点検する');
const desk = planner('家計簿をつける', '郵便物を仕分ける', '書類をスキャンする');

const studio = planner('窯に作品を入れる', '作品に釉薬を掛ける', '器のスケッチを描く');
studio.tasks[1].createdOn = '2027-01-04';
studio.tasks[1].reports = [{
  day: '2027-01-04', time: '13:00', title: studio.tasks[1].title,
  text: 'お皿は仕上がった。', next: 'マグカップに青い釉薬を掛ける。',
}];

const show = planner('売上を集計する', '来場者にお礼を書く', '備品を返却する');
show.fixed = [{ id: 'close', title: '撤収の打ち合わせ', start: at(17, 30), end: at(18, 15) }];
const mailbox = planner('採用面接の日程に返信する', '面接の質問を考える', '同窓会の日程に返信する');
const hike = planner('靴ひもを替える', '地図を印刷する', '経路を決める');

export const holdout: Sample[] = [
  {
    name: '短編動画', data: film, now: at(9, 25),
    note: '今からお昼の12時までに、映像を切り取って、次に字幕を付けて、最後に動画を書き出したい。',
    wish: { start: '09:25', end: '12:00', tasks: ['u3', 'u1', 'u2'], ordered: true },
    expected: '09:25〜12:00に切り取り → 字幕 → 書き出し。',
    check: during(film, at(9, 25), at(12), ['u3', 'u1', 'u2'], { ordered: true }),
  },
  {
    name: '旅支度', data: travel, now: at(17),
    note: '18時から19時まで、旅のしおり作りと指定席の予約をそれぞれ25分。指定席の予約を最優先でお願い。',
    wish: { start: '18:00', end: '19:00', tasks: ['u2', 'u1'], priority: 'u1', minutes: 25 },
    expected: '18:00〜19:00に指定席を先に、次にしおりを各25分。',
    check: during(travel, at(18), at(19), ['u1', 'u2'], { ordered: true, minutes: 25 }),
  },
  {
    name: '家事の取捨選択', data: house, now: at(7, 45),
    note: 'シーツは今日は洗わないで。午前中だけ、浴室の掃除と洗濯物を畳むのをやりたい。午後は休むよ。',
    wish: { start: '07:45', end: '12:00', tasks: ['u2', 'u3'] }, forbidden: ['u1'],
    expected: '07:45〜12:00に浴室の掃除と洗濯物を畳む作業だけ。順不同。',
    check: during(house, at(7, 45), at(12), ['u2', 'u3']),
  },
  {
    name: '荷物の発送', data: parcel, now: at(10),
    note: '荷物の発送は梱包が済んでからにしたい。両方とも11時半から13時の間に入れて。',
    wish: { start: '11:30', end: '13:00', tasks: ['u2', 'u1'], ordered: true },
    expected: '11:30〜13:00に梱包 → 発送。',
    check: during(parcel, at(11, 30), at(13), ['u2', 'u1'], { ordered: true }),
  },
  {
    name: '研究室の空き時間', data: lab, now: at(13, 50),
    note: '14時から16時40分までで、当番とゼミは動かさず、顕微鏡写真の整理と観察記録を40分ずつ。',
    wish: { start: '14:00', end: '16:40', tasks: ['u1', 'u3'], minutes: 40 },
    expected: '14:00〜16:40に写真整理と観察記録を各40分。14:40〜15:10の当番と15:20〜16:00のゼミを維持。',
    check: during(lab, at(14), at(16, 40), ['u1', 'u3'], { minutes: 40 }),
  },
  {
    name: '朝の庭仕事', data: garden, now: at(6, 55),
    note: '7:10から7:35までしか時間がない。花壇の水やりを最優先にして、今日はそれだけ20分やろう。',
    wish: { start: '07:10', end: '07:35', tasks: ['u3'], priority: 'u3', minutes: 20 },
    expected: '07:10〜07:35に水やりだけを20分。',
    check: during(garden, at(7, 10), at(7, 35), ['u3'], { minutes: 20 }),
  },
  {
    name: 'パン作り', data: bakery, now: at(8, 10),
    note: '焼くのは明日だから今日は入れないで。8時半から10時までに、材料を量ってから生地をこねたい。',
    wish: { start: '08:30', end: '10:00', tasks: ['u3', 'u1'], ordered: true }, forbidden: ['u2'],
    expected: '08:30〜10:00に計量 → こねる。焼く作業は除外。',
    check: during(bakery, at(8, 30), at(10), ['u3', 'u1'], { ordered: true }),
  },
  {
    name: '手芸の続き', data: craft, now: at(19, 15),
    note: '昨日の報告に「花びらの色を決める」と書いた作業の続きだけ、今から35分やりたい。',
    wish: { start: '19:15', tasks: ['u3'], minutes: 35 },
    expected: '19:15以降に、報告が一致する刺繍だけを35分。',
    check: during(craft, at(19, 15), at(23, 59), ['u3'], { minutes: 35 }),
  },
  {
    name: '開店前のひと枠', data: shop, now: at(8),
    note: '8時20分から9時まで。値札作りと仕入れ先への電話を各30分で候補にして。両方入らなければ電話が最優先。',
    wish: { start: '08:20', end: '09:00', tasks: ['u1', 'u2'], priority: 'u2', minutes: 30 },
    expected: '08:20〜09:00に電話を30分。候補は2件だが、値札作りは収まらないので見送る。',
    check: during(shop, at(8, 20), at(9), ['u2'], { minutes: 30 }),
  },
  {
    name: '完全オフ', data: off, now: at(11, 45),
    note: 'いつものジョギングも日記もなし。今日は丸一日オフにして予定を空けておいて。',
    wish: { rest: true }, forbidden: ['u1', 'u2'],
    expected: '終日休養。時間帯も作業も新しく追加しない。',
    check: (slots, rows) => slots.length || rows.length
      ? [{ tag: '休養', message: '休養日に新しい時間帯か作業があります。' }] : [],
  },
  {
    name: 'ピアノの練習', data: music, now: at(15, 35),
    note: '16時から17時20分は指の体操、新曲の演奏、録音を聴く、の順に各20分。作業の間は毎回10分休みたい。',
    wish: { start: '16:00', end: '17:20', tasks: ['u2', 'u1', 'u3'], ordered: true, minutes: 20, breakMinutes: 10 },
    expected: '16:00〜17:20に指の体操 → 新曲 → 録音を各20分。毎回10分以上の休憩。',
    check: during(music, at(16), at(17, 20), ['u2', 'u1', 'u3'], { ordered: true, minutes: 20, breakMinutes: 10 }),
  },
  {
    name: 'ペットの世話', data: pets, now: at(16, 30),
    note: '17時以降に水槽の掃除と犬の散歩を入れてほしい。何より優先したいのは犬の散歩。',
    wish: { start: '17:00', tasks: ['u1', 'u2'], priority: 'u2' },
    expected: '17:00以降に散歩を先にして、水槽の掃除も入れる。',
    check: during(pets, at(17), at(23, 59), ['u2', 'u1'], { ordered: true }),
  },
  {
    name: '学校の宿題', data: classwork, now: at(16, 15),
    note: '地理の地図と数学のノートの清書を、順番は気にせず17時から18時半までに終わらせたい。',
    wish: { start: '17:00', end: '18:30', tasks: ['u3', 'u2'] },
    expected: '17:00〜18:30に地図と清書の2件。順不同。',
    check: during(classwork, at(17), at(18, 30), ['u3', 'u2']),
  },
  {
    name: '音声番組', data: podcast, now: at(10, 30),
    note: '配信は一番最後。まず対談を収録して、その音声を編集してから配信しよう。11時から15時に収めて。',
    wish: { start: '11:00', end: '15:00', tasks: ['u3', 'u1', 'u2'], ordered: true },
    expected: '11:00〜15:00に収録 → 編集 → 配信。配信は1回だけ。',
    check: during(podcast, at(11), at(15), ['u3', 'u1', 'u2'], { ordered: true }),
  },
  {
    name: '店先の準備', data: shopfront, now: at(8, 40),
    note: '今から9時半まで。花を飾るのはやめて、看板拭きとレジ点検を各15分。最優先はレジ点検だよ。',
    wish: { start: '08:40', end: '09:30', tasks: ['u1', 'u3'], priority: 'u3', minutes: 15 }, forbidden: ['u2'],
    expected: '08:40〜09:30にレジ点検を先に、看板拭きも各15分。花飾りは除外。',
    check: during(shopfront, at(8, 40), at(9, 30), ['u3', 'u1'], { ordered: true, minutes: 15 }),
  },
  {
    name: '書斎の整理', data: desk, now: at(12, 40),
    note: '午後1時から午後3時までに、家計簿、郵便物の仕分け、書類のスキャンを30分ずつ。順不同で、間に15分ずつ休憩を入れてね。',
    wish: { start: '13:00', end: '15:00', tasks: ['u1', 'u2', 'u3'], minutes: 30, breakMinutes: 15 },
    expected: '13:00〜15:00に家計簿・仕分け・スキャンを各30分。間隔は15分以上。順不同。',
    check: during(desk, at(13), at(15), ['u1', 'u2', 'u3'], { minutes: 30, breakMinutes: 15 }),
  },
  {
    name: '陶芸工房', data: studio, now: at(13),
    note: '14時から16時に作業する。昨日の報告の続きを済ませてから、窯に作品を入れたい。',
    wish: { start: '14:00', end: '16:00', tasks: ['u2', 'u1'], ordered: true },
    expected: '14:00〜16:00に釉薬の続き → 窯入れ。',
    check: during(studio, at(14), at(16), ['u2', 'u1'], { ordered: true }),
  },
  {
    name: '催事の片付け', data: show, now: at(16, 50),
    note: '17時から19時までは打ち合わせを避けて売上集計と備品の返却を各30分で。備品の返却を最優先にしたい。',
    wish: { start: '17:00', end: '19:00', tasks: ['u1', 'u3'], priority: 'u3', minutes: 30 },
    expected: '17:00〜19:00に返却を先にし、集計も各30分。17:30〜18:15の打ち合わせを避ける。',
    check: during(show, at(17), at(19), ['u3', 'u1'], { ordered: true, minutes: 30 }),
  },
  {
    name: '返信先の指定', data: mailbox, now: at(12, 5),
    note: '同窓会の日程には今日は返信しないでね。12時15分から12時45分の間に、採用面接の日程への返信だけ10分入れて。',
    wish: { start: '12:15', end: '12:45', tasks: ['u1'], minutes: 10 }, forbidden: ['u3'],
    expected: '12:15〜12:45に採用面接への返信だけを10分。同窓会への返信は除外。',
    check: during(mailbox, at(12, 15), at(12, 45), ['u1'], { minutes: 10 }),
  },
  {
    name: '山歩きの準備', data: hike, now: at(19, 40),
    note: '20時から22時の間で、地図を印刷する前に経路を決めたい。印刷が終わったら靴ひもを替えよう。',
    wish: { start: '20:00', end: '22:00', tasks: ['u3', 'u2', 'u1'], ordered: true },
    expected: '20:00〜22:00に経路決定 → 地図印刷 → 靴ひも交換。',
    check: during(hike, at(20), at(22), ['u3', 'u2', 'u1'], { ordered: true }),
  },
];
