import { useEffect, useRef, useState, type FormEvent } from 'react';
import { authEnabled, emulateAuth, loadAuth } from './config';
import '../tabs/layout.css';
import './access.css';

const client = await loadAuth();
const localPreview = import.meta.env.DEV && !emulateAuth &&
  ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
const unavailable = emulateAuth ? 'テスト用の認証を準備できませんでした。'
  : !authEnabled && localPreview ? '通常版では Firebase が未設定です。'
  : 'Firebase の接続設定を確認してください。';
const signup = location.pathname.replace(/\/$/, '') === '/signup';
const incoming = location.href;
const isLink = client?.isEmailLink(incoming) ?? false;
const savedEmail = isLink ? client?.pendingEmail() : '';
const title = signup ? 'Planaへ新規登録' : 'Planaへログイン';
document.title = title;
if (isLink) history.replaceState(history.state, '', location.pathname);

function GoogleMark() {
  return <svg width="16" height="16" viewBox="0 0 18 18" aria-hidden="true">
    <path fill="#4285F4" d="M17.64 9.205c0-.639-.057-1.252-.164-1.841H9v3.482h4.844a4.143 4.143 0 0 1-1.796 2.718v2.259h2.909c1.702-1.567 2.683-3.874 2.683-6.618Z"/>
    <path fill="#34A853" d="M9 18c2.43 0 4.467-.806 5.956-2.177l-2.909-2.259c-.805.54-1.836.859-3.047.859-2.344 0-4.329-1.583-5.036-3.71H.957v2.332A9 9 0 0 0 9 18Z"/>
    <path fill="#FBBC05" d="M3.964 10.713A5.41 5.41 0 0 1 3.682 9c0-.595.102-1.173.282-1.713V4.955H.957A9 9 0 0 0 0 9c0 1.452.348 2.827.957 4.045l3.007-2.332Z"/>
    <path fill="#EA4335" d="M9 3.577c1.321 0 2.508.454 3.441 1.346l2.582-2.581C13.463.891 11.426 0 9 0A9 9 0 0 0 .957 4.955l3.007 2.332C4.671 5.16 6.656 3.577 9 3.577Z"/>
  </svg>;
}

function authError(reason: unknown) {
  const code = (reason as { code?: string })?.code;
  switch (code) {
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request': return 'Google ログインをキャンセルしました。';
    case 'auth/popup-blocked': return 'ポップアップを許可して、もう一度お試しください。';
    case 'auth/invalid-email': return 'メールアドレスを確認してください。';
    case 'auth/invalid-action-code':
    case 'auth/expired-action-code': return 'リンクが無効です。新しいリンクを送信してください。';
    case 'auth/invalid-credential': return 'メールアドレスとリンクを確認してください。';
    case 'auth/too-many-requests': return 'しばらく待ってから、もう一度お試しください。';
    case 'auth/internal-error':
    case 'auth/network-request-failed': return emulateAuth
      ? 'テスト用の認証に接続できません。bun dev:auth の起動状況を確認してください。'
      : '接続を確認して、もう一度お試しください。';
    case 'auth/account-exists-with-different-credential': return '以前と同じ方法でログインしてください。';
    case 'auth/operation-not-allowed':
    case 'auth/unauthorized-domain': return 'この環境ではこの認証方法を利用できません。';
    default: return '認証を完了できませんでした。もう一度お試しください。';
  }
}

type Action = 'google' | 'email' | 'complete';

export default function Access() {
  const [email, setEmail] = useState(savedEmail || '');
  const [complete, setComplete] = useState(isLink);
  const [busy, setBusy] = useState<Action>();
  const [sent, setSent] = useState<{ link?: string }>();
  const [error, setError] = useState('');
  const once = useRef(false);
  const valid = /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(email.trim());

  async function run(action: Action) {
    if (busy) return;
    setError('');
    if (!client) {
      setError(unavailable);
      return;
    }
    setBusy(action);
    try {
      if (action === 'email') {
        const link = await client.sendLink(email.trim());
        setSent({ link });
        setBusy(undefined);
        return;
      }
      if (action === 'google') await client.google();
      else await client.completeLink(email.trim(), incoming);
      location.replace('/');
    } catch (reason) {
      setError(authError(reason));
      setBusy(undefined);
    }
  }

  useEffect(() => {
    if (once.current) return;
    once.current = true;
    if (isLink && savedEmail) void run('complete');
  }, []);

  useEffect(() => {
    if (isLink || busy) return;
    // A link opened in another tab can complete this tab's sign-in too.
    return client?.auth.onAuthStateChanged(user => {
      if (user) location.replace('/');
    });
  }, [busy]);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (valid) void run(complete ? 'complete' : 'email');
  }

  function feedback() {
    if (busy) return null;
    if (error) return <p role="alert">{error}</p>;
    if (complete) return <p>リンクを受け取ったメールアドレスを入力してください。</p>;
    if (!sent) return null;
    if (!emulateAuth) return <p>確認リンクを送信しました。メールを開いてください。</p>;
    if (sent.link) return <a href={sent.link}>テスト用の確認リンクを開く</a>;
    return <p>ターミナルに表示された確認リンクを開いてください。</p>;
  }

  const submitLabel = complete ? 'メールアドレスを確認' : sent ? 'もう一度送信' : signup ? 'Create new account' : 'Login';
  return <main className="access">
    <form className="access-form" onSubmit={submit} aria-labelledby="access-title" aria-busy={!!busy}>
      <h1 id="access-title"><span aria-hidden="true"/>{title}</h1>
      <div className="access-fields">
        <button className="access-google" type="button" disabled={!!busy} onClick={() => void run('google')}>
          <GoogleMark/>{busy === 'google' ? '認証中…' : 'Continue with Google'}
          {emulateAuth && <span>（テスト）</span>}
        </button>
        <span className="access-or">Or</span>
        <label htmlFor="access-email">Email</label>
        <input id="access-email" name="email" type="email" autoComplete="email" required
          placeholder={emulateAuth ? '例：plana@example.test' : 'メールアドレスを入力'} value={email} disabled={!!busy}
          onBlur={() => { if (email && !valid) setError('メールアドレスを確認してください。'); }}
          onChange={e => { setEmail(e.target.value); setError(''); setSent(undefined); }}/>
        <div className="access-message" aria-live="polite">
          {feedback()}
          {error === unavailable && localPreview && <p>bun dev:auth を起動して
            <a href={'http://127.0.0.1:5174' + location.pathname}>テスト画面を開く</a></p>}
          {error === unavailable && emulateAuth &&
            <button type="button" onClick={() => location.reload()}>再読み込み</button>}
          {complete && !busy && <button type="button" onClick={() => {
            setComplete(false); setError(''); setEmail('');
          }}>新しいリンクを送る画面に戻る</button>}
        </div>
      </div>
      <div className="access-actions">
        <button className="access-submit" type="submit" disabled={!!busy || !valid}>
          {busy === 'email' ? '送信中…' : busy === 'complete' ? '認証中…' : submitLabel}
        </button>
        <p>{signup ? 'すでにアカウントを持っていますか？' : 'まだアカウントをお持ちでないですか？'}<br/>
          <a href={signup ? '/login' : '/signup'}>{signup ? 'ログインはこちら' : '新規登録はこちら'}</a>
        </p>
      </div>
    </form>
  </main>;
}
