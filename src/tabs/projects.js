// A day is a unit of the sample period. Each event belongs to a single task.
const projects = [
  {
    name: '卒業制作',
    ordered: true,
    title: 'Planaを完成させる',
    date: '2026-12-16',
    aim: '計画から翌日の再開までを試せる',
    rootEvent: ['要件定義', '目標登録から作業報告までの流れを決めた。'],
    groups: [
      {
        title: '設計書の作成',
        short: '設計書',
        weight: 50,
        fork: 2,
        join: 11,
        aim: '画面とデータの扱いを仕様にまとめる',
        tasks: [
          [
            '画面遷移図を作る',
            25,
            '登録からホームまでの動線を描く',
            3,
            5,
            '画面遷移図',
            '初回セットアップとホームの動線を整理した。',
            true,
          ],
          [
            '内部設計書を整える',
            50,
            '削除と復元の扱いを確認する',
            7,
            10,
            '内部設計書',
            'ゴミ箱と復旧コードの仕様を見直し、チームに共有した。',
            true,
          ],
        ],
      },
      {
        title: 'コーディング',
        short: '実装',
        weight: 100,
        fork: 11,
        aim: 'ログインから作業報告までを実装する',
        tasks: [
          [
            'ログイン画面を作る',
            50,
            '入力欄とボタンを配置する',
            12,
            15,
            'ログイン画面',
            'メール入力欄と送信ボタンの見た目ができた。',
            true,
          ],
          [
            '送信処理をつなぐ',
            50,
            '入力したメールアドレスを受け取る',
            15,
            20,
            '送信処理',
            '入力値を取得できた。次は送信ボタンの処理に渡す。',
            false,
          ],
          ['エラーを表示する', 25, '入力が空のときに案内を出す'],
        ],
      },
      {
        title: 'テスト',
        short: 'テスト',
        weight: 50,
        aim: '実際に使って予定と記録が残るか確かめる',
        tasks: [
          ['テスト項目を整理する', 25, 'ログインと再開の条件を書き出す'],
          ['ログインを検証する', 50, '正常な入力とエラー時の動きを確認する'],
          ['翌日の再開を試す', 50, '昨日の記録から続きに戻れるか確かめる'],
        ],
      },
    ],
  },
  {
    name: '写真展',
    title: '写真展を開く',
    date: '2026-12-16',
    aim: '街の朝をテーマにした作品を展示する',
    rootEvent: ['企画', 'テーマを「街の朝」に決めた。'],
    groups: [
      {
        title: '撮影',
        short: '撮影',
        weight: 100,
        fork: 2,
        join: 10,
        aim: '開店前の街を撮る',
        tasks: [
          [
            '撮影場所を決める',
            25,
            '朝の光が入る場所を選ぶ',
            2.5,
            5,
            '下見',
            '駅から市場へ向かう順路を決めた。',
            true,
          ],
          [
            '街の朝を撮る',
            50,
            '朝の人通りを撮影する',
            6.5,
            9,
            '本撮影',
            '商店街と市場を中心に撮り終えた。',
            true,
          ],
        ],
      },
      {
        title: '作品の準備',
        short: '作品',
        weight: 100,
        fork: 9.9,
        aim: '会場で飾る写真を仕上げる',
        tasks: [
          [
            '作品を選ぶ',
            50,
            '展示する写真を12点に絞る',
            11,
            14,
            '選定',
            '12点を選び、展示する順に並べた。',
            true,
          ],
          [
            '試し刷りをする',
            25,
            '暗い部分の色味を確認する',
            15,
            20,
            '試し刷り',
            '2種類の用紙に印刷した。自然光で見比べたい。',
            false,
          ],
          ['本番用に印刷する', 50, '用紙をそろえて全作品を印刷する'],
        ],
      },
      {
        title: '会場の準備',
        short: '会場',
        weight: 50,
        fork: 5,
        aim: '作品が見やすい空間を整える',
        tasks: [
          [
            'ギャラリーを予約する',
            25,
            '展示日程と広さを確かめる',
            6.5,
            10,
            '会場予約',
            'ギャラリーを予約し、搬入可能な時刻を確認した。',
            true,
          ],
          [
            '展示位置を決める',
            50,
            '作品の間隔を決める',
            11.5,
            15,
            '配置案',
            '窓側に小さな作品を並べることにした。',
            true,
          ],
          ['設営する', 100, '作品を搬入して飾る'],
        ],
      },
    ],
  },
];
const tones = ['#4F6D9F', '#288576', '#5278b4', '#8868aa'];
const states = { active: '進行中', idle: '未着手', done: '完了' };
const duration = 20;
function parseProject(project) {
  const root = {
    id: 'root',
    title: project.title,
    aim: project.aim,
    lane: 0,
    short: '目標',
    children: [],
    depth: 0,
  };
  const nodes = [root],
    lanes = [root],
    events = [];
  function addEvent(node, s, e, label, note) {
    const event = { node, s, e, label, note };
    node.event = event;
    events.push(event);
  }
  addEvent(root, 0, 2, ...project.rootEvent);
  project.groups.forEach((g, i) => {
    const node = { ...g, id: 'p' + i, lane: i + 1, depth: 1, parent: root, children: [] };
    root.children.push(node);
    nodes.push(node);
    lanes.push(node);
    g.tasks.forEach(([title, weight, aim, s, e, label, note, done], j) => {
      const child = {
        id: node.id + '-' + j,
        title,
        weight,
        aim,
        parent: node,
        children: [],
        depth: 2,
        lane: i + 1,
        done: !!done,
      };
      node.children.push(child);
      nodes.push(child);
      if (s != null) addEvent(child, s, e, label, note);
    });
  });
  function collect(n) {
    n.children.forEach(collect);
    if (n.children.length) {
      n.done = n.children.every((c) => c.done);
      n.events = n.children.flatMap((c) => c.events);
    } else n.events = n.event ? [n.event] : [];
    if (!n.depth) n.events.unshift(n.event);
    n.state = n.done ? 'done' : n.events.length ? 'active' : 'idle';
    n.last = n.events.slice().sort((a, b) => b.e - a.e)[0];
    n.next = n.children.find((c) => c.state === 'active') || n.children.find((c) => !c.done);
  }
  // Keep prerequisites separate from parent/child edges and progress weights.
  if (project.ordered) {
    root.children.forEach((phase, i) => {
      phase.after = root.children[i - 1];
      phase.toward = root.children[i + 1] || root;
      phase.children.forEach((step, j) => {
        step.after = phase.children[j - 1];
      });
    });
  }
  collect(root);
  events.sort((a, b) => a.e - b.e);
  return { root, lanes, events, nodes };
}

export { duration, parseProject, projects, states, tones };
