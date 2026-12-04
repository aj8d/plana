# PlanaのFirestore定義案

メモをファイル単位で管理する同期版の設計案。Firebase AuthenticationとCloud Firestoreを使う方向で、初版の同期は本人の複数端末に限定する。本文などを端末で暗号化してから送り、すべての端末を失った場合は本人が保管した復旧コードで開き直せるようにする。ログイン方式と端末での保存方法は検討を続ける。

同期版では、ファイルを開いて日をまたいで書き足せる。同じ日に複数のファイルを作ることもできる。右側の作業の流れはワークスペースにつき一つとし、日をまたいで未完了の作業を引き継ぐ案とする。現行の試作では `plana.notebook.v1` に日別メモと日別プランを保存している。Obsidian Syncからはアカウントへのログインと暗号化データを開く手段の分け方を参照する。[Obsidian Syncのセキュリティとプライバシー](https://help.obsidian.md/sync/security)

## コレクションとドキュメント

Firestore Standard editionの `(default)` データベースを想定する。Firestoreでは、アプリや管理画面から最初のドキュメントを書くと、そのコレクションが現れる。型や必須項目はデータ定義書に置き、暗号文の外側はSecurity Rules、復号後のデータはクライアントで検証する。

初版では本人のワークスペースを一つとし、そのIDを `personal` とする。2台で最初に開いても、同じUIDなら同じワークスペースを参照する。ファイル、作業、目標、引用の関連付け、鍵には個別のランダムIDを振る。

```text
users/{uid}/workspaces/personal
├─ notes/{noteId}                     メモファイル
├─ flows/main                         未完了項目の並び順
│  └─ items/{itemId}                  右側の作業1件とその状態
├─ goals/{goalId}                     目標
│  └─ noteRefs/{refId}                目標とメモの一節を結ぶ1件
└─ keyEnvelopes/{keyId}                復旧コードで開く鍵
```

`uid` はFirebase Authenticationが発行するアカウントID。Firestoreではこのパスを所有者の境界として使う。メールアドレスはAuthentication側で管理する。たとえば `users/{uid}` のドキュメントは、プロフィールを保存する要件が出たときに追加できる。

## E-R図

実線の関係でFirestoreのパスを、点線の関係で復号したデータ内の参照を示す。元のメモを削除したあとも、作業や目標に残った引用は表示できるため、元のメモとの関係は0〜1件とする。

```mermaid
erDiagram
    AUTH_ACCOUNT ||--o| WORKSPACE : "uidで所有"
    WORKSPACE ||--o{ NOTE : "メモファイル"
    WORKSPACE ||--o| FLOW : "作業の並び"
    WORKSPACE ||--o{ GOAL : "目標"
    WORKSPACE ||--|| KEY_ENVELOPE : "初版の復旧用"
    FLOW ||--o{ FLOW_ITEM : "作業の記録"
    GOAL ||--o{ GOAL_NOTE_REF : "引用"
    FLOW_ITEM }o..o| NOTE : "元の一節"
    GOAL_NOTE_REF }o..o| NOTE : "元の一節"
    FLOW_ITEM }o..o| GOAL : "任意の目標"
```

Firestore Security Rulesの全文とBunでの初期設定は、次の手順を参照する。[Firebase初期設定とルール](firestore-setup.md)

## 復号後のフィールド

表中のフィールドは、暗号化前にクライアントで検証する。日時はISO 8601の日時文字列、日付は `YYYY-MM-DD` の文字列。バージョンの初期値は `1`。日時や参照の欠落を許す項目は `null` を保存する。IDはドキュメントのパスに含め、同じ値を本文に重複して持たせない。

| ドキュメント | フィールド | 意味 |
| --- | --- | --- |
| ワークスペースの設定 | `schemaVersion: integer`、`timeZone: string` | カレンダーや「明日」の基準に使うIANA時刻帯。日本向け試作の初期値は `Asia/Tokyo`。 |
| メモファイル | `schemaVersion: integer`、`title: string`、`body: string`、`createdAt: string \| null`、`editedAt: string \| null` | タイトルと自由文。字下げや空行は本文にそのまま保存する。日付をまたいで編集できる。作成・編集日時は一覧やカレンダーから探す手がかり。 |
| 作業の流れ | `schemaVersion: integer`、`activeItemIds: string[]` | 右側に並ぶ未完了の作業ID。配列で順番を表し、保留中の作業も並びを維持できる。 |
| 流れの項目 | `schemaVersion: integer`、`quote: string`、`source: map`、`goalId: string \| null`、`addedAt: string`、`completedAt: string \| null`、`resumeOn: string \| null` | 引用、元の位置、任意の目標、追加・完了日時、任意の再開日。完了済みの項目も履歴として同じコレクションに残る。 |
| 目標 | `schemaVersion: integer`、`title: string`、`createdAt: string`、`editedAt: string` | ロードマップに表示する目標。 |
| 目標への関連付け | `schemaVersion: integer`、`quote: string`、`source: map`、`createdAt: string` | 目標に関連付けたメモの一節。どの目標への関連付けかは親のパスで分かる。 |
| 元の一節を指す `source` | `noteId: string`、`noteRevision: integer`、`start: integer`、`end: integer` | 元のファイルIDと引用した時点の版。位置はJavaScript文字列のUTF-16単位で、`end` は選択範囲の直後。 |

ファイルを改名しても `noteId` は維持する。対象行が編集された場合は保存した引用と位置を照合し、一意に見つかった箇所を開く。見つからない場合はメモ全体を開く。元ファイルが削除されたときも、右側や目標の引用から何を書いていたか確認できる。

## 操作と書き込み

| 操作 | 保存する内容 |
| --- | --- |
| ファイルに追記・改名 | 対象の `notes/{noteId}` を更新する。右側や目標の引用は追加時の本文を保持する。 |
| 一節を右側へ追加 | 作業ドキュメントを作り、`activeItemIds` の選んだ位置にIDを入れる。作業名から引用元を開ける。 |
| 並べ替え | `activeItemIds` の順序を変更する。 |
| 完了・未完了に戻す | `completedAt` と並び順を同時に更新する。完了ならIDを並びから外し、再開なら並びへ戻す。 |
| 明日へ | 同じ項目の `resumeOn` に再開日を入れる。その日までは保留として表示できる。 |
| 目標に関連付ける | 対象の目標の `noteRefs` に一節を追加する。 |
| 関連付けを解除する | 対象の `noteRefs/{refId}` を消す。 |
| 右側の項目を外す | 並び順からIDを外し、その項目のドキュメントも同じトランザクションで消す。 |
| ファイルや週の振り返り | ファイルの作成・編集日時や作業の完了日時から表示を組み立てる。「一日の締め」の保存は、その操作を採用する段階で設計する。 |

作業の追加と完了では、作業ドキュメントと並び順を一つのトランザクションで書く。並びにあるIDは重複せず、未完了の作業を参照する。メモ編集や順番変更の前には、編集中に読んだ `revision` と最新を照合し、競合時は手元の変更と同期済みの版を保持する。Firestoreは暗号文の中にある参照や並び順を検査できないため、これらの整合性はクライアントで検証する。トランザクションはオフライン中に使えないので、編集を端末に保持して再送するかはローカル保存の設計で決める。[Firestoreのトランザクション](https://firebase.google.com/docs/firestore/manage-data/transactions)

個々の作業を分けると、完了履歴が増えても未完了の並び順だけを小さく保てる。初期表示に必要な読み取りの件数は増える。右側の初期表示では `flows/main` と、並び順が指す未完了項目を読む。完了履歴や目標の引用は、該当画面を開いたときに取得する。ファイル一覧は取得したメモを端末で復号して並べる。本文が増えて初期読み込みが重くなる場合は、暗号化した目録や取得範囲の設計を検討する。

## Firestoreから見えるフィールド

| 対象 | 保存するフィールド |
| --- | --- |
| ワークスペース | `formatVersion: integer`、`activeKeyId: string`、`createdAt: timestamp`、`settings: map`。設定は下記の共通形式で暗号化する。 |
| メモ・並び順・作業・目標・関連付けの共通形式 | `envelopeVersion: integer`、`keyId: string`、`revision: integer`、`updatedAt: timestamp`、`nonce: bytes`、`ciphertext: bytes`。暗号文に認証タグを含め、`updatedAt` は同期時のサーバー時刻を使う。 |
| 復旧用の鍵エンベロープ | `envelopeVersion: integer`、`kdfVersion: integer`、`salt: bytes`、`nonce: bytes`、`wrappedKeys: bytes`、`createdAt: timestamp`。 |

Firestore側から分かるのはUID、パス、コレクションごとの件数、目標に関連する引用の件数、同期時の更新日時、暗号文のサイズなど。ファイル名・本文・目標名・引用・作業の順序や状態は端末で暗号化する。日付別の表示や検索は、クライアントで復号した後に行う。1ドキュメントの上限は1 MiBなので、試作では暗号化前の各JSONを例えば256 KiB以下に制限し、超える前に通知する。暗号文とnonceは自動インデックスから除外できる。[Firestoreの上限](https://firebase.google.com/docs/firestore/quotas) · [インデックスの除外](https://firebase.google.com/docs/firestore/query-data/index-overview#single-field_index_exemptions)

## 既存の試作データと追加機能

日別メモを移す場合は、当時の日付をファイル名にして独立したファイルへ取り込み、引用先の日付を新しい `noteId` に置き換える。正確な作成・編集時刻が分からないファイルは `null` とする。日別プランから作業を取り込む順序、持ち越しの重複、完了日時や締め済み記録をどう扱うかは移行前に決める。

集中タイマーは試作と同様、まず端末内で動く機能として扱う。集中時間をあとから振り返る要件が決まったら、開始・終了・作業IDを持つセッションの保存を検討する。フォルダを採用する場合は、ファイルに親フォルダIDを持たせる設計が候補になる。編集の取り消しや過去版の閲覧を製品機能として追加する場合は、履歴の保持期間と保存先を別途決める。暗号文の `revision` は同時編集と引用位置の照合に使う。

## ログインから復旧まで

1. 初回にログインした端末で、本文用の鍵と十分なランダム性を持つ復旧コードを生成する。本人がコードを保管できるようにする。
2. 復旧コードから導出した鍵で本文用の鍵を包み、包んだ鍵だけを `keyEnvelopes` に保存する。最初のワークスペースと鍵エンベロープは一つのトランザクションで作成する。別端末が先に作っていた場合は既存のワークスペースを開く。メモは端末で認証付き暗号化してからFirestoreへ送る。初回の設定と鍵の保存形式は初期設定ガイドに記載する。[暗号化の保存形式と初期化](firestore-setup.md#web-sdkからの初期化と復旧)
3. 新しい端末では、まず同じFirebaseアカウントでログインし、復旧コードを入力する。端末で鍵を開いてデータを復号する。すべての端末とコードを失った場合、運営とFirebaseには本文を復号する手段がない。端末に鍵を保持する期間はローカル保存の設計で決める。

ログイン方式をGoogleからメールリンク等へ変更する場合も、同一UIDへ認証プロバイダを連携できるか検討する。別UIDを発行すると、Firestore上では別アカウントになる。[Firebaseのアカウント連携](https://firebase.google.com/docs/auth/web/account-linking)

## Firebaseコンソールでの操作

1. [Firebaseコンソール](https://console.firebase.google.com/)で開発用プロジェクトを作成する。既存のプロジェクトを使う場合は、対象が開発用か確認する。
2. **Firestore Database → データベースを作成**を開き、**Standard edition** と **`(default)`** を選ぶ。日本中心なら東京の `asia-northeast1` が候補。既存プロジェクトの設定によって選択が固定されている場合があるので、作成前に確認する。開始モードは**本番環境モード**を選び、クライアントからのアクセスはRulesを用意した後に開ける。[作成手順](https://firebase.google.com/docs/firestore/quickstart#create) · [ロケーション一覧](https://firebase.google.com/docs/firestore/locations)
3. **プロジェクトの設定 → 全般 → マイアプリ**の **Web（`</>`）** でWebアプリを登録し、表示された `firebaseConfig` を控える。Hostingの設定はこの登録と別に決められる。[Webアプリの登録](https://firebase.google.com/docs/web/setup#register-app)
4. **Authentication → 始める → Sign-in method** で、方式を決めたら選んだものを有効化する。メールリンク方式では **Email/Password** を有効にしたうえで **Email link (passwordless sign-in)** を有効にし、送信先リンクのドメインを **Settings → Authorized domains** で確認する。メールリンク採用は検討中。[メールリンク認証の手順](https://firebase.google.com/docs/auth/web/email-link-auth)
5. **Firestore Database → データ**で見た目を確認する場合は、`users` にダミーUIDの親ドキュメントを作成し、その下に `workspaces`、ワークスペースのダミードキュメント `personal` へ `formatVersion` を数値の `1` として入れると階層を確認できる。図にあるコレクションとサブコレクションは、暗号化とログインが通ったアプリの最初の書き込みで作成する。コンソールの表示はクライアント権限のテストにはならない。[Firestoreのデータモデル](https://firebase.google.com/docs/firestore/data-model)
6. **Firestore Database → ルール**で、許可するパスごとに `request.auth.uid == uid` を確認し、書き込みフィールドと型、暗号文などの上限サイズを制限する。Emulator Suiteで未ログイン、本人、別UIDの読み書きを検証してから適用する。CLIのセットアップとローカル検証手順は初期設定ガイドを参照する。[Firebase初期設定とルール](firestore-setup.md)アカウント退会の実装では、Authのアカウント削除に加えてサブコレクションの削除も設計する。[Security Rules](https://firebase.google.com/docs/firestore/security/get-started) · [Firestore Emulator](https://firebase.google.com/docs/emulator-suite/connect_firestore) · [ユーザーデータの削除](https://firebase.google.com/docs/extensions/official/delete-user-data)

初版の同期ではクライアントのWeb SDK、Authentication、Firestore、Security Rulesで読み書きできる形を目指す。実装前に残る決定は、ログイン方式、端末上の鍵・キャッシュの保持、オフライン編集、既存の試作データをどう取り込むか。
