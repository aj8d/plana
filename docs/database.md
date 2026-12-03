# PlanaのFirestore定義案

2026年12月3日。現行のメモ中心のホームを対象にする。Firebase AuthenticationとCloud Firestoreを使う方向で、初版の同期は本人の複数端末に限定する。本文などを端末で暗号化してから送り、すべての端末を失った場合は本人が保管した復旧コードで開き直せるようにする。ログイン方式と端末での保存方法は検討を続ける。

現行の試作は `plana.notebook.v1` に日別メモ、今日の流れ、締め済みの日、目標を保存している。同期版はメモをファイル単位で保存する。開いているファイルに日をまたいで書き足せる。同じ日に複数のファイルを作ることもできる。Obsidian Syncからはアカウントへのログインと暗号化データを開く手段の分け方を参照する。[Obsidian Syncのセキュリティとプライバシー](https://help.obsidian.md/sync/security)

## コレクションとドキュメント

Firestore Standard editionの `(default)` データベースを想定する。Firestoreでは、アプリや管理画面から最初のドキュメントを書くと、そのコレクションが現れる。型や必須項目はデータ定義書に置き、暗号文の外側はSecurity Rules、復号後のデータはクライアントで検証する。

| ドキュメントのパス | 単位 | 用途 |
| --- | --- | --- |
| `users/{uid}/workspaces/{workspaceId}` | 本人のワークスペース | 形式の版と、現在使う鍵の識別子。試作時は1人1件。 |
| `…/notes/{noteId}` | 1メモファイル | 左のファイル一覧と中央の本文。 |
| `…/plans/{planId}` | 1日分の流れ | 目標を横断する順序、完了、翌日への持ち越し、締め済みの記録。 |
| `…/goals/{goalId}` | 1目標 | 目標の内容と、関連するメモファイルへの参照。 |
| `…/keyEnvelopes/{keyId}` | 1世代の暗号鍵につき1件 | 復旧コードから導いた鍵で包んだ、ワークスペース用の鍵一式。 |

`uid` はFirebase Authenticationが発行するUID。`users/{uid}` 自体にプロフィールを保存する必要が出るまでは、配下のパスとして使う。ワークスペースID・ファイルID（`noteId`）・目標ID・鍵IDはランダムな識別子を使う。ファイル名を変更しても `noteId` は維持し、今日の流れや目標から同じファイルを開けるようにする。

`planId` は、クライアントが専用の秘密鍵で日付をHMAC-SHA-256にかけて計算する。ID用の鍵は本文用の鍵と分け、本文用の鍵を更新しても同じIDが得られるようワークスペース単位で維持する。これにより、2台が同じ日のプランを初めて作るときも書き込み先が一致し、Firestoreのパスに日付を出さずに済む。下端の一週間を表示する場合は、対象の7日分のプランIDを端末で計算して読む。左のファイル一覧は、取得したメモを復号して表示する。作成日や最終編集日は、必要に応じてファイルを探したり並べ替えたりする手がかりとして使う。

プランの日付は `YYYY-MM-DD`。現在の試作は端末のローカル日付を使う。同期版では、端末のタイムゾーンが違っても同じ「今日」になるよう、ワークスペースに時刻帯を一つ持たせる案とする。日本向け試作の初期値は `Asia/Tokyo`。設定値も暗号化する。

## Firestoreから見える項目

| 対象 | フィールドと型 |
| --- | --- |
| ワークスペース | `formatVersion: integer`、`activeKeyId: string`、`createdAt: timestamp`。時刻帯などの設定を保存する場合は下記と同じ暗号文の外側も持つ。 |
| メモ・プラン・目標の共通形式 | `envelopeVersion: integer`、`keyId: string`、`revision: integer`、`updatedAt: timestamp`、`nonce: bytes`、`ciphertext: bytes`。暗号文には認証タグを含める。 |
| 復旧用の鍵エンベロープ | `envelopeVersion: integer`、`kdfVersion: integer`、`salt: bytes`、`nonce: bytes`、`wrappedKeys: bytes`、`createdAt: timestamp`。 |

Firestore側からはUID、コレクションの種類、件数、同期時の更新日時、サイズなどが分かる。目標名、ファイル名・本文・作成日時・最終編集日時、プランの対象日、作業の順序・完了・持ち越し、メモへの参照、復旧コードは平文のフィールドに含めない。FirestoreのクエリやSecurity Rulesで暗号文の中身を検査できないため、内容の検索や日付別のグループ化は、端末で復号した後に行う。1ドキュメントの上限は1 MiBなので、試作では暗号化前の各JSONを例えば256 KiB以下に制限し、超える前に通知する。暗号文とnonceを検索に使わないなら、自動インデックスの除外対象にできる。[Firestoreの上限](https://firebase.google.com/docs/firestore/quotas) · [インデックスの除外](https://firebase.google.com/docs/firestore/query-data/index-overview#single-field_index_exemptions)

## 復号後のフィールド

| 種類 | 項目 |
| --- | --- |
| メモ | `schemaVersion`、`title`、`body`、`createdAt: string \| null`、`editedAt: string \| null`。日時はISO 8601形式。ファイル本文の自由文と字下げを保存する。 |
| プラン | `schemaVersion`、`day`、`closedAt: string \| null`、`items[]`。項目は `id`、`quote`、`source`、`done`、`movedTo: string \| null` を持つ。配列の順番を画面に使う。 |
| 目標 | `schemaVersion`、`title`、`noteRefs[]`。各参照に `quote` と `source` を持たせる。 |
| 元の一節を指す `source` | `noteId`、`noteRevision`、`start`、`end`。試作に合わせて位置はJavaScript文字列のUTF-16単位。 |

元のメモの版が変わったら、保存した引用と位置を照合する。同じ引用が一箇所に見つかった場合はその位置を開ける。位置が確かめられなければメモ全体を開き、保存した引用を保持する。メモ編集のたびに、参照元のプランや目標をすべて書き直す必要はない。


既存の日別メモを取り込む場合は、各メモを独立したファイルにし、元の日付を初期のファイル名に使う。正確な作成・編集日時が分からないものは `null` とし、プランと目標にある参照は移行時に日付から新しい `noteId` に置き換える。

プランの持ち越しは、今日の持ち越し記録と締め済みの時刻、明日の並びへの追加を一つのトランザクションで確定する。メモ編集も、編集中に取得した `revision` と最新の値を照合してから書く。競合したときは両方の内容を残して本人が確認できるようにする。Firestoreのトランザクションはオフライン中に使えないので、オフライン編集と再同期の扱いはローカル保存の設計で決める。[Firestoreのトランザクション](https://firebase.google.com/docs/firestore/manage-data/transactions)

## ログインから復旧まで

1. 初回にログインした端末で、本文用とID用の鍵、および十分なランダム性を持つ復旧コードを生成する。本人がコードを保管できるようにする。
2. 復旧コードから導出した鍵で本文用とID用の鍵を包み、包んだ鍵だけを `keyEnvelopes` に保存する。メモは端末で認証付き暗号化してからFirestoreへ送る。暗号化方式・鍵導出・異なるドキュメントへの暗号文の付け替えを防ぐ仕組みは、実装前に別途仕様を確認する。
3. 新しい端末では、まず同じFirebaseアカウントでログインし、復旧コードを入力する。端末で鍵を開いてデータを復号する。すべての端末とコードを失った場合、運営とFirebaseには本文を復号する手段がない。端末に鍵を保持する期間はローカル保存の設計で決める。

ログイン方式をGoogleからメールリンク等へ変更する場合も、同一UIDへ認証プロバイダを連携できるか検討する。別UIDを発行すると、Firestore上では別アカウントになる。[Firebaseのアカウント連携](https://firebase.google.com/docs/auth/web/account-linking)

## Firebaseコンソールでの操作

1. [Firebaseコンソール](https://console.firebase.google.com/)で開発用プロジェクトを作成する。既存のプロジェクトを使う場合は、対象が開発用か確認する。
2. **Firestore Database → データベースを作成**を開き、**Standard edition** と **`(default)`** を選ぶ。日本中心なら東京の `asia-northeast1` が候補。既存プロジェクトの設定によって選択が固定されている場合があるので、作成前に確認する。開始モードは**本番環境モード**を選び、クライアントからのアクセスはRulesを用意した後に開ける。[作成手順](https://firebase.google.com/docs/firestore/quickstart#create) · [ロケーション一覧](https://firebase.google.com/docs/firestore/locations)
3. **プロジェクトの設定 → 全般 → マイアプリ**の **Web（`</>`）** でWebアプリを登録し、表示された `firebaseConfig` を控える。Hostingの設定はこの登録と別に決められる。[Webアプリの登録](https://firebase.google.com/docs/web/setup#register-app)
4. **Authentication → 始める → Sign-in method** で、方式を決めたら選んだものを有効化する。メールリンク方式では **Email/Password** を有効にしたうえで **Email link (passwordless sign-in)** を有効にし、送信先リンクのドメインを **Settings → Authorized domains** で確認する。メールリンク採用は検討中。[メールリンク認証の手順](https://firebase.google.com/docs/auth/web/email-link-auth)
5. **Firestore Database → データ**で見た目を確認する場合は、`users` にダミーUIDの親ドキュメントを作成し、その下に `workspaces`、ワークスペースのダミードキュメントへ `formatVersion` を数値の `1` として入れると階層を確認できる。実際の `notes`・`plans`・`goals`・`keyEnvelopes` は、暗号化とログインが通ったアプリの最初の書き込みで作成する。コンソールの表示はクライアント権限のテストにはならない。[Firestoreのデータモデル](https://firebase.google.com/docs/firestore/data-model)
6. **Firestore Database → ルール**で、許可するパスごとに `request.auth.uid == uid` を確認し、書き込みフィールドと型、暗号文などの上限サイズを制限する。Emulator Suiteで未ログイン、本人、別UIDの読み書きを検証してから適用する。Bun環境ではCLIを `bunx firebase-tools` で呼び出せる。アカウント退会の実装では、Authのアカウント削除に加えてサブコレクションの削除も設計する。[Security Rules](https://firebase.google.com/docs/firestore/security/get-started) · [Firestore Emulator](https://firebase.google.com/docs/emulator-suite/connect_firestore) · [ユーザーデータの削除](https://firebase.google.com/docs/extensions/official/delete-user-data)

初版の同期ではクライアントのWeb SDK、Authentication、Firestore、Security Rulesで読み書きできる形を目指す。実装前に残る決定は、ログイン方式、端末上の鍵・キャッシュの保持、オフライン編集、既存の試作データをどう取り込むか。
