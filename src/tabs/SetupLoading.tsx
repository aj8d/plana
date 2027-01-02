import './loading.css';

export function SetupLoading() {
  return <div className="sk-start" role="status" aria-label="セットアップを準備中">
    <div data-skeleton="setup" aria-hidden="true">
      <div className="sk-path"><i/><i/><i/></div>
      <div className="sk-question">
        <div className="sk-window">
          <div className="sk-heading"><i/><i/></div>
          <i/><i className="sk-submit"/>
        </div>
        <div className="sk-window">
          <div className="sk-heading"><i/><i/></div>
          <div className="sk-inset"><i/></div>
        </div>
      </div>
    </div>
  </div>;
}
