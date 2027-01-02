# PlanaのFirebase初期設定とFirestore Security Rules

FirebaseコンソールでWebアプリを登録したところから始める。PlanaはBunでパッケージを管理するため、登録画面の「npmを使用する」はSDKの配布形式として選ぶ。設計上のドキュメントパスと暗号化前のフィールドは別紙のE-R図と定義表を参照する。[Firestore定義書](database.md)

## Firebaseの開発環境

Planaのリポジトリのルートで実行する。Firebase Web SDKと、ルールの検証に使うFirebase CLI・テストライブラリは `bun.lock` に記録している。

```sh
bun --version
node --version
java -version
bun install --frozen-lockfile
bun run firebase --version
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

暗号文が実際に復号できるか、引用が元のメモを指しているか、作業の並び順が正しいかは、端末で検証する。

## Authenticationの設定

1. FirebaseコンソールでPlanaのプロジェクトを開き、**Authentication → 始める → ログイン方法**に進む。
2. **メール / パスワード**のプロバイダを開き、**メール / パスワード**と**メールリンク（パスワードなしでログイン）**を有効にして保存する。Firebaseのメールリンク機能は前者の有効化を前提とする。Planaのメール用ログイン画面ではメールアドレスを受け付け、Firebase Web SDKでリンクを送る。[メールリンク認証](https://firebase.google.com/docs/auth/web/email-link-auth)
3. メールリンクの戻り先に本番用のHTTPS URLを使い、そのドメインを **Authentication → 設定 → 承認済みドメイン**で確認する。メールを送ったブラウザと別のブラウザでリンクを開いた場合は、送信先のメールアドレスを再入力してもらう。[メールリンクからのログイン完了](https://firebase.google.com/docs/auth/web/email-link-auth#complete_sign_in_with_the_email_link)
4. Googleログインを併用する場合は **Google** を有効にし、求められたらプロジェクトの公開名とサポートメールを設定する。[Googleログイン](https://firebase.google.com/docs/auth/web/google-signin)

既存利用者にログイン方法を追加する場合は、元のFirebaseアカウントに連携してUIDを保つ。Firestoreが参照するのは `users/{uid}/workspaces/personal` のUIDで、E2EEの鍵を開くには別途、本人が保管した復旧コードを使う。[アカウント連携](https://firebase.google.com/docs/auth/web/account-linking)

## Web SDKからの初期化と復旧

FirebaseコンソールのWebアプリ設定を、プロジェクト直下の `.env.local` に入れる。

```dotenv
VITE_FIREBASE_API_KEY=
VITE_FIREBASE_AUTH_DOMAIN=
VITE_FIREBASE_PROJECT_ID=
VITE_FIREBASE_APP_ID=
```

- [認証クライアント](../src/auth/client.ts) は、上の設定があるときに Firebase Authentication を初期化する。新規登録とログインは同じ Firebase アカウントを使う。実メールを送らずに動きを確認する手順は [README](../README.md#新規登録ログイン) を参照。
- [Firestore接続](../src/firebase.ts) はワークスペースの初期化または復旧で読み込まれ、認証と同じ Firebase アプリを使う。現在の試作ではログイン時に Firestore へ読み書きしない。
- [Firestoreの型定義](../src/firestore-types.ts) は、暗号文の外側の `Bytes`・`Timestamp` 型と、復号後のメモ・作業の流れ・目標の型を定義する。
- [暗号化と復旧コードの処理](../src/crypto/prepareEncryption.ts) は、AES-256-GCMで設定を暗号化する。復旧コードは32バイトの乱数を8組の16進文字列にしたもの。初版の `kdfVersion: 1` では、32バイトのsaltを使ったHKDF-SHA-256で復旧コードから鍵を導き、その鍵でワークスペース鍵を包む。認証付き暗号の追加データにはバージョン、用途、Firebaseプロジェクト、パス、鍵ID、版番号を含める。
- [ワークスペースの初期化と読み戻し](../src/workspace-init.ts) は、ログイン済みのユーザーの `personal` と鍵エンベロープを同時に作成する。`initializeWorkspace(confirmRecoveryCode)` のコールバックは、復旧コードを表示し、本人が保管したことを確認できたときだけ `true` を返す。既存のワークスペースでは `openWorkspace(recoveryCode)` で鍵と設定を読み戻す。復旧コードの保存先は本人が管理する。

この実装の範囲は設定の暗号化、鍵の初回保存と読み戻し。画面への組み込みでは、メールリンクでのログイン完了後に、同じUIDで初期化または復旧コードの入力へ進む。

## ローカルで試す

`firebase.json` に `docs/firestore.rules` とローカルの接続先 `127.0.0.1:8787` を登録している。テストはログインなしで、Emulator専用の `demo-plana` に対して実行できる。初回起動時にCLIがFirestore Emulator本体をダウンロードする。テストではダミーの暗号文を使い、本人・未ログイン・別UIDのアクセス、最初の鍵とワークスペースの同時作成、版番号の検証を確認する。[ルールの単体テスト](https://firebase.google.com/docs/rules/unit-tests) · [ローカルでの実行](https://firebase.google.com/docs/emulator-suite/connect_firestore)

```sh
bun run test:firestore
```

Emulatorを起動したままにするには、同じターミナルで次を実行する。Firestoreは `127.0.0.1:8787` で待ち受ける。終了は `Ctrl+C`。

```sh
bun run firebase emulators:start --project demo-plana --only firestore
```

現在のホーム画面はブラウザ内に保存する。アプリ画面からEmulatorへ接続して同期を試すには、Web SDKをEmulatorにつなぐ実装が必要になる。

開発用Firebaseに適用する段階でログインし、実際の開発用プロジェクトIDを指定する。このコマンドは対象プロジェクトのFirestoreルールを公開する。Hostingだけを公開するときは `--only hosting` で対象を指定する。[Firebase CLIでのデプロイ](https://firebase.google.com/docs/cli#deployment)

```sh
bun run firebase login
bun run firebase deploy --only firestore:rules --project YOUR_DEV_PROJECT_ID
```
