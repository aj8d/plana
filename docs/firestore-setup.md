# PlanaのFirebase初期設定とFirestore Security Rules

FirebaseコンソールでWebアプリを登録したところから始める。PlanaはBunでパッケージを管理するため、登録画面の「npmを使用する」はSDKの配布形式として選ぶ。設計上のドキュメントパスと暗号化前のフィールドは別紙のE-R図と定義表を参照する。[Firestore定義書](database.md)

## 最初に追加するパッケージ

Planaのリポジトリのルートで実行する。

| 目的 | コマンド |
| --- | --- |
| アプリからFirebase AuthとFirestoreを使うWeb SDK | `bun add firebase` |
| 初期化・Emulator・デプロイ用のFirebase CLI | `bun add -d firebase-tools` |
| 本人と別ユーザーを使い分けてルールを自動検証するライブラリ | `bun add -d @firebase/rules-unit-testing` |

```sh
bun --version
node --version
java -version
bun add firebase
bun add -d firebase-tools
bun run firebase --version
bun add -d @firebase/rules-unit-testing
```

CLIはローカルの依存として入れ、`bun run firebase` で呼び出す。Bunをパッケージ管理に使い、CLI用のNode.jsとFirestore Emulator用のJavaも用意する。手順はNode.js 24とJDK 21を想定する。[Firebase CLI](https://firebase.google.com/docs/cli) · [Emulator Suiteのセットアップ](https://firebase.google.com/docs/emulator-suite/install_and_configure)

## 初期の本番環境モードのルール全文

Firestoreを本番環境モードで作ったときの全拒否ルールの標準形。実際の設定はFirebaseコンソールの「Firestore Database → ルール」で確認できる。[Security Rulesの基本](https://firebase.google.com/docs/firestore/security/get-started)

```text
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /{document=**} {
      allow read, write: if false;
    }
  }
}
```

## Planaのルール案の全文

コピーできるルール全文を別ファイルに置いた。対象は `users/{uid}/workspaces/personal` と配下の定義済みパス。親のパスにあるUIDとログイン中のUIDを照合し、暗号文の外側のフィールド、版番号、サイズを検証する。初回はワークスペースと復旧用の鍵を同時に作る。暗号化用の鍵の入れ替えとアカウント削除は、手順と権限を決めた段階で追加する。[Plana用ルール全文](firestore.rules)

暗号文が実際に復号できるか、引用が元のメモを指しているか、作業の並び順が正しいかは、端末で検証する。ルールにある `envelopeVersion` と `kdfVersion` の値は初版の予約値。具体的な暗号化方式・鍵導出・フォーマットは実装時に確定する。

## ローカルで試す

ルートに `firebase.json` を作る場合の最小構成。既存の設定がある場合は `firestore` と `emulators.firestore` を追加する。ルールファイルの位置は上のリポジトリ構成と合わせている。

```json
{
  "firestore": {
    "rules": "docs/firestore.rules"
  },
  "emulators": {
    "firestore": { "host": "127.0.0.1", "port": 8787 }
  }
}
```

本人・未ログイン・別UIDのケースはローカルのテストで切り替えられる。`demo-plana` はEmulator専用のID。初回起動時にCLIがFirestore Emulator本体をダウンロードする。テストではダミーの暗号文を使い、本人と別UIDのアクセス、最初の鍵とワークスペースの同時作成、版番号の検証を確認する。[ルールの単体テスト](https://firebase.google.com/docs/rules/unit-tests) · [ローカルでの実行](https://firebase.google.com/docs/emulator-suite/connect_firestore)

```sh
bun run firebase emulators:exec --project demo-plana --only firestore "node --test docs/firestore-rules.test.mjs"
```

開発用Firebaseに適用する段階でログインし、実際の開発用プロジェクトIDを指定する。このコマンドは対象プロジェクトのFirestoreルールを公開する。[Firebase CLIでのデプロイ](https://firebase.google.com/docs/cli#deployment)

```sh
bun run firebase login
bun run firebase deploy --only firestore:rules --project YOUR_DEV_PROJECT_ID
```
